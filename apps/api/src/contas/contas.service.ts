import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import { and, count, desc, eq, gt, inArray, isNull, ne, sql } from 'drizzle-orm';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { AuthService } from '../auth/auth.service';
import { STATUS_ABERTOS } from '../chamados/chamados.service';
import { incluirEmCanaisAutomaticos } from '../chat/canais-padrao';
import { ContaAutenticada, ehEquipeTi, NOMES_PERFIL } from '../common/tipos';
import { modoAmbientes } from '../db/contexto';
import { AmbienteContexto, Db, ehViolacaoUnica, InjectDb } from '../db/db.module';
import {
  ambientes,
  chamados,
  clientes,
  contaEspacos,
  contas,
  convites,
  notificacoes,
  setores,
  tokensSenha,
  usuarios,
} from '../db/schema';
import { EmailService } from '../integracoes/email.service';
import { NotificacoesService } from '../notificacoes/notificacoes.module';
import { SetupService, VERSAO_TERMOS } from '../setup/setup.service';
import { AtualizarContaDto, CadastroDto, ConviteDto, SenhaContaDto } from './contas.dto';

const VALIDADE_LINK_MS = 60 * 60 * 1000; // link de redefinir senha: 1 hora
const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');
const SEM_CONVITE = 'Convite inválido ou desativado. Peça um link novo a quem convidou você.';

/** Dados da conta que podem sair da API. */
function contaPublica(c: typeof contas.$inferSelect) {
  return {
    id: c.id,
    nome: c.nome,
    email: c.email,
    origem: c.origem,
    senhaProvisoria: c.senhaProvisoria,
    temSenha: !!c.senhaHash,
    passoAPassoOculto: c.passoAPassoOculto,
    criadoEm: c.criadoEm,
  };
}

@Injectable()
export class ContasService {
  private readonly log = new Logger('Contas');
  private readonly limites = new Map<string, number[]>();

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly ctx: AmbienteContexto,
    private readonly auth: AuthService,
    private readonly setup: SetupService,
    private readonly auditoria: AuditoriaService,
    private readonly email: EmailService,
    private readonly notificacoes: NotificacoesService,
  ) {}

  // =====================================================================
  // Entrar, criar conta, senha
  // =====================================================================

  async login(login: string, senha: string, espaco?: string) {
    const ambRede = espaco
      ? await this.db.query.ambientes.findFirst({ where: and(eq(ambientes.slug, espaco.toLowerCase()), eq(ambientes.ativo, true)), columns: { id: true } })
      : undefined;
    const conta = await this.auth.autenticar(login, senha, ambRede?.id);
    return this.sessaoDaConta(conta.id);
  }

  private async sessaoDaConta(contaId: string) {
    return { tokenConta: await this.auth.tokenConta(contaId), ...(await this.obter(contaId)) };
  }

  async cadastro(dto: CadastroDto, ip?: string) {
    const convite = dto.convite ? await this.conviteValido(dto.convite) : null;
    if (!convite && !SetupService.cadastroAberto()) {
      throw new ForbiddenException('Esta instalação não aceita cadastro público. Peça um convite ao administrador do seu espaço.');
    }
    if (convite?.dominio) this.conferirDominio(dto.email, convite.dominio);
    if (modoAmbientes() === 'multi' && dto.aceiteTermos !== true) {
      throw new BadRequestException('É preciso aceitar os termos de uso e a política de privacidade');
    }
    this.limitar(`cadastro:${ip ?? '?'}`, 10, 60 * 60 * 1000, 'Muitas contas criadas a partir desta rede. Tente mais tarde.');
    if (await this.auth.contaPorEmail(dto.email)) {
      throw new ConflictException('Já existe uma conta com esse e-mail. Entre com ela ou use "Esqueci minha senha".');
    }
    const conta = await this.auth.criarContaLocal({ email: dto.email, nome: dto.nome, senha: dto.senha, termos: dto.aceiteTermos ? VERSAO_TERMOS : null });
    return this.sessaoDaConta(conta.id);
  }

  async obter(contaId: string) {
    const c = await this.db.query.contas.findFirst({ where: eq(contas.id, contaId) });
    if (!c) throw new NotFoundException('Conta não encontrada');
    return { conta: contaPublica(c), espacos: await this.espacos(contaId) };
  }

  /** Os espaços da conta, com o perfil da pessoa em cada um e o que está pendente lá. */
  async espacos(contaId: string) {
    const vinculos = await this.db
      .select({
        ambienteId: contaEspacos.ambienteId,
        usuarioId: contaEspacos.usuarioId,
        ultimoAcesso: contaEspacos.ultimoAcesso,
        slug: ambientes.slug,
        nome: ambientes.nome,
        modo: ambientes.modo,
        corPrimaria: ambientes.corPrimaria,
        logoUrl: ambientes.logoUrl,
        ativoAmbiente: ambientes.ativo,
      })
      .from(contaEspacos)
      .innerJoin(ambientes, eq(ambientes.id, contaEspacos.ambienteId))
      .where(eq(contaEspacos.contaId, contaId))
      .orderBy(desc(sql`coalesce(${contaEspacos.ultimoAcesso}, ${contaEspacos.criadoEm})`));

    return Promise.all(
      vinculos.map(async (v) => {
        const base = { slug: v.slug, nome: v.nome, modo: v.modo, corPrimaria: v.corPrimaria, logoUrl: v.logoUrl, ultimoAcesso: v.ultimoAcesso };
        if (!v.ativoAmbiente) return { ...base, perfil: null, ativo: false, naoLidas: 0, chamadosAbertos: 0 };
        return this.ctx.executar(v.ambienteId, async () => {
          const u = await this.db.query.usuarios.findFirst({
            where: eq(usuarios.id, v.usuarioId),
            columns: { id: true, perfil: true, ativo: true, cargo: true },
          });
          if (!u) return { ...base, perfil: null, ativo: false, naoLidas: 0, chamadosAbertos: 0 };
          const abertos = inArray(chamados.status, STATUS_ABERTOS);
          // Em sequência: uma transação usa uma conexão só
          const [{ naoLidas }] = await this.db
            .select({ naoLidas: count() })
            .from(notificacoes)
            .where(and(eq(notificacoes.usuarioId, u.id), eq(notificacoes.lida, false)));
          const [{ chamadosAbertos }] = await this.db
            .select({ chamadosAbertos: count() })
            .from(chamados)
            .where(ehEquipeTi(u.perfil) ? abertos : and(abertos, eq(chamados.solicitanteId, u.id)));
          return { ...base, perfil: u.perfil, ativo: u.ativo, cargo: u.cargo, naoLidas, chamadosAbertos };
        });
      }),
    );
  }

  /** Nome e e-mail são da conta: mudam em todos os espaços. */
  async atualizar(contaId: string, dto: AtualizarContaDto) {
    const c = await this.db.query.contas.findFirst({ where: eq(contas.id, contaId) });
    if (!c) throw new NotFoundException('Conta não encontrada');
    const nome = dto.nome?.trim();
    const email = dto.email?.trim().toLowerCase();
    const mudaEmail = email !== undefined && email !== c.email.toLowerCase();
    if ((nome !== undefined || mudaEmail) && c.origem === 'LDAP') {
      throw new BadRequestException('Seu nome e e-mail vêm do servidor de rede (AD). Peça à TI para alterar por lá.');
    }
    if (mudaEmail && !(c.senhaHash && dto.senhaAtual && (await bcrypt.compare(dto.senhaAtual, c.senhaHash)))) {
      throw new BadRequestException('Para trocar o e-mail, confirme a sua senha atual');
    }

    try {
      await this.db
        .update(contas)
        .set({ nome, ...(mudaEmail && { email }), passoAPassoOculto: dto.passoAPassoOculto })
        .where(eq(contas.id, contaId));
    } catch (e) {
      if (ehViolacaoUnica(e)) throw new ConflictException('Já existe uma conta com esse e-mail');
      throw e;
    }
    if (nome !== undefined || mudaEmail) {
      // A cópia em cada espaço acompanha a conta
      for (const v of await this.auth.espacosDaConta(contaId)) {
        await this.ctx.executar(v.ambienteId, async () => {
          try {
            await this.db.update(usuarios).set({ nome, ...(mudaEmail && { email }) }).where(eq(usuarios.id, v.usuarioId));
          } catch (e) {
            if (ehViolacaoUnica(e)) {
              const amb = await this.db.query.ambientes.findFirst({ where: eq(ambientes.id, v.ambienteId), columns: { nome: true } });
              throw new ConflictException(`Já existe outra pessoa com esse e-mail no espaço "${amb?.nome}"`);
            }
            throw e;
          }
        });
      }
    }
    return this.obter(contaId);
  }

  async trocarSenha(conta: ContaAutenticada, dto: SenhaContaDto) {
    const c = await this.db.query.contas.findFirst({ where: eq(contas.id, conta.id) });
    if (!c) throw new NotFoundException('Conta não encontrada');
    if (c.origem === 'LDAP') throw new BadRequestException('Você entra com a senha da rede. Troque-a pelo Windows ou com a TI.');
    if (!c.senhaProvisoria && !(c.senhaHash && dto.senhaAtual && (await bcrypt.compare(dto.senhaAtual, c.senhaHash)))) {
      throw new BadRequestException('Senha atual incorreta');
    }
    if (c.senhaHash && (await bcrypt.compare(dto.novaSenha, c.senhaHash))) {
      throw new BadRequestException('A nova senha precisa ser diferente da atual');
    }
    await this.definirSenha(c.id, dto.novaSenha);
    // A sessão antiga deixa de valer: devolve as novas (da conta e, se veio de um espaço, dele também)
    const espaco = conta.ambienteId ? await this.sessaoNoEspacoPorId(c.id, conta.ambienteId) : null;
    return { ...(await this.sessaoDaConta(c.id)), ...(espaco && { tokenEspaco: espaco.token }) };
  }

  private async sessaoNoEspacoPorId(contaId: string, ambienteId: string) {
    try {
      return await this.auth.entrarNoEspaco(contaId, ambienteId);
    } catch {
      return null;
    }
  }

  private async definirSenha(contaId: string, senha: string) {
    await this.db
      .update(contas)
      .set({ senhaHash: await AuthService.hashSenha(senha), senhaProvisoria: false, versaoSessao: sql`${contas.versaoSessao} + 1` })
      .where(eq(contas.id, contaId));
    await this.db.update(tokensSenha).set({ usadoEm: new Date() }).where(and(eq(tokensSenha.contaId, contaId), isNull(tokensSenha.usadoEm)));
  }

  /**
   * "Esqueci minha senha": manda um link de uso único (1 hora) para o e-mail.
   * A resposta é sempre a mesma: não revela se o e-mail tem conta.
   */
  async esqueci(emailBruto: string, ip?: string, origem?: string) {
    const email = emailBruto.trim().toLowerCase();
    this.limitar(`esqueci-ip:${ip ?? '?'}`, 10, 60 * 60 * 1000, 'Muitos pedidos. Tente de novo mais tarde.');
    const resposta = { ok: true };
    const c = await this.auth.contaPorEmail(email);
    if (!c) return resposta;
    // Um e-mail por conta a cada 2 minutos (evita encher a caixa de alguém).
    // Em desenvolvimento sem SMTP nada vai para caixa nenhuma, então não precisa esperar.
    const devSemSmtp = process.env.NODE_ENV !== 'production' && !EmailService.smtpDaPlataforma();
    const recente = await this.db.query.tokensSenha.findFirst({
      where: and(eq(tokensSenha.contaId, c.id), gt(tokensSenha.criadoEm, new Date(Date.now() - 2 * 60 * 1000))),
    });
    if (recente && !devSemSmtp) return resposta;

    const token = randomBytes(32).toString('base64url');
    await this.db.insert(tokensSenha).values({ contaId: c.id, hash: hashToken(token), expiraEm: new Date(Date.now() + VALIDADE_LINK_MS) });
    const base = this.urlDaPlataforma(origem);
    if (!base) {
      this.log.warn('Sem URL_PLATAFORMA: não dá para montar o link de redefinir senha');
      return resposta;
    }
    const espacos = (await this.auth.espacosDaConta(c.id)).map((e) => e.ambienteId);
    const enviado = await this.email.enviarDaPlataforma(
      c.email,
      {
        titulo: 'Redefinir a sua senha',
        texto: `Olá, ${c.nome.split(' ')[0]}. Recebemos um pedido para redefinir a senha da sua conta.\nO link vale por 1 hora e só pode ser usado uma vez. Se não foi você, ignore este e-mail: a senha atual continua valendo.`,
        link: `${base}/redefinir-senha?token=${token}`,
        botao: 'Criar nova senha',
      },
      espacos,
    );
    if (enviado) return resposta;
    this.log.warn(`Nenhum e-mail configurado para enviar a redefinição de senha de ${c.email}`);
    // Desenvolvimento (Codespace) sem SMTP: o link volta para a tela, para dar para testar.
    // Em produção NUNCA: devolver o link entregaria a conta para quem digitou o e-mail.
    if (process.env.NODE_ENV !== 'production') {
      const link = `${base}/redefinir-senha?token=${token}`;
      this.log.log(`[desenvolvimento] link de redefinição para ${c.email}: ${link}`);
      return { ...resposta, linkDesenvolvimento: link };
    }
    return resposta;
  }

  /** Para os links dos e-mails da plataforma. Em produção, só de configuração (nunca do cabeçalho da requisição). */
  private urlDaPlataforma(origem?: string) {
    const conf = process.env.URL_PLATAFORMA ?? process.env.RENDER_EXTERNAL_URL;
    if (conf) return conf.replace(/\/$/, '');
    if (process.env.NODE_ENV !== 'production' && origem && /^https?:\/\/[^/]+$/.test(origem)) return origem;
    return null;
  }

  async redefinir(token: string, novaSenha: string) {
    const t = await this.db.query.tokensSenha.findFirst({ where: eq(tokensSenha.hash, hashToken(token)) });
    if (!t || t.usadoEm || t.expiraEm < new Date()) {
      throw new GoneException('Este link expirou ou já foi usado. Peça um novo em "Esqueci minha senha".');
    }
    await this.definirSenha(t.contaId, novaSenha);
    return this.sessaoDaConta(t.contaId);
  }

  // =====================================================================
  // Espaços
  // =====================================================================

  private async ambientePorSlug(slug: string) {
    const amb = await this.db.query.ambientes.findFirst({ where: eq(ambientes.slug, slug.toLowerCase()) });
    if (!amb || !amb.ativo) throw new NotFoundException('Espaço não encontrado');
    return amb;
  }

  async entrar(contaId: string, slug: string, ip?: string) {
    const amb = await this.ambientePorSlug(slug);
    const sessao = await this.auth.entrarNoEspaco(contaId, amb.id, ip);
    return { ...sessao, espaco: { slug: amb.slug, nome: amb.nome } };
  }

  /** A própria pessoa sai de um espaço (o histórico dela lá continua). */
  async sair(contaId: string, slug: string) {
    const amb = await this.ambientePorSlug(slug);
    const v = await this.db.query.contaEspacos.findFirst({ where: and(eq(contaEspacos.contaId, contaId), eq(contaEspacos.ambienteId, amb.id)) });
    if (!v) throw new NotFoundException('Você não participa deste espaço');
    await this.ctx.executar(amb.id, async () => {
      const u = await this.db.query.usuarios.findFirst({ where: eq(usuarios.id, v.usuarioId) });
      if (u?.perfil === 'ADMIN' && u.ativo) {
        const [{ outros }] = await this.db
          .select({ outros: count() })
          .from(usuarios)
          .where(and(eq(usuarios.perfil, 'ADMIN'), eq(usuarios.ativo, true), ne(usuarios.id, u.id)));
        if (!outros) throw new ConflictException('Você é o único administrador deste espaço. Torne outra pessoa administradora antes de sair.');
      }
      if (u) {
        await this.db.update(usuarios).set({ ativo: false, status: 'OFFLINE' }).where(eq(usuarios.id, u.id));
        await this.auditoria.registrar({ usuarioId: u.id, acao: 'DESATIVAR', entidade: 'Usuario', entidadeId: u.id, descricao: `${u.nome} saiu do espaço` });
      }
    });
    await this.db.delete(contaEspacos).where(and(eq(contaEspacos.contaId, contaId), eq(contaEspacos.ambienteId, amb.id)));
    return { ok: true };
  }

  // =====================================================================
  // Convites
  // =====================================================================

  private async conviteValido(codigo: string) {
    const c = await this.db.query.convites.findFirst({ where: eq(convites.codigo, codigo), with: { ambiente: true } });
    if (!c || !c.ativo || !c.ambiente.ativo || (c.expiraEm && c.expiraEm < new Date())) throw new NotFoundException(SEM_CONVITE);
    return c;
  }

  private conferirDominio(email: string, dominio: string) {
    if (!email.trim().toLowerCase().endsWith(`@${dominio}`)) {
      throw new ForbiddenException(`Este convite é só para e-mails @${dominio}`);
    }
  }

  /** Página pública do convite: de qual espaço é e como a pessoa vai entrar. */
  async verConvite(codigo: string) {
    const c = await this.conviteValido(codigo);
    return {
      espaco: { slug: c.ambiente.slug, nome: c.ambiente.nome, corPrimaria: c.ambiente.corPrimaria, logoUrl: c.ambiente.logoUrl },
      perfil: c.perfil,
      perfilNome: NOMES_PERFIL[c.perfil],
      dominio: c.dominio,
      expiraEm: c.expiraEm,
    };
  }

  async aceitarConvite(contaId: string, codigo: string, ip?: string) {
    const conv = await this.conviteValido(codigo);
    const conta = await this.db.query.contas.findFirst({ where: eq(contas.id, contaId) });
    if (!conta) throw new NotFoundException('Conta não encontrada');
    if (conta.origem !== 'LOCAL') throw new ForbiddenException('Contas de rede não entram em outros espaços. Use uma conta com e-mail e senha.');
    if (conta.senhaProvisoria) throw new ForbiddenException('Crie a sua senha antes de entrar em outro espaço');
    if (conv.dominio) this.conferirDominio(conta.email, conv.dominio);

    const jaParticipa = await this.db.query.contaEspacos.findFirst({
      where: and(eq(contaEspacos.contaId, contaId), eq(contaEspacos.ambienteId, conv.ambienteId)),
    });
    if (!jaParticipa) {
      await this.ctx.executar(conv.ambienteId, async () => {
        const existente = await this.db.query.usuarios.findFirst({
          where: sql`${usuarios.contaId} = ${contaId} or lower(${usuarios.email}) = ${conta.email.toLowerCase()}`,
        });
        if (existente) {
          if (existente.contaId && existente.contaId !== contaId) throw new ConflictException('Já existe outra pessoa com o seu e-mail neste espaço. Fale com o administrador.');
          if (!existente.ativo) throw new ForbiddenException('Seu acesso a este espaço foi desativado. Peça ao administrador para reativar.');
          await this.auth.vincular(contaId, existente.id);
          return;
        }
        const clienteId = ehEquipeTi(conv.perfil)
          ? null
          : (conv.clienteId ?? (await this.db.query.clientes.findFirst({ where: eq(clientes.principal, true), columns: { id: true } }))?.id ?? null);
        if (!ehEquipeTi(conv.perfil) && !clienteId) throw new ConflictException('Convite sem cliente definido. Peça um link novo ao administrador.');
        const [novo] = await this.db
          .insert(usuarios)
          .values({ nome: conta.nome, email: conta.email, contaId, perfil: conv.perfil, clienteId })
          .returning({ id: usuarios.id });
        await this.auth.vincular(contaId, novo.id);
        await incluirEmCanaisAutomaticos(this.db, novo.id);
        await this.db.update(convites).set({ usos: sql`${convites.usos} + 1` }).where(eq(convites.id, conv.id));
        await this.auditoria.registrar({
          usuarioId: novo.id,
          acao: 'CRIAR',
          entidade: 'Usuario',
          entidadeId: novo.id,
          descricao: `${conta.nome} entrou pelo link de convite como ${NOMES_PERFIL[conv.perfil].toLowerCase()}`,
          ip,
        });
        const gestao = await this.db
          .select({ id: usuarios.id })
          .from(usuarios)
          .where(and(inArray(usuarios.perfil, ['ADMIN', 'GESTOR_TI']), eq(usuarios.ativo, true)));
        await this.notificacoes.notificar(
          gestao.map((g) => g.id),
          { titulo: `${conta.nome} entrou no espaço`, texto: `Pelo link de convite, como ${NOMES_PERFIL[conv.perfil].toLowerCase()}.`, link: `/usuarios` },
          novo.id,
        );
      });
    }
    return this.entrar(contaId, conv.ambiente.slug, ip);
  }

  // ---------- Gestão de convites (de dentro do espaço) ----------

  listarConvites() {
    return this.db.query.convites.findMany({
      where: and(eq(convites.ambienteId, this.ctx.atual()), eq(convites.ativo, true)),
      orderBy: desc(convites.criadoEm),
    });
  }

  async criarConvite(dto: ConviteDto, autorId: string) {
    const amb = await this.db.query.ambientes.findFirst({ where: eq(ambientes.id, this.ctx.atual()) });
    if (!amb) throw new NotFoundException('Espaço não encontrado');
    let clienteId: string | null = null;
    if (!ehEquipeTi(dto.perfil) && amb.modo === 'MSP') {
      if (!dto.clienteId) throw new BadRequestException('No modo MSP, escolha de qual cliente é quem entra pelo convite');
      const cli = await this.db.query.clientes.findFirst({ where: eq(clientes.id, dto.clienteId), columns: { id: true } });
      if (!cli) throw new BadRequestException('Cliente não encontrado');
      clienteId = cli.id;
    }
    const dominio = dto.dominio ? dto.dominio.trim().toLowerCase().replace(/^@/, '') : null;
    const [c] = await this.db
      .insert(convites)
      .values({
        ambienteId: amb.id,
        codigo: randomBytes(9).toString('base64url'),
        perfil: dto.perfil,
        clienteId,
        dominio,
        expiraEm: dto.dias ? new Date(Date.now() + dto.dias * 86_400_000) : null,
        criadoPorId: autorId,
      })
      .returning();
    await this.auditoria.registrar({
      usuarioId: autorId,
      acao: 'CRIAR',
      entidade: 'Convite',
      entidadeId: c.id,
      descricao: `Criou um link de convite (${NOMES_PERFIL[dto.perfil].toLowerCase()}${dominio ? `, só @${dominio}` : ''})`,
    });
    return c;
  }

  async desativarConvite(id: string, autorId: string) {
    const [c] = await this.db
      .update(convites)
      .set({ ativo: false })
      .where(and(eq(convites.id, id), eq(convites.ambienteId, this.ctx.atual())))
      .returning();
    if (!c) throw new NotFoundException('Convite não encontrado');
    await this.auditoria.registrar({ usuarioId: autorId, acao: 'DESATIVAR', entidade: 'Convite', entidadeId: id, descricao: 'Desativou um link de convite' });
    return { ok: true };
  }

  // =====================================================================
  // Notificações de todos os espaços
  // =====================================================================

  private async vinculosAtivos(contaId: string) {
    return this.db
      .select({ ambienteId: contaEspacos.ambienteId, usuarioId: contaEspacos.usuarioId, slug: ambientes.slug, nome: ambientes.nome, cor: ambientes.corPrimaria })
      .from(contaEspacos)
      .innerJoin(ambientes, and(eq(ambientes.id, contaEspacos.ambienteId), eq(ambientes.ativo, true)))
      .where(eq(contaEspacos.contaId, contaId));
  }

  async notificacoesGlobais(contaId: string) {
    const vinculos = await this.vinculosAtivos(contaId);
    const porEspaco = await Promise.all(
      vinculos.map((v) =>
        this.ctx.executar(v.ambienteId, async () => {
          const r = await this.notificacoes.listar(v.usuarioId);
          return { naoLidas: r.naoLidas, itens: r.itens.map((n) => ({ ...n, espaco: { slug: v.slug, nome: v.nome, corPrimaria: v.cor } })) };
        }),
      ),
    );
    const itens = porEspaco
      .flatMap((p) => p.itens)
      .sort((a, b) => b.criadoEm.getTime() - a.criadoEm.getTime())
      .slice(0, 50);
    return { itens, naoLidas: porEspaco.reduce((s, p) => s + p.naoLidas, 0) };
  }

  async lerNotificacoes(contaId: string, itens?: { espaco: string; id: string }[]) {
    const vinculos = await this.vinculosAtivos(contaId);
    for (const v of vinculos) {
      const ids = itens?.filter((i) => i.espaco.toLowerCase() === v.slug).map((i) => i.id);
      if (ids && ids.length === 0) continue;
      await this.ctx.executar(v.ambienteId, () => this.notificacoes.marcarLida(v.usuarioId, ids));
    }
    return { ok: true };
  }

  // =====================================================================
  // Passo a passo da página inicial
  // =====================================================================

  async primeirosPassos(contaId: string) {
    const { conta, espacos } = await this.obter(contaId);
    const ativos = espacos.filter((e) => e.ativo);
    const gerido = ativos.find((e) => e.perfil && ['ADMIN', 'GESTOR_TI'].includes(e.perfil));
    const passos: { id: string; titulo: string; texto: string; feito: boolean; acao?: { rotulo: string; href: string } }[] = [
      { id: 'conta', titulo: 'Criar a sua conta', texto: 'Uma conta só, com o seu e-mail, vale para todos os espaços.', feito: true },
      {
        id: 'espaco',
        titulo: 'Criar ou entrar em um espaço',
        texto: 'Cada espaço é um helpdesk separado: crie o da sua equipe ou entre no de outra com um link de convite.',
        feito: ativos.length > 0,
        acao: { rotulo: 'Criar espaço', href: '/criar-espaco' },
      },
    ];
    if (gerido) {
      const amb = await this.db.query.ambientes.findFirst({ where: eq(ambientes.slug, gerido.slug), columns: { id: true } });
      const [pessoas, convitesAtivos, setoresCriados, chamadosAbertos] = await this.ctx.executar(amb!.id, async () => [
        (await this.db.select({ n: count() }).from(usuarios))[0].n,
        (await this.db.select({ n: count() }).from(convites).where(and(eq(convites.ambienteId, amb!.id), eq(convites.ativo, true))))[0].n,
        (await this.db.select({ n: count() }).from(setores))[0].n,
        (await this.db.select({ n: count() }).from(chamados))[0].n,
      ]);
      const base = `/e/${gerido.slug}`;
      passos.push(
        {
          id: 'organizacao',
          titulo: 'Organizar o espaço',
          texto: `Cadastre as unidades, setores e salas de "${gerido.nome}". Eles aparecem ao abrir chamados e no patrimônio.`,
          feito: setoresCriados > 0,
          acao: { rotulo: 'Abrir Organização', href: `${base}/organizacao` },
        },
        {
          id: 'equipe',
          titulo: 'Chamar a equipe',
          texto: 'Adicione as pessoas pelo e-mail ou gere um link de convite para mandar no grupo.',
          feito: pessoas > 1 || convitesAtivos > 0,
          acao: { rotulo: 'Abrir Usuários', href: `${base}/usuarios` },
        },
        {
          id: 'chamado',
          titulo: 'Abrir o primeiro chamado',
          texto: 'Teste o fluxo completo: abrir, atender, responder e resolver.',
          feito: chamadosAbertos > 0,
          acao: { rotulo: 'Abrir chamado', href: `${base}/chamados/novo` },
        },
      );
    } else if (ativos[0]) {
      passos.push({
        id: 'chamado',
        titulo: 'Abrir um chamado',
        texto: `Precisa de ajuda da TI de "${ativos[0].nome}"? Abra um chamado e acompanhe por aqui.`,
        feito: ativos.some((e) => e.chamadosAbertos > 0),
        acao: { rotulo: 'Abrir chamado', href: `/e/${ativos[0].slug}/chamados/novo` },
      });
    }
    return { oculto: conta.passoAPassoOculto, passos, concluidos: passos.filter((p) => p.feito).length };
  }

  // ---------- Limite simples por chave ----------

  private limitar(chave: string, max: number, janelaMs: number, mensagem: string) {
    const agora = Date.now();
    const recentes = (this.limites.get(chave) ?? []).filter((t) => agora - t < janelaMs);
    if (recentes.length >= max) throw new HttpException(mensagem, HttpStatus.TOO_MANY_REQUESTS);
    recentes.push(agora);
    this.limites.set(chave, recentes);
    if (this.limites.size > 20_000) this.limites.clear();
  }
}

