import { Injectable } from '@nestjs/common';
import { Client, EqualityFilter, InvalidCredentialsError, OrFilter } from 'ldapts';
import { decifrar } from '../common/cripto';
import { Perfil } from '../db/schema';
import { ConfigLdap } from './parametros.service';

export interface UsuarioRede {
  usuario: string; // login de rede, minúsculo
  dn: string;
  nome: string;
  email: string | null;
  cargo: string | null;
  telefone: string | null;
  grupos: string[];
}

export interface EtapaTeste {
  etapa: string;
  ok: boolean;
  detalhe: string;
}

/** Falha de comunicação com o servidor (diferente de senha errada). */
export class ErroConexaoLdap extends Error {}

const ATRIBUTOS = ['dn', 'cn', 'displayName', 'mail', 'userPrincipalName', 'title', 'telephoneNumber', 'memberOf', 'sAMAccountName', 'uid'];

/** "EMPRESA\joao", "joao@empresa.local", "JOAO" → como o usuário digitou, normalizado */
export function normalizarLogin(login: string) {
  const l = login.trim().toLowerCase();
  return l.includes('\\') ? l.split('\\').pop()! : l;
}

const primeiro = (v: unknown): string | null => {
  const x = Array.isArray(v) ? v[0] : v;
  return x === undefined || x === null || x === '' ? null : String(x);
};

@Injectable()
export class LdapService {
  private cliente(cfg: ConfigLdap) {
    return new Client({
      url: cfg.url,
      timeout: 8000,
      connectTimeout: 5000,
      // Atenção: o ldapts trata QUALQUER tlsOptions como conexão TLS, então só passa em ldaps://
      ...(/^ldaps:/i.test(cfg.url) && { tlsOptions: { rejectUnauthorized: !cfg.ignorarCertificado } }),
      strictDN: false,
    });
  }

  /**
   * Confere usuário e senha no AD.
   * Retorna os dados da pessoa, null se a senha/usuário não conferem,
   * ou lança ErroConexaoLdap se o servidor não respondeu.
   */
  async autenticar(cfg: ConfigLdap, login: string, senha: string, senhaServico?: string | null): Promise<UsuarioRede | null> {
    // Senha vazia faz "bind anônimo" e passaria como válida: nunca aceitar.
    if (!senha) return null;
    const pessoa = await this.buscar(cfg, login, senhaServico);
    if (!pessoa) return null;

    const c = this.cliente(cfg);
    try {
      await c.bind(pessoa.dn, senha);
      return pessoa;
    } catch (e) {
      if (e instanceof InvalidCredentialsError) return null; // inclui conta bloqueada/desativada
      throw new ErroConexaoLdap(this.mensagem(e));
    } finally {
      await c.unbind().catch(() => {});
    }
  }

  /** Procura a pessoa com a conta de serviço. */
  private async buscar(cfg: ConfigLdap, login: string, senhaServico?: string | null): Promise<UsuarioRede | null> {
    const valor = normalizarLogin(login);
    const c = this.cliente(cfg);
    try {
      await c.bind(cfg.bindDn, senhaServico ?? decifrar(cfg.senhaCifrada) ?? '');
      // EqualityFilter escapa caracteres especiais (proteção contra LDAP injection)
      const filtro = new OrFilter({
        filters: [
          new EqualityFilter({ attribute: cfg.atributoLogin, value: valor }),
          new EqualityFilter({ attribute: 'userPrincipalName', value: valor }),
          new EqualityFilter({ attribute: 'mail', value: valor }),
        ],
      });
      const { searchEntries } = await c.search(cfg.baseDn, {
        scope: 'sub',
        filter: filtro,
        attributes: ATRIBUTOS,
        sizeLimit: 2,
      });
      if (searchEntries.length !== 1) return null; // nenhum ou ambíguo
      const entrada = searchEntries[0];
      // Nomes de atributo em LDAP não diferenciam maiúsculas (displayName = displayname)
      const attr = (nome: string) => {
        const chave = Object.keys(entrada).find((k) => k.toLowerCase() === nome.toLowerCase());
        return chave ? entrada[chave] : undefined;
      };
      const usuario = primeiro(attr(cfg.atributoLogin)) ?? valor;
      const memberOf = attr('memberOf');
      return {
        usuario: usuario.toLowerCase(),
        dn: entrada.dn,
        nome: primeiro(attr('displayName')) ?? primeiro(attr('cn')) ?? usuario,
        email: primeiro(attr('mail'))?.toLowerCase() ?? null,
        cargo: primeiro(attr('title')),
        telefone: primeiro(attr('telephoneNumber')),
        grupos: (Array.isArray(memberOf) ? memberOf : memberOf ? [memberOf] : []).map(String),
      };
    } catch (e) {
      throw new ErroConexaoLdap(this.mensagem(e));
    } finally {
      await c.unbind().catch(() => {});
    }
  }

  /** Perfil pelos grupos (o mais alto vence). null = nenhum grupo configurado. */
  perfilPelosGrupos(cfg: ConfigLdap, grupos: string[]): Perfil | null {
    const ordem: Perfil[] = ['ADMIN', 'GESTOR_TI', 'TECNICO', 'GESTOR', 'COLABORADOR'];
    const configurados = ordem.filter((p) => cfg.grupos[p]?.trim());
    if (configurados.length === 0) return null;
    const dns = grupos.map((g) => g.toLowerCase());
    for (const p of configurados) {
      const alvo = cfg.grupos[p]!.trim().toLowerCase();
      const ehDn = alvo.includes('=');
      if (dns.some((g) => (ehDn ? g === alvo : g.startsWith(`cn=${alvo},`)))) return p;
    }
    return cfg.perfilPadrao;
  }

  /** Diagnóstico passo a passo para a tela de configuração. */
  async testar(cfg: ConfigLdap, senhaServico: string | null, login?: string, senha?: string) {
    const etapas: EtapaTeste[] = [];
    const c = this.cliente(cfg);
    try {
      await c.bind(cfg.bindDn, senhaServico ?? '');
      etapas.push({ etapa: 'Conexão e conta de serviço', ok: true, detalhe: `Conectado em ${cfg.url}` });
    } catch (e) {
      etapas.push({ etapa: 'Conexão e conta de serviço', ok: false, detalhe: this.mensagem(e) });
      return { ok: false, etapas };
    } finally {
      await c.unbind().catch(() => {});
    }

    if (!login) return { ok: true, etapas };
    try {
      const pessoa = await this.buscar(cfg, login, senhaServico);
      if (!pessoa) {
        etapas.push({ etapa: 'Busca do usuário', ok: false, detalhe: `"${login}" não encontrado em ${cfg.baseDn} (ou encontrado mais de uma vez)` });
        return { ok: false, etapas };
      }
      etapas.push({
        etapa: 'Busca do usuário',
        ok: true,
        detalhe: `${pessoa.nome} · ${pessoa.email ?? 'sem e-mail no AD'} · ${pessoa.grupos.length} grupo(s)`,
      });
      const perfil = this.perfilPelosGrupos(cfg, pessoa.grupos) ?? cfg.perfilPadrao;
      etapas.push({ etapa: 'Perfil que a pessoa receberia', ok: true, detalhe: perfil });
      if (senha) {
        const ok = !!(await this.autenticar(cfg, login, senha, senhaServico));
        etapas.push({ etapa: 'Senha do usuário', ok, detalhe: ok ? 'Senha confere' : 'Senha incorreta, conta bloqueada ou desativada' });
        if (!ok) return { ok: false, etapas };
      }
      return { ok: true, etapas };
    } catch (e) {
      etapas.push({ etapa: 'Busca do usuário', ok: false, detalhe: (e as Error).message });
      return { ok: false, etapas };
    }
  }

  /** Mensagens que fazem sentido para quem configura. */
  private mensagem(e: unknown): string {
    const err = e as { code?: string | number; message?: string };
    const m = err.message ?? String(e);
    if (e instanceof InvalidCredentialsError) return 'Usuário ou senha da conta de serviço incorretos';
    if (err.code === 'ECONNREFUSED') return 'Conexão recusada: confira o endereço e a porta';
    if (err.code === 'ENOTFOUND') return 'Servidor não encontrado: confira o endereço';
    if (/timeout/i.test(m)) return 'O servidor não respondeu a tempo';
    if (/certificate|self.signed|CERT/i.test(m)) return `Certificado não confiável (${m}). Em rede interna, marque "Aceitar certificado autoassinado".`;
    if (/No Such Object/i.test(m)) return 'O "DN base" não existe no servidor';
    return m;
  }
}
