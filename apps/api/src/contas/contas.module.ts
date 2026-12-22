import { Body, Controller, Delete, Get, Headers, HttpCode, Ip, Module, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ContaAtual, DaConta, Perfis, Publico, UsuarioAtual } from '../common/decorators';
import { ContaAutenticada, UsuarioAutenticado } from '../common/tipos';
import { CriarEspacoDto } from '../setup/setup.dto';
import { SetupModule } from '../setup/setup.module';
import { SetupService } from '../setup/setup.service';
import {
  AtualizarContaDto,
  CadastroDto,
  ConviteDto,
  EsqueciDto,
  LerNotificacoesDto,
  LoginContaDto,
  RedefinirDto,
  SenhaContaDto,
} from './contas.dto';
import { ContasService } from './contas.service';

const slugOk = (s: string) => s.slice(0, 60);

/** A conta da pessoa na plataforma: vale para todos os espaços. */
@Controller('conta')
export class ContaController {
  constructor(
    private readonly contas: ContasService,
    private readonly setup: SetupService,
  ) {}

  @Publico()
  @Post('login')
  @HttpCode(200)
  login(@Body() dto: LoginContaDto) {
    return this.contas.login(dto.login, dto.senha, dto.espaco);
  }

  @Publico()
  @Post('cadastro')
  cadastro(@Body() dto: CadastroDto, @Ip() ip: string) {
    return this.contas.cadastro(dto, ip);
  }

  @Publico()
  @Post('esqueci-senha')
  @HttpCode(200)
  esqueci(@Body() dto: EsqueciDto, @Ip() ip: string, @Headers('origin') origem?: string) {
    return this.contas.esqueci(dto.email, ip, origem);
  }

  @Publico()
  @Post('redefinir-senha')
  @HttpCode(200)
  redefinir(@Body() dto: RedefinirDto) {
    return this.contas.redefinir(dto.token, dto.novaSenha);
  }

  @Publico()
  @Get('convites/:codigo')
  verConvite(@Param('codigo') codigo: string) {
    return this.contas.verConvite(codigo.slice(0, 40));
  }

  @DaConta()
  @Get()
  obter(@ContaAtual() c: ContaAutenticada) {
    return this.contas.obter(c.id);
  }

  @DaConta()
  @Patch()
  atualizar(@ContaAtual() c: ContaAutenticada, @Body() dto: AtualizarContaDto) {
    return this.contas.atualizar(c.id, dto);
  }

  @DaConta()
  @Patch('senha')
  senha(@ContaAtual() c: ContaAutenticada, @Body() dto: SenhaContaDto) {
    return this.contas.trocarSenha(c, dto);
  }

  @DaConta()
  @Get('primeiros-passos')
  primeirosPassos(@ContaAtual() c: ContaAutenticada) {
    return this.contas.primeirosPassos(c.id);
  }

  @DaConta()
  @Post('espacos')
  criarEspaco(@ContaAtual() c: ContaAutenticada, @Body() dto: CriarEspacoDto, @Ip() ip: string) {
    return this.setup.criarParaConta(c.id, dto, ip);
  }

  @DaConta()
  @Post('espacos/:slug/entrar')
  @HttpCode(200)
  entrar(@ContaAtual() c: ContaAutenticada, @Param('slug') slug: string, @Ip() ip: string) {
    return this.contas.entrar(c.id, slugOk(slug), ip);
  }

  @DaConta()
  @Delete('espacos/:slug')
  sair(@ContaAtual() c: ContaAutenticada, @Param('slug') slug: string) {
    return this.contas.sair(c.id, slugOk(slug));
  }

  @DaConta()
  @Post('convites/:codigo/aceitar')
  @HttpCode(200)
  aceitar(@ContaAtual() c: ContaAutenticada, @Param('codigo') codigo: string, @Ip() ip: string) {
    return this.contas.aceitarConvite(c.id, codigo.slice(0, 40), ip);
  }

  @DaConta()
  @Get('notificacoes')
  notificacoes(@ContaAtual() c: ContaAutenticada) {
    return this.contas.notificacoesGlobais(c.id);
  }

  @DaConta()
  @Post('notificacoes/ler')
  @HttpCode(200)
  lerNotificacoes(@ContaAtual() c: ContaAutenticada, @Body() dto: LerNotificacoesDto) {
    return this.contas.lerNotificacoes(c.id, dto.itens);
  }
}

/** Links de convite do espaço (de dentro dele). */
@Controller('convites')
@Perfis('ADMIN', 'GESTOR_TI')
export class ConvitesController {
  constructor(private readonly contas: ContasService) {}

  @Get()
  listar() {
    return this.contas.listarConvites();
  }

  @Post()
  criar(@Body() dto: ConviteDto, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.contas.criarConvite(dto, u.id);
  }

  @Delete(':id')
  desativar(@Param('id', ParseUUIDPipe) id: string, @UsuarioAtual() u: UsuarioAutenticado) {
    return this.contas.desativarConvite(id, u.id);
  }
}

@Module({
  imports: [AuthModule, SetupModule],
  controllers: [ContaController, ConvitesController],
  providers: [ContasService],
})
export class ContasModule {}
