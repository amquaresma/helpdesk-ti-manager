-- Multi-ambiente: cada organização ("ambiente") enxerga só os próprios dados.
-- 1) cria "ambientes" e converte a instalação atual (se houver) no primeiro ambiente
-- 2) põe ambiente_id em todas as tabelas, com unicidade e numeração por ambiente
-- 3) liga o Row Level Security do Postgres: o banco recusa ler/gravar fora do ambiente atual

CREATE TABLE "ambientes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "slug" text NOT NULL,
  "nome" text NOT NULL,
  "modo" "modo_operacao" NOT NULL,
  "cor_primaria" text DEFAULT '#2563eb' NOT NULL,
  "logo_url" text,
  "ativo" boolean DEFAULT true NOT NULL,
  "criado_em" timestamp with time zone DEFAULT now() NOT NULL,
  "atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "ambientes_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "contadores" (
  "ambiente_id" uuid NOT NULL,
  "nome" text NOT NULL,
  "valor" integer DEFAULT 0 NOT NULL,
  CONSTRAINT "contadores_ambiente_id_nome_pk" PRIMARY KEY("ambiente_id","nome")
);
--> statement-breakpoint
ALTER TABLE "contadores" ADD CONSTRAINT "contadores_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
-- Instalação existente (setup concluído) vira o primeiro ambiente; endereço gerado a partir do nome
INSERT INTO "ambientes" ("slug", "nome", "modo", "cor_primaria", "logo_url", "criado_em")
SELECT coalesce(nullif(trim(both '-' from regexp_replace(lower(translate(nome_organizacao,
         'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ', 'aaaaaeeeeiiiiooooouuuucnaaaaaeeeeiiiiooooouuuucn')),
         '[^a-z0-9]+', '-', 'g')), ''), 'principal'),
       nome_organizacao, modo, cor_primaria, logo_url, criado_em
FROM "configuracao" WHERE id = 1 AND setup_concluido;
--> statement-breakpoint
-- Sem instalação: os dados padrão vão ser criados junto com cada ambiente novo
DELETE FROM "categorias" WHERE NOT EXISTS (SELECT 1 FROM "ambientes");
--> statement-breakpoint
DELETE FROM "sla_criticidade" WHERE NOT EXISTS (SELECT 1 FROM "ambientes");
--> statement-breakpoint
DELETE FROM "parametros" WHERE NOT EXISTS (SELECT 1 FROM "ambientes");
--> statement-breakpoint
DROP TABLE "configuracao";
--> statement-breakpoint
ALTER TABLE "clientes" ADD COLUMN "ambiente_id" uuid;
--> statement-breakpoint
UPDATE "clientes" SET "ambiente_id" = (SELECT id FROM "ambientes" ORDER BY criado_em LIMIT 1);
--> statement-breakpoint
ALTER TABLE "clientes" ALTER COLUMN "ambiente_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "clientes" ALTER COLUMN "ambiente_id" SET DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid;
--> statement-breakpoint
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "unidades" ADD COLUMN "ambiente_id" uuid;
--> statement-breakpoint
UPDATE "unidades" SET "ambiente_id" = (SELECT id FROM "ambientes" ORDER BY criado_em LIMIT 1);
--> statement-breakpoint
ALTER TABLE "unidades" ALTER COLUMN "ambiente_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "unidades" ALTER COLUMN "ambiente_id" SET DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid;
--> statement-breakpoint
ALTER TABLE "unidades" ADD CONSTRAINT "unidades_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "setores" ADD COLUMN "ambiente_id" uuid;
--> statement-breakpoint
UPDATE "setores" SET "ambiente_id" = (SELECT id FROM "ambientes" ORDER BY criado_em LIMIT 1);
--> statement-breakpoint
ALTER TABLE "setores" ALTER COLUMN "ambiente_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "setores" ALTER COLUMN "ambiente_id" SET DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid;
--> statement-breakpoint
ALTER TABLE "setores" ADD CONSTRAINT "setores_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "salas" ADD COLUMN "ambiente_id" uuid;
--> statement-breakpoint
UPDATE "salas" SET "ambiente_id" = (SELECT id FROM "ambientes" ORDER BY criado_em LIMIT 1);
--> statement-breakpoint
ALTER TABLE "salas" ALTER COLUMN "ambiente_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "salas" ALTER COLUMN "ambiente_id" SET DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid;
--> statement-breakpoint
ALTER TABLE "salas" ADD CONSTRAINT "salas_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "ambiente_id" uuid;
--> statement-breakpoint
UPDATE "usuarios" SET "ambiente_id" = (SELECT id FROM "ambientes" ORDER BY criado_em LIMIT 1);
--> statement-breakpoint
ALTER TABLE "usuarios" ALTER COLUMN "ambiente_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "usuarios" ALTER COLUMN "ambiente_id" SET DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid;
--> statement-breakpoint
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "auditoria" ADD COLUMN "ambiente_id" uuid;
--> statement-breakpoint
UPDATE "auditoria" SET "ambiente_id" = (SELECT id FROM "ambientes" ORDER BY criado_em LIMIT 1);
--> statement-breakpoint
ALTER TABLE "auditoria" ALTER COLUMN "ambiente_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "auditoria" ALTER COLUMN "ambiente_id" SET DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid;
--> statement-breakpoint
ALTER TABLE "auditoria" ADD CONSTRAINT "auditoria_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "categorias" ADD COLUMN "ambiente_id" uuid;
--> statement-breakpoint
UPDATE "categorias" SET "ambiente_id" = (SELECT id FROM "ambientes" ORDER BY criado_em LIMIT 1);
--> statement-breakpoint
ALTER TABLE "categorias" ALTER COLUMN "ambiente_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "categorias" ALTER COLUMN "ambiente_id" SET DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid;
--> statement-breakpoint
ALTER TABLE "categorias" ADD CONSTRAINT "categorias_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sla_criticidade" ADD COLUMN "ambiente_id" uuid;
--> statement-breakpoint
UPDATE "sla_criticidade" SET "ambiente_id" = (SELECT id FROM "ambientes" ORDER BY criado_em LIMIT 1);
--> statement-breakpoint
ALTER TABLE "sla_criticidade" ALTER COLUMN "ambiente_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "sla_criticidade" ALTER COLUMN "ambiente_id" SET DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid;
--> statement-breakpoint
ALTER TABLE "sla_criticidade" ADD CONSTRAINT "sla_criticidade_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "chamados" ADD COLUMN "ambiente_id" uuid;
--> statement-breakpoint
UPDATE "chamados" SET "ambiente_id" = (SELECT id FROM "ambientes" ORDER BY criado_em LIMIT 1);
--> statement-breakpoint
ALTER TABLE "chamados" ALTER COLUMN "ambiente_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "chamados" ALTER COLUMN "ambiente_id" SET DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid;
--> statement-breakpoint
ALTER TABLE "chamados" ADD CONSTRAINT "chamados_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "chamado_interacoes" ADD COLUMN "ambiente_id" uuid;
--> statement-breakpoint
UPDATE "chamado_interacoes" SET "ambiente_id" = (SELECT id FROM "ambientes" ORDER BY criado_em LIMIT 1);
--> statement-breakpoint
ALTER TABLE "chamado_interacoes" ALTER COLUMN "ambiente_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "chamado_interacoes" ALTER COLUMN "ambiente_id" SET DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid;
--> statement-breakpoint
ALTER TABLE "chamado_interacoes" ADD CONSTRAINT "chamado_interacoes_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "artigos" ADD COLUMN "ambiente_id" uuid;
--> statement-breakpoint
UPDATE "artigos" SET "ambiente_id" = (SELECT id FROM "ambientes" ORDER BY criado_em LIMIT 1);
--> statement-breakpoint
ALTER TABLE "artigos" ALTER COLUMN "ambiente_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "artigos" ALTER COLUMN "ambiente_id" SET DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid;
--> statement-breakpoint
ALTER TABLE "artigos" ADD CONSTRAINT "artigos_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "artigo_versoes" ADD COLUMN "ambiente_id" uuid;
--> statement-breakpoint
UPDATE "artigo_versoes" SET "ambiente_id" = (SELECT id FROM "ambientes" ORDER BY criado_em LIMIT 1);
--> statement-breakpoint
ALTER TABLE "artigo_versoes" ALTER COLUMN "ambiente_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "artigo_versoes" ALTER COLUMN "ambiente_id" SET DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid;
--> statement-breakpoint
ALTER TABLE "artigo_versoes" ADD CONSTRAINT "artigo_versoes_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "chamado_artigos" ADD COLUMN "ambiente_id" uuid;
--> statement-breakpoint
UPDATE "chamado_artigos" SET "ambiente_id" = (SELECT id FROM "ambientes" ORDER BY criado_em LIMIT 1);
--> statement-breakpoint
ALTER TABLE "chamado_artigos" ALTER COLUMN "ambiente_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "chamado_artigos" ALTER COLUMN "ambiente_id" SET DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid;
--> statement-breakpoint
ALTER TABLE "chamado_artigos" ADD CONSTRAINT "chamado_artigos_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "anexos" ADD COLUMN "ambiente_id" uuid;
--> statement-breakpoint
UPDATE "anexos" SET "ambiente_id" = (SELECT id FROM "ambientes" ORDER BY criado_em LIMIT 1);
--> statement-breakpoint
ALTER TABLE "anexos" ALTER COLUMN "ambiente_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "anexos" ALTER COLUMN "ambiente_id" SET DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid;
--> statement-breakpoint
ALTER TABLE "anexos" ADD CONSTRAINT "anexos_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "notificacoes" ADD COLUMN "ambiente_id" uuid;
--> statement-breakpoint
UPDATE "notificacoes" SET "ambiente_id" = (SELECT id FROM "ambientes" ORDER BY criado_em LIMIT 1);
--> statement-breakpoint
ALTER TABLE "notificacoes" ALTER COLUMN "ambiente_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "notificacoes" ALTER COLUMN "ambiente_id" SET DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid;
--> statement-breakpoint
ALTER TABLE "notificacoes" ADD CONSTRAINT "notificacoes_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "parametros" ADD COLUMN "ambiente_id" uuid;
--> statement-breakpoint
UPDATE "parametros" SET "ambiente_id" = (SELECT id FROM "ambientes" ORDER BY criado_em LIMIT 1);
--> statement-breakpoint
ALTER TABLE "parametros" ALTER COLUMN "ambiente_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "parametros" ALTER COLUMN "ambiente_id" SET DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid;
--> statement-breakpoint
ALTER TABLE "parametros" ADD CONSTRAINT "parametros_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ativos" ADD COLUMN "ambiente_id" uuid;
--> statement-breakpoint
UPDATE "ativos" SET "ambiente_id" = (SELECT id FROM "ambientes" ORDER BY criado_em LIMIT 1);
--> statement-breakpoint
ALTER TABLE "ativos" ALTER COLUMN "ambiente_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "ativos" ALTER COLUMN "ambiente_id" SET DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid;
--> statement-breakpoint
ALTER TABLE "ativos" ADD CONSTRAINT "ativos_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ativo_historico" ADD COLUMN "ambiente_id" uuid;
--> statement-breakpoint
UPDATE "ativo_historico" SET "ambiente_id" = (SELECT id FROM "ambientes" ORDER BY criado_em LIMIT 1);
--> statement-breakpoint
ALTER TABLE "ativo_historico" ALTER COLUMN "ambiente_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "ativo_historico" ALTER COLUMN "ambiente_id" SET DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid;
--> statement-breakpoint
ALTER TABLE "ativo_historico" ADD CONSTRAINT "ativo_historico_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "termos" ADD COLUMN "ambiente_id" uuid;
--> statement-breakpoint
UPDATE "termos" SET "ambiente_id" = (SELECT id FROM "ambientes" ORDER BY criado_em LIMIT 1);
--> statement-breakpoint
ALTER TABLE "termos" ALTER COLUMN "ambiente_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "termos" ALTER COLUMN "ambiente_id" SET DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid;
--> statement-breakpoint
ALTER TABLE "termos" ADD CONSTRAINT "termos_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "licencas" ADD COLUMN "ambiente_id" uuid;
--> statement-breakpoint
UPDATE "licencas" SET "ambiente_id" = (SELECT id FROM "ambientes" ORDER BY criado_em LIMIT 1);
--> statement-breakpoint
ALTER TABLE "licencas" ALTER COLUMN "ambiente_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "licencas" ALTER COLUMN "ambiente_id" SET DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid;
--> statement-breakpoint
ALTER TABLE "licencas" ADD CONSTRAINT "licencas_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "licenca_ativos" ADD COLUMN "ambiente_id" uuid;
--> statement-breakpoint
UPDATE "licenca_ativos" SET "ambiente_id" = (SELECT id FROM "ambientes" ORDER BY criado_em LIMIT 1);
--> statement-breakpoint
ALTER TABLE "licenca_ativos" ALTER COLUMN "ambiente_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "licenca_ativos" ALTER COLUMN "ambiente_id" SET DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid;
--> statement-breakpoint
ALTER TABLE "licenca_ativos" ADD CONSTRAINT "licenca_ativos_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "itens_estoque" ADD COLUMN "ambiente_id" uuid;
--> statement-breakpoint
UPDATE "itens_estoque" SET "ambiente_id" = (SELECT id FROM "ambientes" ORDER BY criado_em LIMIT 1);
--> statement-breakpoint
ALTER TABLE "itens_estoque" ALTER COLUMN "ambiente_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "itens_estoque" ALTER COLUMN "ambiente_id" SET DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid;
--> statement-breakpoint
ALTER TABLE "itens_estoque" ADD CONSTRAINT "itens_estoque_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "estoque_movimentacoes" ADD COLUMN "ambiente_id" uuid;
--> statement-breakpoint
UPDATE "estoque_movimentacoes" SET "ambiente_id" = (SELECT id FROM "ambientes" ORDER BY criado_em LIMIT 1);
--> statement-breakpoint
ALTER TABLE "estoque_movimentacoes" ALTER COLUMN "ambiente_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "estoque_movimentacoes" ALTER COLUMN "ambiente_id" SET DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid;
--> statement-breakpoint
ALTER TABLE "estoque_movimentacoes" ADD CONSTRAINT "estoque_movimentacoes_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
-- Unicidade passa a valer dentro de cada ambiente
ALTER TABLE "usuarios" DROP CONSTRAINT "usuarios_email_unique";
--> statement-breakpoint
ALTER TABLE "usuarios" DROP CONSTRAINT "usuarios_usuario_rede_unique";
--> statement-breakpoint
ALTER TABLE "categorias" DROP CONSTRAINT "categorias_nome_unique";
--> statement-breakpoint
ALTER TABLE "chamados" DROP CONSTRAINT "chamados_numero_unique";
--> statement-breakpoint
ALTER TABLE "ativos" DROP CONSTRAINT "ativos_codigo_unique";
--> statement-breakpoint
ALTER TABLE "ativos" DROP CONSTRAINT "ativos_patrimonio_unique";
--> statement-breakpoint
ALTER TABLE "itens_estoque" DROP CONSTRAINT "itens_estoque_nome_unique";
--> statement-breakpoint
CREATE UNIQUE INDEX "usuarios_email_amb_uq" ON "usuarios" USING btree ("ambiente_id","email");
--> statement-breakpoint
CREATE UNIQUE INDEX "usuarios_usuario_rede_amb_uq" ON "usuarios" USING btree ("ambiente_id","usuario_rede");
--> statement-breakpoint
CREATE UNIQUE INDEX "categorias_nome_amb_uq" ON "categorias" USING btree ("ambiente_id","nome");
--> statement-breakpoint
CREATE UNIQUE INDEX "chamados_numero_amb_uq" ON "chamados" USING btree ("ambiente_id","numero");
--> statement-breakpoint
CREATE UNIQUE INDEX "ativos_codigo_amb_uq" ON "ativos" USING btree ("ambiente_id","codigo");
--> statement-breakpoint
CREATE UNIQUE INDEX "ativos_patrimonio_amb_uq" ON "ativos" USING btree ("ambiente_id","patrimonio");
--> statement-breakpoint
CREATE UNIQUE INDEX "itens_estoque_nome_amb_uq" ON "itens_estoque" USING btree ("ambiente_id","nome");
--> statement-breakpoint
ALTER TABLE "sla_criticidade" DROP CONSTRAINT "sla_criticidade_pkey";
--> statement-breakpoint
ALTER TABLE "sla_criticidade" ADD CONSTRAINT "sla_criticidade_ambiente_id_criticidade_pk" PRIMARY KEY("ambiente_id","criticidade");
--> statement-breakpoint
ALTER TABLE "parametros" DROP CONSTRAINT "parametros_pkey";
--> statement-breakpoint
ALTER TABLE "parametros" ADD CONSTRAINT "parametros_ambiente_id_chave_pk" PRIMARY KEY("ambiente_id","chave");
--> statement-breakpoint
CREATE INDEX "chamados_ambiente_idx" ON "chamados" USING btree ("ambiente_id");
--> statement-breakpoint
CREATE INDEX "chamado_interacoes_ambiente_idx" ON "chamado_interacoes" USING btree ("ambiente_id");
--> statement-breakpoint
CREATE INDEX "auditoria_ambiente_idx" ON "auditoria" USING btree ("ambiente_id");
--> statement-breakpoint
CREATE INDEX "notificacoes_ambiente_idx" ON "notificacoes" USING btree ("ambiente_id");
--> statement-breakpoint
CREATE INDEX "ativos_ambiente_idx" ON "ativos" USING btree ("ambiente_id");
--> statement-breakpoint
CREATE INDEX "ativo_historico_ambiente_idx" ON "ativo_historico" USING btree ("ambiente_id");
--> statement-breakpoint
CREATE INDEX "anexos_ambiente_idx" ON "anexos" USING btree ("ambiente_id");
--> statement-breakpoint
CREATE INDEX "estoque_movimentacoes_ambiente_idx" ON "estoque_movimentacoes" USING btree ("ambiente_id");
--> statement-breakpoint
CREATE INDEX "artigos_ambiente_idx" ON "artigos" USING btree ("ambiente_id");
--> statement-breakpoint
CREATE INDEX "termos_ambiente_idx" ON "termos" USING btree ("ambiente_id");
--> statement-breakpoint
-- Numeração própria por ambiente (chamado #1, AT-00001), sem buracos: o contador volta se a gravação falhar
ALTER TABLE "chamados" ALTER COLUMN "numero" SET DEFAULT 0;
--> statement-breakpoint
ALTER TABLE "ativos" ALTER COLUMN "codigo" SET DEFAULT 0;
--> statement-breakpoint
DROP SEQUENCE IF EXISTS "chamados_numero_seq";
--> statement-breakpoint
DROP SEQUENCE IF EXISTS "ativos_codigo_seq";
--> statement-breakpoint
INSERT INTO "contadores" ("ambiente_id", "nome", "valor")
SELECT ambiente_id, 'chamado', max(numero) FROM "chamados" GROUP BY ambiente_id
UNION ALL
SELECT ambiente_id, 'ativo', max(codigo) FROM "ativos" GROUP BY ambiente_id;
--> statement-breakpoint
CREATE FUNCTION "proximo_contador"(amb uuid, qual text) RETURNS integer LANGUAGE sql AS $$
  INSERT INTO contadores (ambiente_id, nome, valor) VALUES (amb, qual, 1)
  ON CONFLICT (ambiente_id, nome) DO UPDATE SET valor = contadores.valor + 1
  RETURNING valor
$$;
--> statement-breakpoint
CREATE FUNCTION "numerar_chamado"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.numero := proximo_contador(NEW.ambiente_id, 'chamado');
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE FUNCTION "numerar_ativo"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.codigo := proximo_contador(NEW.ambiente_id, 'ativo');
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER "chamados_numero_trg" BEFORE INSERT ON "chamados" FOR EACH ROW EXECUTE FUNCTION numerar_chamado();
--> statement-breakpoint
CREATE TRIGGER "ativos_codigo_trg" BEFORE INSERT ON "ativos" FOR EACH ROW EXECUTE FUNCTION numerar_ativo();
--> statement-breakpoint
-- Papel sem privilégios especiais que a API assume ao conectar: superusuário (ou o "postgres"
-- do Supabase) ignora RLS, este papel não. Sem permissão para criar papéis, a API avisa ao subir.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'helpdesk_app') THEN
    CREATE ROLE helpdesk_app NOLOGIN NOBYPASSRLS;
  END IF;
  EXECUTE format('GRANT helpdesk_app TO %I', current_user);
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Sem permissão para criar o papel helpdesk_app: a API vai usar o próprio usuário do banco';
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'helpdesk_app') THEN
    GRANT USAGE ON SCHEMA public TO helpdesk_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO helpdesk_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO helpdesk_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO helpdesk_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO helpdesk_app;
  END IF;
END $$;
--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "clientes" USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "clientes" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "clientes" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "unidades" USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "unidades" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "unidades" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "setores" USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "setores" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "setores" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "salas" USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "salas" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "salas" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "usuarios" USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "usuarios" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "usuarios" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "auditoria" USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "auditoria" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "auditoria" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "categorias" USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "categorias" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "categorias" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "sla_criticidade" USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "sla_criticidade" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "sla_criticidade" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "chamados" USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "chamados" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "chamados" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "chamado_interacoes" USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "chamado_interacoes" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "chamado_interacoes" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "artigos" USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "artigos" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "artigos" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "artigo_versoes" USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "artigo_versoes" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "artigo_versoes" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "chamado_artigos" USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "chamado_artigos" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "chamado_artigos" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "anexos" USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "anexos" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "anexos" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "notificacoes" USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "notificacoes" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "notificacoes" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "parametros" USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "parametros" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "parametros" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "ativos" USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "ativos" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "ativos" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "ativo_historico" USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "ativo_historico" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "ativo_historico" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "termos" USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "termos" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "termos" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "licencas" USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "licencas" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "licencas" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "licenca_ativos" USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "licenca_ativos" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "licenca_ativos" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "itens_estoque" USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "itens_estoque" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "itens_estoque" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "estoque_movimentacoes" USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "estoque_movimentacoes" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "estoque_movimentacoes" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "contadores" USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "contadores" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "contadores" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- "ambientes": todos podem ler (o login acha o ambiente pelo endereço) e criar (cadastro),
-- mas só alterar/excluir o próprio ambiente
CREATE POLICY "ambientes_ler" ON "ambientes" AS PERMISSIVE FOR SELECT TO public USING (true);
--> statement-breakpoint
CREATE POLICY "ambientes_criar" ON "ambientes" AS PERMISSIVE FOR INSERT TO public WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY "ambientes_alterar" ON "ambientes" AS PERMISSIVE FOR UPDATE TO public USING ("id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);
--> statement-breakpoint
CREATE POLICY "ambientes_excluir" ON "ambientes" AS PERMISSIVE FOR DELETE TO public USING ("id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "ambientes" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "ambientes" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Supabase publica o schema public numa API REST automática (papéis anon/authenticated).
-- Este sistema não usa essa API: tira o acesso deles a tudo, inclusive ao que vier depois.
DO $$
DECLARE papel text;
BEGIN
  FOREACH papel IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = papel) THEN
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', papel);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', papel);
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM %I', papel);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', papel);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', papel);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM %I', papel);
    END IF;
  END LOOP;
END $$;
