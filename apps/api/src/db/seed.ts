/**
 * Dados de demonstração para desenvolvimento (modo INTERNO).
 * Rode com: npm run db:seed   (depois de subir a API uma vez ou rodar db:migrate)
 * Não roda se o setup já tiver sido feito.
 * Todos os usuários usam a senha: senha1234
 */
import 'dotenv/config';
import * as bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

const { clientes, configuracao, salas, setores, unidades, usuarios } = schema;

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = drizzle(pool, { schema });

  try {
    const config = await db.query.configuracao.findFirst({ where: eq(configuracao.id, 1) });
    if (config?.setupConcluido) {
      console.log('Setup já concluído — seed ignorado.');
      return;
    }

    const senhaHash = await bcrypt.hash('senha1234', 10);

    await db.transaction(async (tx) => {
      await tx.insert(configuracao).values({
        id: 1,
        nomeOrganizacao: 'Empresa Demo',
        modo: 'INTERNO',
        setupConcluido: true,
      });
      const [cliente] = await tx
        .insert(clientes)
        .values({ nome: 'Empresa Demo', principal: true })
        .returning();

      const [matriz, filial] = await tx
        .insert(unidades)
        .values([
          { clienteId: cliente.id, nome: 'Matriz — São Paulo', endereco: 'Av. Exemplo, 100' },
          { clienteId: cliente.id, nome: 'Filial — Santo André' },
        ])
        .returning();

      const [ti, rh, financeiro, administrativo] = await tx
        .insert(setores)
        .values([
          { unidadeId: matriz.id, nome: 'TI' },
          { unidadeId: matriz.id, nome: 'RH' },
          { unidadeId: matriz.id, nome: 'Financeiro' },
          { unidadeId: filial.id, nome: 'Administrativo' },
        ])
        .returning();

      const [salaTi, salaRh] = await tx
        .insert(salas)
        .values([
          { setorId: ti.id, nome: 'Sala de TI', andar: '2º' },
          { setorId: rh.id, nome: 'Sala 01', andar: '1º' },
          { setorId: financeiro.id, nome: 'Sala 02', andar: '1º' },
          { setorId: administrativo.id, nome: 'Recepção', andar: 'Térreo' },
        ])
        .returning();

      const agora = new Date();
      const base = { senhaHash, statusAtualizadoEm: agora };
      await tx.insert(usuarios).values([
        { ...base, nome: 'Admin Demo', email: 'admin@demo.local', perfil: 'ADMIN', cargo: 'Administrador do sistema', status: 'DISPONIVEL', setorId: ti.id, salaId: salaTi.id },
        { ...base, nome: 'Carlos Mendes', email: 'carlos@demo.local', perfil: 'GESTOR_TI', cargo: 'Coordenador de TI', status: 'DISPONIVEL', setorId: ti.id, salaId: salaTi.id },
        { ...base, nome: 'Ana Oliveira', email: 'ana@demo.local', perfil: 'TECNICO', cargo: 'Infraestrutura', status: 'EM_ATENDIMENTO', statusMensagem: 'Impressora do Financeiro', setorId: ti.id },
        { ...base, nome: 'Lucas Ferreira', email: 'lucas@demo.local', perfil: 'TECNICO', cargo: 'Helpdesk', status: 'DISPONIVEL', setorId: ti.id, salaId: salaTi.id },
        { ...base, nome: 'Rafael Santos', email: 'rafael@demo.local', perfil: 'TECNICO', cargo: 'Redes', status: 'EM_DESLOCAMENTO', statusMensagem: 'Indo para a filial' },
        { ...base, nome: 'Juliana Costa', email: 'juliana@demo.local', perfil: 'GESTOR', cargo: 'Gerente de RH', status: 'DISPONIVEL', clienteId: cliente.id, setorId: rh.id, salaId: salaRh.id },
        { ...base, nome: 'João Silva', email: 'joao@demo.local', perfil: 'COLABORADOR', cargo: 'Analista de RH', status: 'DISPONIVEL', clienteId: cliente.id, setorId: rh.id, salaId: salaRh.id },
      ]);
    });

    console.log('Seed concluído. Login: admin@demo.local / senha1234');
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
