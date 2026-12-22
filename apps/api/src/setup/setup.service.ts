import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, eq, sql } from 'drizzle-orm';
import * as bcrypt from 'bcryptjs';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { AuthService } from '../auth/auth.service';
import { ParametrosService } from '../integracoes/parametros.service';
import { modoAmbientes } from '../db/contexto';
import { AmbienteContexto, Db, ehViolacaoUnica, InjectDb } from '../db/db.module';
import { ambientes, categorias, clientes, contas, ModoOperacao, slaCriticidade, usuarios } from '../db/schema';
import { criarCanaisPadrao, incluirEmCanaisAutomaticos } from '../chat/canais-padrao';
import { CATEGORIAS_PADRAO, SLA_PADRAO } from '../db/dados-padrao';
import { AtualizarConfiguracaoDto, ConcluirSetupDto, CriarEspacoDto } from './setup.dto';

/** Endereços que não podem virar nome de ambiente (rotas do próprio sistema). */
const RESERVADOS = new Set([
  'api', 'admin', 'app', 'www', 'entrar', 'criar-ambiente', 'setup', 'login', 'p', 'static', 'assets',
  'suporte', 'ajuda', 'helpdesk', 'ambiente', 'ambientes', 'conta', 'novo', 'e', 'espaco', 'espacos',
  'criar-conta', 'criar-espaco', 'esqueci-senha', 'redefinir-senha', 'convite', 'termos-de-uso', 'privacidade',
]);

const PADRAO_SLUG = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;

/** "Prefeitura de São Paulo" → "prefeitura-de-sao-paulo" */
export function gerarSlug(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
}

/** Limite de ambientes criados por IP (modo multi, cadastro público). */
const MAX_CADASTROS_POR_IP = 5;
const JANELA_CADASTRO_MS = 60 * 60 * 1000;

/** Muda quando o texto dos termos/privacidade mudar (fica gravado no aceite). */
export const VERSAO_TERMOS = '2026-12-21';

@Injectable()
export class SetupService {
  private readonly cadastrosPorIp = new Map<string, number[]>();

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly ctx: AmbienteContexto,
    private readonly auth: AuthService,
    private readonly auditoria: AuditoriaService,
    private readonly parametros: ParametrosService,
  ) {}

  static cadastroAberto() {
    return modoAmbientes() === 'multi' && process.env.CADASTRO_ABERTO !== 'false';
  }

  /** Ambiente pelo endereço; no modo único, o único que existe. */
  async buscarPublico(slug?: string) {
    if (modoAmbientes() === 'unico') {
      return this.db.query.ambientes.findFirst({ orderBy: asc(ambientes.criadoEm) });
    }
    if (!slug) return undefined;
    return this.db.query.ambientes.findFirst({ where: and(eq(ambientes.slug, slug.toLowerCase()), eq(ambientes.ativo, true)) });
  }

  /** Usado pelo front antes do login: tela de instalação, de cadastro ou de login. */
  async saude() {
    const inicio = Date.now();
    await this.db.execute(sql`select 1`);
    return { ok: true, bancoMs: Date.now() - inicio };
  }

  async status(slug?: string) {
    const base = {
      modoInstalacao: modoAmbientes(),
      cadastroAberto: SetupService.cadastroAberto(),
      contato: process.env.CONTATO_RESPONSAVEL?.trim() || null,
    };
    const amb = await this.buscarPublico(slug);
    if (!amb) {
      return {
        ...base,
        // No modo multi a instalação está sempre pronta; o que falta é escolher o ambiente
        setupConcluido: modoAmbientes() === 'multi',
        ...(slug && modoAmbientes() === 'multi' && { ambienteNaoEncontrado: true }),
      };
    }
    // Login de rede é configuração do ambiente: lida dentro dele
    const loginRede = await this.ctx.executar(amb.id, async () => (await this.parametros.obter('ldap')).ativo);
    return { ...base, setupConcluido: true, ...this.formatar(amb), loginRede };
  }

  /** Mesmo formato do status, para o usuário já logado. */
  async atual() {
    const amb = await this.db.query.ambientes.findFirst({ where: eq(ambientes.id, this.ctx.atual()) });
    if (!amb) throw new NotFoundException('Ambiente não encontrado');
    return {
      modoInstalacao: modoAmbientes(),
      cadastroAberto: SetupService.cadastroAberto(),
      contato: process.env.CONTATO_RESPONSAVEL?.trim() || null,
      setupConcluido: true,
      ...this.formatar(amb),
      loginRede: (await this.parametros.obter('ldap')).ativo,
    };
  }

  private formatar(a: typeof ambientes.$inferSelect) {
    return { slug: a.slug, nomeOrganizacao: a.nome, modo: a.modo, corPrimaria: a.corPrimaria, logoUrl: a.logoUrl };
  }

  async disponivel(slugBruto: string) {
    const slug = slugBruto.toLowerCase();
    const problema = this.problemaSlug(slug);
    if (problema) return { slug, disponivel: false, motivo: problema };
    const existe = await this.db.query.ambientes.findFirst({ where: eq(ambientes.slug, slug), columns: { id: true } });
    return existe ? { slug, disponivel: false, motivo: 'Já existe um ambiente com esse endereço' } : { slug, disponivel: true };
  }

  private problemaSlug(slug: string): string | null {
    if (!PADRAO_SLUG.test(slug)) return 'Use de 3 a 40 letras minúsculas, números ou hífen (sem começar/terminar com hífen)';
    if (RESERVADOS.has(slug)) return 'Esse endereço é reservado pelo sistema';
    return null;
  }

  /**
   * Cria um espaço com o seu administrador, pelo formulário antigo (nome, e-mail e senha juntos).
   * Modo único: só a primeira vez (é a "instalação"). Modo multi: cadastro público.
   * Se o e-mail já tem conta, a senha precisa ser a dela; senão a conta é criada junto.
   */
  async criar(dto: ConcluirSetupDto, ip?: string) {
    this.validarCriacao(dto, ip);
    const existente = await this.auth.contaPorEmail(dto.admin.email);
    if (existente && !(existente.senhaHash && (await bcrypt.compare(dto.admin.senha, existente.senhaHash)))) {
      throw new ConflictException('Já existe uma conta com esse e-mail. Entre na sua conta para criar o espaço por lá.');
    }
    const termos = dto.aceiteTermos ? VERSAO_TERMOS : null;
    const conta =
      existente ?? (await this.auth.criarContaLocal({ email: dto.admin.email, nome: dto.admin.nome, senha: dto.admin.senha, termos }));
    const r = await this.criarEspaco(conta, dto, ip);
    return { ...r, tokenConta: await this.auth.tokenConta(conta.id) };
  }

  /** "Criar espaço" de quem já tem conta (página inicial). */
  async criarParaConta(contaId: string, dto: CriarEspacoDto, ip?: string) {
    const conta = await this.db.query.contas.findFirst({ where: eq(contas.id, contaId) });
    if (!conta) throw new NotFoundException('Conta não encontrada');
    if (conta.origem !== 'LOCAL') throw new ForbiddenException('Contas de rede não criam espaços. Use uma conta com e-mail e senha.');
    if (conta.senhaProvisoria) throw new ForbiddenException('Crie a sua senha antes de criar um espaço');
    this.validarCriacao(dto, ip);
    if (dto.aceiteTermos && conta.termosAceitos !== VERSAO_TERMOS) {
      await this.db.update(contas).set({ termosAceitos: VERSAO_TERMOS }).where(eq(contas.id, conta.id));
    }
    return this.criarEspaco(conta, dto, ip);
  }

  private validarCriacao(dto: Pick<ConcluirSetupDto, 'slug' | 'nomeOrganizacao' | 'aceiteTermos'>, ip?: string) {
    if (modoAmbientes() === 'unico') return;
    if (!SetupService.cadastroAberto()) throw new ForbiddenException('A criação de espaços está fechada nesta instalação');
    const slug = (dto.slug ?? gerarSlug(dto.nomeOrganizacao.trim())).toLowerCase();
    const problema = this.problemaSlug(slug);
    if (problema) throw new BadRequestException(problema);
    if (dto.aceiteTermos !== true) throw new BadRequestException('É preciso aceitar os termos de uso e a política de privacidade');
    this.limitarCadastro(ip);
  }

  private async criarEspaco(
    conta: { id: string; nome: string; email: string; versaoSessao: number },
    dto: CriarEspacoDto,
    ip?: string,
  ) {
    const nome = dto.nomeOrganizacao.trim();
    let slug: string;
    if (modoAmbientes() === 'unico') {
      if (await this.buscarPublico()) throw new ConflictException('O sistema já foi configurado');
      slug = gerarSlug(nome) || 'principal';
      if (RESERVADOS.has(slug) || slug.length < 3) slug = 'principal';
    } else {
      slug = (dto.slug ?? gerarSlug(nome)).toLowerCase();
    }

    let ambienteId: string;
    try {
      [{ id: ambienteId }] = await this.db
        .insert(ambientes)
        .values({ slug, nome, modo: dto.modo, corPrimaria: dto.corPrimaria ?? '#2563eb' })
        .returning({ id: ambientes.id });
    } catch (e) {
      if (ehViolacaoUnica(e)) throw new ConflictException('Já existe um espaço com esse endereço');
      throw e;
    }

    try {
      return await this.ctx.executar(ambienteId, async () => {
        await this.db.insert(slaCriticidade).values(SLA_PADRAO);
        await this.db.insert(categorias).values(CATEGORIAS_PADRAO);
        const [principal] =
          dto.modo === 'INTERNO' ? await this.db.insert(clientes).values({ nome, principal: true }).returning({ id: clientes.id }) : [];
        await criarCanaisPadrao(this.db, principal?.id ?? null);

        const [admin] = await this.db
          .insert(usuarios)
          .values({
            nome: conta.nome,
            email: conta.email,
            contaId: conta.id,
            perfil: 'ADMIN',
            status: 'DISPONIVEL',
            statusAtualizadoEm: new Date(),
          })
          .returning({ id: usuarios.id });
        await this.auth.vincular(conta.id, admin.id);
        await incluirEmCanaisAutomaticos(this.db, admin.id);

        await this.auditoria.registrar({
          usuarioId: admin.id,
          acao: 'SETUP',
          entidade: 'Ambiente',
          entidadeId: ambienteId,
          descricao: `Criou o espaço "${nome}" (${slug}) no modo ${dto.modo === 'MSP' ? 'MSP' : 'TI interna'}`,
          dados: { modo: dto.modo, nomeOrganizacao: nome, slug, ...(dto.aceiteTermos && { aceiteTermos: VERSAO_TERMOS }) },
          ip,
        });
        return { ...(await this.auth.emitirSessao(admin.id, conta)), slug };
      });
    } catch (e) {
      // Não deixa espaço "pela metade" ocupando o endereço (só dá para excluir de dentro dele)
      await this.ctx.executar(ambienteId, () => this.db.delete(ambientes).where(eq(ambientes.id, ambienteId)));
      throw e;
    }
  }

  private limitarCadastro(ip = 'desconhecido') {
    const agora = Date.now();
    const recentes = (this.cadastrosPorIp.get(ip) ?? []).filter((t) => agora - t < JANELA_CADASTRO_MS);
    if (recentes.length >= MAX_CADASTROS_POR_IP) {
      throw new HttpException('Muitos ambientes criados a partir desta rede. Tente mais tarde.', HttpStatus.TOO_MANY_REQUESTS);
    }
    recentes.push(agora);
    this.cadastrosPorIp.set(ip, recentes);
    if (this.cadastrosPorIp.size > 10_000) this.cadastrosPorIp.clear();
  }

  async atualizar(dto: AtualizarConfiguracaoDto, usuarioId: string) {
    const id = this.ctx.atual();
    const [amb] = await this.db
      .update(ambientes)
      .set({ nome: dto.nomeOrganizacao?.trim(), corPrimaria: dto.corPrimaria, logoUrl: dto.logoUrl })
      .where(eq(ambientes.id, id))
      .returning();
    await this.auditoria.registrar({
      usuarioId,
      acao: 'ATUALIZAR',
      entidade: 'Ambiente',
      entidadeId: id,
      descricao: 'Alterou a configuração da organização',
      dados: dto,
    });
    return this.formatar(amb);
  }

  async modo(): Promise<ModoOperacao> {
    const amb = await this.db.query.ambientes.findFirst({ where: eq(ambientes.id, this.ctx.atual()), columns: { modo: true } });
    return amb?.modo ?? 'INTERNO';
  }
}
