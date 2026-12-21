import {
  Body,
  Controller,
  Delete,
  Get,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { AnexosModule, LIMITE_ARQUIVO, MAX_ARQUIVOS } from '../anexos/anexos.module';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { UsuarioAtual } from '../common/decorators';
import { UsuarioAutenticado } from '../common/tipos';
import {
  AdicionarMembrosDto,
  CriarCanalDto,
  EditarCanalDto,
  EditarMensagemDto,
  EnviarMensagemDto,
  NovaDiretaDto,
  SilenciarDto,
} from './chat.dto';
import { ChatService } from './chat.service';

@Controller('chat')
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Get('conversas')
  listar(@UsuarioAtual() u: UsuarioAutenticado) {
    return this.chat.listar(u);
  }

  @Get('nao-lidas')
  naoLidas(@UsuarioAtual() u: UsuarioAutenticado) {
    return this.chat.totalNaoLidas(u.id);
  }

  @Get('pessoas')
  pessoas(@UsuarioAtual() u: UsuarioAutenticado, @Query('busca') busca?: string, @Query('canal') canal?: string) {
    return this.chat.pessoas(u, busca?.slice(0, 80), canal);
  }

  @Get('conversas/:id')
  detalhe(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.chat.detalhe(id, u);
  }

  @Get('conversas/:id/mensagens')
  mensagens(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado, @Query('antes') antes?: string) {
    return this.chat.mensagensDe(id, u, antes && !isNaN(Date.parse(antes)) ? antes : undefined);
  }

  @Post('conversas/:id/mensagens')
  @UseInterceptors(
    FilesInterceptor('arquivos', MAX_ARQUIVOS, {
      storage: memoryStorage(),
      limits: { fileSize: LIMITE_ARQUIVO, files: MAX_ARQUIVOS },
    }),
  )
  enviar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EnviarMensagemDto,
    @UploadedFiles() arquivos: Express.Multer.File[] | undefined,
    @UsuarioAtual() u: UsuarioAutenticado,
  ) {
    return this.chat.enviar(id, dto, arquivos, u);
  }

  @Post('conversas/:id/lida')
  lida(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.chat.marcarLida(id, u);
  }

  @Patch('conversas/:id/preferencias')
  silenciar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SilenciarDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.chat.silenciar(id, dto.silenciada, u);
  }

  @Patch('mensagens/:id')
  editar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: EditarMensagemDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.chat.editar(id, dto.texto, u);
  }

  @Delete('mensagens/:id')
  apagar(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.chat.apagar(id, u);
  }

  @Post('diretas')
  direta(@Body() dto: NovaDiretaDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.chat.direta(dto.usuarioId, u);
  }

  @Post('canais')
  criarCanal(@Body() dto: CriarCanalDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.chat.criarCanal(dto, u);
  }

  @Patch('canais/:id')
  editarCanal(@Param('id', ParseUUIDPipe) id: string, @Body() dto: EditarCanalDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.chat.editarCanal(id, dto, u);
  }

  @Post('canais/:id/entrar')
  entrar(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.chat.entrar(id, u);
  }

  @Post('canais/:id/sair')
  sair(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.chat.sair(id, u);
  }

  @Get('canais/:id/membros')
  membros(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.chat.membros(id, u);
  }

  @Post('canais/:id/membros')
  adicionar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AdicionarMembrosDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.chat.adicionar(id, dto.usuarioIds, u);
  }

  @Delete('canais/:id/membros/:usuarioId')
  remover(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('usuarioId', ParseUUIDPipe) usuarioId: string,
    @UsuarioAtual() u: UsuarioAutenticado,
  ) {
    return this.chat.removerMembro(id, usuarioId, u);
  }
}

@Module({
  imports: [AnexosModule, AuditoriaModule],
  controllers: [ChatController],
  providers: [ChatService],
  exports: [ChatService],
})
export class ChatModule {}
