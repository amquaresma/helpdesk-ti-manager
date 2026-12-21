import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { and, asc, eq, ilike, inArray, or, SQL } from 'drizzle-orm';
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
import { Db, ehViolacaoUnica, InjectDb } from '../db/db.module';
import { Perfil, salas, usuarios } from '../db/schema';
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

  async criar(dto: CriarUsuarioDto, autor: UsuarioAutenticado) {
    this.validarPerfilPermitido(dto.perfil, autor);
    const vinculos = await this.resolverVinculos(dto.perfil, dto);

    try {
      const [novo] = await this.db
        .insert(usuarios)
        .values({
          nome: dto.nome.trim(),
          email: dto.email.trim().toLowerCase(),
          senhaHash: await AuthService.hashSenha(dto.senha),
          perfil: dto.perfil,
          cargo: dto.cargo,
          telefone: dto.telefone,
          ...vinculos,
        })
        .returning({ id: usuarios.id });
      await incluirEmCanaisAutomaticos(this.db, novo.id);

      const { senha: _senha, ...semSenha } = dto;
      await this.auditoria.registrar({
        usuarioId: autor.id,
        acao: 'CRIAR',
        entidade: 'Usuario',
        entidadeId: novo.id,
        descricao: `Cadastrou ${NOMES_PERFIL[dto.perfil].toLowerCase()} "${dto.nome.trim()}"`,
        dados: { ...semSenha, nome: dto.nome.trim(), email: dto.email.trim().toLowerCase() },
      });
      return this.buscar(novo.id);
    } catch (erro) {
      throw this.traduzirErro(erro);
    }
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

  async redefinirSenha(id: string, dto: RedefinirSenhaDto, autor: UsuarioAutenticado) {
    const alvo = await this.db.query.usuarios.findFirst({ where: eq(usuarios.id, id) });
    if (!alvo) throw new NotFoundException('Usuário não encontrado');
    if (alvo.perfil === 'ADMIN' && autor.perfil !== 'ADMIN') {
      throw new ForbiddenException('Só um administrador pode redefinir a senha de outro administrador');
    }
    await this.db
      .update(usuarios)
      .set({ senhaHash: await AuthService.hashSenha(dto.novaSenha), origemAuth: 'LOCAL' })
      .where(eq(usuarios.id, id));
    await this.auditoria.registrar({
      usuarioId: autor.id,
      acao: 'REDEFINIR_SENHA',
      entidade: 'Usuario',
      entidadeId: id,
      descricao: `Redefiniu a senha de "${alvo.nome}"`,
    });
    return { ok: true };
  }

  async preferencias(usuarioId: string, dto: PreferenciasDto) {
    await this.db.update(usuarios).set({ receberEmail: dto.receberEmail }).where(eq(usuarios.id, usuarioId));
    return this.buscar(usuarioId);
  }

  async trocarSenha(usuarioId: string, dto: TrocarSenhaDto) {
    const usuario = await this.db.query.usuarios.findFirst({ where: eq(usuarios.id, usuarioId) });
    if (usuario?.origemAuth === 'LDAP') {
      throw new BadRequestException('Você entra com a senha da rede. Troque-a pelo Windows ou com a TI.');
    }
    if (!usuario?.senhaHash || !(await bcrypt.compare(dto.senhaAtual, usuario.senhaHash))) {
      throw new BadRequestException('Senha atual incorreta');
    }
    await this.db
      .update(usuarios)
      .set({ senhaHash: await AuthService.hashSenha(dto.novaSenha) })
      .where(eq(usuarios.id, usuarioId));
    await this.auditoria.registrar({
      usuarioId,
      acao: 'TROCAR_SENHA',
      entidade: 'Usuario',
      entidadeId: usuarioId,
      descricao: 'Trocou a própria senha',
    });
    return { ok: true };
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
