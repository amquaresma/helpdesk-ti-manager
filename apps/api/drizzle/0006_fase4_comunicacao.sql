CREATE TYPE "public"."alcance_comunicado" AS ENUM('TODOS', 'EQUIPE_TI', 'CLIENTE', 'UNIDADE', 'SETOR');--> statement-breakpoint
CREATE TYPE "public"."importancia_comunicado" AS ENUM('NORMAL', 'IMPORTANTE', 'URGENTE');--> statement-breakpoint
CREATE TYPE "public"."status_incidente" AS ENUM('INVESTIGANDO', 'IDENTIFICADO', 'MONITORANDO', 'RESOLVIDO');--> statement-breakpoint
CREATE TYPE "public"."tipo_conversa" AS ENUM('CANAL', 'DIRETA');--> statement-breakpoint
CREATE TABLE "comunicado_leituras" (
	"ambiente_id" uuid DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid NOT NULL,
	"comunicado_id" uuid NOT NULL,
	"usuario_id" uuid NOT NULL,
	"lido_em" timestamp with time zone,
	"confirmado_em" timestamp with time zone,
	CONSTRAINT "comunicado_leituras_comunicado_id_usuario_id_pk" PRIMARY KEY("comunicado_id","usuario_id")
);
--> statement-breakpoint
ALTER TABLE "comunicado_leituras" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "comunicados" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ambiente_id" uuid DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid NOT NULL,
	"titulo" text NOT NULL,
	"conteudo" text NOT NULL,
	"importancia" "importancia_comunicado" DEFAULT 'NORMAL' NOT NULL,
	"alcance" "alcance_comunicado" NOT NULL,
	"cliente_id" uuid,
	"unidade_id" uuid,
	"setor_id" uuid,
	"exige_confirmacao" boolean DEFAULT false NOT NULL,
	"fixado" boolean DEFAULT false NOT NULL,
	"autor_id" uuid,
	"publicado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"expira_em" timestamp with time zone,
	"cancelado_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "comunicados" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "conversa_membros" (
	"ambiente_id" uuid DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid NOT NULL,
	"conversa_id" uuid NOT NULL,
	"usuario_id" uuid NOT NULL,
	"administrador" boolean DEFAULT false NOT NULL,
	"lido_ate" timestamp with time zone,
	"silenciada" boolean DEFAULT false NOT NULL,
	"entrou_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "conversa_membros_conversa_id_usuario_id_pk" PRIMARY KEY("conversa_id","usuario_id")
);
--> statement-breakpoint
ALTER TABLE "conversa_membros" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "conversas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ambiente_id" uuid DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid NOT NULL,
	"tipo" "tipo_conversa" NOT NULL,
	"nome" text,
	"descricao" text,
	"privado" boolean DEFAULT false NOT NULL,
	"cliente_id" uuid,
	"entrada_automatica" boolean DEFAULT false NOT NULL,
	"chave_direta" text,
	"criado_por_id" uuid,
	"arquivado" boolean DEFAULT false NOT NULL,
	"ultima_mensagem_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "conversas" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "incidente_atualizacoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ambiente_id" uuid DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid NOT NULL,
	"incidente_id" uuid NOT NULL,
	"autor_id" uuid,
	"status" "status_incidente" NOT NULL,
	"texto" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "incidente_atualizacoes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "incidentes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ambiente_id" uuid DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid NOT NULL,
	"titulo" text NOT NULL,
	"descricao" text NOT NULL,
	"status" "status_incidente" DEFAULT 'INVESTIGANDO' NOT NULL,
	"criticidade" "criticidade" DEFAULT 'ALTA' NOT NULL,
	"cliente_id" uuid,
	"aberto_por_id" uuid,
	"resolvido_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "incidentes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "mensagens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ambiente_id" uuid DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid NOT NULL,
	"conversa_id" uuid NOT NULL,
	"autor_id" uuid,
	"texto" text NOT NULL,
	"resposta_a_id" uuid,
	"editada_em" timestamp with time zone,
	"apagada_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "mensagens" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "anexos" ADD COLUMN "mensagem_id" uuid;--> statement-breakpoint
ALTER TABLE "chamados" ADD COLUMN "incidente_id" uuid;--> statement-breakpoint
ALTER TABLE "comunicado_leituras" ADD CONSTRAINT "comunicado_leituras_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comunicado_leituras" ADD CONSTRAINT "comunicado_leituras_comunicado_id_comunicados_id_fk" FOREIGN KEY ("comunicado_id") REFERENCES "public"."comunicados"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comunicado_leituras" ADD CONSTRAINT "comunicado_leituras_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comunicados" ADD CONSTRAINT "comunicados_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comunicados" ADD CONSTRAINT "comunicados_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comunicados" ADD CONSTRAINT "comunicados_unidade_id_unidades_id_fk" FOREIGN KEY ("unidade_id") REFERENCES "public"."unidades"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comunicados" ADD CONSTRAINT "comunicados_setor_id_setores_id_fk" FOREIGN KEY ("setor_id") REFERENCES "public"."setores"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comunicados" ADD CONSTRAINT "comunicados_autor_id_usuarios_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversa_membros" ADD CONSTRAINT "conversa_membros_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversa_membros" ADD CONSTRAINT "conversa_membros_conversa_id_conversas_id_fk" FOREIGN KEY ("conversa_id") REFERENCES "public"."conversas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversa_membros" ADD CONSTRAINT "conversa_membros_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversas" ADD CONSTRAINT "conversas_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversas" ADD CONSTRAINT "conversas_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversas" ADD CONSTRAINT "conversas_criado_por_id_usuarios_id_fk" FOREIGN KEY ("criado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incidente_atualizacoes" ADD CONSTRAINT "incidente_atualizacoes_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incidente_atualizacoes" ADD CONSTRAINT "incidente_atualizacoes_incidente_id_incidentes_id_fk" FOREIGN KEY ("incidente_id") REFERENCES "public"."incidentes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incidente_atualizacoes" ADD CONSTRAINT "incidente_atualizacoes_autor_id_usuarios_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incidentes" ADD CONSTRAINT "incidentes_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incidentes" ADD CONSTRAINT "incidentes_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incidentes" ADD CONSTRAINT "incidentes_aberto_por_id_usuarios_id_fk" FOREIGN KEY ("aberto_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mensagens" ADD CONSTRAINT "mensagens_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mensagens" ADD CONSTRAINT "mensagens_conversa_id_conversas_id_fk" FOREIGN KEY ("conversa_id") REFERENCES "public"."conversas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mensagens" ADD CONSTRAINT "mensagens_autor_id_usuarios_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mensagens" ADD CONSTRAINT "mensagens_resposta_a_id_mensagens_id_fk" FOREIGN KEY ("resposta_a_id") REFERENCES "public"."mensagens"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "comunicado_leituras_usuario_idx" ON "comunicado_leituras" USING btree ("usuario_id");--> statement-breakpoint
CREATE INDEX "comunicados_ambiente_idx" ON "comunicados" USING btree ("ambiente_id");--> statement-breakpoint
CREATE INDEX "comunicados_publicado_idx" ON "comunicados" USING btree ("publicado_em");--> statement-breakpoint
CREATE INDEX "conversa_membros_usuario_idx" ON "conversa_membros" USING btree ("usuario_id");--> statement-breakpoint
CREATE INDEX "conversas_ambiente_idx" ON "conversas" USING btree ("ambiente_id");--> statement-breakpoint
CREATE UNIQUE INDEX "conversas_direta_uq" ON "conversas" USING btree ("ambiente_id","chave_direta");--> statement-breakpoint
CREATE UNIQUE INDEX "conversas_canal_nome_uq" ON "conversas" USING btree ("ambiente_id",coalesce("cliente_id", '00000000-0000-0000-0000-000000000000'::uuid),lower("nome")) WHERE "conversas"."tipo" = 'CANAL';--> statement-breakpoint
CREATE INDEX "incidente_atualizacoes_incidente_idx" ON "incidente_atualizacoes" USING btree ("incidente_id","criado_em");--> statement-breakpoint
CREATE INDEX "incidentes_ambiente_idx" ON "incidentes" USING btree ("ambiente_id");--> statement-breakpoint
CREATE INDEX "incidentes_status_idx" ON "incidentes" USING btree ("status");--> statement-breakpoint
CREATE INDEX "mensagens_ambiente_idx" ON "mensagens" USING btree ("ambiente_id");--> statement-breakpoint
CREATE INDEX "mensagens_conversa_idx" ON "mensagens" USING btree ("conversa_id","criado_em");--> statement-breakpoint
ALTER TABLE "anexos" ADD CONSTRAINT "anexos_mensagem_id_mensagens_id_fk" FOREIGN KEY ("mensagem_id") REFERENCES "public"."mensagens"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chamados" ADD CONSTRAINT "chamados_incidente_id_incidentes_id_fk" FOREIGN KEY ("incidente_id") REFERENCES "public"."incidentes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "comunicado_leituras" AS PERMISSIVE FOR ALL TO public USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "comunicados" AS PERMISSIVE FOR ALL TO public USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "conversa_membros" AS PERMISSIVE FOR ALL TO public USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "conversas" AS PERMISSIVE FOR ALL TO public USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "incidente_atualizacoes" AS PERMISSIVE FOR ALL TO public USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "incidentes" AS PERMISSIVE FOR ALL TO public USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "mensagens" AS PERMISSIVE FOR ALL TO public USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);
--> statement-breakpoint
-- Canais iniciais em cada ambiente que já existe: #equipe-ti (só TI) e, na TI interna, #geral (todo mundo)
INSERT INTO "conversas" ("ambiente_id", "tipo", "nome", "descricao", "cliente_id", "entrada_automatica")
SELECT a.id, 'CANAL'::tipo_conversa, 'equipe-ti', 'Conversa da equipe de TI', NULL, true FROM "ambientes" a
UNION ALL
SELECT a.id, 'CANAL'::tipo_conversa, 'geral', 'Avisos e conversas de todos', c.id, true
  FROM "ambientes" a JOIN "clientes" c ON c.ambiente_id = a.id AND c.principal
 WHERE a.modo = 'INTERNO';
--> statement-breakpoint
INSERT INTO "conversa_membros" ("ambiente_id", "conversa_id", "usuario_id", "administrador")
SELECT v.ambiente_id, v.id, u.id, u.perfil IN ('ADMIN', 'GESTOR_TI')
  FROM "conversas" v
  JOIN "usuarios" u ON u.ambiente_id = v.ambiente_id AND u.ativo
 WHERE v.tipo = 'CANAL' AND v.entrada_automatica
   AND (u.perfil IN ('ADMIN', 'GESTOR_TI', 'TECNICO') OR (v.cliente_id IS NOT NULL AND u.cliente_id = v.cliente_id));
--> statement-breakpoint
-- O dono da tabela também obedece ao isolamento entre ambientes
ALTER TABLE "conversas" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "conversa_membros" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "mensagens" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "comunicados" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "comunicado_leituras" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "incidentes" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "incidente_atualizacoes" FORCE ROW LEVEL SECURITY;
