/**
 * Dados de demonstração para desenvolvimento (modo INTERNO).
 * Rode com: npm run db:seed   (depois de subir a API uma vez ou rodar db:migrate)
 * Cria o ambiente "demo". Modo único: não roda se já existir um ambiente.
 * Todos os usuários usam a senha: senha1234
 */
import 'dotenv/config';
import * as bcrypt from 'bcryptjs';
import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { criarCanaisPadrao, incluirEmCanaisAutomaticos } from '../chat/canais-padrao';
import { CATEGORIAS_PADRAO, SLA_PADRAO } from './dados-padrao';
import * as schema from './schema';

const { artigos, artigoVersoes, ativoHistorico, ativos, categorias, chamados, clientes, ambientes, slaCriticidade, estoqueMovimentacoes, interacoes, itensEstoque, licencaAtivos, licencas, salas, setores, unidades, usuarios, conversas, mensagens, comunicados, comunicadoLeituras, incidentes, incidenteAtualizacoes, fornecedores, contratos, contratoVinculos, escalacoes, planosPreventiva, apontamentos } = schema;

/** Mesmo passo da migration 0008: usuários sem conta ganham a sua (a senha passa para a conta). */
async function vincularContas(pool: Pool) {
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query('alter table usuarios no force row level security');
    await c.query(`insert into contas (email, nome, origem, senha_hash, criado_em)
      select distinct on (lower(email)) lower(email), nome, 'LOCAL', senha_hash, criado_em from usuarios
       where conta_id is null and origem_auth = 'LOCAL' and email not like '%@sem-email.local'
       order by lower(email), (senha_hash is null), criado_em
      on conflict do nothing`);
    await c.query(`update usuarios u set conta_id = c.id from contas c
      where u.conta_id is null and c.origem = 'LOCAL' and lower(u.email) = lower(c.email)`);
    await c.query(`insert into conta_espacos (conta_id, ambiente_id, usuario_id)
      select conta_id, ambiente_id, id from usuarios where conta_id is not null on conflict do nothing`);
    await c.query('alter table usuarios force row level security');
    await c.query('commit');
  } catch (e) {
    await c.query('rollback');
    throw e;
  } finally {
    c.release();
  }
}

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = drizzle(pool, { schema });

  try {
    const multi = process.env.MODO_AMBIENTES === 'multi';
    const existente = await db.query.ambientes.findFirst({ where: multi ? eq(ambientes.slug, 'demo') : undefined });
    if (existente) {
      console.log(multi ? 'O ambiente "demo" já existe — seed ignorado.' : 'Já existe um ambiente — seed ignorado.');
      return;
    }

    const senhaHash = await bcrypt.hash('senha1234', 10);

    await db.transaction(async (tx) => {
      const [amb] = await tx
        .insert(ambientes)
        .values({ slug: 'demo', nome: 'Empresa Demo', modo: 'INTERNO' })
        .returning({ id: ambientes.id });
      // Tudo o que vem depois é gravado dentro do ambiente "demo"
      await tx.execute(sql`select set_config('app.ambiente_id', ${amb.id}, true)`);
      await tx.insert(slaCriticidade).values(SLA_PADRAO);
      await tx.insert(categorias).values(CATEGORIAS_PADRAO);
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
      // Chat: #equipe-ti e #geral, com todo mundo dentro
      await criarCanaisPadrao(tx, cliente.id);
      for (const u of criados) await incluirEmCanaisAutomaticos(tx, u.id);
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

      // ---------- Fase 3: patrimônio, estoque e licença ----------
      const umAno = new Date(Date.now() + 365 * 864e5).toISOString().slice(0, 10);
      const em20dias = new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10);
      const equipamentos = await tx
        .insert(ativos)
        .values([
          { tipo: 'Notebook', marca: 'Dell', modelo: 'Latitude 5440', patrimonio: 'PAT-0101', numeroSerie: 'DL5440-001', hostname: 'DEMO-RH-01', status: 'EM_USO', clienteId: cliente.id, responsavelId: pessoa('joao@demo.local').id, setorId: rh.id, salaId: salaRh.id, garantiaAte: umAno, valorAquisicao: '4599.90', dataAquisicao: '2025-03-10' },
          { tipo: 'Notebook', marca: 'Lenovo', modelo: 'ThinkPad E14', patrimonio: 'PAT-0102', numeroSerie: 'LNE14-777', hostname: 'DEMO-RH-02', status: 'EM_USO', clienteId: cliente.id, responsavelId: pessoa('juliana@demo.local').id, setorId: rh.id, salaId: salaRh.id, garantiaAte: em20dias },
          { tipo: 'Impressora', marca: 'HP', modelo: 'LaserJet M428', patrimonio: 'PAT-0150', numeroSerie: 'HPM428-55', status: 'EM_USO', clienteId: cliente.id, setorId: financeiro.id },
          { tipo: 'Monitor', marca: 'LG', modelo: '24MK430', status: 'DISPONIVEL', clienteId: cliente.id, setorId: ti.id, salaId: salaTi.id },
          { tipo: 'Switch', marca: 'TP-Link', modelo: 'TL-SG1024', hostname: 'SW-MATRIZ-01', status: 'EM_USO', clienteId: cliente.id, setorId: ti.id, salaId: salaTi.id },
        ])
        .returning();
      for (const a of equipamentos) {
        await tx.insert(ativoHistorico).values({ ativoId: a.id, tipo: 'CADASTRO', texto: 'Cadastrado (dados de demonstração)', autorId: pessoa('carlos@demo.local').id });
      }
      const impressora = equipamentos.find((a) => a.tipo === 'Impressora')!;

      const [m365] = await tx.insert(licencas).values({ nome: 'Microsoft 365 Business Standard', fabricante: 'Microsoft', tipo: 'ASSINATURA', quantidade: 10, validade: umAno }).returning();
      await tx.insert(licencaAtivos).values(equipamentos.filter((a) => a.tipo === 'Notebook').map((a) => ({ licencaId: m365.id, ativoId: a.id })));

      const itens = await tx
        .insert(itensEstoque)
        .values([
          { nome: 'SSD 480GB SATA', categoria: 'Armazenamento', quantidade: 4, estoqueMinimo: 2, localizacao: 'Armário 2, prateleira B' },
          { nome: 'Mouse USB', categoria: 'Periféricos', quantidade: 12, estoqueMinimo: 5, localizacao: 'Armário 1' },
          { nome: 'Teclado USB ABNT2', categoria: 'Periféricos', quantidade: 6, estoqueMinimo: 3, localizacao: 'Armário 1' },
          { nome: 'Toner HP 58A', categoria: 'Suprimentos', quantidade: 1, estoqueMinimo: 3, localizacao: 'Armário 3' },
          { nome: 'Cabo de rede Cat6 (2 m)', categoria: 'Rede', quantidade: 20, estoqueMinimo: 10, localizacao: 'Armário 2' },
        ])
        .returning();
      for (const i of itens) {
        await tx.insert(estoqueMovimentacoes).values({ itemId: i.id, tipo: 'ENTRADA', quantidade: i.quantidade, saldoApos: i.quantidade, motivo: 'Saldo inicial', usuarioId: pessoa('carlos@demo.local').id });
      }

      const hora = 60 * 60 * 1000;
      const exemplos = [
        { titulo: 'Impressora do Financeiro não imprime', descricao: 'Fica com a luz laranja piscando desde cedo.', criticidade: 'ALTA' as const, categoriaId: cat('Impressoras'), solicitante: 'joao@demo.local', tecnico: 'ana@demo.local', status: 'EM_ATENDIMENTO' as const, horasAtras: 3, prazoH: 8 },
        { titulo: 'Sem acesso à pasta compartilhada do RH', descricao: 'Aparece "acesso negado" ao abrir a pasta RH na rede.', criticidade: 'MEDIA' as const, categoriaId: cat('Acessos'), solicitante: 'juliana@demo.local', tecnico: null, status: 'ABERTO' as const, horasAtras: 1, prazoH: 24 },
        { titulo: 'Internet caindo na filial', descricao: 'A conexão cai a cada 10 minutos na Recepção.', criticidade: 'CRITICA' as const, categoriaId: cat('Rede'), solicitante: 'juliana@demo.local', tecnico: null, status: 'ABERTO' as const, horasAtras: 5, prazoH: 4 },
      ];
      let internetFilial: string | null = null;
      for (const e of exemplos) {
        const criadoEm = new Date(Date.now() - e.horasAtras * hora);
        const solicitante = pessoa(e.solicitante);
        const [c] = await tx.insert(chamados).values({
          ativoId: e.titulo.startsWith('Impressora') ? impressora.id : null,
          titulo: e.titulo, descricao: e.descricao, criticidade: e.criticidade, status: e.status,
          categoriaId: e.categoriaId, tentouReiniciar: 'SIM', clienteId: cliente.id,
          solicitanteId: solicitante.id, abertoPorId: solicitante.id, setorId: solicitante.setorId, salaId: solicitante.salaId,
          tecnicoId: e.tecnico ? pessoa(e.tecnico).id : null,
          primeiraRespostaEm: e.tecnico ? new Date(criadoEm.getTime() + 0.5 * hora) : null,
          prazoResposta: new Date(criadoEm.getTime() + hora), prazoSolucao: new Date(criadoEm.getTime() + e.prazoH * hora),
          criadoEm,
        }).returning();
        await tx.insert(interacoes).values({ chamadoId: c.id, autorId: solicitante.id, tipo: 'SISTEMA', texto: 'Chamado aberto', criadoEm });
        if (e.titulo === 'Internet caindo na filial') internetFilial = c.id;
      }

      // ---------- Fase 4: chat, comunicado e incidente de exemplo ----------
      const canal = async (nome: string) => (await tx.query.conversas.findFirst({ where: eq(conversas.nome, nome) }))!.id;
      const minutos = (m: number) => new Date(Date.now() - m * 60_000);
      const [geral, equipeTi] = [await canal('geral'), await canal('equipe-ti')];
      await tx.insert(mensagens).values([
        { conversaId: geral, autorId: pessoa('carlos@demo.local').id, texto: 'Bom dia, pessoal! Lembrando que a troca de senhas é na sexta. Qualquer dúvida, é só chamar aqui.', criadoEm: minutos(180) },
        { conversaId: geral, autorId: pessoa('juliana@demo.local').id, texto: 'Obrigada, Carlos! A internet da filial está bem instável hoje, já abri chamado.', criadoEm: minutos(170) },
        { conversaId: equipeTi, autorId: pessoa('ana@demo.local').id, texto: 'Estou na impressora do Financeiro, deve ser o fusor.', criadoEm: minutos(60) },
        { conversaId: equipeTi, autorId: pessoa('rafael@demo.local').id, texto: 'Chegando na filial agora para olhar o link.', criadoEm: minutos(20) },
      ]);
      await tx.update(conversas).set({ ultimaMensagemEm: minutos(170) }).where(eq(conversas.id, geral));
      await tx.update(conversas).set({ ultimaMensagemEm: minutos(20) }).where(eq(conversas.id, equipeTi));

      const [com] = await tx.insert(comunicados).values({
        titulo: 'Troca obrigatória de senhas na sexta-feira',
        conteudo: '## O que muda\n\nNa **sexta-feira** todas as senhas de rede vão expirar.\n\n- Ao ligar o computador, o sistema pede a senha nova\n- Mínimo de 10 caracteres, com letras e números\n- Não reutilize as últimas 5 senhas\n\nDúvidas: abra um chamado na categoria *Acessos e senhas*.',
        importancia: 'IMPORTANTE', alcance: 'CLIENTE', clienteId: cliente.id, exigeConfirmacao: true, fixado: true,
        autorId: pessoa('carlos@demo.local').id, publicadoEm: minutos(200),
      }).returning();
      await tx.insert(comunicadoLeituras).values(
        criados.filter((u) => u.email !== 'carlos@demo.local').map((u) => ({
          comunicadoId: com.id, usuarioId: u.id,
          ...(u.perfil !== 'COLABORADOR' && u.perfil !== 'GESTOR' && { lidoEm: minutos(150), confirmadoEm: minutos(150) }),
        })),
      );

      const [inc] = await tx.insert(incidentes).values({
        titulo: 'Internet instável na filial', descricao: 'O link da filial está caindo a cada poucos minutos. Rafael está indo até lá.',
        status: 'IDENTIFICADO', criticidade: 'ALTA', abertoPorId: pessoa('carlos@demo.local').id, criadoEm: minutos(120),
      }).returning();
      await tx.insert(incidenteAtualizacoes).values([
        { incidenteId: inc.id, autorId: pessoa('carlos@demo.local').id, status: 'INVESTIGANDO', texto: inc.descricao, criadoEm: minutos(120) },
        { incidenteId: inc.id, autorId: pessoa('rafael@demo.local').id, status: 'IDENTIFICADO', texto: 'Roteador da filial superaquecendo. Trocando por um reserva do estoque.', criadoEm: minutos(15) },
      ]);
      if (internetFilial) await tx.update(chamados).set({ incidenteId: inc.id }).where(eq(chamados.id, internetFilial));

      // ---------- Fase 5: histórico para os relatórios ----------
      const dia = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
      const historico = [
        ['Mouse parou de funcionar', 'Computadores', 'BAIXA', 'joao@demo.local', 'lucas@demo.local', 27, 2, 5],
        ['Esqueci a senha do e-mail', 'Acessos', 'MEDIA', 'joao@demo.local', 'lucas@demo.local', 24, 0.5, 5],
        ['Notebook não liga', 'Computadores', 'ALTA', 'juliana@demo.local', 'ana@demo.local', 21, 6, 4],
        ['Instalar leitor de PDF', 'Sistemas', 'BAIXA', 'joao@demo.local', 'lucas@demo.local', 18, 3, null],
        ['Impressora imprimindo manchado', 'Impressoras', 'MEDIA', 'juliana@demo.local', 'ana@demo.local', 14, 30, 3],
        ['Wi-Fi não conecta na sala 01', 'Rede', 'MEDIA', 'joao@demo.local', 'rafael@demo.local', 10, 4, 5],
        ['Acesso ao sistema de folha', 'Acessos', 'ALTA', 'juliana@demo.local', 'lucas@demo.local', 6, 1, 4],
        ['Teclado com teclas falhando', 'Computadores', 'BAIXA', 'joao@demo.local', 'ana@demo.local', 3, 5, null],
      ] as const;
      for (const [titulo, categoria, criticidade, sol, tec, diasAtras, horasSolucao, nota] of historico) {
        const criadoEm = new Date(Date.now() - diasAtras * 864e5);
        const resolvidoEm = new Date(criadoEm.getTime() + horasSolucao * hora);
        const s = pessoa(sol);
        const [c] = await tx.insert(chamados).values({
          titulo, descricao: titulo + '.', criticidade, categoriaId: cat(categoria), tentouReiniciar: 'SIM', clienteId: cliente.id,
          solicitanteId: s.id, abertoPorId: s.id, setorId: s.setorId, salaId: s.salaId, tecnicoId: pessoa(tec).id,
          status: 'FECHADO', criadoEm, primeiraRespostaEm: new Date(criadoEm.getTime() + 0.25 * hora), resolvidoEm, fechadoEm: new Date(resolvidoEm.getTime() + 2 * hora),
          prazoResposta: new Date(criadoEm.getTime() + hora), prazoSolucao: new Date(criadoEm.getTime() + (criticidade === 'ALTA' ? 8 : criticidade === 'MEDIA' ? 24 : 72) * hora),
          avaliacaoNota: nota,
        }).returning();
        await tx.insert(interacoes).values({ chamadoId: c.id, autorId: s.id, tipo: 'SISTEMA', texto: 'Chamado aberto', criadoEm });
        await tx.insert(apontamentos).values({ chamadoId: c.id, clienteId: cliente.id, tecnicoId: pessoa(tec).id, data: resolvidoEm.toISOString().slice(0, 10), minutos: Math.min(240, Math.max(15, Math.round(horasSolucao * 20))), descricao: 'Atendimento: ' + titulo.toLowerCase() });
      }

      // ---------- Fase 5: fornecedores, contratos e escalação ----------
      const [operadora, locadora] = await tx.insert(fornecedores).values([
        { nome: 'Conecta Telecom', servicos: 'Link de internet dedicado', telefone: '0800 000 0000', suporte: '0800 000 0000 (24 h) · informar o código do circuito', contatoNome: 'Gerente de conta' },
        { nome: 'Imprime Bem Locações', servicos: 'Locação e manutenção de impressoras', email: 'suporte@imprimebem.exemplo', telefone: '(11) 4000-0000', suporte: 'suporte@imprimebem.exemplo' },
      ]).returning();
      const responsavel = pessoa('carlos@demo.local').id;
      const [link, locacao] = await tx.insert(contratos).values([
        { fornecedorId: operadora.id, titulo: 'Link dedicado 200 Mb — Filial', numero: 'CT-2025-014', tipo: 'TELECOM', valorMensal: '499.90', inicio: dia(-340), fim: dia(25), avisoDias: 30, slaHoras: 6, responsavelId: responsavel },
        { fornecedorId: locadora.id, titulo: 'Locação de impressoras', numero: 'LOC-88', tipo: 'LOCACAO', valorMensal: '890.00', inicio: dia(-200), fim: dia(530), renovacaoAutomatica: true, slaHoras: 24, responsavelId: responsavel },
      ]).returning();
      await tx.insert(contratoVinculos).values({ contratoId: locacao.id, ativoId: impressora.id });
      if (internetFilial) {
        await tx.insert(escalacoes).values({ chamadoId: internetFilial, fornecedorId: operadora.id, contratoId: link.id, protocolo: '2026-778812', abertoEm: minutos(100), autorId: pessoa('rafael@demo.local').id });
      }

      // ---------- Fase 5: preventiva e horas ----------
      await tx.insert(planosPreventiva).values({
        titulo: 'Limpeza e revisão dos notebooks', tipoAtivo: 'Notebook', clienteId: cliente.id, frequencia: 'MESES', intervalo: 6,
        proximaEm: dia(10), antecedenciaDias: 3, criticidade: 'BAIXA', categoriaId: cat('Computadores'), tecnicoId: pessoa('ana@demo.local').id,
        instrucoes: 'Agende com o usuário. Leve pincel, ar comprimido e pasta térmica.',
        checklist: ['Limpeza interna (ventoinha e dissipador)', 'Verificar saúde do SSD', 'Windows Update e antivírus em dia', 'Conferir etiqueta de patrimônio'],
        criadoPorId: responsavel,
      });
      await tx.insert(apontamentos).values({ clienteId: cliente.id, tecnicoId: pessoa('rafael@demo.local').id, data: dia(-2), minutos: 120, descricao: 'Organização do rack da Sala de TI' });
    });

    // Cada pessoa de exemplo vira uma conta da plataforma (e-mail + senha valem em qualquer espaço)
    await vincularContas(pool);
    console.log('Seed concluído. Login: admin@demo.local / senha1234');
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
