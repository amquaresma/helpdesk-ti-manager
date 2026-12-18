import { BadRequestException, Body, Controller, Get, Global, Module, Post, Put } from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { cifrar, decifrar } from '../common/cripto';
import { Perfis, UsuarioAtual } from '../common/decorators';
import { UsuarioAutenticado } from '../common/tipos';
import { perfil, Perfil } from '../db/schema';
import { EmailService } from './email.service';
import { LdapService } from './ldap.service';
import { ConfigEmail, ConfigLdap, ParametrosService } from './parametros.service';

// ---------- DTOs ----------

class GruposDto {
  @IsOptional() @IsString() @MaxLength(500) ADMIN?: string;
  @IsOptional() @IsString() @MaxLength(500) GESTOR_TI?: string;
  @IsOptional() @IsString() @MaxLength(500) TECNICO?: string;
  @IsOptional() @IsString() @MaxLength(500) GESTOR?: string;
}

class LdapDto {
  @IsBoolean() ativo: boolean;

  @ValidateIf((o) => o.ativo || o.url)
  @Matches(/^ldaps?:\/\/[^\s]+$/i, { message: 'Endereço deve começar com ldap:// ou ldaps://' })
  url: string;

  @IsString() @MaxLength(500) bindDn: string;

  /** Só manda quando quer trocar. Vazio/ausente = mantém a senha salva. */
  @IsOptional() @IsString() @MaxLength(500) senha?: string;

  @IsString() @MaxLength(500) baseDn: string;
  @IsIn(['sAMAccountName', 'uid']) atributoLogin: 'sAMAccountName' | 'uid';
  @IsBoolean() ignorarCertificado: boolean;
  @IsBoolean() criarUsuarios: boolean;
  @IsIn(perfil.enumValues) perfilPadrao: Perfil;

  @ValidateNested() @Type(() => GruposDto) grupos: GruposDto;

  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() clienteId?: string | null;
}

class TestarLdapDto extends LdapDto {
  @IsOptional() @IsString() @MaxLength(200) loginTeste?: string;
  @IsOptional() @IsString() @MaxLength(500) senhaTeste?: string;
}

class EmailDto {
  @IsBoolean() ativo: boolean;
  @IsString() @MaxLength(255) host: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(65535) porta: number;
  @IsBoolean() seguro: boolean;
  @IsString() @MaxLength(255) usuario: string;
  @IsOptional() @IsString() @MaxLength(500) senha?: string;
  @IsString() @MaxLength(255) remetente: string;

  @ValidateIf((o) => !!o.urlSistema)
  @Matches(/^https?:\/\/[^\s]+$/i, { message: 'Endereço do sistema deve começar com http:// ou https://' })
  urlSistema: string;

  @IsBoolean() ignorarCertificado: boolean;
}

class TestarEmailDto extends EmailDto {
  @IsEmail({}, { message: 'Informe um e-mail válido para o teste' }) para: string;
}

class ChamadosConfigDto {
  @Type(() => Number) @IsInt() @Min(0) @Max(60) fecharResolvidosAposDias: number;
}

// ---------- Rotas ----------

@Controller('integracoes')
export class IntegracoesController {
  constructor(
    private readonly parametros: ParametrosService,
    private readonly ldap: LdapService,
    private readonly email: EmailService,
    private readonly auditoria: AuditoriaService,
  ) {}

  /** Senha que vale para a operação: a nova, se veio; senão a salva. */
  private async senha(chave: 'ldap' | 'email', nova?: string) {
    if (nova) return nova;
    return decifrar((await this.parametros.obter(chave)).senhaCifrada);
  }

  // ----- AD / LDAP -----

  @Perfis('ADMIN')
  @Get('ldap')
  async obterLdap() {
    return ParametrosService.publico(await this.parametros.obter('ldap'));
  }

  @Perfis('ADMIN')
  @Put('ldap')
  async salvarLdap(@Body() dto: LdapDto, @UsuarioAtual() u: UsuarioAutenticado) {
    const atual = await this.parametros.obter('ldap');
    const { senha, ...resto } = dto;
    const cfg: ConfigLdap = {
      ...resto,
      url: dto.url?.trim() ?? '',
      bindDn: dto.bindDn.trim(),
      baseDn: dto.baseDn.trim(),
      senhaCifrada: senha ? cifrar(senha) : atual.senhaCifrada,
    };
    if (cfg.ativo && (!cfg.url || !cfg.bindDn || !cfg.baseDn || !cfg.senhaCifrada)) {
      throw new BadRequestException('Para ativar, preencha endereço, conta de serviço, senha e DN base');
    }
    await this.parametros.salvar('ldap', cfg);
    await this.auditoria.registrar({
      usuarioId: u.id,
      acao: 'ATUALIZAR',
      entidade: 'Integracao',
      entidadeId: 'ldap',
      descricao: `${cfg.ativo ? 'Ativou' : 'Salvou (desativado)'} o login de rede em ${cfg.url || '—'}${senha ? ' e trocou a senha da conta de serviço' : ''}`,
    });
    return ParametrosService.publico(cfg);
  }

  @Perfis('ADMIN')
  @Post('ldap/testar')
  async testarLdap(@Body() dto: TestarLdapDto) {
    const { senha, loginTeste, senhaTeste, ...resto } = dto;
    if (!dto.url?.trim() || !dto.bindDn?.trim() || !dto.baseDn?.trim()) {
      throw new BadRequestException('Preencha endereço, conta de serviço e DN base para testar');
    }
    return this.ldap.testar(
      { ...resto, url: dto.url.trim(), bindDn: dto.bindDn.trim(), baseDn: dto.baseDn.trim() },
      await this.senha('ldap', senha),
      loginTeste?.trim() || undefined,
      senhaTeste || undefined,
    );
  }

  // ----- E-mail -----

  @Perfis('ADMIN')
  @Get('email')
  async obterEmail() {
    return ParametrosService.publico(await this.parametros.obter('email'));
  }

  @Perfis('ADMIN')
  @Put('email')
  async salvarEmail(@Body() dto: EmailDto, @UsuarioAtual() u: UsuarioAutenticado) {
    const atual = await this.parametros.obter('email');
    const { senha, ...resto } = dto;
    const cfg: ConfigEmail = {
      ...resto,
      host: dto.host.trim(),
      usuario: dto.usuario.trim(),
      remetente: dto.remetente.trim(),
      urlSistema: dto.urlSistema?.trim().replace(/\/$/, '') ?? '',
      senhaCifrada: senha ? cifrar(senha) : atual.senhaCifrada,
    };
    if (cfg.ativo && !cfg.host) throw new BadRequestException('Para ativar, informe o servidor de e-mail');
    await this.parametros.salvar('email', cfg);
    await this.auditoria.registrar({
      usuarioId: u.id,
      acao: 'ATUALIZAR',
      entidade: 'Integracao',
      entidadeId: 'email',
      descricao: `${cfg.ativo ? 'Ativou' : 'Salvou (desativado)'} o envio de e-mails por ${cfg.host || '—'}`,
    });
    return ParametrosService.publico(cfg);
  }

  @Perfis('ADMIN')
  @Post('email/testar')
  async testarEmail(@Body() dto: TestarEmailDto) {
    const { senha, para, ...resto } = dto;
    if (!dto.host?.trim()) throw new BadRequestException('Informe o servidor de e-mail para testar');
    return this.email.testar({ ...resto, host: dto.host.trim() }, await this.senha('email', senha), para);
  }

  // ----- Atendimento -----

  @Get('chamados')
  obterChamados() {
    return this.parametros.obter('chamados');
  }

  @Perfis('ADMIN', 'GESTOR_TI')
  @Put('chamados')
  async salvarChamados(@Body() dto: ChamadosConfigDto, @UsuarioAtual() u: UsuarioAutenticado) {
    const cfg = await this.parametros.salvar('chamados', { fecharResolvidosAposDias: dto.fecharResolvidosAposDias });
    await this.auditoria.registrar({
      usuarioId: u.id,
      acao: 'ATUALIZAR',
      entidade: 'Integracao',
      entidadeId: 'chamados',
      descricao: dto.fecharResolvidosAposDias
        ? `Definiu o fechamento automático de resolvidos em ${dto.fecharResolvidosAposDias} dia(s)`
        : 'Desligou o fechamento automático de resolvidos',
    });
    return cfg;
  }
}

@Global()
@Module({
  controllers: [IntegracoesController],
  providers: [ParametrosService, LdapService, EmailService],
  exports: [ParametrosService, LdapService, EmailService],
})
export class IntegracoesModule {}
