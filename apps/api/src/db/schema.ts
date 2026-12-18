/**
 * Fase 1 — Fundação: configuração, clientes, estrutura organizacional, usuários e auditoria.
 *
 * Regra central do modo MSP:
 *   - A tabela `clientes` SEMPRE existe.
 *   - Modo INTERNO: existe um único cliente (principal = true), escondido da interface.
 *   - Modo MSP: cada empresa atendida é um cliente.
 *   - Equipe de TI (ADMIN, GESTOR_TI, TECNICO) tem clienteId = null e atende todos.
 *   - GESTOR e COLABORADOR pertencem sempre a um cliente.
 *
 * Depois de mudar este arquivo: npm run db:generate (cria a migration) e npm run db:migrate.
 */
import { relations, sql } from 'drizzle-orm';
import {
  AnyPgColumn,
  bigserial,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

// ---------- Enums ----------

export const modoOperacao = pgEnum('modo_operacao', ['INTERNO', 'MSP']);

export const perfil = pgEnum('perfil', [
  'ADMIN', //       administra o sistema inteiro
  'GESTOR_TI', //   coordena a equipe de TI
  'TECNICO', //     atende chamados
  'GESTOR', //      chefia de setor / responsável do cliente
  'COLABORADOR', // abre chamados e usa o portal
]);

export const statusDisponibilidade = pgEnum('status_disponibilidade', [
  'DISPONIVEL',
  'OCUPADO',
  'EM_ATENDIMENTO',
  'EM_DESLOCAMENTO',
  'AUSENTE',
  'OFFLINE',
]);

export const origemAuth = pgEnum('origem_auth', ['LOCAL', 'LDAP']);

export type ModoOperacao = (typeof modoOperacao.enumValues)[number];
export type Perfil = (typeof perfil.enumValues)[number];
export type StatusDisponibilidade = (typeof statusDisponibilidade.enumValues)[number];

// ---------- Colunas comuns ----------

const datas = {
  criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  atualizadoEm: timestamp('atualizado_em', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

// ---------- Tabelas ----------

/** Linha única (id = 1) com a configuração da instalação. */
export const configuracao = pgTable('configuracao', {
  id: integer('id').primaryKey().default(1),
  nomeOrganizacao: text('nome_organizacao').notNull(),
  modo: modoOperacao('modo').notNull(),
  corPrimaria: text('cor_primaria').notNull().default('#2563eb'),
  logoUrl: text('logo_url'),
  setupConcluido: boolean('setup_concluido').notNull().default(false),
  ...datas,
});

export const clientes = pgTable('clientes', {
  id: uuid('id').primaryKey().defaultRandom(),
  nome: text('nome').notNull(),
  documento: text('documento'), // CNPJ, opcional
  ativo: boolean('ativo').notNull().default(true),
  principal: boolean('principal').notNull().default(false), // cliente único do modo INTERNO
  ...datas,
});

export const unidades = pgTable(
  'unidades',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    clienteId: uuid('cliente_id')
      .notNull()
      .references(() => clientes.id, { onDelete: 'cascade' }),
    nome: text('nome').notNull(),
    endereco: text('endereco'),
    ativo: boolean('ativo').notNull().default(true),
    ...datas,
  },
  (t) => [uniqueIndex('unidades_cliente_nome_uq').on(t.clienteId, t.nome)],
);

export const setores = pgTable(
  'setores',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    unidadeId: uuid('unidade_id')
      .notNull()
      .references(() => unidades.id, { onDelete: 'cascade' }),
    nome: text('nome').notNull(),
    ativo: boolean('ativo').notNull().default(true),
    ...datas,
  },
  (t) => [uniqueIndex('setores_unidade_nome_uq').on(t.unidadeId, t.nome)],
);

export const salas = pgTable(
  'salas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    setorId: uuid('setor_id')
      .notNull()
      .references(() => setores.id, { onDelete: 'cascade' }),
    nome: text('nome').notNull(),
    andar: text('andar'),
    ativo: boolean('ativo').notNull().default(true),
    ...datas,
  },
  (t) => [uniqueIndex('salas_setor_nome_uq').on(t.setorId, t.nome)],
);

export const usuarios = pgTable(
  'usuarios',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    nome: text('nome').notNull(),
    email: text('email').notNull().unique(),
    senhaHash: text('senha_hash'), // null quando o login é via LDAP
    origemAuth: origemAuth('origem_auth').notNull().default('LOCAL'),
    usuarioRede: text('usuario_rede').unique(), // login do AD (sAMAccountName), em minúsculas
    receberEmail: boolean('receber_email').notNull().default(true),
    perfil: perfil('perfil').notNull(),
    cargo: text('cargo'),
    telefone: text('telefone'),
    ativo: boolean('ativo').notNull().default(true),

    clienteId: uuid('cliente_id').references(() => clientes.id),
    setorId: uuid('setor_id').references(() => setores.id, { onDelete: 'set null' }),
    salaId: uuid('sala_id').references(() => salas.id, { onDelete: 'set null' }),

    // Disponibilidade é informada pela própria pessoa — nunca rastreada.
    status: statusDisponibilidade('status').notNull().default('OFFLINE'),
    statusMensagem: text('status_mensagem'),
    statusAtualizadoEm: timestamp('status_atualizado_em', { withTimezone: true }),

    ultimoLogin: timestamp('ultimo_login', { withTimezone: true }),
    ...datas,
  },
  (t) => [index('usuarios_cliente_idx').on(t.clienteId), index('usuarios_perfil_idx').on(t.perfil)],
);

export const auditoria = pgTable(
  'auditoria',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    usuarioId: uuid('usuario_id').references(() => usuarios.id, { onDelete: 'set null' }),
    acao: text('acao').notNull(), // ex.: CRIAR, ATUALIZAR, DESATIVAR, LOGIN
    entidade: text('entidade').notNull(), // ex.: Usuario, Unidade
    entidadeId: text('entidade_id'),
    descricao: text('descricao'), // frase legível: 'Criou a sala "Sala 3" no setor "TI"'
    dados: jsonb('dados'),
    ip: text('ip'),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('auditoria_entidade_idx').on(t.entidade, t.entidadeId),
    index('auditoria_criado_idx').on(t.criadoEm),
  ],
);

// =====================================================================
// FASE 2 — Chamados, armário digital, anexos e notificações
// =====================================================================

export const criticidade = pgEnum('criticidade', ['BAIXA', 'MEDIA', 'ALTA', 'CRITICA']);

export const statusChamado = pgEnum('status_chamado', [
  'ABERTO', //                 na fila, sem técnico
  'EM_ATENDIMENTO', //         técnico trabalhando
  'AGUARDANDO_SOLICITANTE', // técnico pediu informação
  'RESOLVIDO', //              técnico concluiu; solicitante confirma ou reabre
  'FECHADO', //                confirmado (ou fechado automaticamente)
  'CANCELADO',
]);

export const tentouReiniciar = pgEnum('tentou_reiniciar', ['SIM', 'NAO', 'NAO_SE_APLICA']);

export const tipoInteracao = pgEnum('tipo_interacao', [
  'COMENTARIO', //    visível para todos
  'NOTA_INTERNA', //  só a equipe de TI vê
  'STATUS', //        mudança de status
  'ATRIBUICAO', //    técnico assumiu / foi atribuído
  'SISTEMA', //       outros eventos automáticos
]);

export const visibilidadeArtigo = pgEnum('visibilidade_artigo', ['TODOS', 'EQUIPE_TI']);
export const statusArtigo = pgEnum('status_artigo', ['RASCUNHO', 'PUBLICADO', 'ARQUIVADO']);

export type Criticidade = (typeof criticidade.enumValues)[number];
export type StatusChamado = (typeof statusChamado.enumValues)[number];

/** Categorias compartilhadas por chamados e artigos (ex.: Impressoras, Rede, Sistemas). */
export const categorias = pgTable('categorias', {
  id: uuid('id').primaryKey().defaultRandom(),
  nome: text('nome').notNull().unique(),
  descricao: text('descricao'),
  ativo: boolean('ativo').notNull().default(true),
  ...datas,
});

/** Prazos de SLA por criticidade, em minutos. Se faltar uma linha, vale o padrão do código. */
export const slaCriticidade = pgTable('sla_criticidade', {
  criticidade: criticidade('criticidade').primaryKey(),
  respostaMin: integer('resposta_min').notNull(),
  solucaoMin: integer('solucao_min').notNull(),
  ...datas,
});

export const chamados = pgTable(
  'chamados',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    numero: serial('numero').notNull().unique(), // número amigável: #123
    titulo: text('titulo').notNull(),
    descricao: text('descricao').notNull(),
    criticidade: criticidade('criticidade').notNull().default('MEDIA'),
    status: statusChamado('status').notNull().default('ABERTO'),
    tentouReiniciar: tentouReiniciar('tentou_reiniciar').notNull().default('NAO_SE_APLICA'),
    observacoes: text('observacoes'),

    categoriaId: uuid('categoria_id').references(() => categorias.id, { onDelete: 'set null' }),
    clienteId: uuid('cliente_id')
      .notNull()
      .references(() => clientes.id),
    solicitanteId: uuid('solicitante_id')
      .notNull()
      .references(() => usuarios.id),
    tecnicoId: uuid('tecnico_id').references(() => usuarios.id, { onDelete: 'set null' }),
    abertoPorId: uuid('aberto_por_id').references(() => usuarios.id, { onDelete: 'set null' }),
    // Onde está o problema (por padrão, o local do solicitante)
    setorId: uuid('setor_id').references(() => setores.id, { onDelete: 'set null' }),
    salaId: uuid('sala_id').references(() => salas.id, { onDelete: 'set null' }),
    // Equipamento com problema (Fase 3). Função para evitar referência antes da declaração.
    ativoId: uuid('ativo_id').references((): AnyPgColumn => ativos.id, { onDelete: 'set null' }),

    // SLA
    prazoResposta: timestamp('prazo_resposta', { withTimezone: true }).notNull(),
    prazoSolucao: timestamp('prazo_solucao', { withTimezone: true }).notNull(),
    primeiraRespostaEm: timestamp('primeira_resposta_em', { withTimezone: true }),
    resolvidoEm: timestamp('resolvido_em', { withTimezone: true }),
    fechadoEm: timestamp('fechado_em', { withTimezone: true }),

    // Pesquisa de satisfação
    avaliacaoNota: integer('avaliacao_nota'),
    avaliacaoComentario: text('avaliacao_comentario'),
    ...datas,
  },
  (t) => [
    index('chamados_status_idx').on(t.status),
    index('chamados_cliente_idx').on(t.clienteId),
    index('chamados_solicitante_idx').on(t.solicitanteId),
    index('chamados_tecnico_idx').on(t.tecnicoId),
    check('chamados_nota_ck', sql`${t.avaliacaoNota} IS NULL OR ${t.avaliacaoNota} BETWEEN 1 AND 5`),
  ],
);

export const interacoes = pgTable(
  'chamado_interacoes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    chamadoId: uuid('chamado_id')
      .notNull()
      .references(() => chamados.id, { onDelete: 'cascade' }),
    autorId: uuid('autor_id').references(() => usuarios.id, { onDelete: 'set null' }),
    tipo: tipoInteracao('tipo').notNull(),
    texto: text('texto'),
    dados: jsonb('dados'),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('interacoes_chamado_idx').on(t.chamadoId, t.criadoEm)],
);

export const artigos = pgTable(
  'artigos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    titulo: text('titulo').notNull(),
    resumo: text('resumo'),
    conteudo: text('conteudo').notNull(), // Markdown
    palavrasChave: text('palavras_chave').notNull().default(''), // separadas por vírgula
    categoriaId: uuid('categoria_id').references(() => categorias.id, { onDelete: 'set null' }),
    visibilidade: visibilidadeArtigo('visibilidade').notNull().default('EQUIPE_TI'),
    status: statusArtigo('status').notNull().default('PUBLICADO'),
    versao: integer('versao').notNull().default(1),
    visualizacoes: integer('visualizacoes').notNull().default(0),
    autorId: uuid('autor_id').references(() => usuarios.id, { onDelete: 'set null' }),
    atualizadoPorId: uuid('atualizado_por_id').references(() => usuarios.id, { onDelete: 'set null' }),
    ...datas,
  },
  (t) => [
    index('artigos_categoria_idx').on(t.categoriaId),
    // Busca em português (com radicais: "impressora" acha "impressoras")
    index('artigos_busca_idx').using(
      'gin',
      sql`to_tsvector('portuguese', ${t.titulo} || ' ' || coalesce(${t.resumo}, '') || ' ' || ${t.palavrasChave} || ' ' || ${t.conteudo})`,
    ),
  ],
);

/** Cada edição guarda a versão anterior inteira. */
export const artigoVersoes = pgTable(
  'artigo_versoes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    artigoId: uuid('artigo_id')
      .notNull()
      .references(() => artigos.id, { onDelete: 'cascade' }),
    versao: integer('versao').notNull(),
    titulo: text('titulo').notNull(),
    conteudo: text('conteudo').notNull(),
    autorId: uuid('autor_id').references(() => usuarios.id, { onDelete: 'set null' }),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('artigo_versoes_uq').on(t.artigoId, t.versao)],
);

/** Procedimentos do armário usados num chamado. */
export const chamadoArtigos = pgTable(
  'chamado_artigos',
  {
    chamadoId: uuid('chamado_id')
      .notNull()
      .references(() => chamados.id, { onDelete: 'cascade' }),
    artigoId: uuid('artigo_id')
      .notNull()
      .references(() => artigos.id, { onDelete: 'cascade' }),
    vinculadoPorId: uuid('vinculado_por_id').references(() => usuarios.id, { onDelete: 'set null' }),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('chamado_artigos_uq').on(t.chamadoId, t.artigoId)],
);

/** Arquivos enviados: fotos e anexos de chamados ou de artigos. */
export const anexos = pgTable(
  'anexos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    chamadoId: uuid('chamado_id').references(() => chamados.id, { onDelete: 'cascade' }),
    interacaoId: uuid('interacao_id').references(() => interacoes.id, { onDelete: 'set null' }),
    artigoId: uuid('artigo_id').references(() => artigos.id, { onDelete: 'cascade' }),
    nomeOriginal: text('nome_original').notNull(),
    mimeType: text('mime_type').notNull(),
    tamanho: integer('tamanho').notNull(),
    caminho: text('caminho').notNull(), // relativo à pasta de uploads
    enviadoPorId: uuid('enviado_por_id').references(() => usuarios.id, { onDelete: 'set null' }),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('anexos_chamado_idx').on(t.chamadoId), index('anexos_artigo_idx').on(t.artigoId)],
);

export const notificacoes = pgTable(
  'notificacoes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    usuarioId: uuid('usuario_id')
      .notNull()
      .references(() => usuarios.id, { onDelete: 'cascade' }),
    titulo: text('titulo').notNull(),
    texto: text('texto'),
    link: text('link'), // rota do front, ex.: /chamados/uuid
    lida: boolean('lida').notNull().default(false),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('notificacoes_usuario_idx').on(t.usuarioId, t.lida, t.criadoEm)],
);

// =====================================================================
// FASE 2.1 — Integrações (AD/LDAP, e-mail) e parâmetros
// =====================================================================

/**
 * Parâmetros da instalação em JSON, um por chave ('ldap', 'email', 'chamados').
 * Senhas dentro do JSON ficam criptografadas (ver common/cripto.ts).
 */
export const parametros = pgTable('parametros', {
  chave: text('chave').primaryKey(),
  valor: jsonb('valor').notNull(),
  atualizadoEm: timestamp('atualizado_em', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

// =====================================================================
// FASE 3 — Patrimônio, termos, licenças e estoque
// =====================================================================

export const statusAtivo = pgEnum('status_ativo', [
  'EM_USO', //        com alguém ou instalado num local
  'DISPONIVEL', //    guardado, pronto para uso
  'EM_MANUTENCAO',
  'EMPRESTADO',
  'DESCARTADO', //    baixa patrimonial (nunca apagamos o registro)
]);

export const tipoHistoricoAtivo = pgEnum('tipo_historico_ativo', [
  'CADASTRO',
  'EDICAO',
  'TRANSFERENCIA', // mudou responsável ou local
  'STATUS',
  'MANUTENCAO', //    anotação de manutenção ou peça trocada
  'CHAMADO', //       chamado aberto para o equipamento
  'TERMO', //         termo de responsabilidade gerado/aceito
  'LICENCA',
]);

export const tipoMovEstoque = pgEnum('tipo_mov_estoque', ['ENTRADA', 'SAIDA', 'AJUSTE']);

export type StatusAtivo = (typeof statusAtivo.enumValues)[number];

export const ativos = pgTable(
  'ativos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    codigo: serial('codigo').notNull().unique(), // código interno: AT-00012 (vai na etiqueta QR)
    patrimonio: text('patrimonio').unique(), //   número de patrimônio da organização (opcional)
    tipo: text('tipo').notNull(), //              Notebook, Monitor, Impressora…
    marca: text('marca'),
    modelo: text('modelo'),
    numeroSerie: text('numero_serie'),
    hostname: text('hostname'),
    especificacoes: text('especificacoes'),
    observacoes: text('observacoes'),
    status: statusAtivo('status').notNull().default('EM_USO'),

    clienteId: uuid('cliente_id')
      .notNull()
      .references(() => clientes.id),
    responsavelId: uuid('responsavel_id').references(() => usuarios.id, { onDelete: 'set null' }),
    setorId: uuid('setor_id').references(() => setores.id, { onDelete: 'set null' }),
    salaId: uuid('sala_id').references(() => salas.id, { onDelete: 'set null' }),

    fornecedor: text('fornecedor'),
    notaFiscal: text('nota_fiscal'),
    dataAquisicao: date('data_aquisicao', { mode: 'string' }),
    valorAquisicao: numeric('valor_aquisicao', { precision: 12, scale: 2 }),
    garantiaAte: date('garantia_ate', { mode: 'string' }),
    ...datas,
  },
  (t) => [
    index('ativos_cliente_idx').on(t.clienteId),
    index('ativos_responsavel_idx').on(t.responsavelId),
    index('ativos_status_idx').on(t.status),
    index('ativos_tipo_idx').on(t.tipo),
    index('ativos_serie_idx').on(t.numeroSerie),
  ],
);

/** Vida útil do equipamento: tudo o que aconteceu com ele. */
export const ativoHistorico = pgTable(
  'ativo_historico',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ativoId: uuid('ativo_id')
      .notNull()
      .references(() => ativos.id, { onDelete: 'cascade' }),
    tipo: tipoHistoricoAtivo('tipo').notNull(),
    texto: text('texto').notNull(),
    dados: jsonb('dados'),
    autorId: uuid('autor_id').references(() => usuarios.id, { onDelete: 'set null' }),
    chamadoId: uuid('chamado_id').references(() => chamados.id, { onDelete: 'set null' }),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('ativo_historico_idx').on(t.ativoId, t.criadoEm)],
);

/** Termo de responsabilidade: o texto fica congelado no momento em que é gerado. */
export const termos = pgTable(
  'termos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ativoId: uuid('ativo_id')
      .notNull()
      .references(() => ativos.id, { onDelete: 'cascade' }),
    usuarioId: uuid('usuario_id')
      .notNull()
      .references(() => usuarios.id),
    geradoPorId: uuid('gerado_por_id').references(() => usuarios.id, { onDelete: 'set null' }),
    conteudo: text('conteudo').notNull(),
    aceitoEm: timestamp('aceito_em', { withTimezone: true }),
    aceiteIp: text('aceite_ip'),
    canceladoEm: timestamp('cancelado_em', { withTimezone: true }),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('termos_usuario_idx').on(t.usuarioId), index('termos_ativo_idx').on(t.ativoId)],
);

export const licencas = pgTable('licencas', {
  id: uuid('id').primaryKey().defaultRandom(),
  nome: text('nome').notNull(), // Microsoft 365 E3, AutoCAD 2026…
  fabricante: text('fabricante'),
  tipo: text('tipo').notNull().default('ASSINATURA'), // ASSINATURA | PERPETUA
  quantidade: integer('quantidade').notNull().default(1),
  validade: date('validade', { mode: 'string' }),
  chaveCifrada: text('chave_cifrada'), // criptografada como as senhas de integração
  fornecedor: text('fornecedor'),
  custo: numeric('custo', { precision: 12, scale: 2 }),
  observacoes: text('observacoes'),
  ativo: boolean('ativo').notNull().default(true),
  ...datas,
});

export const licencaAtivos = pgTable(
  'licenca_ativos',
  {
    licencaId: uuid('licenca_id')
      .notNull()
      .references(() => licencas.id, { onDelete: 'cascade' }),
    ativoId: uuid('ativo_id')
      .notNull()
      .references(() => ativos.id, { onDelete: 'cascade' }),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('licenca_ativos_uq').on(t.licencaId, t.ativoId)],
);

export const itensEstoque = pgTable(
  'itens_estoque',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    nome: text('nome').notNull().unique(), // SSD 480GB SATA, Toner HP 58A…
    categoria: text('categoria'),
    unidade: text('unidade').notNull().default('un'),
    quantidade: integer('quantidade').notNull().default(0),
    estoqueMinimo: integer('estoque_minimo').notNull().default(0),
    localizacao: text('localizacao'), // Armário 2, prateleira B
    ativo: boolean('ativo').notNull().default(true),
    ...datas,
  },
  (t) => [check('itens_estoque_qtd_ck', sql`${t.quantidade} >= 0`)],
);

export const estoqueMovimentacoes = pgTable(
  'estoque_movimentacoes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    itemId: uuid('item_id')
      .notNull()
      .references(() => itensEstoque.id, { onDelete: 'cascade' }),
    tipo: tipoMovEstoque('tipo').notNull(),
    quantidade: integer('quantidade').notNull(), // variação: +5 entrada, -1 saída
    saldoApos: integer('saldo_apos').notNull(),
    motivo: text('motivo'),
    chamadoId: uuid('chamado_id').references(() => chamados.id, { onDelete: 'set null' }),
    ativoId: uuid('ativo_id').references(() => ativos.id, { onDelete: 'set null' }),
    retiradoPorId: uuid('retirado_por_id').references(() => usuarios.id, { onDelete: 'set null' }),
    usuarioId: uuid('usuario_id').references(() => usuarios.id, { onDelete: 'set null' }),
    custoUnitario: numeric('custo_unitario', { precision: 12, scale: 2 }),
    fornecedor: text('fornecedor'),
    notaFiscal: text('nota_fiscal'),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('estoque_mov_item_idx').on(t.itemId, t.criadoEm),
    index('estoque_mov_chamado_idx').on(t.chamadoId),
  ],
);

// ---------- Relações (usadas pelas consultas db.query.*) ----------

export const clientesRelations = relations(clientes, ({ many }) => ({
  unidades: many(unidades),
  usuarios: many(usuarios),
}));

export const unidadesRelations = relations(unidades, ({ one, many }) => ({
  cliente: one(clientes, { fields: [unidades.clienteId], references: [clientes.id] }),
  setores: many(setores),
}));

export const setoresRelations = relations(setores, ({ one, many }) => ({
  unidade: one(unidades, { fields: [setores.unidadeId], references: [unidades.id] }),
  salas: many(salas),
  usuarios: many(usuarios),
}));

export const salasRelations = relations(salas, ({ one, many }) => ({
  setor: one(setores, { fields: [salas.setorId], references: [setores.id] }),
  usuarios: many(usuarios),
}));

export const usuariosRelations = relations(usuarios, ({ one, many }) => ({
  cliente: one(clientes, { fields: [usuarios.clienteId], references: [clientes.id] }),
  setor: one(setores, { fields: [usuarios.setorId], references: [setores.id] }),
  sala: one(salas, { fields: [usuarios.salaId], references: [salas.id] }),
  auditorias: many(auditoria),
}));

export const auditoriaRelations = relations(auditoria, ({ one }) => ({
  usuario: one(usuarios, { fields: [auditoria.usuarioId], references: [usuarios.id] }),
}));

// ---------- Relações da Fase 2 ----------

export const chamadosRelations = relations(chamados, ({ one, many }) => ({
  categoria: one(categorias, { fields: [chamados.categoriaId], references: [categorias.id] }),
  cliente: one(clientes, { fields: [chamados.clienteId], references: [clientes.id] }),
  solicitante: one(usuarios, {
    fields: [chamados.solicitanteId],
    references: [usuarios.id],
    relationName: 'solicitante',
  }),
  tecnico: one(usuarios, { fields: [chamados.tecnicoId], references: [usuarios.id], relationName: 'tecnico' }),
  setor: one(setores, { fields: [chamados.setorId], references: [setores.id] }),
  sala: one(salas, { fields: [chamados.salaId], references: [salas.id] }),
  interacoes: many(interacoes),
  anexos: many(anexos),
  artigos: many(chamadoArtigos),
  ativo: one(ativos, { fields: [chamados.ativoId], references: [ativos.id] }),
  pecas: many(estoqueMovimentacoes),
}));

export const interacoesRelations = relations(interacoes, ({ one, many }) => ({
  chamado: one(chamados, { fields: [interacoes.chamadoId], references: [chamados.id] }),
  autor: one(usuarios, { fields: [interacoes.autorId], references: [usuarios.id] }),
  anexos: many(anexos),
}));

export const anexosRelations = relations(anexos, ({ one }) => ({
  chamado: one(chamados, { fields: [anexos.chamadoId], references: [chamados.id] }),
  interacao: one(interacoes, { fields: [anexos.interacaoId], references: [interacoes.id] }),
  artigo: one(artigos, { fields: [anexos.artigoId], references: [artigos.id] }),
}));

export const artigosRelations = relations(artigos, ({ one, many }) => ({
  categoria: one(categorias, { fields: [artigos.categoriaId], references: [categorias.id] }),
  autor: one(usuarios, { fields: [artigos.autorId], references: [usuarios.id], relationName: 'autorArtigo' }),
  atualizadoPor: one(usuarios, {
    fields: [artigos.atualizadoPorId],
    references: [usuarios.id],
    relationName: 'editorArtigo',
  }),
  versoes: many(artigoVersoes),
  anexos: many(anexos),
}));

export const artigoVersoesRelations = relations(artigoVersoes, ({ one }) => ({
  artigo: one(artigos, { fields: [artigoVersoes.artigoId], references: [artigos.id] }),
  autor: one(usuarios, { fields: [artigoVersoes.autorId], references: [usuarios.id] }),
}));

export const chamadoArtigosRelations = relations(chamadoArtigos, ({ one }) => ({
  chamado: one(chamados, { fields: [chamadoArtigos.chamadoId], references: [chamados.id] }),
  artigo: one(artigos, { fields: [chamadoArtigos.artigoId], references: [artigos.id] }),
}));

export const categoriasRelations = relations(categorias, ({ many }) => ({
  chamados: many(chamados),
  artigos: many(artigos),
}));

// ---------- Relações da Fase 3 ----------

export const ativosRelations = relations(ativos, ({ one, many }) => ({
  cliente: one(clientes, { fields: [ativos.clienteId], references: [clientes.id] }),
  responsavel: one(usuarios, { fields: [ativos.responsavelId], references: [usuarios.id], relationName: 'responsavelAtivo' }),
  setor: one(setores, { fields: [ativos.setorId], references: [setores.id] }),
  sala: one(salas, { fields: [ativos.salaId], references: [salas.id] }),
  historico: many(ativoHistorico),
  termos: many(termos),
  licencas: many(licencaAtivos),
  chamados: many(chamados),
}));

export const ativoHistoricoRelations = relations(ativoHistorico, ({ one }) => ({
  ativo: one(ativos, { fields: [ativoHistorico.ativoId], references: [ativos.id] }),
  autor: one(usuarios, { fields: [ativoHistorico.autorId], references: [usuarios.id] }),
  chamado: one(chamados, { fields: [ativoHistorico.chamadoId], references: [chamados.id] }),
}));

export const termosRelations = relations(termos, ({ one }) => ({
  ativo: one(ativos, { fields: [termos.ativoId], references: [ativos.id] }),
  usuario: one(usuarios, { fields: [termos.usuarioId], references: [usuarios.id], relationName: 'termoUsuario' }),
  geradoPor: one(usuarios, { fields: [termos.geradoPorId], references: [usuarios.id], relationName: 'termoGerador' }),
}));

export const licencasRelations = relations(licencas, ({ many }) => ({
  ativos: many(licencaAtivos),
}));

export const licencaAtivosRelations = relations(licencaAtivos, ({ one }) => ({
  licenca: one(licencas, { fields: [licencaAtivos.licencaId], references: [licencas.id] }),
  ativo: one(ativos, { fields: [licencaAtivos.ativoId], references: [ativos.id] }),
}));

export const itensEstoqueRelations = relations(itensEstoque, ({ many }) => ({
  movimentacoes: many(estoqueMovimentacoes),
}));

export const estoqueMovimentacoesRelations = relations(estoqueMovimentacoes, ({ one }) => ({
  item: one(itensEstoque, { fields: [estoqueMovimentacoes.itemId], references: [itensEstoque.id] }),
  chamado: one(chamados, { fields: [estoqueMovimentacoes.chamadoId], references: [chamados.id] }),
  ativo: one(ativos, { fields: [estoqueMovimentacoes.ativoId], references: [ativos.id] }),
  usuario: one(usuarios, { fields: [estoqueMovimentacoes.usuarioId], references: [usuarios.id], relationName: 'movUsuario' }),
  retiradoPor: one(usuarios, { fields: [estoqueMovimentacoes.retiradoPorId], references: [usuarios.id], relationName: 'movRetirada' }),
}));
