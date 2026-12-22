import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { AnexosModule } from './anexos/anexos.module';
import { ArtigosModule } from './artigos/artigos.module';
import { AuditoriaModule } from './auditoria/auditoria.module';
import { AuthModule } from './auth/auth.module';
import { ContasModule } from './contas/contas.module';
import { CategoriasModule } from './categorias/categorias.module';
import { ChamadosModule } from './chamados/chamados.module';
import { ClientesModule } from './clientes/clientes.module';
import { AmbienteInterceptor } from './common/ambiente.interceptor';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { IntegracoesModule } from './integracoes/integracoes.module';
import { NotificacoesModule } from './notificacoes/notificacoes.module';
import { PerfisGuard } from './common/guards/perfis.guard';
import { OrganizacaoModule } from './organizacao/organizacao.module';
import { PatrimonioModule } from './patrimonio/patrimonio.module';
import { EstoqueModule } from './estoque/estoque.module';
import { ChatModule } from './chat/chat.module';
import { FornecedoresModule } from './fornecedores/fornecedores.module';
import { HorasModule } from './horas/horas.module';
import { PlantasModule } from './plantas/plantas.module';
import { PreventivasModule } from './preventivas/preventivas.module';
import { RelatoriosModule } from './relatorios/relatorios.module';
import { RotinasModule } from './rotinas/rotinas.module';
import { ComunicadosModule } from './comunicados/comunicados.module';
import { IncidentesModule } from './incidentes/incidentes.module';
import { DbModule } from './db/db.module';
import { TempoRealGatewayModule } from './tempo-real/tempo-real.gateway';
import { TempoRealModule } from './tempo-real/tempo-real.service';
import { SetupModule } from './setup/setup.module';
import { UsuariosModule } from './usuarios/usuarios.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    JwtModule.register({
      global: true,
      secret: process.env.JWT_SECRET,
      signOptions: { expiresIn: (process.env.JWT_EXPIRES_IN ?? '8h') as `${number}h` },
    }),
    DbModule,
    TempoRealModule,
    IntegracoesModule,
    AuditoriaModule,
    SetupModule,
    AuthModule,
    ContasModule,
    ClientesModule,
    OrganizacaoModule,
    UsuariosModule,
    // Fase 2
    NotificacoesModule,
    AnexosModule,
    CategoriasModule,
    ChamadosModule,
    ArtigosModule,
    // Fase 3
    PatrimonioModule,
    EstoqueModule,
    // Fase 4
    ChatModule,
    ComunicadosModule,
    IncidentesModule,
    TempoRealGatewayModule,
    // Fase 5
    PreventivasModule,
    FornecedoresModule,
    HorasModule,
    RelatoriosModule,
    PlantasModule,
    RotinasModule,
  ],
  providers: [
    // Toda rota exige login, exceto as marcadas com @Publico()
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    // Rotas com @Perfis(...) exigem um dos perfis listados
    { provide: APP_GUARD, useClass: PerfisGuard },
    // Depois do login: a requisição inteira roda dentro do ambiente do usuário
    { provide: APP_INTERCEPTOR, useClass: AmbienteInterceptor },
  ],
})
export class AppModule {}
