import { Injectable, Logger } from '@nestjs/common';
import { and, eq, inArray } from 'drizzle-orm';
import * as nodemailer from 'nodemailer';
import { decifrar } from '../common/cripto';
import { AmbienteContexto, Db, InjectDb } from '../db/db.module';
import { ambientes, usuarios } from '../db/schema';
import { ConfigEmail, ParametrosService } from './parametros.service';

export interface Mensagem {
  titulo: string;
  texto?: string | null;
  link?: string | null;
}

const escapar = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

@Injectable()
export class EmailService {
  private readonly log = new Logger('E-mail');

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly parametros: ParametrosService,
    private readonly ctx: AmbienteContexto,
  ) {}

  private transporte(cfg: ConfigEmail, senha?: string | null) {
    const pass = senha ?? (cfg as ConfigEmail & { senhaPlataforma?: string }).senhaPlataforma ?? decifrar(cfg.senhaCifrada);
    return nodemailer.createTransport({
      host: cfg.host,
      port: cfg.porta,
      secure: cfg.seguro,
      auth: cfg.usuario ? { user: cfg.usuario, pass: pass ?? '' } : undefined,
      tls: { rejectUnauthorized: !cfg.ignorarCertificado },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
  }

  /**
   * Manda a notificação por e-mail para quem quer receber.
   * Nunca lança erro: e-mail é complemento, a notificação no sistema já foi gravada.
   */
  async enviarNotificacao(usuarioIds: string[], m: Mensagem) {
    try {
      const cfg = await this.parametros.obter('email');
      if (!cfg.ativo || !cfg.host || usuarioIds.length === 0) return;
      const destinos = await this.db
        .select({ email: usuarios.email })
        .from(usuarios)
        .where(and(inArray(usuarios.id, usuarioIds), eq(usuarios.ativo, true), eq(usuarios.receberEmail, true)));
      const enderecos = destinos.map((d) => d.email).filter((e) => !e.endsWith('@sem-email.local'));
      if (enderecos.length === 0) return;

      const amb = await this.db.query.ambientes.findFirst({ where: eq(ambientes.id, this.ctx.atual()) });
      const org = amb && { nomeOrganizacao: amb.nome, corPrimaria: amb.corPrimaria };
      // Os links das telas de um espaço ficam em /e/<espaço>/...
      const comEspaco = { ...m, link: m.link && amb ? `/e/${amb.slug}${m.link === '/' ? '' : m.link}` : m.link };
      const t = this.transporte(cfg);
      // Um e-mail por pessoa: ninguém vê o endereço dos outros
      await Promise.all(
        enderecos.map((para) =>
          t
            .sendMail({ from: cfg.remetente || cfg.usuario, to: para, ...this.montar(comEspaco, cfg, org?.nomeOrganizacao, org?.corPrimaria) })
            .catch((e) => this.log.warn(`Falha ao enviar para ${para}: ${e.message}`)),
        ),
      );
      t.close();
    } catch (e) {
      this.log.warn(`Falha no envio de e-mails: ${(e as Error).message}`);
    }
  }

  /**
   * E-mail da PLATAFORMA (ex.: redefinir senha), fora de qualquer espaço.
   * Usa o SMTP das variáveis SMTP_*; se não houver, o e-mail configurado em um dos espaços da pessoa.
   * Devolve se conseguiu mandar.
   */
  async enviarDaPlataforma(para: string, m: Mensagem & { botao?: string }, ambientesDaPessoa: string[]): Promise<boolean> {
    const env = EmailService.smtpDaPlataforma();
    const tentativas: (() => Promise<ConfigEmail | null>)[] = [
      async () => env,
      ...ambientesDaPessoa.map((id) => () => this.ctx.separado(id, async () => {
        const cfg = await this.parametros.obter('email');
        return cfg.ativo && cfg.host ? cfg : null;
      })),
    ];
    for (const obter of tentativas) {
      const cfg = await obter().catch(() => null);
      if (!cfg) continue;
      const t = this.transporte(cfg);
      try {
        await t.sendMail({ from: cfg.remetente || cfg.usuario, to: para, ...this.montar(m, cfg, 'Helpdesk TI', '#2563eb', m.botao) });
        return true;
      } catch (e) {
        this.log.warn(`Falha ao enviar e-mail da plataforma: ${this.mensagem(e)}`);
      } finally {
        t.close();
      }
    }
    return false;
  }

  /** SMTP da plataforma (variáveis de ambiente), ou null. */
  static smtpDaPlataforma(): ConfigEmail | null {
    const host = process.env.SMTP_HOST?.trim();
    if (!host) return null;
    return {
      ativo: true,
      host,
      porta: Number(process.env.SMTP_PORTA ?? 587),
      seguro: process.env.SMTP_SEGURO === 'true',
      usuario: process.env.SMTP_USUARIO ?? '',
      senhaCifrada: null,
      remetente: process.env.SMTP_REMETENTE ?? process.env.SMTP_USUARIO ?? '',
      urlSistema: process.env.URL_PLATAFORMA ?? '',
      ignorarCertificado: process.env.SMTP_IGNORAR_CERTIFICADO === 'true',
      senhaPlataforma: process.env.SMTP_SENHA ?? '',
    } as ConfigEmail;
  }

  /** Envia um e-mail de teste com a configuração informada (pode não estar salva ainda). */
  async testar(cfg: ConfigEmail, senha: string | null, para: string) {
    const t = this.transporte(cfg, senha);
    try {
      await t.verify();
      await t.sendMail({
        from: cfg.remetente || cfg.usuario,
        to: para,
        ...this.montar(
          { titulo: 'Teste de e-mail do Helpdesk TI', texto: 'Se você recebeu esta mensagem, o envio de e-mails está funcionando.', link: '/' },
          cfg,
        ),
      });
      return { ok: true, detalhe: `E-mail enviado para ${para}` };
    } catch (e) {
      return { ok: false, detalhe: this.mensagem(e) };
    } finally {
      t.close();
    }
  }

  private montar(m: Mensagem, cfg: ConfigEmail, organizacao = 'Helpdesk TI', cor = '#2563eb', botao = 'Abrir no sistema') {
    const url = m.link && /^https?:\/\//.test(m.link) ? m.link : m.link && cfg.urlSistema ? `${cfg.urlSistema.replace(/\/$/, '')}${m.link}` : null;
    const texto = [m.titulo, m.texto, url ? `Abrir: ${url}` : null].filter(Boolean).join('\n\n');
    const html = `<!doctype html><html><body style="margin:0;background:#f8fafc;font-family:Segoe UI,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid #e2e8f0;border-radius:12px">
<tr><td style="padding:20px 24px;border-bottom:1px solid #e2e8f0;font-size:14px;font-weight:600;color:#0f172a">${escapar(organizacao)}</td></tr>
<tr><td style="padding:24px">
<p style="margin:0 0 8px;font-size:17px;font-weight:600;color:#0f172a">${escapar(m.titulo)}</p>
${m.texto ? `<p style="margin:0 0 20px;font-size:14px;line-height:1.5;color:#475569;white-space:pre-wrap">${escapar(m.texto)}</p>` : ''}
${url ? `<a href="${escapar(url)}" style="display:inline-block;background:${escapar(cor)};color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-size:14px">${escapar(botao)}</a>` : ''}
</td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid #e2e8f0;font-size:12px;color:#94a3b8">Você recebe estes avisos porque usa o Helpdesk TI. Para parar, desligue em "Minha conta".</td></tr>
</table></td></tr></table></body></html>`;
    return { subject: m.titulo, text: texto, html };
  }

  private mensagem(e: unknown): string {
    const err = e as { code?: string; responseCode?: number; message?: string };
    if (err.code === 'EAUTH' || err.responseCode === 535) return 'Usuário ou senha do e-mail recusados pelo servidor';
    if (err.code === 'ECONNREFUSED') return 'Conexão recusada: confira o servidor e a porta';
    if (err.code === 'ENOTFOUND' || err.code === 'EDNS') return 'Servidor de e-mail não encontrado';
    if (err.code === 'ETIMEDOUT' || err.code === 'ESOCKET') return `Sem resposta do servidor (${err.message})`;
    return err.message ?? String(e);
  }
}
