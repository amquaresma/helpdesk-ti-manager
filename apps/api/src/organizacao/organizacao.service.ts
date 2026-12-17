import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { ClientesService } from '../clientes/clientes.service';
import { clienteDoEscopo, UsuarioAutenticado } from '../common/tipos';
import { Db, ehViolacaoUnica, InjectDb } from '../db/db.module';
import { clientes, salas, setores, unidades } from '../db/schema';
import {
  AtualizarSalaDto,
  AtualizarSetorDto,
  AtualizarUnidadeDto,
  CriarSalaDto,
  CriarSetorDto,
  CriarUnidadeDto,
} from './organizacao.dto';

@Injectable()
export class OrganizacaoService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly clientes: ClientesService,
    private readonly auditoria: AuditoriaService,
  ) {}

  /** Árvore cliente → unidades → setores → salas, respeitando o escopo do usuário. */
  arvore(usuario: UsuarioAutenticado, clienteId?: string) {
    const filtroCliente = clienteDoEscopo(usuario) ?? clienteId;
    return this.db.query.clientes.findMany({
      where: and(eq(clientes.ativo, true), filtroCliente ? eq(clientes.id, filtroCliente) : undefined),
      orderBy: asc(clientes.nome),
      columns: { id: true, nome: true, principal: true },
      with: {
        unidades: {
          orderBy: asc(unidades.nome),
          with: {
            setores: {
              orderBy: asc(setores.nome),
              with: { salas: { orderBy: asc(salas.nome) } },
            },
          },
        },
      },
    });
  }

  // ---------- Unidades ----------

  async criarUnidade(dto: CriarUnidadeDto, usuarioId: string) {
    const clienteId = await this.clientes.resolverClienteId(dto.clienteId);
    const [unidade] = await this.salvar(() =>
      this.db
        .insert(unidades)
        .values({ clienteId, nome: dto.nome.trim(), endereco: dto.endereco })
        .returning(),
    );
    await this.registrar(usuarioId, 'CRIAR', 'Unidade', unidade.id, { ...dto, clienteId });
    return unidade;
  }

  async atualizarUnidade(id: string, dto: AtualizarUnidadeDto, usuarioId: string) {
    const [unidade] = await this.salvar(() =>
      this.db.update(unidades).set(dto).where(eq(unidades.id, id)).returning(),
    );
    if (!unidade) throw new NotFoundException('Unidade não encontrada');
    await this.registrar(usuarioId, 'ATUALIZAR', 'Unidade', id, dto);
    return unidade;
  }

  // ---------- Setores ----------

  async criarSetor(dto: CriarSetorDto, usuarioId: string) {
    const unidade = await this.db.query.unidades.findFirst({ where: eq(unidades.id, dto.unidadeId) });
    if (!unidade) throw new NotFoundException('Unidade não encontrada');
    const [setor] = await this.salvar(() =>
      this.db.insert(setores).values({ unidadeId: dto.unidadeId, nome: dto.nome.trim() }).returning(),
    );
    await this.registrar(usuarioId, 'CRIAR', 'Setor', setor.id, dto);
    return setor;
  }

  async atualizarSetor(id: string, dto: AtualizarSetorDto, usuarioId: string) {
    const [setor] = await this.salvar(() =>
      this.db.update(setores).set(dto).where(eq(setores.id, id)).returning(),
    );
    if (!setor) throw new NotFoundException('Setor não encontrado');
    await this.registrar(usuarioId, 'ATUALIZAR', 'Setor', id, dto);
    return setor;
  }

  // ---------- Salas ----------

  async criarSala(dto: CriarSalaDto, usuarioId: string) {
    await this.clienteDoSetor(dto.setorId); // valida que o setor existe
    const [sala] = await this.salvar(() =>
      this.db
        .insert(salas)
        .values({ setorId: dto.setorId, nome: dto.nome.trim(), andar: dto.andar })
        .returning(),
    );
    await this.registrar(usuarioId, 'CRIAR', 'Sala', sala.id, dto);
    return sala;
  }

  async atualizarSala(id: string, dto: AtualizarSalaDto, usuarioId: string) {
    const [sala] = await this.salvar(() =>
      this.db.update(salas).set(dto).where(eq(salas.id, id)).returning(),
    );
    if (!sala) throw new NotFoundException('Sala não encontrada');
    await this.registrar(usuarioId, 'ATUALIZAR', 'Sala', id, dto);
    return sala;
  }

  /** Devolve o clienteId dono de um setor (usado para validar vínculos de usuários). */
  async clienteDoSetor(setorId: string): Promise<string> {
    const [linha] = await this.db
      .select({ clienteId: unidades.clienteId })
      .from(setores)
      .innerJoin(unidades, eq(unidades.id, setores.unidadeId))
      .where(eq(setores.id, setorId));
    if (!linha) throw new NotFoundException('Setor não encontrado');
    return linha.clienteId;
  }

  // ---------- Auxiliares ----------

  private async salvar<T>(operacao: () => Promise<T>): Promise<T> {
    try {
      return await operacao();
    } catch (erro) {
      if (ehViolacaoUnica(erro)) {
        throw new ConflictException('Já existe um cadastro com esse nome neste local');
      }
      throw erro;
    }
  }

  private registrar(usuarioId: string, acao: string, entidade: string, id: string, dados: object) {
    return this.auditoria.registrar({ usuarioId, acao, entidade, entidadeId: id, dados });
  }
}
