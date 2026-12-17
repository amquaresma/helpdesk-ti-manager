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

const { artigos, artigoVersoes, categorias, chamados, clientes, configuracao, interacoes, salas, setores, unidades, usuarios } = schema;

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
      const criados = await tx.insert(usuarios).values([
        { ...base, nome: 'Admin Demo', email: 'admin@demo.local', perfil: 'ADMIN', cargo: 'Administrador do sistema', status: 'DISPONIVEL', setorId: ti.id, salaId: salaTi.id },
        { ...base, nome: 'Carlos Mendes', email: 'carlos@demo.local', perfil: 'GESTOR_TI', cargo: 'Coordenador de TI', status: 'DISPONIVEL', setorId: ti.id, salaId: salaTi.id },
        { ...base, nome: 'Ana Oliveira', email: 'ana@demo.local', perfil: 'TECNICO', cargo: 'Infraestrutura', status: 'EM_ATENDIMENTO', statusMensagem: 'Impressora do Financeiro', setorId: ti.id },
        { ...base, nome: 'Lucas Ferreira', email: 'lucas@demo.local', perfil: 'TECNICO', cargo: 'Helpdesk', status: 'DISPONIVEL', setorId: ti.id, salaId: salaTi.id },
        { ...base, nome: 'Rafael Santos', email: 'rafael@demo.local', perfil: 'TECNICO', cargo: 'Redes', status: 'EM_DESLOCAMENTO', statusMensagem: 'Indo para a filial' },
        { ...base, nome: 'Juliana Costa', email: 'juliana@demo.local', perfil: 'GESTOR', cargo: 'Gerente de RH', status: 'DISPONIVEL', clienteId: cliente.id, setorId: rh.id, salaId: salaRh.id },
        { ...base, nome: 'João Silva', email: 'joao@demo.local', perfil: 'COLABORADOR', cargo: 'Analista de RH', status: 'DISPONIVEL', clienteId: cliente.id, setorId: rh.id, salaId: salaRh.id },
      ]).returning();
      const pessoa = (email: string) => criados.find((u) => u.email === email)!;

      // ---------- Fase 2: procedimentos e chamados de exemplo ----------
      const cats = await tx.select().from(categorias);
      const cat = (inicio: string) => cats.find((c) => c.nome.startsWith(inicio))?.id ?? null;

      const procedimentos = [
        {
          titulo: 'Impressora com papel atolado',
          resumo: 'Como retirar papel preso sem danificar o rolo',
          palavrasChave: 'impressora, atolamento, papel preso',
          categoriaId: cat('Impressoras'),
          visibilidade: 'TODOS' as const,
          conteudo: '## Sintoma\nA impressora para no meio e mostra luz laranja.\n\n## Solução\n1. Desligue a impressora da tomada\n2. Abra a tampa traseira\n3. Puxe o papel **devagar**, no sentido da saída\n4. Feche a tampa e ligue de novo\n\n> **Atenção:** nunca use objetos metálicos para puxar o papel.',
        },
        {
          titulo: 'Computador lento ao iniciar',
          resumo: 'Verificações rápidas antes de chamar a TI',
          palavrasChave: 'lentidão, lento, travando, inicialização',
          categoriaId: cat('Computadores'),
          visibilidade: 'TODOS' as const,
          conteudo: '## Antes de abrir chamado\n1. Reinicie o computador (não só bloquear a tela)\n2. Feche abas e programas que não está usando\n3. Veja se há atualizações do Windows pendentes\n\nSe continuar lento, abra um chamado informando o número de patrimônio.',
        },
        {
          titulo: 'Desbloqueio de conta no Active Directory',
          resumo: 'Procedimento interno da equipe de TI',
          palavrasChave: 'senha, bloqueio, conta, ad, active directory',
          categoriaId: cat('Acessos'),
          visibilidade: 'EQUIPE_TI' as const,
          conteudo: '## Passos\n1. Abra *Usuários e Computadores do AD*\n2. Localize a conta\n3. Aba **Conta** → marque *Desbloquear conta*\n4. Confirme a identidade do usuário antes de redefinir a senha',
        },
      ];
      for (const p of procedimentos) {
        const autor = pessoa('lucas@demo.local');
        const [a] = await tx.insert(artigos).values({ ...p, autorId: autor.id, atualizadoPorId: autor.id }).returning();
        await tx.insert(artigoVersoes).values({ artigoId: a.id, versao: 1, titulo: a.titulo, conteudo: a.conteudo, autorId: autor.id });
      }

      const hora = 60 * 60 * 1000;
      const exemplos = [
        { titulo: 'Impressora do Financeiro não imprime', descricao: 'Fica com a luz laranja piscando desde cedo.', criticidade: 'ALTA' as const, categoriaId: cat('Impressoras'), solicitante: 'joao@demo.local', tecnico: 'ana@demo.local', status: 'EM_ATENDIMENTO' as const, horasAtras: 3, prazoH: 8 },
        { titulo: 'Sem acesso à pasta compartilhada do RH', descricao: 'Aparece "acesso negado" ao abrir a pasta RH na rede.', criticidade: 'MEDIA' as const, categoriaId: cat('Acessos'), solicitante: 'juliana@demo.local', tecnico: null, status: 'ABERTO' as const, horasAtras: 1, prazoH: 24 },
        { titulo: 'Internet caindo na filial', descricao: 'A conexão cai a cada 10 minutos na Recepção.', criticidade: 'CRITICA' as const, categoriaId: cat('Rede'), solicitante: 'juliana@demo.local', tecnico: null, status: 'ABERTO' as const, horasAtras: 5, prazoH: 4 },
      ];
      for (const e of exemplos) {
        const criadoEm = new Date(Date.now() - e.horasAtras * hora);
        const solicitante = pessoa(e.solicitante);
        const [c] = await tx.insert(chamados).values({
          titulo: e.titulo, descricao: e.descricao, criticidade: e.criticidade, status: e.status,
          categoriaId: e.categoriaId, tentouReiniciar: 'SIM', clienteId: cliente.id,
          solicitanteId: solicitante.id, abertoPorId: solicitante.id, setorId: solicitante.setorId, salaId: solicitante.salaId,
          tecnicoId: e.tecnico ? pessoa(e.tecnico).id : null,
          primeiraRespostaEm: e.tecnico ? new Date(criadoEm.getTime() + 0.5 * hora) : null,
          prazoResposta: new Date(criadoEm.getTime() + hora), prazoSolucao: new Date(criadoEm.getTime() + e.prazoH * hora),
          criadoEm,
        }).returning();
        await tx.insert(interacoes).values({ chamadoId: c.id, autorId: solicitante.id, tipo: 'SISTEMA', texto: 'Chamado aberto', criadoEm });
      }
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
