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
import { relations } from 'drizzle-orm';
import {
  bigserial,
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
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
    dados: jsonb('dados'),
    ip: text('ip'),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('auditoria_entidade_idx').on(t.entidade, t.entidadeId),
    index('auditoria_criado_idx').on(t.criadoEm),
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
