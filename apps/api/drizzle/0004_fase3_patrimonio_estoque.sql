CREATE TYPE "public"."status_ativo" AS ENUM('EM_USO', 'DISPONIVEL', 'EM_MANUTENCAO', 'EMPRESTADO', 'DESCARTADO');--> statement-breakpoint
CREATE TYPE "public"."tipo_historico_ativo" AS ENUM('CADASTRO', 'EDICAO', 'TRANSFERENCIA', 'STATUS', 'MANUTENCAO', 'CHAMADO', 'TERMO', 'LICENCA');--> statement-breakpoint
CREATE TYPE "public"."tipo_mov_estoque" AS ENUM('ENTRADA', 'SAIDA', 'AJUSTE');--> statement-breakpoint
CREATE TABLE "ativo_historico" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ativo_id" uuid NOT NULL,
	"tipo" "tipo_historico_ativo" NOT NULL,
	"texto" text NOT NULL,
	"dados" jsonb,
	"autor_id" uuid,
	"chamado_id" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ativos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"codigo" serial NOT NULL,
	"patrimonio" text,
	"tipo" text NOT NULL,
	"marca" text,
	"modelo" text,
	"numero_serie" text,
	"hostname" text,
	"especificacoes" text,
	"observacoes" text,
	"status" "status_ativo" DEFAULT 'EM_USO' NOT NULL,
	"cliente_id" uuid NOT NULL,
	"responsavel_id" uuid,
	"setor_id" uuid,
	"sala_id" uuid,
	"fornecedor" text,
	"nota_fiscal" text,
	"data_aquisicao" date,
	"valor_aquisicao" numeric(12, 2),
	"garantia_ate" date,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ativos_codigo_unique" UNIQUE("codigo"),
	CONSTRAINT "ativos_patrimonio_unique" UNIQUE("patrimonio")
);
--> statement-breakpoint
CREATE TABLE "estoque_movimentacoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" uuid NOT NULL,
	"tipo" "tipo_mov_estoque" NOT NULL,
	"quantidade" integer NOT NULL,
	"saldo_apos" integer NOT NULL,
	"motivo" text,
	"chamado_id" uuid,
	"ativo_id" uuid,
	"retirado_por_id" uuid,
	"usuario_id" uuid,
	"custo_unitario" numeric(12, 2),
	"fornecedor" text,
	"nota_fiscal" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "itens_estoque" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"categoria" text,
	"unidade" text DEFAULT 'un' NOT NULL,
	"quantidade" integer DEFAULT 0 NOT NULL,
	"estoque_minimo" integer DEFAULT 0 NOT NULL,
	"localizacao" text,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "itens_estoque_nome_unique" UNIQUE("nome"),
	CONSTRAINT "itens_estoque_qtd_ck" CHECK ("itens_estoque"."quantidade" >= 0)
);
--> statement-breakpoint
CREATE TABLE "licenca_ativos" (
	"licenca_id" uuid NOT NULL,
	"ativo_id" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "licencas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"fabricante" text,
	"tipo" text DEFAULT 'ASSINATURA' NOT NULL,
	"quantidade" integer DEFAULT 1 NOT NULL,
	"validade" date,
	"chave_cifrada" text,
	"fornecedor" text,
	"custo" numeric(12, 2),
	"observacoes" text,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "termos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ativo_id" uuid NOT NULL,
	"usuario_id" uuid NOT NULL,
	"gerado_por_id" uuid,
	"conteudo" text NOT NULL,
	"aceito_em" timestamp with time zone,
	"aceite_ip" text,
	"cancelado_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chamados" ADD COLUMN "ativo_id" uuid;--> statement-breakpoint
ALTER TABLE "ativo_historico" ADD CONSTRAINT "ativo_historico_ativo_id_ativos_id_fk" FOREIGN KEY ("ativo_id") REFERENCES "public"."ativos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ativo_historico" ADD CONSTRAINT "ativo_historico_autor_id_usuarios_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ativo_historico" ADD CONSTRAINT "ativo_historico_chamado_id_chamados_id_fk" FOREIGN KEY ("chamado_id") REFERENCES "public"."chamados"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ativos" ADD CONSTRAINT "ativos_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ativos" ADD CONSTRAINT "ativos_responsavel_id_usuarios_id_fk" FOREIGN KEY ("responsavel_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ativos" ADD CONSTRAINT "ativos_setor_id_setores_id_fk" FOREIGN KEY ("setor_id") REFERENCES "public"."setores"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ativos" ADD CONSTRAINT "ativos_sala_id_salas_id_fk" FOREIGN KEY ("sala_id") REFERENCES "public"."salas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estoque_movimentacoes" ADD CONSTRAINT "estoque_movimentacoes_item_id_itens_estoque_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."itens_estoque"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estoque_movimentacoes" ADD CONSTRAINT "estoque_movimentacoes_chamado_id_chamados_id_fk" FOREIGN KEY ("chamado_id") REFERENCES "public"."chamados"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estoque_movimentacoes" ADD CONSTRAINT "estoque_movimentacoes_ativo_id_ativos_id_fk" FOREIGN KEY ("ativo_id") REFERENCES "public"."ativos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estoque_movimentacoes" ADD CONSTRAINT "estoque_movimentacoes_retirado_por_id_usuarios_id_fk" FOREIGN KEY ("retirado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estoque_movimentacoes" ADD CONSTRAINT "estoque_movimentacoes_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "licenca_ativos" ADD CONSTRAINT "licenca_ativos_licenca_id_licencas_id_fk" FOREIGN KEY ("licenca_id") REFERENCES "public"."licencas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "licenca_ativos" ADD CONSTRAINT "licenca_ativos_ativo_id_ativos_id_fk" FOREIGN KEY ("ativo_id") REFERENCES "public"."ativos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "termos" ADD CONSTRAINT "termos_ativo_id_ativos_id_fk" FOREIGN KEY ("ativo_id") REFERENCES "public"."ativos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "termos" ADD CONSTRAINT "termos_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "termos" ADD CONSTRAINT "termos_gerado_por_id_usuarios_id_fk" FOREIGN KEY ("gerado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ativo_historico_idx" ON "ativo_historico" USING btree ("ativo_id","criado_em");--> statement-breakpoint
CREATE INDEX "ativos_cliente_idx" ON "ativos" USING btree ("cliente_id");--> statement-breakpoint
CREATE INDEX "ativos_responsavel_idx" ON "ativos" USING btree ("responsavel_id");--> statement-breakpoint
CREATE INDEX "ativos_status_idx" ON "ativos" USING btree ("status");--> statement-breakpoint
CREATE INDEX "ativos_tipo_idx" ON "ativos" USING btree ("tipo");--> statement-breakpoint
CREATE INDEX "ativos_serie_idx" ON "ativos" USING btree ("numero_serie");--> statement-breakpoint
CREATE INDEX "estoque_mov_item_idx" ON "estoque_movimentacoes" USING btree ("item_id","criado_em");--> statement-breakpoint
CREATE INDEX "estoque_mov_chamado_idx" ON "estoque_movimentacoes" USING btree ("chamado_id");--> statement-breakpoint
CREATE UNIQUE INDEX "licenca_ativos_uq" ON "licenca_ativos" USING btree ("licenca_id","ativo_id");--> statement-breakpoint
CREATE INDEX "termos_usuario_idx" ON "termos" USING btree ("usuario_id");--> statement-breakpoint
CREATE INDEX "termos_ativo_idx" ON "termos" USING btree ("ativo_id");--> statement-breakpoint
ALTER TABLE "chamados" ADD CONSTRAINT "chamados_ativo_id_ativos_id_fk" FOREIGN KEY ("ativo_id") REFERENCES "public"."ativos"("id") ON DELETE set null ON UPDATE no action;