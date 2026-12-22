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
  pgPolicy,
  pgTable,
  primaryKey,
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

/**
 * Ambiente = uma organização usando o sistema (o "inquilino").
 * Modo único: existe um só. Modo multi (nuvem): qualquer um cria o seu em "Criar meu ambiente".
 * Esta tabela NÃO tem RLS: é por ela que o login descobre o ambiente.
 */
export const ambientes = pgTable('ambientes', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull().unique(), // endereço: /entrar/pgm
  nome: text('nome').notNull(),
  modo: modoOperacao('modo').notNull(),
  corPrimaria: text('cor_primaria').notNull().default('#2563eb'),
  logoUrl: text('logo_url'),
  ativo: boolean('ativo').notNull().default(true),
  ...datas,
});

// =====================================================================
// CONTAS — identidade única na plataforma (vale para todos os espaços)
// =====================================================================
//
// Uma CONTA (e-mail + senha) é a pessoa. Em cada espaço (ambiente) em que participa,
// ela tem um USUÁRIO (perfil, setor, chamados…), ligado à conta por usuarios.conta_id.
// Estas tabelas são da plataforma, sem RLS: só a API mexe nelas, e sempre filtrando pela conta.

/**
 * LOCAL: entra com e-mail e senha da plataforma (pode estar em vários espaços).
 * LDAP: entra com o usuário de rede de UM espaço (o AD daquele espaço só responde por ele).
 */
export const contas = pgTable(
  'contas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: text('email').notNull(),
    nome: text('nome').notNull(),
    origem: origemAuth('origem').notNull().default('LOCAL'),
    senhaHash: text('senha_hash'),
    /** definida por um administrador: precisa ser trocada no primeiro acesso */
    senhaProvisoria: boolean('senha_provisoria').notNull().default(false),
    /** espaço que criou a conta (senha provisória só vale nele) */
    criadaPorAmbienteId: uuid('criada_por_ambiente_id').references(() => ambientes.id, { onDelete: 'set null' }),
    /** sobe a cada troca de senha: derruba as sessões abertas */
    versaoSessao: integer('versao_sessao').notNull().default(1),
    passoAPassoOculto: boolean('passo_a_passo_oculto').notNull().default(false),
    termosAceitos: text('termos_aceitos'),
    ultimoAcesso: timestamp('ultimo_acesso', { withTimezone: true }),
    ...datas,
  },
  (t) => [uniqueIndex('contas_email_local_uq').on(sql`lower(${t.email})`).where(sql`${t.origem} = 'LOCAL'`)],
);

/** Em quais espaços cada conta participa (índice da plataforma; o detalhe fica em usuarios). */
export const contaEspacos = pgTable(
  'conta_espacos',
  {
    contaId: uuid('conta_id')
      .notNull()
      .references(() => contas.id, { onDelete: 'cascade' }),
    ambienteId: uuid('ambiente_id')
      .notNull()
      .references(() => ambientes.id, { onDelete: 'cascade' }),
    usuarioId: uuid('usuario_id')
      .notNull()
      .references((): AnyPgColumn => usuarios.id, { onDelete: 'cascade' }),
    ultimoAcesso: timestamp('ultimo_acesso', { withTimezone: true }),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.contaId, t.ambienteId] }),
    uniqueIndex('conta_espacos_usuario_uq').on(t.usuarioId),
    index('conta_espacos_ambiente_idx').on(t.ambienteId),
  ],
);

/** Link de convite de um espaço: quem abre, cria/entra na conta e passa a participar. */
export const convites = pgTable(
  'convites',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ambienteId: uuid('ambiente_id')
      .notNull()
      .references(() => ambientes.id, { onDelete: 'cascade' }),
    codigo: text('codigo').notNull().unique(),
    perfil: perfil('perfil').notNull().default('COLABORADOR'),
    /** modo MSP: de qual cliente é quem entra (gestor/colaborador) */
    clienteId: uuid('cliente_id'),
    /** só e-mails deste domínio (ex.: prefeitura.sp.gov.br) */
    dominio: text('dominio'),
    ativo: boolean('ativo').notNull().default(true),
    expiraEm: timestamp('expira_em', { withTimezone: true }),
    usos: integer('usos').notNull().default(0),
    criadoPorId: uuid('criado_por_id'),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('convites_ambiente_idx').on(t.ambienteId)],
);

/** "Esqueci minha senha": guarda só o hash do código enviado por e-mail. */
export const tokensSenha = pgTable(
  'tokens_senha',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    contaId: uuid('conta_id')
      .notNull()
      .references(() => contas.id, { onDelete: 'cascade' }),
    hash: text('hash').notNull().unique(),
    expiraEm: timestamp('expira_em', { withTimezone: true }).notNull(),
    usadoEm: timestamp('usado_em', { withTimezone: true }),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('tokens_senha_conta_idx').on(t.contaId)],
);

/**
 * Coluna de dono presente em TODAS as tabelas de dados.
 * O valor vem sozinho do contexto da requisição (set_config('app.ambiente_id')),
 * e as políticas de RLS do Postgres só deixam ler/gravar linhas do ambiente atual.
 */
const doAmbiente = () => ({
  ambienteId: uuid('ambiente_id')
    .notNull()
    .default(sql`nullif(current_setting('app.ambiente_id', true), '')::uuid`)
    .references(() => ambientes.id, { onDelete: 'cascade' }),
});

/** Numeração própria por ambiente (chamado #1, AT-00001), preenchida por gatilho no banco. */
export const contadores = pgTable(
  'contadores',
  {
    ambienteId: uuid('ambiente_id')
      .notNull()
      .references(() => ambientes.id, { onDelete: 'cascade' }),
    nome: text('nome').notNull(),
    valor: integer('valor').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.ambienteId, t.nome] })],
);

export const clientes = pgTable('clientes', {
  id: uuid('id').primaryKey().defaultRandom(),
  ...doAmbiente(),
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
    ...doAmbiente(),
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
    ...doAmbiente(),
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
    ...doAmbiente(),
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
    ...doAmbiente(),
    nome: text('nome').notNull(), // cópia do nome da conta (fica igual em todos os espaços)
    email: text('email').notNull(), // cópia do e-mail da conta
    /** a pessoa (identidade na plataforma) por trás deste usuário */
    contaId: uuid('conta_id').references((): AnyPgColumn => contas.id, { onDelete: 'set null' }),
    senhaHash: text('senha_hash'), // legado: a senha agora fica na conta
    origemAuth: origemAuth('origem_auth').notNull().default('LOCAL'),
    usuarioRede: text('usuario_rede'), // login do AD (sAMAccountName), em minúsculas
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
  (t) => [
    index('usuarios_cliente_idx').on(t.clienteId),
    index('usuarios_perfil_idx').on(t.perfil),
    uniqueIndex('usuarios_email_amb_uq').on(t.ambienteId, t.email),
    uniqueIndex('usuarios_usuario_rede_amb_uq').on(t.ambienteId, t.usuarioRede),
    index('usuarios_conta_idx').on(t.contaId),
  ],
);

export const auditoria = pgTable(
  'auditoria',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    ...doAmbiente(),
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
    index('auditoria_ambiente_idx').on(t.ambienteId),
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
export const categorias = pgTable(
  'categorias',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ...doAmbiente(),
    nome: text('nome').notNull(),
    descricao: text('descricao'),
    ativo: boolean('ativo').notNull().default(true),
    ...datas,
  },
  (t) => [uniqueIndex('categorias_nome_amb_uq').on(t.ambienteId, t.nome)],
);

/** Prazos de SLA por criticidade, em minutos. Se faltar uma linha, vale o padrão do código. */
export const slaCriticidade = pgTable(
  'sla_criticidade',
  {
    ...doAmbiente(),
    criticidade: criticidade('criticidade').notNull(),
    respostaMin: integer('resposta_min').notNull(),
    solucaoMin: integer('solucao_min').notNull(),
    ...datas,
  },
  (t) => [primaryKey({ columns: [t.ambienteId, t.criticidade] })],
);

export const chamados = pgTable(
  'chamados',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ...doAmbiente(),
    numero: integer('numero').notNull().default(0), // #123 por ambiente (gatilho preenche)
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
    // Fase 4: chamado ligado a um incidente em massa ("internet caiu no prédio")
    incidenteId: uuid('incidente_id').references((): AnyPgColumn => incidentes.id, { onDelete: 'set null' }),
    // Fase 5: chamado gerado por um plano de manutenção preventiva, com a lista do que fazer
    preventivaId: uuid('preventiva_id').references((): AnyPgColumn => planosPreventiva.id, { onDelete: 'set null' }),
    checklist: jsonb('checklist').$type<ItemChecklist[]>(),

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
    index('chamados_ambiente_idx').on(t.ambienteId),
    uniqueIndex('chamados_numero_amb_uq').on(t.ambienteId, t.numero),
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
    ...doAmbiente(),
    chamadoId: uuid('chamado_id')
      .notNull()
      .references(() => chamados.id, { onDelete: 'cascade' }),
    autorId: uuid('autor_id').references(() => usuarios.id, { onDelete: 'set null' }),
    tipo: tipoInteracao('tipo').notNull(),
    texto: text('texto'),
    dados: jsonb('dados'),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('chamado_interacoes_ambiente_idx').on(t.ambienteId),index('interacoes_chamado_idx').on(t.chamadoId, t.criadoEm)],
);

export const artigos = pgTable(
  'artigos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ...doAmbiente(),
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
    index('artigos_ambiente_idx').on(t.ambienteId),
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
    ...doAmbiente(),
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
    ...doAmbiente(),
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
    ...doAmbiente(),
    chamadoId: uuid('chamado_id').references(() => chamados.id, { onDelete: 'cascade' }),
    interacaoId: uuid('interacao_id').references(() => interacoes.id, { onDelete: 'set null' }),
    artigoId: uuid('artigo_id').references(() => artigos.id, { onDelete: 'cascade' }),
    mensagemId: uuid('mensagem_id').references((): AnyPgColumn => mensagens.id, { onDelete: 'cascade' }),
    contratoId: uuid('contrato_id').references((): AnyPgColumn => contratos.id, { onDelete: 'cascade' }),
    nomeOriginal: text('nome_original').notNull(),
    mimeType: text('mime_type').notNull(),
    tamanho: integer('tamanho').notNull(),
    caminho: text('caminho').notNull(), // relativo à pasta de uploads
    enviadoPorId: uuid('enviado_por_id').references(() => usuarios.id, { onDelete: 'set null' }),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('anexos_ambiente_idx').on(t.ambienteId),index('anexos_chamado_idx').on(t.chamadoId), index('anexos_artigo_idx').on(t.artigoId)],
);

export const notificacoes = pgTable(
  'notificacoes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ...doAmbiente(),
    usuarioId: uuid('usuario_id')
      .notNull()
      .references(() => usuarios.id, { onDelete: 'cascade' }),
    titulo: text('titulo').notNull(),
    texto: text('texto'),
    link: text('link'), // rota do front, ex.: /chamados/uuid
    lida: boolean('lida').notNull().default(false),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('notificacoes_ambiente_idx').on(t.ambienteId),index('notificacoes_usuario_idx').on(t.usuarioId, t.lida, t.criadoEm)],
);

// =====================================================================
// FASE 2.1 — Integrações (AD/LDAP, e-mail) e parâmetros
// =====================================================================

/**
 * Parâmetros da instalação em JSON, um por chave ('ldap', 'email', 'chamados').
 * Senhas dentro do JSON ficam criptografadas (ver common/cripto.ts).
 */
export const parametros = pgTable(
  'parametros',
  {
    ...doAmbiente(),
    chave: text('chave').notNull(),
    valor: jsonb('valor').notNull(),
    atualizadoEm: timestamp('atualizado_em', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [primaryKey({ columns: [t.ambienteId, t.chave] })],
);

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
    ...doAmbiente(),
    codigo: integer('codigo').notNull().default(0), // AT-00012 por ambiente (gatilho preenche)
    patrimonio: text('patrimonio'), //   número de patrimônio da organização (opcional)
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
    index('ativos_ambiente_idx').on(t.ambienteId),
    uniqueIndex('ativos_codigo_amb_uq').on(t.ambienteId, t.codigo),
    uniqueIndex('ativos_patrimonio_amb_uq').on(t.ambienteId, t.patrimonio),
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
    ...doAmbiente(),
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
  (t) => [
    index('ativo_historico_ambiente_idx').on(t.ambienteId),index('ativo_historico_idx').on(t.ativoId, t.criadoEm)],
);

/** Termo de responsabilidade: o texto fica congelado no momento em que é gerado. */
export const termos = pgTable(
  'termos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ...doAmbiente(),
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
  (t) => [
    index('termos_ambiente_idx').on(t.ambienteId),index('termos_usuario_idx').on(t.usuarioId), index('termos_ativo_idx').on(t.ativoId)],
);

export const licencas = pgTable('licencas', {
  id: uuid('id').primaryKey().defaultRandom(),
  ...doAmbiente(),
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
    ...doAmbiente(),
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
    ...doAmbiente(),
    nome: text('nome').notNull(), // SSD 480GB SATA, Toner HP 58A…
    categoria: text('categoria'),
    unidade: text('unidade').notNull().default('un'),
    quantidade: integer('quantidade').notNull().default(0),
    estoqueMinimo: integer('estoque_minimo').notNull().default(0),
    localizacao: text('localizacao'), // Armário 2, prateleira B
    ativo: boolean('ativo').notNull().default(true),
    ...datas,
  },
  (t) => [
    check('itens_estoque_qtd_ck', sql`${t.quantidade} >= 0`),
    uniqueIndex('itens_estoque_nome_amb_uq').on(t.ambienteId, t.nome),
  ],
);

export const estoqueMovimentacoes = pgTable(
  'estoque_movimentacoes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ...doAmbiente(),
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
    index('estoque_movimentacoes_ambiente_idx').on(t.ambienteId),
    index('estoque_mov_item_idx').on(t.itemId, t.criadoEm),
    index('estoque_mov_chamado_idx').on(t.chamadoId),
  ],
);


// =====================================================================
// FASE 4 — Comunicação: chat, comunicados e incidente em massa
// =====================================================================

export const tipoConversa = pgEnum('tipo_conversa', ['CANAL', 'DIRETA']);

/**
 * Canal (#geral, #equipe-ti) ou conversa direta entre duas pessoas.
 * Canal com clienteId = null é só da equipe de TI; com clienteId, é daquele cliente
 * (no modo TI interna, o cliente principal = a organização toda).
 */
export const conversas = pgTable(
  'conversas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ...doAmbiente(),
    tipo: tipoConversa('tipo').notNull(),
    nome: text('nome'),
    descricao: text('descricao'),
    privado: boolean('privado').notNull().default(false),
    clienteId: uuid('cliente_id').references(() => clientes.id, { onDelete: 'cascade' }),
    /** Pessoas novas do mesmo escopo entram sozinhas (ex.: #geral) */
    entradaAutomatica: boolean('entrada_automatica').notNull().default(false),
    /** Conversa direta: "idMenor:idMaior", para não duplicar */
    chaveDireta: text('chave_direta'),
    criadoPorId: uuid('criado_por_id').references(() => usuarios.id, { onDelete: 'set null' }),
    arquivado: boolean('arquivado').notNull().default(false),
    ultimaMensagemEm: timestamp('ultima_mensagem_em', { withTimezone: true }),
    ...datas,
  },
  (t) => [
    index('conversas_ambiente_idx').on(t.ambienteId),
    uniqueIndex('conversas_direta_uq').on(t.ambienteId, t.chaveDireta),
    uniqueIndex('conversas_canal_nome_uq')
      .on(t.ambienteId, sql`coalesce(${t.clienteId}, '00000000-0000-0000-0000-000000000000'::uuid)`, sql`lower(${t.nome})`)
      .where(sql`${t.tipo} = 'CANAL'`),
  ],
);

export const conversaMembros = pgTable(
  'conversa_membros',
  {
    ...doAmbiente(),
    conversaId: uuid('conversa_id')
      .notNull()
      .references(() => conversas.id, { onDelete: 'cascade' }),
    usuarioId: uuid('usuario_id')
      .notNull()
      .references(() => usuarios.id, { onDelete: 'cascade' }),
    /** Canal: pode editar, adicionar e remover pessoas */
    administrador: boolean('administrador').notNull().default(false),
    lidoAte: timestamp('lido_ate', { withTimezone: true }),
    silenciada: boolean('silenciada').notNull().default(false),
    entrouEm: timestamp('entrou_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.conversaId, t.usuarioId] }),
    index('conversa_membros_usuario_idx').on(t.usuarioId),
  ],
);

export const mensagens = pgTable(
  'mensagens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ...doAmbiente(),
    conversaId: uuid('conversa_id')
      .notNull()
      .references(() => conversas.id, { onDelete: 'cascade' }),
    /** null = mensagem do sistema ("Ana entrou no canal") */
    autorId: uuid('autor_id').references(() => usuarios.id, { onDelete: 'set null' }),
    texto: text('texto').notNull(),
    respostaAId: uuid('resposta_a_id').references((): AnyPgColumn => mensagens.id, { onDelete: 'set null' }),
    editadaEm: timestamp('editada_em', { withTimezone: true }),
    apagadaEm: timestamp('apagada_em', { withTimezone: true }),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('mensagens_ambiente_idx').on(t.ambienteId),
    index('mensagens_conversa_idx').on(t.conversaId, t.criadoEm),
  ],
);

export const alcanceComunicado = pgEnum('alcance_comunicado', ['TODOS', 'EQUIPE_TI', 'CLIENTE', 'UNIDADE', 'SETOR']);
export const importanciaComunicado = pgEnum('importancia_comunicado', ['NORMAL', 'IMPORTANTE', 'URGENTE']);

/**
 * Aviso oficial ("troca de senhas na sexta", "nova política de uso").
 * Os destinatários são fixados na publicação (uma linha em comunicado_leituras para cada um),
 * então o relatório de quem leu/confirmou é exato.
 */
export const comunicados = pgTable(
  'comunicados',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ...doAmbiente(),
    titulo: text('titulo').notNull(),
    conteudo: text('conteudo').notNull(), // markdown
    importancia: importanciaComunicado('importancia').notNull().default('NORMAL'),
    alcance: alcanceComunicado('alcance').notNull(),
    clienteId: uuid('cliente_id').references(() => clientes.id, { onDelete: 'cascade' }),
    unidadeId: uuid('unidade_id').references(() => unidades.id, { onDelete: 'set null' }),
    setorId: uuid('setor_id').references(() => setores.id, { onDelete: 'set null' }),
    exigeConfirmacao: boolean('exige_confirmacao').notNull().default(false),
    fixado: boolean('fixado').notNull().default(false),
    autorId: uuid('autor_id').references(() => usuarios.id, { onDelete: 'set null' }),
    publicadoEm: timestamp('publicado_em', { withTimezone: true }).notNull().defaultNow(),
    expiraEm: timestamp('expira_em', { withTimezone: true }),
    canceladoEm: timestamp('cancelado_em', { withTimezone: true }),
    ...datas,
  },
  (t) => [index('comunicados_ambiente_idx').on(t.ambienteId), index('comunicados_publicado_idx').on(t.publicadoEm)],
);

export const comunicadoLeituras = pgTable(
  'comunicado_leituras',
  {
    ...doAmbiente(),
    comunicadoId: uuid('comunicado_id')
      .notNull()
      .references(() => comunicados.id, { onDelete: 'cascade' }),
    usuarioId: uuid('usuario_id')
      .notNull()
      .references(() => usuarios.id, { onDelete: 'cascade' }),
    lidoEm: timestamp('lido_em', { withTimezone: true }),
    confirmadoEm: timestamp('confirmado_em', { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.comunicadoId, t.usuarioId] }),
    index('comunicado_leituras_usuario_idx').on(t.usuarioId),
  ],
);

export const statusIncidente = pgEnum('status_incidente', ['INVESTIGANDO', 'IDENTIFICADO', 'MONITORANDO', 'RESOLVIDO']);

/**
 * Problema que afeta muita gente de uma vez. Aparece em aviso para os afetados
 * (menos chamados repetidos), junta os chamados sobre ele e resolve todos de uma vez.
 */
export const incidentes = pgTable(
  'incidentes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ...doAmbiente(),
    titulo: text('titulo').notNull(),
    descricao: text('descricao').notNull(),
    status: statusIncidente('status').notNull().default('INVESTIGANDO'),
    criticidade: criticidade('criticidade').notNull().default('ALTA'),
    /** null = a organização toda / todos os clientes */
    clienteId: uuid('cliente_id').references(() => clientes.id, { onDelete: 'cascade' }),
    abertoPorId: uuid('aberto_por_id').references(() => usuarios.id, { onDelete: 'set null' }),
    resolvidoEm: timestamp('resolvido_em', { withTimezone: true }),
    ...datas,
  },
  (t) => [index('incidentes_ambiente_idx').on(t.ambienteId), index('incidentes_status_idx').on(t.status)],
);

export const incidenteAtualizacoes = pgTable(
  'incidente_atualizacoes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ...doAmbiente(),
    incidenteId: uuid('incidente_id')
      .notNull()
      .references(() => incidentes.id, { onDelete: 'cascade' }),
    autorId: uuid('autor_id').references(() => usuarios.id, { onDelete: 'set null' }),
    status: statusIncidente('status').notNull(),
    texto: text('texto').notNull(),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('incidente_atualizacoes_incidente_idx').on(t.incidenteId, t.criadoEm)],
);

// =====================================================================
// FASE 5 — Gestão: preventiva, fornecedores e contratos, horas (MSP) e planta baixa
// =====================================================================

export interface ItemChecklist {
  texto: string;
  feito: boolean;
  feitoPor?: string | null; // nome de quem marcou
  feitoEm?: string | null;
}

export const frequenciaPreventiva = pgEnum('frequencia_preventiva', ['DIAS', 'SEMANAS', 'MESES', 'ANOS']);

/**
 * Plano de manutenção preventiva ("limpar as impressoras a cada 3 meses").
 * Na data, a rotina abre um chamado por equipamento (ou um só, se não houver equipamento),
 * já com o checklist, e agenda a próxima.
 */
export const planosPreventiva = pgTable(
  'planos_preventiva',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ...doAmbiente(),
    titulo: text('titulo').notNull(),
    instrucoes: text('instrucoes'),
    checklist: jsonb('checklist').$type<string[]>().notNull().default([]),
    frequencia: frequenciaPreventiva('frequencia').notNull(),
    intervalo: integer('intervalo').notNull().default(1), // a cada N (dias/semanas/meses/anos)
    proximaEm: date('proxima_em', { mode: 'string' }).notNull(),
    /** Abre o chamado N dias antes da data */
    antecedenciaDias: integer('antecedencia_dias').notNull().default(0),
    /** Alvo: um equipamento, todos de um tipo (ex.: "Impressora"), ou nenhum (tarefa geral) */
    ativoId: uuid('ativo_id').references(() => ativos.id, { onDelete: 'cascade' }),
    tipoAtivo: text('tipo_ativo'),
    clienteId: uuid('cliente_id').references(() => clientes.id, { onDelete: 'cascade' }),
    categoriaId: uuid('categoria_id').references(() => categorias.id, { onDelete: 'set null' }),
    criticidade: criticidade('criticidade').notNull().default('BAIXA'),
    tecnicoId: uuid('tecnico_id').references(() => usuarios.id, { onDelete: 'set null' }),
    ativo: boolean('ativo').notNull().default(true),
    ultimaGeracaoEm: timestamp('ultima_geracao_em', { withTimezone: true }),
    criadoPorId: uuid('criado_por_id').references(() => usuarios.id, { onDelete: 'set null' }),
    ...datas,
  },
  (t) => [
    index('planos_preventiva_ambiente_idx').on(t.ambienteId),
    index('planos_preventiva_proxima_idx').on(t.ativo, t.proximaEm),
    check('planos_preventiva_intervalo_ck', sql`${t.intervalo} between 1 and 1000`),
  ],
);

export const fornecedores = pgTable(
  'fornecedores',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ...doAmbiente(),
    nome: text('nome').notNull(),
    documento: text('documento'), // CNPJ/CPF, só dígitos
    servicos: text('servicos'), //   o que fornece: "Link de internet", "Impressoras alugadas"
    contatoNome: text('contato_nome'),
    email: text('email'),
    telefone: text('telefone'),
    site: text('site'),
    /** Canal para abrir chamado com o fornecedor (0800, portal…) */
    suporte: text('suporte'),
    observacoes: text('observacoes'),
    ativo: boolean('ativo').notNull().default(true),
    ...datas,
  },
  (t) => [
    index('fornecedores_ambiente_idx').on(t.ambienteId),
    uniqueIndex('fornecedores_nome_amb_uq').on(t.ambienteId, sql`lower(${t.nome})`),
    uniqueIndex('fornecedores_documento_amb_uq').on(t.ambienteId, t.documento),
  ],
);

export const tipoContrato = pgEnum('tipo_contrato', [
  'SERVICO',
  'MANUTENCAO',
  'LOCACAO',
  'LICENCIAMENTO',
  'TELECOM',
  'SUPORTE',
  'OUTRO',
]);

/** Contrato com fornecedor: vigência, valores, renovação e aviso antes de vencer. */
export const contratos = pgTable(
  'contratos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ...doAmbiente(),
    fornecedorId: uuid('fornecedor_id')
      .notNull()
      .references(() => fornecedores.id, { onDelete: 'restrict' }),
    clienteId: uuid('cliente_id').references(() => clientes.id, { onDelete: 'cascade' }),
    titulo: text('titulo').notNull(),
    numero: text('numero'),
    tipo: tipoContrato('tipo').notNull().default('SERVICO'),
    valorMensal: numeric('valor_mensal', { precision: 12, scale: 2 }),
    valorTotal: numeric('valor_total', { precision: 14, scale: 2 }),
    inicio: date('inicio', { mode: 'string' }).notNull(),
    fim: date('fim', { mode: 'string' }), // null = prazo indeterminado
    renovacaoAutomatica: boolean('renovacao_automatica').notNull().default(false),
    /** Começa a avisar N dias antes do fim (e de novo com 7 dias e no dia) */
    avisoDias: integer('aviso_dias').notNull().default(30),
    responsavelId: uuid('responsavel_id').references(() => usuarios.id, { onDelete: 'set null' }),
    /** SLA do fornecedor, para comparar com o tempo real das escalações */
    slaHoras: integer('sla_horas'),
    encerradoEm: date('encerrado_em', { mode: 'string' }),
    observacoes: text('observacoes'),
    ...datas,
  },
  (t) => [
    index('contratos_ambiente_idx').on(t.ambienteId),
    index('contratos_fornecedor_idx').on(t.fornecedorId),
    index('contratos_fim_idx').on(t.fim),
    check('contratos_vigencia_ck', sql`${t.fim} is null or ${t.fim} >= ${t.inicio}`),
    check('contratos_aviso_ck', sql`${t.avisoDias} between 0 and 365`),
  ],
);

/** O que o contrato cobre: equipamentos e licenças. */
export const contratoVinculos = pgTable(
  'contrato_vinculos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ...doAmbiente(),
    contratoId: uuid('contrato_id')
      .notNull()
      .references(() => contratos.id, { onDelete: 'cascade' }),
    ativoId: uuid('ativo_id').references(() => ativos.id, { onDelete: 'cascade' }),
    licencaId: uuid('licenca_id').references(() => licencas.id, { onDelete: 'cascade' }),
  },
  (t) => [
    check('contrato_vinculos_um_ck', sql`num_nonnulls(${t.ativoId}, ${t.licencaId}) = 1`),
    uniqueIndex('contrato_vinculos_ativo_uq').on(t.contratoId, t.ativoId),
    uniqueIndex('contrato_vinculos_licenca_uq').on(t.contratoId, t.licencaId),
  ],
);

/** Marcos de aviso já enviados (idempotência da rotina). */
export const contratoAvisos = pgTable(
  'contrato_avisos',
  {
    ...doAmbiente(),
    contratoId: uuid('contrato_id')
      .notNull()
      .references(() => contratos.id, { onDelete: 'cascade' }),
    /** "fim:2027-03-31:30" — muda se a data de fim mudar */
    marco: text('marco').notNull(),
    enviadoEm: timestamp('enviado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.contratoId, t.marco] })],
);

/** Chamado escalado para o fornecedor: protocolo dele e quanto tempo levou. */
export const escalacoes = pgTable(
  'escalacoes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ...doAmbiente(),
    chamadoId: uuid('chamado_id')
      .notNull()
      .references(() => chamados.id, { onDelete: 'cascade' }),
    fornecedorId: uuid('fornecedor_id')
      .notNull()
      .references(() => fornecedores.id, { onDelete: 'restrict' }),
    contratoId: uuid('contrato_id').references(() => contratos.id, { onDelete: 'set null' }),
    protocolo: text('protocolo'),
    abertoEm: timestamp('aberto_em', { withTimezone: true }).notNull().defaultNow(),
    previsao: timestamp('previsao', { withTimezone: true }),
    resolvidoEm: timestamp('resolvido_em', { withTimezone: true }),
    observacao: text('observacao'),
    autorId: uuid('autor_id').references(() => usuarios.id, { onDelete: 'set null' }),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('escalacoes_ambiente_idx').on(t.ambienteId),
    index('escalacoes_chamado_idx').on(t.chamadoId),
    index('escalacoes_fornecedor_idx').on(t.fornecedorId),
  ],
);

/** Tempo trabalhado (em chamado ou avulso). Na TI interna mede esforço; no MSP, vira cobrança. */
export const apontamentos = pgTable(
  'apontamentos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ...doAmbiente(),
    chamadoId: uuid('chamado_id').references(() => chamados.id, { onDelete: 'set null' }),
    clienteId: uuid('cliente_id')
      .notNull()
      .references(() => clientes.id, { onDelete: 'cascade' }),
    tecnicoId: uuid('tecnico_id')
      .notNull()
      .references(() => usuarios.id, { onDelete: 'restrict' }),
    data: date('data', { mode: 'string' }).notNull(),
    minutos: integer('minutos').notNull(),
    descricao: text('descricao').notNull(),
    faturavel: boolean('faturavel').notNull().default(true),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('apontamentos_ambiente_idx').on(t.ambienteId),
    index('apontamentos_cliente_data_idx').on(t.clienteId, t.data),
    index('apontamentos_chamado_idx').on(t.chamadoId),
    check('apontamentos_minutos_ck', sql`${t.minutos} between 1 and 1440`),
  ],
);

/** MSP: pacote de horas mensal do cliente ("20 h/mês por R$ 3.000, hora extra R$ 180"). */
export const contratosCliente = pgTable(
  'contratos_cliente',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ...doAmbiente(),
    clienteId: uuid('cliente_id')
      .notNull()
      .references(() => clientes.id, { onDelete: 'cascade' }),
    nome: text('nome').notNull(),
    minutosMensais: integer('minutos_mensais').notNull(),
    valorMensal: numeric('valor_mensal', { precision: 12, scale: 2 }),
    valorHoraExcedente: numeric('valor_hora_excedente', { precision: 12, scale: 2 }),
    inicio: date('inicio', { mode: 'string' }).notNull(),
    fim: date('fim', { mode: 'string' }),
    observacoes: text('observacoes'),
    ...datas,
  },
  (t) => [
    index('contratos_cliente_ambiente_idx').on(t.ambienteId),
    index('contratos_cliente_cliente_idx').on(t.clienteId),
    check('contratos_cliente_minutos_ck', sql`${t.minutosMensais} >= 0`),
    check('contratos_cliente_vigencia_ck', sql`${t.fim} is null or ${t.fim} >= ${t.inicio}`),
  ],
);

/** Aviso de saldo (80% e 100%) já enviado no mês. */
export const contratoClienteAvisos = pgTable(
  'contrato_cliente_avisos',
  {
    ...doAmbiente(),
    contratoId: uuid('contrato_id')
      .notNull()
      .references(() => contratosCliente.id, { onDelete: 'cascade' }),
    mes: text('mes').notNull(), // 2026-12
    marco: integer('marco').notNull(), // 80 | 100
    enviadoEm: timestamp('enviado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.contratoId, t.mes, t.marco] })],
);

/** Planta baixa de um andar/área de uma unidade (imagem enviada pela TI). */
export const plantas = pgTable(
  'plantas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ...doAmbiente(),
    unidadeId: uuid('unidade_id')
      .notNull()
      .references(() => unidades.id, { onDelete: 'cascade' }),
    nome: text('nome').notNull(), // "3º andar", "Galpão"
    ordem: integer('ordem').notNull().default(0),
    imagemCaminho: text('imagem_caminho').notNull(),
    imagemTipo: text('imagem_tipo').notNull(),
    largura: integer('largura').notNull(),
    altura: integer('altura').notNull(),
    ...datas,
  },
  (t) => [index('plantas_ambiente_idx').on(t.ambienteId), index('plantas_unidade_idx').on(t.unidadeId)],
);

/** Ponto na planta: uma sala ou um equipamento, em posição relativa (0 a 1). */
export const plantaMarcadores = pgTable(
  'planta_marcadores',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ...doAmbiente(),
    plantaId: uuid('planta_id')
      .notNull()
      .references(() => plantas.id, { onDelete: 'cascade' }),
    salaId: uuid('sala_id').references(() => salas.id, { onDelete: 'cascade' }),
    ativoId: uuid('ativo_id').references(() => ativos.id, { onDelete: 'cascade' }),
    x: numeric('x', { precision: 6, scale: 5, mode: 'number' }).notNull(),
    y: numeric('y', { precision: 6, scale: 5, mode: 'number' }).notNull(),
  },
  (t) => [
    index('planta_marcadores_planta_idx').on(t.plantaId),
    check('planta_marcadores_um_ck', sql`num_nonnulls(${t.salaId}, ${t.ativoId}) = 1`),
    check('planta_marcadores_pos_ck', sql`${t.x} between 0 and 1 and ${t.y} between 0 and 1`),
    // cada sala/equipamento aparece em um lugar só
    uniqueIndex('planta_marcadores_sala_uq').on(t.ambienteId, t.salaId),
    uniqueIndex('planta_marcadores_ativo_uq').on(t.ambienteId, t.ativoId),
  ],
);

// ---------- Isolamento entre ambientes (Row Level Security) ----------
// A migration 0005 cria estas políticas e liga FORCE ROW LEVEL SECURITY.
// Tabela nova com ambiente_id precisa entrar aqui e ter RLS ligado na migration dela.

const ambienteAtual = sql`nullif(current_setting('app.ambiente_id', true), '')::uuid`;
type TabelaDoAmbiente = Parameters<ReturnType<typeof pgPolicy>['link']>[0] & { enableRLS: () => unknown };
const isolamento = (t: TabelaDoAmbiente) => {
  t.enableRLS(); // marca a tabela (o drizzle-kit não tenta desligar o RLS num "push")
  return pgPolicy('isolamento_ambiente', {
    as: 'permissive',
    for: 'all',
    to: 'public',
    using: sql`${sql.identifier('ambiente_id')} = ${ambienteAtual}`,
    withCheck: sql`${sql.identifier('ambiente_id')} = ${ambienteAtual}`,
  }).link(t);
};

// "ambientes": leitura e cadastro livres (o login acha pelo endereço); alterar/excluir só o próprio
const idAtual = sql`${sql.identifier('id')} = ${ambienteAtual}`;
ambientes.enableRLS();
export const rls_ambientes_ler = pgPolicy('ambientes_ler', { for: 'select', to: 'public', using: sql`true` }).link(ambientes);
export const rls_ambientes_criar = pgPolicy('ambientes_criar', { for: 'insert', to: 'public', withCheck: sql`true` }).link(ambientes);
export const rls_ambientes_alterar = pgPolicy('ambientes_alterar', { for: 'update', to: 'public', using: idAtual, withCheck: idAtual }).link(ambientes);
export const rls_ambientes_excluir = pgPolicy('ambientes_excluir', { for: 'delete', to: 'public', using: idAtual }).link(ambientes);

export const rls_clientes = isolamento(clientes);
export const rls_unidades = isolamento(unidades);
export const rls_setores = isolamento(setores);
export const rls_salas = isolamento(salas);
export const rls_usuarios = isolamento(usuarios);
export const rls_auditoria = isolamento(auditoria);
export const rls_categorias = isolamento(categorias);
export const rls_slaCriticidade = isolamento(slaCriticidade);
export const rls_chamados = isolamento(chamados);
export const rls_interacoes = isolamento(interacoes);
export const rls_artigos = isolamento(artigos);
export const rls_artigoVersoes = isolamento(artigoVersoes);
export const rls_chamadoArtigos = isolamento(chamadoArtigos);
export const rls_anexos = isolamento(anexos);
export const rls_notificacoes = isolamento(notificacoes);
export const rls_parametros = isolamento(parametros);
export const rls_ativos = isolamento(ativos);
export const rls_ativoHistorico = isolamento(ativoHistorico);
export const rls_termos = isolamento(termos);
export const rls_licencas = isolamento(licencas);
export const rls_licencaAtivos = isolamento(licencaAtivos);
export const rls_itensEstoque = isolamento(itensEstoque);
export const rls_estoqueMovimentacoes = isolamento(estoqueMovimentacoes);
export const rls_contadores = isolamento(contadores);
export const rls_conversas = isolamento(conversas);
export const rls_conversaMembros = isolamento(conversaMembros);
export const rls_mensagens = isolamento(mensagens);
export const rls_comunicados = isolamento(comunicados);
export const rls_comunicadoLeituras = isolamento(comunicadoLeituras);
export const rls_incidentes = isolamento(incidentes);
export const rls_incidenteAtualizacoes = isolamento(incidenteAtualizacoes);
export const rls_planosPreventiva = isolamento(planosPreventiva);
export const rls_fornecedores = isolamento(fornecedores);
export const rls_contratos = isolamento(contratos);
export const rls_contratoVinculos = isolamento(contratoVinculos);
export const rls_contratoAvisos = isolamento(contratoAvisos);
export const rls_escalacoes = isolamento(escalacoes);
export const rls_apontamentos = isolamento(apontamentos);
export const rls_contratosCliente = isolamento(contratosCliente);
export const rls_contratoClienteAvisos = isolamento(contratoClienteAvisos);
export const rls_plantas = isolamento(plantas);
export const rls_plantaMarcadores = isolamento(plantaMarcadores);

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

export const contasRelations = relations(contas, ({ many }) => ({
  espacos: many(contaEspacos),
}));

export const contaEspacosRelations = relations(contaEspacos, ({ one }) => ({
  conta: one(contas, { fields: [contaEspacos.contaId], references: [contas.id] }),
  ambiente: one(ambientes, { fields: [contaEspacos.ambienteId], references: [ambientes.id] }),
}));

export const convitesRelations = relations(convites, ({ one }) => ({
  ambiente: one(ambientes, { fields: [convites.ambienteId], references: [ambientes.id] }),
}));

export const usuariosRelations = relations(usuarios, ({ one, many }) => ({
  conta: one(contas, { fields: [usuarios.contaId], references: [contas.id] }),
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
  incidente: one(incidentes, { fields: [chamados.incidenteId], references: [incidentes.id] }),
  preventiva: one(planosPreventiva, { fields: [chamados.preventivaId], references: [planosPreventiva.id] }),
  escalacoes: many(escalacoes),
  apontamentos: many(apontamentos),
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
  mensagem: one(mensagens, { fields: [anexos.mensagemId], references: [mensagens.id] }),
  contrato: one(contratos, { fields: [anexos.contratoId], references: [contratos.id] }),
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

// ---------- Relações da Fase 4 ----------

export const conversasRelations = relations(conversas, ({ one, many }) => ({
  cliente: one(clientes, { fields: [conversas.clienteId], references: [clientes.id] }),
  membros: many(conversaMembros),
  mensagens: many(mensagens),
}));

export const conversaMembrosRelations = relations(conversaMembros, ({ one }) => ({
  conversa: one(conversas, { fields: [conversaMembros.conversaId], references: [conversas.id] }),
  usuario: one(usuarios, { fields: [conversaMembros.usuarioId], references: [usuarios.id] }),
}));

export const mensagensRelations = relations(mensagens, ({ one, many }) => ({
  conversa: one(conversas, { fields: [mensagens.conversaId], references: [conversas.id] }),
  autor: one(usuarios, { fields: [mensagens.autorId], references: [usuarios.id] }),
  respostaA: one(mensagens, { fields: [mensagens.respostaAId], references: [mensagens.id], relationName: 'resposta' }),
  respostas: many(mensagens, { relationName: 'resposta' }),
  anexos: many(anexos),
}));

export const comunicadosRelations = relations(comunicados, ({ one, many }) => ({
  autor: one(usuarios, { fields: [comunicados.autorId], references: [usuarios.id] }),
  cliente: one(clientes, { fields: [comunicados.clienteId], references: [clientes.id] }),
  unidade: one(unidades, { fields: [comunicados.unidadeId], references: [unidades.id] }),
  setor: one(setores, { fields: [comunicados.setorId], references: [setores.id] }),
  leituras: many(comunicadoLeituras),
}));

export const comunicadoLeiturasRelations = relations(comunicadoLeituras, ({ one }) => ({
  comunicado: one(comunicados, { fields: [comunicadoLeituras.comunicadoId], references: [comunicados.id] }),
  usuario: one(usuarios, { fields: [comunicadoLeituras.usuarioId], references: [usuarios.id] }),
}));

export const incidentesRelations = relations(incidentes, ({ one, many }) => ({
  cliente: one(clientes, { fields: [incidentes.clienteId], references: [clientes.id] }),
  abertoPor: one(usuarios, { fields: [incidentes.abertoPorId], references: [usuarios.id] }),
  atualizacoes: many(incidenteAtualizacoes),
  chamados: many(chamados),
}));

export const incidenteAtualizacoesRelations = relations(incidenteAtualizacoes, ({ one }) => ({
  incidente: one(incidentes, { fields: [incidenteAtualizacoes.incidenteId], references: [incidentes.id] }),
  autor: one(usuarios, { fields: [incidenteAtualizacoes.autorId], references: [usuarios.id] }),
}));

// ---------- Relações da Fase 5 ----------

export const planosPreventivaRelations = relations(planosPreventiva, ({ one, many }) => ({
  equipamento: one(ativos, { fields: [planosPreventiva.ativoId], references: [ativos.id] }),
  cliente: one(clientes, { fields: [planosPreventiva.clienteId], references: [clientes.id] }),
  categoria: one(categorias, { fields: [planosPreventiva.categoriaId], references: [categorias.id] }),
  tecnico: one(usuarios, { fields: [planosPreventiva.tecnicoId], references: [usuarios.id] }),
  chamados: many(chamados),
}));

export const fornecedoresRelations = relations(fornecedores, ({ many }) => ({
  contratos: many(contratos),
  escalacoes: many(escalacoes),
}));

export const contratosRelations = relations(contratos, ({ one, many }) => ({
  fornecedor: one(fornecedores, { fields: [contratos.fornecedorId], references: [fornecedores.id] }),
  cliente: one(clientes, { fields: [contratos.clienteId], references: [clientes.id] }),
  responsavel: one(usuarios, { fields: [contratos.responsavelId], references: [usuarios.id] }),
  vinculos: many(contratoVinculos),
  anexos: many(anexos),
}));

export const contratoVinculosRelations = relations(contratoVinculos, ({ one }) => ({
  contrato: one(contratos, { fields: [contratoVinculos.contratoId], references: [contratos.id] }),
  ativo: one(ativos, { fields: [contratoVinculos.ativoId], references: [ativos.id] }),
  licenca: one(licencas, { fields: [contratoVinculos.licencaId], references: [licencas.id] }),
}));

export const escalacoesRelations = relations(escalacoes, ({ one }) => ({
  chamado: one(chamados, { fields: [escalacoes.chamadoId], references: [chamados.id] }),
  fornecedor: one(fornecedores, { fields: [escalacoes.fornecedorId], references: [fornecedores.id] }),
  contrato: one(contratos, { fields: [escalacoes.contratoId], references: [contratos.id] }),
  autor: one(usuarios, { fields: [escalacoes.autorId], references: [usuarios.id] }),
}));

export const apontamentosRelations = relations(apontamentos, ({ one }) => ({
  chamado: one(chamados, { fields: [apontamentos.chamadoId], references: [chamados.id] }),
  cliente: one(clientes, { fields: [apontamentos.clienteId], references: [clientes.id] }),
  tecnico: one(usuarios, { fields: [apontamentos.tecnicoId], references: [usuarios.id] }),
}));

export const contratosClienteRelations = relations(contratosCliente, ({ one }) => ({
  cliente: one(clientes, { fields: [contratosCliente.clienteId], references: [clientes.id] }),
}));

export const plantasRelations = relations(plantas, ({ one, many }) => ({
  unidade: one(unidades, { fields: [plantas.unidadeId], references: [unidades.id] }),
  marcadores: many(plantaMarcadores),
}));

export const plantaMarcadoresRelations = relations(plantaMarcadores, ({ one }) => ({
  planta: one(plantas, { fields: [plantaMarcadores.plantaId], references: [plantas.id] }),
  sala: one(salas, { fields: [plantaMarcadores.salaId], references: [salas.id] }),
  ativo: one(ativos, { fields: [plantaMarcadores.ativoId], references: [ativos.id] }),
}));
