import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { and, asc, eq, ilike, inArray, or, SQL, sql } from 'drizzle-orm';
import { incluirEmCanaisAutomaticos } from '../chat/canais-padrao';
import { TempoReal } from '../tempo-real/tempo-real.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { AuthService, COLUNAS_USUARIO_PUBLICO } from '../auth/auth.service';
import { ClientesService } from '../clientes/clientes.service';
import {
  clienteDoEscopo,
  ehEquipeTi,
  NOMES_PERFIL,
  PERFIS_EQUIPE_TI,
  UsuarioAutenticado,
} from '../common/tipos';
import { AmbienteContexto, Db, ehViolacaoUnica, InjectDb } from '../db/db.module';
import { ambientes, contas, Perfil, salas, usuarios } from '../db/schema';
import { NotificacoesService } from '../notificacoes/notificacoes.module';
import { OrganizacaoService } from '../organizacao/organizacao.service';
import {
  AtualizarStatusDto,
  AtualizarUsuarioDto,
  CriarUsuarioDto,
  PreferenciasDto,
  RedefinirSenhaDto,
  TrocarSenhaDto,
} from './usuarios.dto';

/** Relações carregadas junto com o usuário nas listagens. */
const RELACOES = {
  cliente: { columns: { id: true, nome: true } },
  setor: {
    columns: { id: true, nome: true },
    with: { unidade: { columns: { id: true, nome: true } } },
  },
  sala: { columns: { id: true, nome: true } },
} as const;

interface Vinculos {
  clienteId: string | null;
  setorId: string | null;
  salaId: string | null;
}

@Injectable()
export class UsuariosService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly clientes: ClientesService,
    private readonly org: OrganizacaoService,
    private readonly auditoria: AuditoriaService,
    private readonly tempoReal: TempoReal,
    private readonly auth: AuthService,
    private readonly notificacoes: NotificacoesService,
    private readonly ctx: AmbienteContexto,
  ) {}

  listar(
    usuario: UsuarioAutenticado,
    f: { perfil?: Perfil; clienteId?: string; busca?: string; ativo?: boolean },
  ) {
    if (usuario.perfil === 'COLABORADOR') {
      throw new ForbiddenException('Seu perfil não pode listar usuários');
    }
    const condicoes: SQL[] = [];
    const clienteId = clienteDoEscopo(usuario) ?? f.clienteId;
    if (clienteId) condicoes.push(eq(usuarios.clienteId, clienteId));
    if (f.perfil) condicoes.push(eq(usuarios.perfil, f.perfil));
    if (f.ativo !== undefined) condicoes.push(eq(usuarios.ativo, f.ativo));
    if (f.busca) {
      condicoes.push(
        or(ilike(usuarios.nome, `%${f.busca}%`), ilike(usuarios.email, `%${f.busca}%`))!,
      );
    }
    return this.db.query.usuarios.findMany({
      where: condicoes.length ? and(...condicoes) : undefined,
      orderBy: asc(usuarios.nome),
      columns: COLUNAS_USUARIO_PUBLICO,
      with: RELACOES,
    });
  }

  /** Painel de disponibilidade da equipe de TI — visível para todos. */
  disponibilidadeEquipe() {
    return this.db.query.usuarios.findMany({
      where: and(inArray(usuarios.perfil, PERFIS_EQUIPE_TI), eq(usuarios.ativo, true)),
      orderBy: asc(usuarios.nome),
      columns: {
        id: true,
        nome: true,
        perfil: true,
        cargo: true,
        status: true,
        statusMensagem: true,
        statusAtualizadoEm: true,
      },
      with: {
        setor: { columns: { nome: true }, with: { unidade: { columns: { nome: true } } } },
        sala: { columns: { nome: true } },
      },
    });
  }

  /**
   * Adiciona uma pessoa ao espaço pelo e-mail.
   *  - E-mail que já tem conta na plataforma: só liga a conta ao espaço (a senha continua a dela;
   *    o espaço aparece na página inicial da pessoa).
   *  - E-mail novo: cria a conta com a senha informada, que é PROVISÓRIA (trocada no primeiro acesso).
   */
  async criar(dto: CriarUsuarioDto, autor: UsuarioAutenticado) {
    this.validarPerfilPermitido(dto.perfil, autor);
    const vinculos = await this.resolverVinculos(dto.perfil, dto);
    const email = dto.email.trim().toLowerCase();

    if (await this.db.query.usuarios.findFirst({ where: eq(usuarios.email, email), columns: { id: true } })) {
      throw new ConflictException('Já existe um usuário com este e-mail neste espaço');
    }
    const existente = await this.auth.contaPorEmail(email);
    if (!existente && !dto.senha) {
      throw new BadRequestException('Defina uma senha provisória: a pessoa ainda não tem conta e vai trocá-la no primeiro acesso');
    }
    const conta =
      existente ??
      (await this.auth.criarContaLocal({ email, nome: dto.nome, senha: dto.senha, provisoria: true, criadaPorAmbienteId: autor.ambienteId }));

    try {
      const [novo] = await this.db
        .insert(usuarios)
        .values({
          nome: conta.nome,
          email: conta.email,
          contaId: conta.id,
          perfil: dto.perfil,
          cargo: dto.cargo,
          telefone: dto.telefone,
          ...vinculos,
        })
        .returning({ id: usuarios.id });
      await this.auth.vincular(conta.id, novo.id);
      await incluirEmCanaisAutomaticos(this.db, novo.id);

      const { senha: _senha, ...semSenha } = dto;
      await this.auditoria.registrar({
        usuarioId: autor.id,
        acao: 'CRIAR',
        entidade: 'Usuario',
        entidadeId: novo.id,
        descricao: existente
          ? `Adicionou "${conta.nome}" (que já tinha conta) como ${NOMES_PERFIL[dto.perfil].toLowerCase()}`
          : `Cadastrou ${NOMES_PERFIL[dto.perfil].toLowerCase()} "${conta.nome}"`,
        dados: { ...semSenha, nome: conta.nome, email, contaExistente: !!existente },
      });
      if (existente) {
        const amb = await this.db.query.ambientes.findFirst({ where: eq(ambientes.id, autor.ambienteId), columns: { nome: true } });
        await this.notificacoes.notificar([novo.id], {
          titulo: `Você foi adicionado ao espaço ${amb?.nome ?? ''}`.trim(),
          texto: `${autor.nome} adicionou você como ${NOMES_PERFIL[dto.perfil].toLowerCase()}.`,
          link: '/',
        });
      }
      return { ...(await this.buscar(novo.id)), contaExistente: !!existente };
    } catch (erro) {
      throw this.traduzirErro(erro);
    }
  }

  /** Para o formulário de "Novo usuário": o e-mail já tem conta? (aí não se define senha) */
  async verificarEmail(emailBruto: string) {
    const email = emailBruto.trim().toLowerCase();
    const conta = await this.auth.contaPorEmail(email);
    const noEspaco = await this.db.query.usuarios.findFirst({ where: eq(usuarios.email, email), columns: { id: true, ativo: true } });
    return { contaExistente: !!conta, jaNoEspaco: !!noEspaco, ativoNoEspaco: noEspaco?.ativo ?? null };
  }

  /**
   * Nome, e-mail e senha são da CONTA (a pessoa). Um admin só mexe neles se a conta participa
   * apenas deste espaço; senão quem muda é a própria pessoa, em "Minha conta".
   */
  private async contaSoDeste(usuarioId: string, acao: string) {
    const u = await this.db.query.usuarios.findFirst({ where: eq(usuarios.id, usuarioId), with: { conta: true } });
    if (!u?.conta) return null;
    const espacos = await this.auth.espacosDaConta(u.conta.id);
    if (espacos.some((e) => e.ambienteId !== this.ctx.atual())) {
      throw new ConflictException(
        `${u.nome} usa a mesma conta em outros espaços, então ${acao} é com ela: em "Minha conta" ou em "Esqueci minha senha".`,
      );
    }
    return u.conta;
  }

  async atualizar(id: string, dto: AtualizarUsuarioDto, autor: UsuarioAutenticado) {
    const atual = await this.db.query.usuarios.findFirst({ where: eq(usuarios.id, id) });
    if (!atual) throw new NotFoundException('Usuário não encontrado');

    if (atual.perfil === 'ADMIN' && autor.perfil !== 'ADMIN') {
      throw new ForbiddenException('Só um administrador pode alterar outro administrador');
    }
    if (dto.perfil) this.validarPerfilPermitido(dto.perfil, autor);
    if (dto.usuarioRede !== undefined && autor.perfil !== 'ADMIN') {
      throw new ForbiddenException('Só um administrador pode vincular contas ao usuário de rede');
    }
    const rede =
      dto.usuarioRede === undefined
        ? {}
        : dto.usuarioRede === null
          ? { usuarioRede: null, origemAuth: 'LOCAL' as const }
          : { usuarioRede: dto.usuarioRede.trim().toLowerCase().split('\\').pop()!, origemAuth: 'LDAP' as const, senhaHash: null };
    if (id === autor.id && (dto.ativo === false || (dto.perfil && dto.perfil !== atual.perfil))) {
      throw new BadRequestException('Você não pode desativar nem mudar o perfil da própria conta');
    }

    const mudaIdentidade =
      (dto.nome !== undefined && dto.nome.trim() !== atual.nome) ||
      (dto.email !== undefined && dto.email.trim().toLowerCase() !== atual.email) ||
      (dto.usuarioRede !== undefined &&
        (dto.usuarioRede === null ? atual.usuarioRede !== null : dto.usuarioRede.trim().toLowerCase().split('\\').pop() !== atual.usuarioRede));
    const conta = mudaIdentidade ? await this.contaSoDeste(id, 'o nome, o e-mail e o login') : null;

    const vinculos = await this.resolverVinculos(dto.perfil ?? atual.perfil, {
      clienteId: dto.clienteId ?? atual.clienteId,
      setorId: dto.setorId !== undefined ? dto.setorId : atual.setorId,
      salaId: dto.salaId !== undefined ? dto.salaId : atual.salaId,
    });

    try {
      await this.db
        .update(usuarios)
        .set({
          nome: dto.nome?.trim(),
          email: dto.email?.trim().toLowerCase(),
          perfil: dto.perfil,
          cargo: dto.cargo,
          telefone: dto.telefone,
          ativo: dto.ativo,
          ...rede,
          ...vinculos,
          ...(dto.ativo === false && { status: 'OFFLINE' as const }),
        })
        .where(eq(usuarios.id, id));
      if (conta) {
        const novoEmail = dto.email?.trim().toLowerCase();
        const paraRede = dto.usuarioRede ? { origem: 'LDAP' as const, senhaHash: null, senhaProvisoria: false } : {};
        const paraLocal = dto.usuarioRede === null ? { origem: 'LOCAL' as const } : {};
        try {
          await this.db
            .update(contas)
            .set({ nome: dto.nome?.trim(), email: novoEmail, ...paraRede, ...paraLocal })
            .where(eq(contas.id, conta.id));
        } catch (e) {
          if (ehViolacaoUnica(e)) throw new ConflictException('Já existe uma conta na plataforma com esse e-mail');
          throw e;
        }
      }
      // Reativado: o espaço volta para a página inicial da pessoa
      if (dto.ativo === true && atual.contaId) await this.auth.vincular(atual.contaId, id);
      // Desativado: perde a conexão em tempo real na hora (a API já recusa o token)
      if (dto.ativo === false) this.tempoReal.desconectar(id);
      await this.auditoria.registrar({
        usuarioId: autor.id,
        acao: dto.ativo === false ? 'DESATIVAR' : 'ATUALIZAR',
        entidade: 'Usuario',
        entidadeId: id,
        descricao: `${dto.ativo === false ? 'Desativou' : dto.ativo === true && !atual.ativo ? 'Reativou' : 'Atualizou'} o usuário "${dto.nome?.trim() ?? atual.nome}"`,
        dados: { ...dto, nome: dto.nome?.trim(), email: dto.email?.trim().toLowerCase() },
      });
      return this.buscar(id);
    } catch (erro) {
      throw this.traduzirErro(erro);
    }
  }

  async atualizarStatus(usuarioId: string, dto: AtualizarStatusDto) {
    if (dto.salaId) {
      const sala = await this.db.query.salas.findFirst({ where: eq(salas.id, dto.salaId) });
      if (!sala) throw new NotFoundException('Sala não encontrada');
    }
    await this.db
      .update(usuarios)
      .set({
        status: dto.status,
        statusMensagem: dto.statusMensagem ?? null,
        statusAtualizadoEm: new Date(),
        ...(dto.salaId !== undefined && { salaId: dto.salaId }),
      })
      .where(eq(usuarios.id, usuarioId));
    return this.buscar(usuarioId);
  }

  /** Admin define uma senha PROVISÓRIA (só para contas que participam apenas deste espaço). */
  async redefinirSenha(id: string, dto: RedefinirSenhaDto, autor: UsuarioAutenticado) {
    const alvo = await this.db.query.usuarios.findFirst({ where: eq(usuarios.id, id) });
    if (!alvo) throw new NotFoundException('Usuário não encontrado');
    if (alvo.perfil === 'ADMIN' && autor.perfil !== 'ADMIN') {
      throw new ForbiddenException('Só um administrador pode redefinir a senha de outro administrador');
    }
    const conta = await this.contaSoDeste(id, 'a senha');
    const dados = {
      senhaHash: await AuthService.hashSenha(dto.novaSenha),
      senhaProvisoria: true,
      criadaPorAmbienteId: autor.ambienteId,
      origem: 'LOCAL' as const,
      versaoSessao: sql`${contas.versaoSessao} + 1`,
    };
    try {
      if (conta) {
        await this.db.update(contas).set(dados).where(eq(contas.id, conta.id));
      } else {
        const nova = await this.auth.criarContaLocal({ email: alvo.email, nome: alvo.nome, senha: dto.novaSenha, provisoria: true, criadaPorAmbienteId: autor.ambienteId });
        await this.auth.vincular(nova.id, id);
      }
    } catch (e) {
      if (ehViolacaoUnica(e)) throw new ConflictException('Já existe uma conta na plataforma com o e-mail desta pessoa');
      throw e;
    }
    await this.db.update(usuarios).set({ origemAuth: 'LOCAL', usuarioRede: null }).where(eq(usuarios.id, id));
    this.tempoReal.desconectar(id);
    await this.auditoria.registrar({
      usuarioId: autor.id,
      acao: 'REDEFINIR_SENHA',
      entidade: 'Usuario',
      entidadeId: id,
      descricao: `Definiu uma senha provisória para "${alvo.nome}"`,
    });
    return { ok: true };
  }

  async preferencias(usuarioId: string, dto: PreferenciasDto) {
    await this.db.update(usuarios).set({ receberEmail: dto.receberEmail }).where(eq(usuarios.id, usuarioId));
    return this.buscar(usuarioId);
  }

  /** Compatibilidade: a senha é da conta (vale para todos os espaços). Devolve a sessão nova. */
  async trocarSenha(usuarioId: string, dto: TrocarSenhaDto) {
    const u = await this.db.query.usuarios.findFirst({ where: eq(usuarios.id, usuarioId), with: { conta: true } });
    if (u?.origemAuth === 'LDAP' || u?.conta?.origem === 'LDAP') {
      throw new BadRequestException('Você entra com a senha da rede. Troque-a pelo Windows ou com a TI.');
    }
    if (!u?.conta?.senhaHash || !(await bcrypt.compare(dto.senhaAtual, u.conta.senhaHash))) {
      throw new BadRequestException('Senha atual incorreta');
    }
    const [c] = await this.db
      .update(contas)
      .set({ senhaHash: await AuthService.hashSenha(dto.novaSenha), senhaProvisoria: false, versaoSessao: sql`${contas.versaoSessao} + 1` })
      .where(eq(contas.id, u.conta.id))
      .returning();
    await this.auditoria.registrar({ usuarioId, acao: 'TROCAR_SENHA', entidade: 'Usuario', entidadeId: usuarioId, descricao: 'Trocou a própria senha' });
    const sessao = await this.auth.emitirSessao(usuarioId, c);
    return { ok: true, token: sessao.token, tokenConta: await this.auth.tokenConta(c.id) };
  }

  // ---------- Regras ----------

  private async buscar(id: string) {
    const usuario = await this.db.query.usuarios.findFirst({
      where: eq(usuarios.id, id),
      columns: COLUNAS_USUARIO_PUBLICO,
      with: RELACOES,
    });
    if (!usuario) throw new NotFoundException('Usuário não encontrado');
    return usuario;
  }

  private validarPerfilPermitido(perfil: Perfil, autor: UsuarioAutenticado) {
    if (perfil === 'ADMIN' && autor.perfil !== 'ADMIN') {
      throw new ForbiddenException('Só um administrador pode criar ou promover administradores');
    }
  }

  /**
   * Garante que cliente, setor e sala são coerentes entre si:
   * - equipe de TI não pertence a cliente;
   * - gestor/colaborador pertence a um cliente, e o setor precisa ser desse cliente;
   * - a sala precisa ser do setor informado (se só a sala vier, o setor é deduzido).
   */
  private async resolverVinculos(
    perfil: Perfil,
    dados: { clienteId?: string | null; setorId?: string | null; salaId?: string | null },
  ): Promise<Vinculos> {
    let setorId = dados.setorId ?? null;
    const salaId = dados.salaId ?? null;

    if (salaId) {
      const sala = await this.db.query.salas.findFirst({ where: eq(salas.id, salaId) });
      if (!sala) throw new NotFoundException('Sala não encontrada');
      if (setorId && sala.setorId !== setorId) {
        throw new BadRequestException('A sala informada não pertence ao setor informado');
      }
      setorId = sala.setorId;
    }

    if (ehEquipeTi(perfil)) {
      if (setorId) await this.org.clienteDoSetor(setorId); // só valida que existe
      return { clienteId: null, setorId, salaId };
    }

    const clienteId = await this.clientes.resolverClienteId(dados.clienteId);
    if (setorId && (await this.org.clienteDoSetor(setorId)) !== clienteId) {
      throw new BadRequestException('O setor informado não pertence a este cliente');
    }
    return { clienteId, setorId, salaId };
  }

  private traduzirErro(erro: unknown) {
    if (ehViolacaoUnica(erro)) {
      const detalhe = String((erro as { detail?: string; cause?: { detail?: string } }).cause?.detail ?? (erro as { detail?: string }).detail ?? '');
      return new ConflictException(
        detalhe.includes('usuario_rede') ? 'Esse usuário de rede já está vinculado a outra conta' : 'Já existe um usuário com esse e-mail',
      );
    }
    return erro;
  }
}
