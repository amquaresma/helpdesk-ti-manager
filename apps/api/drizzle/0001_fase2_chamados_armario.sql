CREATE TYPE "public"."criticidade" AS ENUM('BAIXA', 'MEDIA', 'ALTA', 'CRITICA');--> statement-breakpoint
CREATE TYPE "public"."status_artigo" AS ENUM('RASCUNHO', 'PUBLICADO', 'ARQUIVADO');--> statement-breakpoint
CREATE TYPE "public"."status_chamado" AS ENUM('ABERTO', 'EM_ATENDIMENTO', 'AGUARDANDO_SOLICITANTE', 'RESOLVIDO', 'FECHADO', 'CANCELADO');--> statement-breakpoint
CREATE TYPE "public"."tentou_reiniciar" AS ENUM('SIM', 'NAO', 'NAO_SE_APLICA');--> statement-breakpoint
CREATE TYPE "public"."tipo_interacao" AS ENUM('COMENTARIO', 'NOTA_INTERNA', 'STATUS', 'ATRIBUICAO', 'SISTEMA');--> statement-breakpoint
CREATE TYPE "public"."visibilidade_artigo" AS ENUM('TODOS', 'EQUIPE_TI');--> statement-breakpoint
CREATE TABLE "anexos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chamado_id" uuid,
	"interacao_id" uuid,
	"artigo_id" uuid,
	"nome_original" text NOT NULL,
	"mime_type" text NOT NULL,
	"tamanho" integer NOT NULL,
	"caminho" text NOT NULL,
	"enviado_por_id" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "artigo_versoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"artigo_id" uuid NOT NULL,
	"versao" integer NOT NULL,
	"titulo" text NOT NULL,
	"conteudo" text NOT NULL,
	"autor_id" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "artigos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"titulo" text NOT NULL,
	"resumo" text,
	"conteudo" text NOT NULL,
	"palavras_chave" text DEFAULT '' NOT NULL,
	"categoria_id" uuid,
	"visibilidade" "visibilidade_artigo" DEFAULT 'EQUIPE_TI' NOT NULL,
	"status" "status_artigo" DEFAULT 'PUBLICADO' NOT NULL,
	"versao" integer DEFAULT 1 NOT NULL,
	"visualizacoes" integer DEFAULT 0 NOT NULL,
	"autor_id" uuid,
	"atualizado_por_id" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "categorias" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"descricao" text,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "categorias_nome_unique" UNIQUE("nome")
);
--> statement-breakpoint
CREATE TABLE "chamado_artigos" (
	"chamado_id" uuid NOT NULL,
	"artigo_id" uuid NOT NULL,
	"vinculado_por_id" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chamados" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"numero" serial NOT NULL,
	"titulo" text NOT NULL,
	"descricao" text NOT NULL,
	"criticidade" "criticidade" DEFAULT 'MEDIA' NOT NULL,
	"status" "status_chamado" DEFAULT 'ABERTO' NOT NULL,
	"tentou_reiniciar" "tentou_reiniciar" DEFAULT 'NAO_SE_APLICA' NOT NULL,
	"observacoes" text,
	"categoria_id" uuid,
	"cliente_id" uuid NOT NULL,
	"solicitante_id" uuid NOT NULL,
	"tecnico_id" uuid,
	"aberto_por_id" uuid,
	"setor_id" uuid,
	"sala_id" uuid,
	"prazo_resposta" timestamp with time zone NOT NULL,
	"prazo_solucao" timestamp with time zone NOT NULL,
	"primeira_resposta_em" timestamp with time zone,
	"resolvido_em" timestamp with time zone,
	"fechado_em" timestamp with time zone,
	"avaliacao_nota" integer,
	"avaliacao_comentario" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chamados_numero_unique" UNIQUE("numero"),
	CONSTRAINT "chamados_nota_ck" CHECK ("chamados"."avaliacao_nota" IS NULL OR "chamados"."avaliacao_nota" BETWEEN 1 AND 5)
);
--> statement-breakpoint
CREATE TABLE "chamado_interacoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chamado_id" uuid NOT NULL,
	"autor_id" uuid,
	"tipo" "tipo_interacao" NOT NULL,
	"texto" text,
	"dados" jsonb,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notificacoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"titulo" text NOT NULL,
	"texto" text,
	"link" text,
	"lida" boolean DEFAULT false NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sla_criticidade" (
	"criticidade" "criticidade" PRIMARY KEY NOT NULL,
	"resposta_min" integer NOT NULL,
	"solucao_min" integer NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "auditoria" ADD COLUMN "descricao" text;--> statement-breakpoint
ALTER TABLE "anexos" ADD CONSTRAINT "anexos_chamado_id_chamados_id_fk" FOREIGN KEY ("chamado_id") REFERENCES "public"."chamados"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anexos" ADD CONSTRAINT "anexos_interacao_id_chamado_interacoes_id_fk" FOREIGN KEY ("interacao_id") REFERENCES "public"."chamado_interacoes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anexos" ADD CONSTRAINT "anexos_artigo_id_artigos_id_fk" FOREIGN KEY ("artigo_id") REFERENCES "public"."artigos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anexos" ADD CONSTRAINT "anexos_enviado_por_id_usuarios_id_fk" FOREIGN KEY ("enviado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artigo_versoes" ADD CONSTRAINT "artigo_versoes_artigo_id_artigos_id_fk" FOREIGN KEY ("artigo_id") REFERENCES "public"."artigos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artigo_versoes" ADD CONSTRAINT "artigo_versoes_autor_id_usuarios_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artigos" ADD CONSTRAINT "artigos_categoria_id_categorias_id_fk" FOREIGN KEY ("categoria_id") REFERENCES "public"."categorias"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artigos" ADD CONSTRAINT "artigos_autor_id_usuarios_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artigos" ADD CONSTRAINT "artigos_atualizado_por_id_usuarios_id_fk" FOREIGN KEY ("atualizado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chamado_artigos" ADD CONSTRAINT "chamado_artigos_chamado_id_chamados_id_fk" FOREIGN KEY ("chamado_id") REFERENCES "public"."chamados"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chamado_artigos" ADD CONSTRAINT "chamado_artigos_artigo_id_artigos_id_fk" FOREIGN KEY ("artigo_id") REFERENCES "public"."artigos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chamado_artigos" ADD CONSTRAINT "chamado_artigos_vinculado_por_id_usuarios_id_fk" FOREIGN KEY ("vinculado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chamados" ADD CONSTRAINT "chamados_categoria_id_categorias_id_fk" FOREIGN KEY ("categoria_id") REFERENCES "public"."categorias"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chamados" ADD CONSTRAINT "chamados_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chamados" ADD CONSTRAINT "chamados_solicitante_id_usuarios_id_fk" FOREIGN KEY ("solicitante_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chamados" ADD CONSTRAINT "chamados_tecnico_id_usuarios_id_fk" FOREIGN KEY ("tecnico_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chamados" ADD CONSTRAINT "chamados_aberto_por_id_usuarios_id_fk" FOREIGN KEY ("aberto_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chamados" ADD CONSTRAINT "chamados_setor_id_setores_id_fk" FOREIGN KEY ("setor_id") REFERENCES "public"."setores"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chamados" ADD CONSTRAINT "chamados_sala_id_salas_id_fk" FOREIGN KEY ("sala_id") REFERENCES "public"."salas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chamado_interacoes" ADD CONSTRAINT "chamado_interacoes_chamado_id_chamados_id_fk" FOREIGN KEY ("chamado_id") REFERENCES "public"."chamados"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chamado_interacoes" ADD CONSTRAINT "chamado_interacoes_autor_id_usuarios_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notificacoes" ADD CONSTRAINT "notificacoes_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "anexos_chamado_idx" ON "anexos" USING btree ("chamado_id");--> statement-breakpoint
CREATE INDEX "anexos_artigo_idx" ON "anexos" USING btree ("artigo_id");--> statement-breakpoint
CREATE UNIQUE INDEX "artigo_versoes_uq" ON "artigo_versoes" USING btree ("artigo_id","versao");--> statement-breakpoint
CREATE INDEX "artigos_categoria_idx" ON "artigos" USING btree ("categoria_id");--> statement-breakpoint
CREATE INDEX "artigos_busca_idx" ON "artigos" USING gin (to_tsvector('portuguese', "titulo" || ' ' || coalesce("resumo", '') || ' ' || "palavras_chave" || ' ' || "conteudo"));--> statement-breakpoint
CREATE UNIQUE INDEX "chamado_artigos_uq" ON "chamado_artigos" USING btree ("chamado_id","artigo_id");--> statement-breakpoint
CREATE INDEX "chamados_status_idx" ON "chamados" USING btree ("status");--> statement-breakpoint
CREATE INDEX "chamados_cliente_idx" ON "chamados" USING btree ("cliente_id");--> statement-breakpoint
CREATE INDEX "chamados_solicitante_idx" ON "chamados" USING btree ("solicitante_id");--> statement-breakpoint
CREATE INDEX "chamados_tecnico_idx" ON "chamados" USING btree ("tecnico_id");--> statement-breakpoint
CREATE INDEX "interacoes_chamado_idx" ON "chamado_interacoes" USING btree ("chamado_id","criado_em");--> statement-breakpoint
CREATE INDEX "notificacoes_usuario_idx" ON "notificacoes" USING btree ("usuario_id","lida","criado_em");