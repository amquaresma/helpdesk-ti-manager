import { Body, Controller, Delete, Get, Ip, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { Perfis, UsuarioAtual } from '../common/decorators';
import { UsuarioAutenticado } from '../common/tipos';
import { ImportacaoService } from './importacao.service';
import { LicencasService } from './licencas.service';
import { AnotacaoDto, AtivoDto, AtualizarAtivoDto, ImportarDto, LicencaDto, VincularLicencaDto } from './patrimonio.dto';
import { PatrimonioService } from './patrimonio.service';

const TI = ['ADMIN', 'GESTOR_TI', 'TECNICO'] as const;

@Controller()
export class PatrimonioController {
  constructor(
    private readonly patrimonio: PatrimonioService,
    private readonly importacao: ImportacaoService,
    private readonly licencas: LicencasService,
  ) {}

  // ---------- Equipamentos ----------

  @Get('ativos/tipos')
  tipos() {
    return this.patrimonio.tipos();
  }

  @Get('ativos/resumo')
  resumo(@UsuarioAtual() u: UsuarioAutenticado) {
    return this.patrimonio.resumo(u);
  }

  @Get('ativos/codigo/:codigo')
  porCodigo(@Param('codigo') codigo: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.patrimonio.porCodigo(codigo, u);
  }

  @Perfis(...TI)
  @Post('ativos/importar')
  importar(@Body() dto: ImportarDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.importacao.importar(dto.linhas, dto.simular, dto.clienteId, u);
  }

  @Get('ativos')
  listar(
    @UsuarioAtual() u: UsuarioAutenticado,
    @Query('busca') busca?: string,
    @Query('tipo') tipo?: string,
    @Query('status') status?: string,
    @Query('setorId') setorId?: string,
    @Query('responsavelId') responsavelId?: string,
    @Query('garantia') garantia?: string,
    @Query('clienteId') clienteId?: string,
    @Query('semResponsavel') semResponsavel?: string,
    @Query('pagina') pagina = '1',
  ) {
    return this.patrimonio.listar(u, {
      busca,
      tipo: tipo || undefined,
      status: status || undefined,
      setorId: setorId || undefined,
      responsavelId: responsavelId || undefined,
      garantia,
      clienteId: clienteId || undefined,
      semResponsavel: semResponsavel === 'true',
      pagina: Math.max(1, Number(pagina) || 1),
    });
  }

  @Perfis(...TI)
  @Post('ativos')
  criar(@Body() dto: AtivoDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.patrimonio.criar(dto, u);
  }

  @Get('ativos/:id')
  detalhar(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.patrimonio.detalhar(id, u);
  }

  @Perfis(...TI)
  @Patch('ativos/:id')
  atualizar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AtualizarAtivoDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.patrimonio.atualizar(id, dto, u);
  }

  @Perfis(...TI)
  @Post('ativos/:id/anotacoes')
  anotar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AnotacaoDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.patrimonio.anotar(id, dto.texto, u);
  }

  @Perfis(...TI)
  @Post('ativos/:id/termo')
  gerarTermo(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.patrimonio.gerarTermo(id, u);
  }

  // ---------- Termos ----------

  @Get('termos/meus')
  meusTermos(@UsuarioAtual() u: UsuarioAutenticado) {
    return this.patrimonio.meusTermos(u);
  }

  @Get('termos/:id')
  termo(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.patrimonio.obterTermo(id, u);
  }

  @Post('termos/:id/aceite')
  aceitar(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado, @Ip() ip: string) {
    return this.patrimonio.aceitarTermo(id, u, ip);
  }

  // ---------- Licenças ----------

  @Perfis(...TI)
  @Get('licencas')
  listarLicencas(@UsuarioAtual() u: UsuarioAutenticado) {
    return this.licencas.listar(u);
  }

  @Perfis(...TI)
  @Get('licencas/:id')
  licenca(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.licencas.detalhar(id, u);
  }

  @Post('licencas')
  criarLicenca(@Body() dto: LicencaDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.licencas.salvar(null, dto, u);
  }

  @Patch('licencas/:id')
  atualizarLicenca(@Param('id', ParseUUIDPipe) id: string, @Body() dto: LicencaDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.licencas.salvar(id, dto, u);
  }

  @Post('licencas/:id/chave')
  revelarChave(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.licencas.revelarChave(id, u);
  }

  @Post('licencas/:id/ativos')
  vincular(@Param('id', ParseUUIDPipe) id: string, @Body() dto: VincularLicencaDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.licencas.vincular(id, dto.ativoId, u);
  }

  @Delete('licencas/:id/ativos/:ativoId')
  desvincular(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('ativoId', ParseUUIDPipe) ativoId: string,
    @UsuarioAtual() u: UsuarioAutenticado,
  ) {
    return this.licencas.desvincular(id, ativoId, u);
  }
}
