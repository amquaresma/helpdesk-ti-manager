import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { asc, count, eq, getTableColumns } from 'drizzle-orm';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { clienteDoEscopo, UsuarioAutenticado } from '../common/tipos';
import { Db, InjectDb } from '../db/db.module';
import { clientes, usuarios } from '../db/schema';
import { SetupService } from '../setup/setup.service';

@Injectable()
export class ClientesService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly setup: SetupService,
    private readonly auditoria: AuditoriaService,
  ) {}

  listar(usuario: UsuarioAutenticado) {
    const escopo = clienteDoEscopo(usuario);
    return this.db
      .select({ ...getTableColumns(clientes), totalUsuarios: count(usuarios.id) })
      .from(clientes)
      .leftJoin(usuarios, eq(usuarios.clienteId, clientes.id))
      .where(escopo ? eq(clientes.id, escopo) : undefined)
      .groupBy(clientes.id)
      .orderBy(asc(clientes.nome));
  }

  async criar(dados: { nome: string; documento?: string }, usuarioId: string) {
    if ((await this.setup.modo()) !== 'MSP') {
      throw new ForbiddenException('Cadastro de clientes só existe no modo MSP');
    }
    dados = { ...dados, nome: dados.nome.trim(), documento: dados.documento?.trim() || undefined };
    const [cliente] = await this.db.insert(clientes).values(dados).returning();
    await this.auditoria.registrar({
      usuarioId,
      acao: 'CRIAR',
      entidade: 'Cliente',
      entidadeId: cliente.id,
      descricao: `Cadastrou o cliente "${cliente.nome}"`,
      dados,
    });
    return cliente;
  }

  async atualizar(
    id: string,
    dados: { nome?: string; documento?: string; ativo?: boolean },
    usuarioId: string,
  ) {
    await this.buscar(id);
    dados = { ...dados, nome: dados.nome?.trim() };
    const [cliente] = await this.db.update(clientes).set(dados).where(eq(clientes.id, id)).returning();
    await this.auditoria.registrar({
      usuarioId,
      acao: 'ATUALIZAR',
      entidade: 'Cliente',
      entidadeId: id,
      descricao:
        dados.ativo === false
          ? `Desativou o cliente "${cliente.nome}"`
          : dados.ativo === true
            ? `Reativou o cliente "${cliente.nome}"`
            : `Atualizou o cliente "${cliente.nome}"`,
      dados,
    });
    return cliente;
  }

  async buscar(id: string) {
    const cliente = await this.db.query.clientes.findFirst({ where: eq(clientes.id, id) });
    if (!cliente) throw new NotFoundException('Cliente não encontrado');
    return cliente;
  }

  /**
   * Resolve o cliente de um cadastro.
   * INTERNO: sempre o cliente principal (o parâmetro é ignorado).
   * MSP: o clienteId é obrigatório e precisa existir.
   */
  async resolverClienteId(clienteId?: string | null): Promise<string> {
    if ((await this.setup.modo()) === 'INTERNO') {
      const principal = await this.db.query.clientes.findFirst({
        where: eq(clientes.principal, true),
      });
      if (!principal) throw new BadRequestException('Cliente principal não encontrado — refaça o setup');
      return principal.id;
    }
    if (!clienteId) throw new BadRequestException('Informe o cliente');
    return (await this.buscar(clienteId)).id;
  }
}
