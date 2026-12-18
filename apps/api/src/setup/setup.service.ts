import { ConflictException, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { AuthService } from '../auth/auth.service';
import { ParametrosService } from '../integracoes/parametros.service';
import { Db, InjectDb } from '../db/db.module';
import { clientes, configuracao, ModoOperacao, usuarios } from '../db/schema';
import { AtualizarConfiguracaoDto, ConcluirSetupDto } from './setup.dto';

@Injectable()
export class SetupService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly auth: AuthService,
    private readonly auditoria: AuditoriaService,
    private readonly parametros: ParametrosService,
  ) {}

  private buscarConfig() {
    return this.db.query.configuracao.findFirst({ where: eq(configuracao.id, 1) });
  }

  async status() {
    const config = await this.buscarConfig();
    if (!config?.setupConcluido) return { setupConcluido: false as const };
    return {
      setupConcluido: true as const,
      nomeOrganizacao: config.nomeOrganizacao,
      modo: config.modo,
      corPrimaria: config.corPrimaria,
      logoUrl: config.logoUrl,
      /** A tela de login muda o rótulo para "e-mail ou usuário de rede" */
      loginRede: (await this.parametros.obter('ldap')).ativo,
    };
  }

  /**
   * Primeira execução: grava a configuração, cria o cliente principal
   * (modo INTERNO) e o administrador. Só pode rodar uma vez.
   */
  async concluir(dto: ConcluirSetupDto) {
    const senhaHash = await AuthService.hashSenha(dto.admin.senha);
    const nome = dto.nomeOrganizacao.trim();

    const adminId = await this.db.transaction(async (tx) => {
      // Trava a linha de configuração para evitar dois setups simultâneos
      const [existente] = await tx
        .select()
        .from(configuracao)
        .where(eq(configuracao.id, 1))
        .for('update');
      if (existente?.setupConcluido) throw new ConflictException('O sistema já foi configurado');

      const valores = {
        nomeOrganizacao: nome,
        modo: dto.modo,
        corPrimaria: dto.corPrimaria ?? '#2563eb',
        setupConcluido: true,
      };
      await tx
        .insert(configuracao)
        .values({ id: 1, ...valores })
        .onConflictDoUpdate({ target: configuracao.id, set: valores });

      if (dto.modo === 'INTERNO') {
        await tx.insert(clientes).values({ nome, principal: true });
      }

      const [admin] = await tx
        .insert(usuarios)
        .values({
          nome: dto.admin.nome.trim(),
          email: dto.admin.email.trim().toLowerCase(),
          senhaHash,
          perfil: 'ADMIN',
          status: 'DISPONIVEL',
          statusAtualizadoEm: new Date(),
        })
        .returning({ id: usuarios.id });
      return admin.id;
    });

    await this.auditoria.registrar({
      usuarioId: adminId,
      acao: 'SETUP',
      entidade: 'Configuracao',
      entidadeId: '1',
      descricao: `Instalou o sistema para "${nome}" no modo ${dto.modo === 'MSP' ? 'MSP' : 'TI interna'}`,
      dados: { modo: dto.modo, nomeOrganizacao: nome },
    });

    return this.auth.emitirSessao(adminId);
  }

  async atualizar(dto: AtualizarConfiguracaoDto, usuarioId: string) {
    const [config] = await this.db
      .update(configuracao)
      .set({ ...dto, nomeOrganizacao: dto.nomeOrganizacao?.trim() })
      .where(eq(configuracao.id, 1))
      .returning();
    await this.auditoria.registrar({
      usuarioId,
      acao: 'ATUALIZAR',
      entidade: 'Configuracao',
      entidadeId: '1',
      descricao: 'Alterou a configuração da organização',
      dados: dto,
    });
    return config;
  }

  async modo(): Promise<ModoOperacao> {
    return (await this.buscarConfig())?.modo ?? 'INTERNO';
  }
}
