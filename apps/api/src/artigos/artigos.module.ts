import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { and, desc, eq, ilike, ne, or, SQL, sql } from 'drizzle-orm';
import { memoryStorage } from 'multer';
import { AnexosService, LIMITE_ARQUIVO, MAX_ARQUIVOS } from '../anexos/anexos.module';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { Perfis, UsuarioAtual } from '../common/decorators';
import { ehEquipeTi, UsuarioAutenticado } from '../common/tipos';
import { Db, InjectDb } from '../db/db.module';
import { artigos, artigoVersoes, categorias, statusArtigo, visibilidadeArtigo } from '../db/schema';

// ---------- DTOs ----------

class CriarArtigoDto {
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  titulo: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  resumo?: string;

  @IsString()
  @MinLength(1, { message: 'Escreva o conteúdo do procedimento' })
  @MaxLength(100000)
  conteudo: string;

  /** Separadas por vírgula: "impressora, toner, atolamento" */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  palavrasChave?: string;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsUUID()
  categoriaId?: string | null;

  @IsOptional()
  @IsIn(visibilidadeArtigo.enumValues)
  visibilidade?: (typeof visibilidadeArtigo.enumValues)[number];

  @IsOptional()
  @IsIn(statusArtigo.enumValues)
  status?: (typeof statusArtigo.enumValues)[number];
}

class AtualizarArtigoDto {
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  titulo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  resumo?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100000)
  conteudo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  palavrasChave?: string;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsUUID()
  categoriaId?: string | null;

  @IsOptional()
  @IsIn(visibilidadeArtigo.enumValues)
  visibilidade?: (typeof visibilidadeArtigo.enumValues)[number];

  @IsOptional()
  @IsIn(statusArtigo.enumValues)
  status?: (typeof statusArtigo.enumValues)[number];
}

// ---------- Serviço ----------

/** Mesmo texto usado no índice GIN da tabela (assim a busca usa o índice). */
const documento = sql`to_tsvector('portuguese', ${artigos.titulo} || ' ' || coalesce(${artigos.resumo}, '') || ' ' || ${artigos.palavrasChave} || ' ' || ${artigos.conteudo})`;

/** Normaliza "Impressora,  toner ,TONER" → "impressora, toner" */
function normalizarPalavras(p?: string) {
  if (p === undefined) return undefined;
  const lista = p
    .split(',')
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
  return [...new Set(lista)].join(', ');
}

const COLUNAS_LISTA = {
  id: true,
  titulo: true,
  resumo: true,
  palavrasChave: true,
  visibilidade: true,
  status: true,
  versao: true,
  visualizacoes: true,
  atualizadoEm: true,
} as const;

@Injectable()
export class ArtigosService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly anexos: AnexosService,
    private readonly auditoria: AuditoriaService,
  ) {}

  /** Quem não é da TI só vê artigos publicados e abertos a todos. */
  private visiveis(u: UsuarioAutenticado): SQL | undefined {
    if (ehEquipeTi(u.perfil)) return undefined;
    return and(eq(artigos.visibilidade, 'TODOS'), eq(artigos.status, 'PUBLICADO'));
  }

  async listar(u: UsuarioAutenticado, f: { busca?: string; categoriaId?: string; status?: string }) {
    const condicoes: (SQL | undefined)[] = [this.visiveis(u)];
    if (f.categoriaId) condicoes.push(eq(artigos.categoriaId, f.categoriaId));
    if (ehEquipeTi(u.perfil)) {
      condicoes.push(
        statusArtigo.enumValues.includes(f.status as never)
          ? eq(artigos.status, f.status as 'PUBLICADO')
          : ne(artigos.status, 'ARQUIVADO'),
      );
    }

    const busca = f.busca?.trim();
    let rank: SQL | undefined;
    if (busca) {
      const consulta = sql`websearch_to_tsquery('portuguese', ${busca})`;
      condicoes.push(or(sql`${documento} @@ ${consulta}`, ilike(artigos.titulo, `%${busca}%`)));
      rank = sql`ts_rank(${documento}, ${consulta})`;
    }

    return this.db.query.artigos.findMany({
      where: and(...condicoes),
      columns: COLUNAS_LISTA,
      with: {
        categoria: { columns: { id: true, nome: true } },
        atualizadoPor: { columns: { id: true, nome: true } },
      },
      orderBy: rank ? [desc(rank), desc(artigos.atualizadoEm)] : [desc(artigos.atualizadoEm)],
      limit: 100,
    });
  }

  /**
   * Sugestões enquanto a pessoa descreve o problema.
   * Usa OU entre as palavras: "impressora não imprime" acha artigos com qualquer uma delas.
   */
  async sugestoes(u: UsuarioAutenticado, texto: string, categoriaId?: string) {
    const palavras = (texto.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).slice(0, 12);
    if (palavras.length === 0) return [];
    const consulta = sql`to_tsquery('portuguese', ${palavras.join(' | ')})`;
    // Mesma categoria do chamado sobe no ranking
    const bonus = categoriaId ? sql`case when ${artigos.categoriaId} = ${categoriaId} then 0.5 else 0 end` : sql`0`;
    return this.db.query.artigos.findMany({
      where: and(this.visiveis(u), eq(artigos.status, 'PUBLICADO'), sql`${documento} @@ ${consulta}`),
      columns: { id: true, titulo: true, resumo: true, visibilidade: true },
      orderBy: [desc(sql`ts_rank(${documento}, ${consulta}) + ${bonus}`)],
      limit: 5,
    });
  }

  async detalhar(id: string, u: UsuarioAutenticado) {
    const artigo = await this.db.query.artigos.findFirst({
      where: and(eq(artigos.id, id), this.visiveis(u)),
      with: {
        categoria: { columns: { id: true, nome: true } },
        autor: { columns: { id: true, nome: true } },
        atualizadoPor: { columns: { id: true, nome: true } },
        anexos: { columns: { id: true, nomeOriginal: true, mimeType: true, tamanho: true, criadoEm: true } },
        versoes: {
          columns: { versao: true, titulo: true, criadoEm: true },
          with: { autor: { columns: { nome: true } } },
          orderBy: desc(artigoVersoes.versao),
        },
      },
    });
    if (!artigo) throw new NotFoundException('Artigo não encontrado');
    await this.db
      .update(artigos)
      .set({ visualizacoes: sql`${artigos.visualizacoes} + 1`, atualizadoEm: artigo.atualizadoEm })
      .where(eq(artigos.id, id));
    return artigo;
  }

  async versao(id: string, versao: number, u: UsuarioAutenticado) {
    if (!ehEquipeTi(u.perfil)) throw new ForbiddenException('Histórico de versões é da equipe de TI');
    const v = await this.db.query.artigoVersoes.findFirst({
      where: and(eq(artigoVersoes.artigoId, id), eq(artigoVersoes.versao, versao)),
      with: { autor: { columns: { nome: true } } },
    });
    if (!v) throw new NotFoundException('Versão não encontrada');
    return v;
  }

  async criar(dto: CriarArtigoDto, u: UsuarioAutenticado) {
    await this.validarCategoria(dto.categoriaId);
    const artigo = await this.db.transaction(async (tx) => {
      const [a] = await tx
        .insert(artigos)
        .values({
          titulo: dto.titulo.trim(),
          resumo: dto.resumo?.trim() || null,
          conteudo: dto.conteudo,
          palavrasChave: normalizarPalavras(dto.palavrasChave) ?? '',
          categoriaId: dto.categoriaId ?? null,
          visibilidade: dto.visibilidade ?? 'EQUIPE_TI',
          status: dto.status ?? 'PUBLICADO',
          autorId: u.id,
          atualizadoPorId: u.id,
        })
        .returning();
      await tx.insert(artigoVersoes).values({ artigoId: a.id, versao: 1, titulo: a.titulo, conteudo: a.conteudo, autorId: u.id });
      return a;
    });
    await this.auditoria.registrar({
      usuarioId: u.id,
      acao: 'CRIAR',
      entidade: 'Artigo',
      entidadeId: artigo.id,
      descricao: `Criou o procedimento "${artigo.titulo}" no armário digital`,
    });
    return artigo;
  }

  async atualizar(id: string, dto: AtualizarArtigoDto, u: UsuarioAutenticado) {
    const atual = await this.db.query.artigos.findFirst({ where: eq(artigos.id, id) });
    if (!atual) throw new NotFoundException('Artigo não encontrado');
    if (dto.categoriaId) await this.validarCategoria(dto.categoriaId);

    const titulo = dto.titulo?.trim() ?? atual.titulo;
    const conteudo = dto.conteudo ?? atual.conteudo;
    const novaVersao = titulo !== atual.titulo || conteudo !== atual.conteudo;

    const artigo = await this.db.transaction(async (tx) => {
      const [a] = await tx
        .update(artigos)
        .set({
          titulo,
          conteudo,
          resumo: dto.resumo !== undefined ? dto.resumo.trim() || null : undefined,
          palavrasChave: normalizarPalavras(dto.palavrasChave),
          categoriaId: dto.categoriaId,
          visibilidade: dto.visibilidade,
          status: dto.status,
          atualizadoPorId: u.id,
          ...(novaVersao && { versao: atual.versao + 1 }),
        })
        .where(eq(artigos.id, id))
        .returning();
      if (novaVersao) {
        await tx.insert(artigoVersoes).values({ artigoId: id, versao: a.versao, titulo, conteudo, autorId: u.id });
      }
      return a;
    });

    const acao =
      dto.status === 'ARQUIVADO' && atual.status !== 'ARQUIVADO'
        ? 'Arquivou'
        : novaVersao
          ? `Editou (versão ${artigo.versao})`
          : 'Atualizou';
    await this.auditoria.registrar({
      usuarioId: u.id,
      acao: 'ATUALIZAR',
      entidade: 'Artigo',
      entidadeId: id,
      descricao: `${acao} o procedimento "${artigo.titulo}"`,
    });
    return artigo;
  }

  async anexar(id: string, arquivos: Express.Multer.File[] | undefined, u: UsuarioAutenticado) {
    const artigo = await this.db.query.artigos.findFirst({ where: eq(artigos.id, id) });
    if (!artigo) throw new NotFoundException('Artigo não encontrado');
    return this.anexos.salvar(arquivos, { artigoId: id }, u.id);
  }

  private async validarCategoria(id?: string | null) {
    if (!id) return;
    const c = await this.db.query.categorias.findFirst({ where: eq(categorias.id, id) });
    if (!c?.ativo) throw new BadRequestException('Categoria inválida');
  }
}

// ---------- Rotas ----------

const EQUIPE_TI = ['ADMIN', 'GESTOR_TI', 'TECNICO'] as const;

@Controller('artigos')
export class ArtigosController {
  constructor(private readonly artigos: ArtigosService) {}

  @Get()
  listar(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Query('busca') busca?: string,
    @Query('categoriaId') categoriaId?: string,
    @Query('status') status?: string,
  ) {
    return this.artigos.listar(u, { busca, categoriaId: categoriaId || undefined, status });
  }

  @Get('sugestoes')
  sugestoes(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Query('texto') texto = '',
    @Query('categoriaId') categoriaId?: string,
  ) {
    return this.artigos.sugestoes(u, texto.slice(0, 500), categoriaId || undefined);
  }

  @Get(':id')
  detalhar(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.artigos.detalhar(id, u);
  }

  @Get(':id/versoes/:versao')
  versao(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('versao', ParseIntPipe) versao: number,
    @UsuarioAtual() u: UsuarioAutenticado,
  ) {
    return this.artigos.versao(id, versao, u);
  }

  @Perfis(...EQUIPE_TI)
  @Post()
  criar(@Body() dto: CriarArtigoDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.artigos.criar(dto, u);
  }

  @Perfis(...EQUIPE_TI)
  @Patch(':id')
  atualizar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AtualizarArtigoDto,
    @UsuarioAtual() u: UsuarioAutenticado,
  ) {
    return this.artigos.atualizar(id, dto, u);
  }

  @Perfis(...EQUIPE_TI)
  @Post(':id/anexos')
  @UseInterceptors(
    FilesInterceptor('arquivos', MAX_ARQUIVOS, {
      storage: memoryStorage(),
      limits: { fileSize: LIMITE_ARQUIVO, files: MAX_ARQUIVOS },
    }),
  )
  anexar(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFiles() arquivos: Express.Multer.File[],
    @UsuarioAtual() u: UsuarioAutenticado,
  ) {
    return this.artigos.anexar(id, arquivos, u);
  }
}

@Module({
  controllers: [ArtigosController],
  providers: [ArtigosService],
})
export class ArtigosModule {}
