import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Type } from 'class-transformer';
import { IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import { randomUUID } from 'node:crypto';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { AnexosModule, LIMITE_ARQUIVO } from '../anexos/anexos.module';
import { Armazenamento } from '../anexos/armazenamento';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { Perfis, UsuarioAtual } from '../common/decorators';
import { ehEquipeTi, PERFIS_EQUIPE_TI, UsuarioAutenticado } from '../common/tipos';
import { ambienteAtual, depoisDeConfirmar, seDesfizer } from '../db/contexto';
import { Db, InjectDb } from '../db/db.module';
import { ativos, chamados, plantaMarcadores, plantas, salas, setores, unidades } from '../db/schema';

type Planta = typeof plantas.$inferSelect;

/**
 * Lê largura e altura dos primeiros bytes da imagem (PNG, JPEG ou WebP).
 * Também serve de verificação: o que não for uma dessas imagens é recusado (nada de SVG com script).
 */
export function dimensoesImagem(b: Buffer): { tipo: string; largura: number; altura: number } | null {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47 && b.toString('ascii', 12, 16) === 'IHDR') {
    return { tipo: 'image/png', largura: b.readUInt32BE(16), altura: b.readUInt32BE(20) };
  }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const marca = b[i + 1];
      const tam = b.readUInt16BE(i + 2);
      // SOF0..SOF15, menos DHT (C4), JPG (C8) e DAC (CC)
      if (marca >= 0xc0 && marca <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marca)) {
        return { tipo: 'image/jpeg', altura: b.readUInt16BE(i + 5), largura: b.readUInt16BE(i + 7) };
      }
      i += 2 + tam;
    }
    return null;
  }
  if (b.length > 30 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const bloco = b.toString('ascii', 12, 16);
    if (bloco === 'VP8X') return { tipo: 'image/webp', largura: 1 + b.readUIntLE(24, 3), altura: 1 + b.readUIntLE(27, 3) };
    if (bloco === 'VP8 ') return { tipo: 'image/webp', largura: b.readUInt16LE(26) & 0x3fff, altura: b.readUInt16LE(28) & 0x3fff };
    if (bloco === 'VP8L') {
      const v = b.readUInt32LE(21);
      return { tipo: 'image/webp', largura: (v & 0x3fff) + 1, altura: ((v >> 14) & 0x3fff) + 1 };
    }
  }
  return null;
}

export class PlantaDto {
  @IsUUID() unidadeId: string;
  @IsString() @MinLength(1) @MaxLength(80) nome: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(999) ordem?: number;
}

export class AtualizarPlantaDto {
  @IsOptional() @IsUUID() unidadeId?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(80) nome?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(999) ordem?: number;
}

export class MarcadorDto {
  @IsOptional() @IsUUID() salaId?: string;
  @IsOptional() @IsUUID() ativoId?: string;
  @Type(() => Number) @IsNumber() @Min(0) @Max(1) x: number;
  @Type(() => Number) @IsNumber() @Min(0) @Max(1) y: number;
}

export class MoverMarcadorDto {
  @Type(() => Number) @IsNumber() @Min(0) @Max(1) x: number;
  @Type(() => Number) @IsNumber() @Min(0) @Max(1) y: number;
}

const ABERTOS = ['ABERTO', 'EM_ATENDIMENTO', 'AGUARDANDO_SOLICITANTE'] as const;

/**
 * Planta baixa: imagem do andar com salas e equipamentos marcados.
 * Todo mundo da organização vê (ajuda a achar "a impressora do corredor"); a TI monta.
 * Marcadores mostram quantos chamados estão em aberto ali.
 */
@Injectable()
export class PlantasService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly armazenamento: Armazenamento,
    private readonly auditoria: AuditoriaService,
  ) {}

  private async unidadeVisivel(unidadeId: string, u: UsuarioAutenticado) {
    const un = await this.db.query.unidades.findFirst({ where: eq(unidades.id, unidadeId) });
    if (!un) throw new NotFoundException('Unidade não encontrada');
    if (!ehEquipeTi(u.perfil) && un.clienteId !== u.clienteId) throw new NotFoundException('Unidade não encontrada');
    return un;
  }

  private async buscar(id: string, u: UsuarioAutenticado) {
    const p = await this.db.query.plantas.findFirst({ where: eq(plantas.id, id) });
    if (!p) throw new NotFoundException('Planta não encontrada');
    const un = await this.unidadeVisivel(p.unidadeId, u);
    return { p, un };
  }

  async listar(u: UsuarioAutenticado) {
    const linhas = await this.db
      .select({
        p: plantas,
        unidade: unidades.nome,
        clienteId: unidades.clienteId,
        marcadores: sql<number>`(select count(*)::int from ${plantaMarcadores} m where m.planta_id = ${plantas.id})`,
        abertos: sql<number>`(
          select count(*)::int from ${chamados} c where c.status in ('ABERTO','EM_ATENDIMENTO','AGUARDANDO_SOLICITANTE') and (
            c.sala_id in (select m.sala_id from ${plantaMarcadores} m where m.planta_id = ${plantas.id})
            or c.ativo_id in (select m.ativo_id from ${plantaMarcadores} m where m.planta_id = ${plantas.id})))`,
      })
      .from(plantas)
      .innerJoin(unidades, eq(unidades.id, plantas.unidadeId))
      .where(ehEquipeTi(u.perfil) ? undefined : eq(unidades.clienteId, u.clienteId!))
      .orderBy(asc(unidades.nome), asc(plantas.ordem), asc(plantas.nome));
    return linhas.map((l) => {
      const { imagemCaminho: _c, ...p } = l.p;
      return { ...p, unidade: l.unidade, clienteId: l.clienteId, marcadores: l.marcadores, chamadosAbertos: l.abertos };
    });
  }

  async detalhe(id: string, u: UsuarioAutenticado) {
    const { p, un } = await this.buscar(id, u);
    const ti = ehEquipeTi(u.perfil);
    const ms = await this.db.query.plantaMarcadores.findMany({
      where: eq(plantaMarcadores.plantaId, id),
      with: {
        sala: { columns: { id: true, nome: true, andar: true }, with: { setor: { columns: { id: true, nome: true } } } },
        ativo: {
          columns: { id: true, codigo: true, tipo: true, marca: true, modelo: true, status: true, hostname: true, patrimonio: true },
        },
      },
    });
    const salaIds = ms.flatMap((m) => (m.salaId ? [m.salaId] : []));
    const ativoIds = ms.flatMap((m) => (m.ativoId ? [m.ativoId] : []));
    const contar = async (col: typeof chamados.salaId | typeof chamados.ativoId, ids: string[]) => {
      if (!ids.length) return new Map<string, { abertos: number; criticos: number }>();
      const r = await this.db
        .select({
          id: col,
          abertos: sql<number>`count(*)::int`,
          criticos: sql<number>`count(*) filter (where ${chamados.criticidade} in ('CRITICA','ALTA'))::int`,
        })
        .from(chamados)
        .where(and(inArray(col, ids), inArray(chamados.status, [...ABERTOS])))
        .groupBy(col);
      return new Map(r.map((x) => [x.id as string, { abertos: x.abertos, criticos: x.criticos }]));
    };
    const porSala = await contar(chamados.salaId, salaIds);
    const porAtivo = await contar(chamados.ativoId, ativoIds);
    const { imagemCaminho: _c, ...planta } = p;
    return {
      ...planta,
      unidade: { id: un.id, nome: un.nome, clienteId: un.clienteId },
      podeEditar: ti,
      marcadores: ms.map((m) => ({
        id: m.id,
        x: Number(m.x),
        y: Number(m.y),
        sala: m.sala ? { id: m.sala.id, nome: m.sala.nome, andar: m.sala.andar, setor: m.sala.setor?.nome ?? null } : null,
        // Quem não é da TI vê o básico do equipamento, sem patrimônio/hostname
        ativo: m.ativo
          ? ti
            ? m.ativo
            : { id: m.ativo.id, codigo: m.ativo.codigo, tipo: m.ativo.tipo, marca: m.ativo.marca, modelo: m.ativo.modelo, status: m.ativo.status }
          : null,
        chamadosAbertos: (m.salaId ? porSala.get(m.salaId) : porAtivo.get(m.ativoId!)) ?? { abertos: 0, criticos: 0 },
      })),
    };
  }

  async imagem(id: string, u: UsuarioAutenticado, res: Response) {
    const { p } = await this.buscar(id, u);
    const conteudo = await this.armazenamento.ler(p.imagemCaminho);
    if (!conteudo) throw new NotFoundException('A imagem não está mais no armazenamento');
    res.setHeader('Content-Type', p.imagemTipo);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    conteudo.on('error', () => res.destroy()).pipe(res);
  }

  private async gravarImagem(arquivo: Express.Multer.File | undefined) {
    if (!arquivo) throw new BadRequestException('Envie a imagem da planta');
    const d = dimensoesImagem(arquivo.buffer);
    if (!d) throw new BadRequestException('Use uma imagem PNG, JPG ou WebP');
    if (d.largura < 100 || d.altura < 100 || d.largura > 12000 || d.altura > 12000) {
      throw new BadRequestException('Imagem com tamanho fora do esperado (entre 100 e 12.000 pixels por lado)');
    }
    const ext = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp' }[d.tipo];
    const caminho = `${ambienteAtual()}/plantas/${randomUUID()}${ext}`;
    await this.armazenamento.gravar(caminho, arquivo.buffer, d.tipo);
    seDesfizer(() => void this.armazenamento.apagar(caminho));
    return { imagemCaminho: caminho, imagemTipo: d.tipo, largura: d.largura, altura: d.altura };
  }

  async criar(dto: PlantaDto, arquivo: Express.Multer.File | undefined, u: UsuarioAutenticado) {
    await this.unidadeVisivel(dto.unidadeId, u);
    const img = await this.gravarImagem(arquivo);
    const [p] = await this.db
      .insert(plantas)
      .values({ unidadeId: dto.unidadeId, nome: dto.nome.trim(), ordem: dto.ordem ?? 0, ...img })
      .returning();
    await this.auditoria.registrar({ usuarioId: u.id, acao: 'CRIAR', entidade: 'Planta', entidadeId: p.id, descricao: `Adicionou a planta "${p.nome}"` });
    return this.detalhe(p.id, u);
  }

  async atualizar(id: string, dto: AtualizarPlantaDto, u: UsuarioAutenticado) {
    const { p } = await this.buscar(id, u);
    if (dto.unidadeId && dto.unidadeId !== p.unidadeId) {
      const nova = await this.unidadeVisivel(dto.unidadeId, u);
      const atual = await this.db.query.unidades.findFirst({ where: eq(unidades.id, p.unidadeId) });
      if (nova.clienteId !== atual?.clienteId) throw new BadRequestException('A unidade nova é de outro cliente');
    }
    await this.db.update(plantas).set({ unidadeId: dto.unidadeId, nome: dto.nome?.trim(), ordem: dto.ordem }).where(eq(plantas.id, id));
    return this.detalhe(id, u);
  }

  /** Troca a imagem (planta reformada) mantendo os marcadores. */
  async trocarImagem(id: string, arquivo: Express.Multer.File | undefined, u: UsuarioAutenticado) {
    const { p } = await this.buscar(id, u);
    const img = await this.gravarImagem(arquivo);
    await this.db.update(plantas).set(img).where(eq(plantas.id, id));
    depoisDeConfirmar(() => void this.armazenamento.apagar(p.imagemCaminho));
    return this.detalhe(id, u);
  }

  async remover(id: string, u: UsuarioAutenticado) {
    const { p } = await this.buscar(id, u);
    await this.db.delete(plantas).where(eq(plantas.id, id));
    depoisDeConfirmar(() => void this.armazenamento.apagar(p.imagemCaminho));
    await this.auditoria.registrar({ usuarioId: u.id, acao: 'REMOVER', entidade: 'Planta', entidadeId: id, descricao: `Removeu a planta "${p.nome}"` });
    return { ok: true };
  }

  /** Marca sala ou equipamento. Se já estava em outra planta (ou outro ponto), muda de lugar. */
  async marcar(id: string, dto: MarcadorDto, u: UsuarioAutenticado) {
    const { un } = await this.buscar(id, u);
    if (!!dto.salaId === !!dto.ativoId) throw new BadRequestException('Escolha uma sala OU um equipamento');
    if (dto.salaId) {
      const s = await this.db
        .select({ clienteId: unidades.clienteId })
        .from(salas)
        .innerJoin(setores, eq(setores.id, salas.setorId))
        .innerJoin(unidades, eq(unidades.id, setores.unidadeId))
        .where(eq(salas.id, dto.salaId));
      if (!s.length || s[0].clienteId !== un.clienteId) throw new BadRequestException('Sala inválida para esta planta');
      await this.db.delete(plantaMarcadores).where(eq(plantaMarcadores.salaId, dto.salaId));
    } else {
      const a = await this.db.query.ativos.findFirst({ where: eq(ativos.id, dto.ativoId!) });
      if (!a || a.clienteId !== un.clienteId || a.status === 'DESCARTADO') throw new BadRequestException('Equipamento inválido para esta planta');
      await this.db.delete(plantaMarcadores).where(eq(plantaMarcadores.ativoId, dto.ativoId!));
    }
    await this.db.insert(plantaMarcadores).values({ plantaId: id, salaId: dto.salaId ?? null, ativoId: dto.ativoId ?? null, x: dto.x, y: dto.y });
    return this.detalhe(id, u);
  }

  async mover(marcadorId: string, dto: MoverMarcadorDto, u: UsuarioAutenticado) {
    const m = await this.db.query.plantaMarcadores.findFirst({ where: eq(plantaMarcadores.id, marcadorId) });
    if (!m) throw new NotFoundException('Marcador não encontrado');
    await this.buscar(m.plantaId, u);
    await this.db.update(plantaMarcadores).set({ x: dto.x, y: dto.y }).where(eq(plantaMarcadores.id, marcadorId));
    return { ok: true };
  }

  async desmarcar(marcadorId: string, u: UsuarioAutenticado) {
    const m = await this.db.query.plantaMarcadores.findFirst({ where: eq(plantaMarcadores.id, marcadorId) });
    if (!m) throw new NotFoundException('Marcador não encontrado');
    await this.buscar(m.plantaId, u);
    await this.db.delete(plantaMarcadores).where(eq(plantaMarcadores.id, marcadorId));
    return this.detalhe(m.plantaId, u);
  }

  /** "Ver na planta" a partir da ficha do equipamento ou da sala. */
  async localizar(f: { ativoId?: string; salaId?: string }, u: UsuarioAutenticado) {
    if (!f.ativoId && !f.salaId) throw new BadRequestException('Informe o equipamento ou a sala');
    const m = await this.db.query.plantaMarcadores.findFirst({
      where: f.ativoId ? eq(plantaMarcadores.ativoId, f.ativoId) : eq(plantaMarcadores.salaId, f.salaId!),
    });
    const nada = { plantaId: null, marcadorId: null };
    if (!m) return nada;
    try {
      await this.buscar(m.plantaId, u);
    } catch {
      return nada;
    }
    return { plantaId: m.plantaId, marcadorId: m.id };
  }

  /** O que dá para marcar nesta planta (salas e equipamentos do mesmo cliente). */
  async opcoes(id: string, u: UsuarioAutenticado, busca?: string) {
    const { un } = await this.buscar(id, u);
    const termo = busca?.trim() ? `%${busca.trim()}%` : null;
    const listaSalas = await this.db
      .select({ id: salas.id, nome: salas.nome, andar: salas.andar, setor: setores.nome, unidade: unidades.nome })
      .from(salas)
      .innerJoin(setores, eq(setores.id, salas.setorId))
      .innerJoin(unidades, eq(unidades.id, setores.unidadeId))
      .where(and(eq(unidades.clienteId, un.clienteId), eq(salas.ativo, true), termo ? sql`(${salas.nome} ilike ${termo} or ${setores.nome} ilike ${termo})` : undefined))
      .orderBy(sql`${unidades.id} = ${un.id} desc`, asc(setores.nome), asc(salas.nome))
      .limit(50);
    const listaAtivos = await this.db
      .select({ id: ativos.id, codigo: ativos.codigo, tipo: ativos.tipo, marca: ativos.marca, modelo: ativos.modelo })
      .from(ativos)
      .where(
        and(
          eq(ativos.clienteId, un.clienteId),
          sql`${ativos.status} <> 'DESCARTADO'`,
          termo
            ? sql`(${ativos.tipo} ilike ${termo} or ${ativos.modelo} ilike ${termo} or ${ativos.hostname} ilike ${termo} or 'AT-' || lpad(${ativos.codigo}::text, 5, '0') ilike ${termo})`
            : undefined,
        ),
      )
      .orderBy(asc(ativos.tipo), asc(ativos.codigo))
      .limit(50);
    return { salas: listaSalas, ativos: listaAtivos };
  }

  exigirTi(u: UsuarioAutenticado) {
    if (!ehEquipeTi(u.perfil)) throw new ForbiddenException('Só a equipe de TI monta as plantas');
  }
}

const UPLOAD = FileInterceptor('imagem', { storage: memoryStorage(), limits: { fileSize: LIMITE_ARQUIVO, files: 1 } });

@Controller('plantas')
export class PlantasController {
  constructor(private readonly plantas: PlantasService) {}

  @Get()
  listar(@UsuarioAtual() u: UsuarioAutenticado) {
    return this.plantas.listar(u);
  }

  @Get('localizar')
  localizar(@UsuarioAtual() u: UsuarioAutenticado, @Query('ativo') ativoId?: string, @Query('sala') salaId?: string) {
    const uuid = (v?: string) => (v && /^[0-9a-f-]{36}$/i.test(v) ? v : undefined);
    return this.plantas.localizar({ ativoId: uuid(ativoId), salaId: uuid(salaId) }, u);
  }

  @Get(':id')
  detalhe(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.plantas.detalhe(id, u);
  }

  @Get(':id/imagem')
  imagem(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado, @Res() res: Response) {
    return this.plantas.imagem(id, u, res);
  }

  @Get(':id/opcoes')
  @Perfis(...PERFIS_EQUIPE_TI)
  opcoes(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado, @Query('busca') busca?: string) {
    return this.plantas.opcoes(id, u, busca?.slice(0, 60));
  }

  @Post()
  @Perfis(...PERFIS_EQUIPE_TI)
  @UseInterceptors(UPLOAD)
  criar(@Body() dto: PlantaDto, @UploadedFile() imagem: Express.Multer.File | undefined, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.plantas.criar(dto, imagem, u);
  }

  @Patch(':id')
  @Perfis(...PERFIS_EQUIPE_TI)
  atualizar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AtualizarPlantaDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.plantas.atualizar(id, dto, u);
  }

  @Post(':id/imagem')
  @Perfis(...PERFIS_EQUIPE_TI)
  @UseInterceptors(UPLOAD)
  trocarImagem(@Param('id', ParseUUIDPipe) id: string, @UploadedFile() imagem: Express.Multer.File | undefined, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.plantas.trocarImagem(id, imagem, u);
  }

  @Delete(':id')
  @Perfis('ADMIN', 'GESTOR_TI')
  remover(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.plantas.remover(id, u);
  }

  @Post(':id/marcadores')
  @Perfis(...PERFIS_EQUIPE_TI)
  marcar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: MarcadorDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.plantas.marcar(id, dto, u);
  }

  @Patch('marcadores/:id')
  @Perfis(...PERFIS_EQUIPE_TI)
  mover(@Param('id', ParseUUIDPipe) id: string, @Body() dto: MoverMarcadorDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.plantas.mover(id, dto, u);
  }

  @Delete('marcadores/:id')
  @Perfis(...PERFIS_EQUIPE_TI)
  desmarcar(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.plantas.desmarcar(id, u);
  }
}

@Module({
  imports: [AnexosModule, AuditoriaModule],
  controllers: [PlantasController],
  providers: [PlantasService],
})
export class PlantasModule {}
