import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { LIMITE_ARQUIVO, MAX_ARQUIVOS } from '../anexos/anexos.module';
import { IsBoolean } from 'class-validator';
import { ChamadoAoVivoInterceptor } from './chamado-ao-vivo.interceptor';

class MarcarChecklistDto {
  @IsBoolean()
  feito: boolean;
}
import { Perfis, UsuarioAtual } from '../common/decorators';
import { UsuarioAutenticado } from '../common/tipos';
import {
  AlterarStatusDto,
  AnexarDto,
  AtribuirDto,
  AtualizarChamadoDto,
  AtualizarSlaDto,
  AvaliarDto,
  ComentarDto,
  CriarChamadoDto,
  VincularArtigoDto,
} from './chamados.dto';
import { ChamadosService, Fila } from './chamados.service';
import { SlaService } from './sla.service';

const FILAS: Fila[] = ['abertos', 'meus', 'sem_tecnico', 'atrasados', 'concluidos', 'todos'];

@UseInterceptors(ChamadoAoVivoInterceptor)
@Controller()
export class ChamadosController {
  constructor(
    private readonly chamados: ChamadosService,
    private readonly sla: SlaService,
  ) {}

  // ---------- SLA ----------

  @Get('sla')
  obterSla() {
    return this.sla.obter();
  }

  @Perfis('ADMIN', 'GESTOR_TI')
  @Put('sla')
  atualizarSla(@Body() dto: AtualizarSlaDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.sla.atualizar(dto, u.id);
  }

  // ---------- Chamados ----------

  @Get('chamados/indicadores')
  indicadores(@UsuarioAtual() u: UsuarioAutenticado) {
    return this.chamados.indicadores(u);
  }

  @Get('chamados')
  listar(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Query('fila') fila?: string,
    @Query('criticidade') criticidade?: string,
    @Query('categoriaId') categoriaId?: string,
    @Query('clienteId') clienteId?: string,
    @Query('busca') busca?: string,
    @Query('pagina') pagina = '1',
  ) {
    return this.chamados.listar(u, {
      fila: FILAS.includes(fila as Fila) ? (fila as Fila) : undefined,
      criticidade: ['BAIXA', 'MEDIA', 'ALTA', 'CRITICA'].includes(criticidade ?? '') ? criticidade : undefined,
      categoriaId: categoriaId || undefined,
      clienteId: clienteId || undefined,
      busca,
      pagina: Math.max(1, Number(pagina) || 1),
    });
  }

  @Post('chamados')
  criar(@Body() dto: CriarChamadoDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.chamados.criar(dto, u);
  }

  @Get('chamados/:id')
  detalhar(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.chamados.detalhar(id, u);
  }

  @Patch('chamados/:id')
  atualizar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AtualizarChamadoDto,
    @UsuarioAtual() u: UsuarioAutenticado,
  ) {
    return this.chamados.atualizar(id, dto, u);
  }

  @Perfis('ADMIN', 'GESTOR_TI', 'TECNICO')
  @Post('chamados/:id/assumir')
  assumir(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.chamados.assumir(id, u);
  }

  @Perfis('ADMIN', 'GESTOR_TI')
  @Post('chamados/:id/atribuir')
  atribuir(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AtribuirDto,
    @UsuarioAtual() u: UsuarioAutenticado,
  ) {
    return this.chamados.atribuir(id, dto.tecnicoId, u);
  }

  @Post('chamados/:id/status')
  alterarStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AlterarStatusDto,
    @UsuarioAtual() u: UsuarioAutenticado,
  ) {
    return this.chamados.alterarStatus(id, dto, u);
  }

  @Post('chamados/:id/comentarios')
  comentar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ComentarDto,
    @UsuarioAtual() u: UsuarioAutenticado,
  ) {
    return this.chamados.comentar(id, dto, u);
  }

  @Post('chamados/:id/avaliacao')
  avaliar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AvaliarDto,
    @UsuarioAtual() u: UsuarioAutenticado,
  ) {
    return this.chamados.avaliar(id, dto, u);
  }

  @Post('chamados/:id/anexos')
  @UseInterceptors(
    FilesInterceptor('arquivos', MAX_ARQUIVOS, {
      storage: memoryStorage(),
      limits: { fileSize: LIMITE_ARQUIVO, files: MAX_ARQUIVOS },
    }),
  )
  anexar(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFiles() arquivos: Express.Multer.File[],
    @Body() dto: AnexarDto,
    @UsuarioAtual() u: UsuarioAutenticado,
  ) {
    return this.chamados.anexar(id, arquivos, dto.interacaoId, u);
  }

  @Patch('chamados/:id/checklist/:indice')
  marcarChecklist(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('indice', ParseIntPipe) indice: number,
    @Body() dto: MarcarChecklistDto,
    @UsuarioAtual() u: UsuarioAutenticado,
  ) {
    return this.chamados.marcarChecklist(id, indice, dto.feito, u);
  }

  @Post('chamados/:id/artigos')
  vincularArtigo(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VincularArtigoDto,
    @UsuarioAtual() u: UsuarioAutenticado,
  ) {
    return this.chamados.vincularArtigo(id, dto.artigoId, u);
  }

  @Delete('chamados/:id/artigos/:artigoId')
  desvincularArtigo(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('artigoId', ParseUUIDPipe) artigoId: string,
    @UsuarioAtual() u: UsuarioAutenticado,
  ) {
    return this.chamados.desvincularArtigo(id, artigoId, u);
  }
}
