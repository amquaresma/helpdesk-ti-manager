import {
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { and, asc, eq, sql } from 'drizzle-orm';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { ehEquipeTi } from '../common/tipos';
import { incluirEmCanaisAutomaticos } from '../chat/canais-padrao';
import { modoAmbientes } from '../db/contexto';
import { AmbienteContexto, Db, InjectDb } from '../db/db.module';
import { ambientes, clientes, contaEspacos, contas, usuarios } from '../db/schema';
import { ErroConexaoLdap, LdapService, normalizarLogin, UsuarioRede } from '../integracoes/ldap.service';
import { ParametrosService } from '../integracoes/parametros.service';

/** Colunas de usuário que podem sair da API (nunca o hash da senha). */
export const COLUNAS_USUARIO_PUBLICO = {
  id: true,
  nome: true,
  email: true,
  perfil: true,
  cargo: true,
  telefone: true,
  ativo: true,
  clienteId: true,
  setorId: true,
  salaId: true,
  status: true,
  statusMensagem: true,
  statusAtualizadoEm: true,
  origemAuth: true,
  usuarioRede: true,
  receberEmail: true,
  ultimoLogin: true,
  criadoEm: true,
} as const;

/** Limite simples de tentativas erradas por login (evita adivinhação e bloqueio da conta no AD). */
const MAX_TENTATIVAS = 8;
export const SENHA_MINIMA = 8;
const JANELA_MS = 15 * 60 * 1000;

@Injectable()
export class AuthService {
  private readonly tentativas = new Map<string, { qtd: number; desde: number }>();

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly ctx: AmbienteContexto,
    private readonly jwt: JwtService,
    private readonly auditoria: AuditoriaService,
    private readonly parametros: ParametrosService,
    private readonly ldap: LdapService,
  ) {}

  /**
   * Login "direto num espaço" (compatível com a versão anterior e com integrações):
   * confere a conta e já devolve a sessão do espaço informado (no modo único, o da instalação).
   */
  async login(identificador: string, senha: string, ip?: string, slug?: string) {
    const amb = await this.resolverAmbiente(slug);
    const conta = await this.autenticar(identificador, senha, amb.id);
    const vinculo = await this.db.query.contaEspacos.findFirst({
      where: and(eq(contaEspacos.contaId, conta.id), eq(contaEspacos.ambienteId, amb.id)),
    });
    // Conta certa, espaço errado: mesma resposta de senha errada (não revela quem participa de onde)
    if (!vinculo) throw new UnauthorizedException('Usuário ou senha incorretos');
    const sessao = await this.entrarNoEspaco(conta.id, amb.id, ip, true);
    return { ...sessao, tokenConta: await this.tokenConta(conta.id) };
  }

  /** Modo único: o ambiente da instalação. Modo multi: o do endereço informado. */
  async resolverAmbiente(slug?: string) {
    if (modoAmbientes() === 'unico') {
      const amb = await this.db.query.ambientes.findFirst({ orderBy: asc(ambientes.criadoEm) });
      if (!amb) throw new ConflictException('O sistema ainda não foi configurado');
      return amb;
    }
    const amb = slug
      ? await this.db.query.ambientes.findFirst({ where: and(eq(ambientes.slug, slug.toLowerCase()), eq(ambientes.ativo, true)) })
      : undefined;
    if (!amb) throw new NotFoundException(slug ? 'Espaço não encontrado. Confira o endereço.' : 'Informe o espaço');
    return amb;
  }

  /**
   * Confere quem é a pessoa e devolve a CONTA.
   * 1. E-mail de uma conta da plataforma → confere a senha dela.
   * 2. Senão, login de rede do espaço indicado (ou o da instalação, no modo único), se estiver ativo.
   *    O AD de um espaço só responde por uma conta de rede DAQUELE espaço.
   */
  async autenticar(identificador: string, senha: string, ambienteRedeId?: string | null) {
    const login = normalizarLogin(identificador);
    const chave = `conta:${login}`;
    this.verificarBloqueio(chave);
    const erro = new UnauthorizedException('E-mail ou senha incorretos');

    const conta = login.includes('@')
      ? await this.db.query.contas.findFirst({ where: and(sql`lower(${contas.email}) = ${login}`, eq(contas.origem, 'LOCAL')) })
      : undefined;
    if (conta) {
      if (!conta.senhaHash || !(await bcrypt.compare(senha, conta.senhaHash))) {
        this.falhou(chave);
        throw conta.senhaHash ? erro : new UnauthorizedException('Esta conta ainda não tem senha. Use "Esqueci minha senha".');
      }
      this.tentativas.delete(chave);
      return conta;
    }

    if (!ambienteRedeId && modoAmbientes() === 'unico') {
      ambienteRedeId = (await this.db.query.ambientes.findFirst({ orderBy: asc(ambientes.criadoEm), columns: { id: true } }))?.id;
    }
    if (!ambienteRedeId) {
      this.falhou(chave);
      throw erro;
    }
    const contaRede = await this.ctx.executar(ambienteRedeId, () => this.loginDeRede(login, senha, chave, erro));
    this.tentativas.delete(chave);
    return contaRede;
  }

  private async loginDeRede(login: string, senha: string, chave: string, erro: UnauthorizedException) {
    const cfg = await this.parametros.obter('ldap');
    if (!cfg.ativo) {
      this.falhou(chave);
      throw erro;
    }
    let rede: UsuarioRede | null;
    try {
      rede = await this.ldap.autenticar(cfg, login, senha);
    } catch (e) {
      if (e instanceof ErroConexaoLdap) {
        throw new ServiceUnavailableException(`Não foi possível falar com o servidor de rede: ${e.message}`);
      }
      throw e;
    }
    if (!rede) {
      this.falhou(chave);
      throw erro;
    }
    const usuarioId = await this.sincronizarUsuarioRede(rede);
    return this.contaDeRede(usuarioId);
  }

  /** A conta de rede do usuário (criada no primeiro login). Nunca uma conta da plataforma com outros espaços. */
  private async contaDeRede(usuarioId: string) {
    const u = await this.db.query.usuarios.findFirst({ where: eq(usuarios.id, usuarioId), with: { conta: true } });
    if (!u) throw new UnauthorizedException('Usuário não encontrado');
    if (u.conta) {
      if (u.conta.origem === 'LDAP') return u.conta;
      const outros = await this.db.query.contaEspacos.findMany({ where: eq(contaEspacos.contaId, u.conta.id), columns: { ambienteId: true } });
      if (outros.some((o) => o.ambienteId !== this.ctx.atual())) {
        throw new UnauthorizedException('Esta pessoa usa uma conta da plataforma em outros espaços. Entre com e-mail e senha.');
      }
      const [conv] = await this.db
        .update(contas)
        .set({ origem: 'LDAP', senhaHash: null, senhaProvisoria: false })
        .where(eq(contas.id, u.conta.id))
        .returning();
      return conv;
    }
    const [nova] = await this.db
      .insert(contas)
      .values({ email: u.email, nome: u.nome, origem: 'LDAP', criadaPorAmbienteId: this.ctx.atual() })
      .returning();
    await this.db.update(usuarios).set({ contaId: nova.id }).where(eq(usuarios.id, u.id));
    await this.db.insert(contaEspacos).values({ contaId: nova.id, ambienteId: this.ctx.atual(), usuarioId: u.id }).onConflictDoNothing();
    return nova;
  }

  /**
   * Sessão de um espaço para a conta. Confere se ela participa, se o usuário está ativo
   * e se a senha provisória (definida por um admin) já foi trocada.
   */
  async entrarNoEspaco(contaId: string, ambienteId: string, ip?: string, registrarSempre = false) {
    const conta = await this.db.query.contas.findFirst({ where: eq(contas.id, contaId) });
    const vinculo = await this.db.query.contaEspacos.findFirst({
      where: and(eq(contaEspacos.contaId, contaId), eq(contaEspacos.ambienteId, ambienteId)),
    });
    if (!conta || !vinculo) throw new ForbiddenException('Você não participa deste espaço');
    if (conta.senhaProvisoria && conta.criadaPorAmbienteId !== ambienteId) {
      throw new ForbiddenException('Crie a sua senha antes de entrar neste espaço');
    }
    const agora = new Date();
    const recente = vinculo.ultimoAcesso && agora.getTime() - vinculo.ultimoAcesso.getTime() < 30 * 60 * 1000;
    const sessao = await this.ctx.executar(ambienteId, async () => {
      const u = await this.db.query.usuarios.findFirst({ where: eq(usuarios.id, vinculo.usuarioId), columns: { id: true, ativo: true } });
      if (!u) throw new ForbiddenException('Você não participa deste espaço');
      if (!u.ativo) throw new ForbiddenException('Seu acesso a este espaço foi desativado. Fale com o administrador dele.');
      await this.db.update(usuarios).set({ ultimoLogin: agora }).where(eq(usuarios.id, u.id));
      // Abrir o espaço de novo em outra aba não precisa encher a auditoria
      if (registrarSempre || !recente) {
        await this.auditoria.registrar({ usuarioId: u.id, acao: 'LOGIN', entidade: 'Usuario', entidadeId: u.id, descricao: 'Entrou no sistema', ip });
      }
      return this.emitirSessao(u.id, conta);
    });
    await this.db.update(contaEspacos).set({ ultimoAcesso: agora }).where(eq(contaEspacos.usuarioId, vinculo.usuarioId));
    await this.db.update(contas).set({ ultimoAcesso: agora }).where(eq(contas.id, contaId));
    return sessao;
  }

  /** Sessão da conta (página inicial, minha conta, notificações de todos os espaços). */
  async tokenConta(contaId: string) {
    const c = await this.db.query.contas.findFirst({ where: eq(contas.id, contaId), columns: { versaoSessao: true } });
    return this.jwt.signAsync({ sub: contaId, tipo: 'conta', v: c?.versaoSessao ?? 1 });
  }

  /** Cria a conta no primeiro acesso ou atualiza nome, e-mail, cargo e perfil a partir do AD. */
  private async sincronizarUsuarioRede(rede: UsuarioRede): Promise<string> {
    const cfg = await this.parametros.obter('ldap');
    const perfilGrupos = this.ldap.perfilPelosGrupos(cfg, rede.grupos);

    let conta = await this.db.query.usuarios.findFirst({ where: eq(usuarios.usuarioRede, rede.usuario) });
    if (!conta && rede.email) {
      const porEmail = await this.db.query.usuarios.findFirst({ where: eq(usuarios.email, rede.email) });
      if (porEmail?.origemAuth === 'LOCAL') {
        // Não "toma" uma conta local só porque o e-mail bate: o admin precisa vincular.
        throw new UnauthorizedException(
          'Já existe uma conta com o seu e-mail criada no sistema. Peça à TI para vincular o seu usuário de rede a ela.',
        );
      }
      conta = porEmail;
    }

    if (conta) {
      if (!conta.ativo) throw new UnauthorizedException('Sua conta está desativada. Fale com a TI.');
      const perfil = perfilGrupos ?? conta.perfil;
      const vinculo =
        perfil !== conta.perfil
          ? ehEquipeTi(perfil)
            ? { clienteId: null }
            : { clienteId: conta.clienteId ?? (await this.clienteDaRede(cfg.clienteId)) }
          : {};
      await this.db
        .update(usuarios)
        .set({
          nome: rede.nome,
          ...(rede.email && { email: rede.email }),
          cargo: rede.cargo ?? conta.cargo,
          telefone: rede.telefone ?? conta.telefone,
          usuarioRede: rede.usuario,
          origemAuth: 'LDAP',
          perfil,
          ...vinculo,
        })
        .where(eq(usuarios.id, conta.id));
      if (perfil !== conta.perfil) {
        await this.auditoria.registrar({
          usuarioId: conta.id,
          acao: 'ATUALIZAR',
          entidade: 'Usuario',
          entidadeId: conta.id,
          descricao: `Perfil de "${rede.nome}" mudou de ${conta.perfil} para ${perfil} pelos grupos do AD`,
        });
      }
      return conta.id;
    }

    if (!cfg.criarUsuarios) {
      throw new UnauthorizedException('Seu usuário de rede ainda não foi liberado neste sistema. Fale com a TI.');
    }
    const perfil = perfilGrupos ?? cfg.perfilPadrao;
    const clienteId = ehEquipeTi(perfil) ? null : await this.clienteDaRede(cfg.clienteId);
    const [nova] = await this.db
      .insert(usuarios)
      .values({
        nome: rede.nome,
        email: rede.email ?? `${rede.usuario}@sem-email.local`,
        receberEmail: !!rede.email,
        usuarioRede: rede.usuario,
        origemAuth: 'LDAP',
        perfil,
        cargo: rede.cargo,
        telefone: rede.telefone,
        clienteId,
      })
      .returning({ id: usuarios.id });
    await incluirEmCanaisAutomaticos(this.db, nova.id);
    await this.auditoria.registrar({
      usuarioId: nova.id,
      acao: 'CRIAR',
      entidade: 'Usuario',
      entidadeId: nova.id,
      descricao: `Conta de "${rede.nome}" criada automaticamente no primeiro login de rede (${perfil})`,
    });
    return nova.id;
  }

  /**
   * Cliente das contas que vêm do AD.
   * (Resolvido aqui, e não no ClientesService, para não criar import circular com o setup.)
   */
  private async clienteDaRede(clienteIdConfigurado?: string | null): Promise<string> {
    const amb = await this.db.query.ambientes.findFirst({ where: eq(ambientes.id, this.ctx.atual()), columns: { modo: true } });
    const cliente =
      amb?.modo === 'MSP'
        ? clienteIdConfigurado
          ? await this.db.query.clientes.findFirst({ where: eq(clientes.id, clienteIdConfigurado) })
          : undefined
        : await this.db.query.clientes.findFirst({ where: eq(clientes.principal, true) });
    if (!cliente) {
      throw new UnauthorizedException('Login de rede sem cliente definido. O administrador precisa escolher o cliente em Configurações.');
    }
    return cliente.id;
  }

  private verificarBloqueio(login: string) {
    const t = this.tentativas.get(login);
    if (t && Date.now() - t.desde < JANELA_MS && t.qtd >= MAX_TENTATIVAS) {
      throw new HttpException('Muitas tentativas. Aguarde alguns minutos e tente de novo.', HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  private falhou(login: string) {
    const t = this.tentativas.get(login);
    if (!t || Date.now() - t.desde >= JANELA_MS) this.tentativas.set(login, { qtd: 1, desde: Date.now() });
    else t.qtd++;
    if (this.tentativas.size > 10_000) this.tentativas.clear(); // não deixa crescer sem limite
  }

  /** Sessão do espaço atual para o usuário (leva junto a conta e a versão da sessão dela). */
  async emitirSessao(usuarioId: string, conta?: { id: string; versaoSessao: number } | null) {
    const usuario = await this.perfil(usuarioId);
    const c =
      conta ??
      (await this.db.query.usuarios.findFirst({ where: eq(usuarios.id, usuarioId), columns: {}, with: { conta: { columns: { id: true, versaoSessao: true } } } }))
        ?.conta;
    const token = await this.jwt.signAsync({ sub: usuario.id, amb: this.ctx.atual(), ...(c && { cta: c.id, v: c.versaoSessao }) });
    return { token, usuario };
  }

  async perfil(usuarioId: string) {
    const usuario = await this.db.query.usuarios.findFirst({
      where: eq(usuarios.id, usuarioId),
      columns: COLUNAS_USUARIO_PUBLICO,
      with: {
        cliente: { columns: { id: true, nome: true } },
        setor: { columns: { id: true, nome: true } },
        sala: { columns: { id: true, nome: true } },
      },
    });
    if (!usuario) throw new NotFoundException('Usuário não encontrado');
    return usuario;
  }

  // ---------- Contas e vínculos (usados no cadastro, no convite e quando o admin adiciona alguém) ----------

  /** Conta da plataforma (e-mail e senha) com este e-mail, se existir. */
  contaPorEmail(email: string) {
    return this.db.query.contas.findFirst({
      where: and(sql`lower(${contas.email}) = ${email.trim().toLowerCase()}`, eq(contas.origem, 'LOCAL')),
    });
  }

  async criarContaLocal(d: { email: string; nome: string; senha?: string | null; provisoria?: boolean; criadaPorAmbienteId?: string; termos?: string | null }) {
    try {
      const [c] = await this.db
        .insert(contas)
        .values({
          email: d.email.trim().toLowerCase(),
          nome: d.nome.trim(),
          senhaHash: d.senha ? await AuthService.hashSenha(d.senha) : null,
          senhaProvisoria: !!d.provisoria,
          criadaPorAmbienteId: d.criadaPorAmbienteId,
          termosAceitos: d.termos ?? null,
        })
        .returning();
      return c;
    } catch (e) {
      if ((e as { code?: string }).code === '23505') throw new ConflictException('Já existe uma conta com esse e-mail');
      throw e;
    }
  }

  /** Liga o usuário (do espaço atual) à conta. */
  async vincular(contaId: string, usuarioId: string) {
    await this.db.update(usuarios).set({ contaId }).where(eq(usuarios.id, usuarioId));
    await this.db
      .insert(contaEspacos)
      .values({ contaId, ambienteId: this.ctx.atual(), usuarioId })
      .onConflictDoUpdate({ target: [contaEspacos.contaId, contaEspacos.ambienteId], set: { usuarioId } });
  }

  /** Em quantos espaços a conta participa (para saber se um admin pode mexer no nome/e-mail/senha dela). */
  async espacosDaConta(contaId: string) {
    return this.db.query.contaEspacos.findMany({ where: eq(contaEspacos.contaId, contaId), columns: { ambienteId: true, usuarioId: true } });
  }

  static hashSenha(senha: string) {
    return bcrypt.hash(senha, 10);
  }
}
