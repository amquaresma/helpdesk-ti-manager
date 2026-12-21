import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { and, asc, eq, or } from 'drizzle-orm';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { ehEquipeTi } from '../common/tipos';
import { incluirEmCanaisAutomaticos } from '../chat/canais-padrao';
import { modoAmbientes } from '../db/contexto';
import { AmbienteContexto, Db, InjectDb } from '../db/db.module';
import { ambientes, clientes, usuarios } from '../db/schema';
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
   * Login por e-mail ou usuário de rede.
   * 1. Conta local (com senha no sistema) → confere aqui. O admin do setup sempre entra assim.
   * 2. Senão, se o login de rede estiver ativo → confere no AD e cria/atualiza a conta.
   */
  async login(identificador: string, senha: string, ip?: string, slug?: string) {
    const amb = await this.resolverAmbiente(slug);
    // O resto acontece DENTRO do ambiente: só enxerga as contas dele
    return this.ctx.executar(amb.id, () => this.loginNoAmbiente(amb.id, identificador, senha, ip));
  }

  /** Modo único: o ambiente da instalação. Modo multi: o do endereço informado. */
  private async resolverAmbiente(slug?: string) {
    if (modoAmbientes() === 'unico') {
      const amb = await this.db.query.ambientes.findFirst({ orderBy: asc(ambientes.criadoEm) });
      if (!amb) throw new ConflictException('O sistema ainda não foi configurado');
      return amb;
    }
    const amb = slug
      ? await this.db.query.ambientes.findFirst({ where: and(eq(ambientes.slug, slug.toLowerCase()), eq(ambientes.ativo, true)) })
      : undefined;
    if (!amb) throw new NotFoundException(slug ? 'Ambiente não encontrado. Confira o endereço.' : 'Informe o ambiente');
    return amb;
  }

  private async loginNoAmbiente(ambienteId: string, identificador: string, senha: string, ip?: string) {
    // Bloqueio por tentativas vale por ambiente: "joao" de uma empresa não trava o de outra
    const login = normalizarLogin(identificador);
    const chave = `${ambienteId}:${login}`;
    this.verificarBloqueio(chave);
    const erro = new UnauthorizedException('Usuário ou senha incorretos');

    const local = await this.db.query.usuarios.findFirst({
      where: or(eq(usuarios.email, login), eq(usuarios.usuarioRede, login)),
    });

    if (local && local.origemAuth === 'LOCAL') {
      if (!local.ativo || !local.senhaHash || !(await bcrypt.compare(senha, local.senhaHash))) {
        this.falhou(chave);
        throw erro;
      }
      this.tentativas.delete(chave);
      return this.concluir(local.id, ip, 'Entrou no sistema');
    }

    const cfg = await this.parametros.obter('ldap');
    if (!cfg.ativo) {
      this.falhou(chave);
      if (local?.origemAuth === 'LDAP') {
        throw new UnauthorizedException('O login de rede está desativado. Fale com a TI.');
      }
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
    this.tentativas.delete(chave);
    const id = await this.sincronizarUsuarioRede(rede);
    return this.concluir(id, ip, 'Entrou no sistema (login de rede)');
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

  private async concluir(usuarioId: string, ip: string | undefined, descricao: string) {
    await this.db.update(usuarios).set({ ultimoLogin: new Date() }).where(eq(usuarios.id, usuarioId));
    await this.auditoria.registrar({ usuarioId, acao: 'LOGIN', entidade: 'Usuario', entidadeId: usuarioId, descricao, ip });
    return this.emitirSessao(usuarioId);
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

  async emitirSessao(usuarioId: string) {
    const usuario = await this.perfil(usuarioId);
    const token = await this.jwt.signAsync({ sub: usuario.id, amb: this.ctx.atual() });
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

  static hashSenha(senha: string) {
    return bcrypt.hash(senha, 10);
  }
}
