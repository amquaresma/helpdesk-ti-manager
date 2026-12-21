CREATE TYPE "public"."frequencia_preventiva" AS ENUM('DIAS', 'SEMANAS', 'MESES', 'ANOS');--> statement-breakpoint
CREATE TYPE "public"."tipo_contrato" AS ENUM('SERVICO', 'MANUTENCAO', 'LOCACAO', 'LICENCIAMENTO', 'TELECOM', 'SUPORTE', 'OUTRO');--> statement-breakpoint
CREATE TABLE "apontamentos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ambiente_id" uuid DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid NOT NULL,
	"chamado_id" uuid,
	"cliente_id" uuid NOT NULL,
	"tecnico_id" uuid NOT NULL,
	"data" date NOT NULL,
	"minutos" integer NOT NULL,
	"descricao" text NOT NULL,
	"faturavel" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "apontamentos_minutos_ck" CHECK ("apontamentos"."minutos" between 1 and 1440)
);
--> statement-breakpoint
ALTER TABLE "apontamentos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "contrato_avisos" (
	"ambiente_id" uuid DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid NOT NULL,
	"contrato_id" uuid NOT NULL,
	"marco" text NOT NULL,
	"enviado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contrato_avisos_contrato_id_marco_pk" PRIMARY KEY("contrato_id","marco")
);
--> statement-breakpoint
ALTER TABLE "contrato_avisos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "contrato_cliente_avisos" (
	"ambiente_id" uuid DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid NOT NULL,
	"contrato_id" uuid NOT NULL,
	"mes" text NOT NULL,
	"marco" integer NOT NULL,
	"enviado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contrato_cliente_avisos_contrato_id_mes_marco_pk" PRIMARY KEY("contrato_id","mes","marco")
);
--> statement-breakpoint
ALTER TABLE "contrato_cliente_avisos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "contrato_vinculos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ambiente_id" uuid DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid NOT NULL,
	"contrato_id" uuid NOT NULL,
	"ativo_id" uuid,
	"licenca_id" uuid,
	CONSTRAINT "contrato_vinculos_um_ck" CHECK (num_nonnulls("contrato_vinculos"."ativo_id", "contrato_vinculos"."licenca_id") = 1)
);
--> statement-breakpoint
ALTER TABLE "contrato_vinculos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "contratos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ambiente_id" uuid DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid NOT NULL,
	"fornecedor_id" uuid NOT NULL,
	"cliente_id" uuid,
	"titulo" text NOT NULL,
	"numero" text,
	"tipo" "tipo_contrato" DEFAULT 'SERVICO' NOT NULL,
	"valor_mensal" numeric(12, 2),
	"valor_total" numeric(14, 2),
	"inicio" date NOT NULL,
	"fim" date,
	"renovacao_automatica" boolean DEFAULT false NOT NULL,
	"aviso_dias" integer DEFAULT 30 NOT NULL,
	"responsavel_id" uuid,
	"sla_horas" integer,
	"encerrado_em" date,
	"observacoes" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contratos_vigencia_ck" CHECK ("contratos"."fim" is null or "contratos"."fim" >= "contratos"."inicio"),
	CONSTRAINT "contratos_aviso_ck" CHECK ("contratos"."aviso_dias" between 0 and 365)
);
--> statement-breakpoint
ALTER TABLE "contratos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "contratos_cliente" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ambiente_id" uuid DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid NOT NULL,
	"cliente_id" uuid NOT NULL,
	"nome" text NOT NULL,
	"minutos_mensais" integer NOT NULL,
	"valor_mensal" numeric(12, 2),
	"valor_hora_excedente" numeric(12, 2),
	"inicio" date NOT NULL,
	"fim" date,
	"observacoes" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contratos_cliente_minutos_ck" CHECK ("contratos_cliente"."minutos_mensais" >= 0),
	CONSTRAINT "contratos_cliente_vigencia_ck" CHECK ("contratos_cliente"."fim" is null or "contratos_cliente"."fim" >= "contratos_cliente"."inicio")
);
--> statement-breakpoint
ALTER TABLE "contratos_cliente" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "escalacoes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ambiente_id" uuid DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid NOT NULL,
	"chamado_id" uuid NOT NULL,
	"fornecedor_id" uuid NOT NULL,
	"contrato_id" uuid,
	"protocolo" text,
	"aberto_em" timestamp with time zone DEFAULT now() NOT NULL,
	"previsao" timestamp with time zone,
	"resolvido_em" timestamp with time zone,
	"observacao" text,
	"autor_id" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "escalacoes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "fornecedores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ambiente_id" uuid DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid NOT NULL,
	"nome" text NOT NULL,
	"documento" text,
	"servicos" text,
	"contato_nome" text,
	"email" text,
	"telefone" text,
	"site" text,
	"suporte" text,
	"observacoes" text,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "fornecedores" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "planos_preventiva" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ambiente_id" uuid DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid NOT NULL,
	"titulo" text NOT NULL,
	"instrucoes" text,
	"checklist" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"frequencia" "frequencia_preventiva" NOT NULL,
	"intervalo" integer DEFAULT 1 NOT NULL,
	"proxima_em" date NOT NULL,
	"antecedencia_dias" integer DEFAULT 0 NOT NULL,
	"ativo_id" uuid,
	"tipo_ativo" text,
	"cliente_id" uuid,
	"categoria_id" uuid,
	"criticidade" "criticidade" DEFAULT 'BAIXA' NOT NULL,
	"tecnico_id" uuid,
	"ativo" boolean DEFAULT true NOT NULL,
	"ultima_geracao_em" timestamp with time zone,
	"criado_por_id" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "planos_preventiva_intervalo_ck" CHECK ("planos_preventiva"."intervalo" between 1 and 1000)
);
--> statement-breakpoint
ALTER TABLE "planos_preventiva" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "planta_marcadores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ambiente_id" uuid DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid NOT NULL,
	"planta_id" uuid NOT NULL,
	"sala_id" uuid,
	"ativo_id" uuid,
	"x" numeric(6, 5) NOT NULL,
	"y" numeric(6, 5) NOT NULL,
	CONSTRAINT "planta_marcadores_um_ck" CHECK (num_nonnulls("planta_marcadores"."sala_id", "planta_marcadores"."ativo_id") = 1),
	CONSTRAINT "planta_marcadores_pos_ck" CHECK ("planta_marcadores"."x" between 0 and 1 and "planta_marcadores"."y" between 0 and 1)
);
--> statement-breakpoint
ALTER TABLE "planta_marcadores" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "plantas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ambiente_id" uuid DEFAULT nullif(current_setting('app.ambiente_id', true), '')::uuid NOT NULL,
	"unidade_id" uuid NOT NULL,
	"nome" text NOT NULL,
	"ordem" integer DEFAULT 0 NOT NULL,
	"imagem_caminho" text NOT NULL,
	"imagem_tipo" text NOT NULL,
	"largura" integer NOT NULL,
	"altura" integer NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "plantas" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "anexos" ADD COLUMN "contrato_id" uuid;--> statement-breakpoint
ALTER TABLE "chamados" ADD COLUMN "preventiva_id" uuid;--> statement-breakpoint
ALTER TABLE "chamados" ADD COLUMN "checklist" jsonb;--> statement-breakpoint
ALTER TABLE "apontamentos" ADD CONSTRAINT "apontamentos_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "apontamentos" ADD CONSTRAINT "apontamentos_chamado_id_chamados_id_fk" FOREIGN KEY ("chamado_id") REFERENCES "public"."chamados"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "apontamentos" ADD CONSTRAINT "apontamentos_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "apontamentos" ADD CONSTRAINT "apontamentos_tecnico_id_usuarios_id_fk" FOREIGN KEY ("tecnico_id") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contrato_avisos" ADD CONSTRAINT "contrato_avisos_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contrato_avisos" ADD CONSTRAINT "contrato_avisos_contrato_id_contratos_id_fk" FOREIGN KEY ("contrato_id") REFERENCES "public"."contratos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contrato_cliente_avisos" ADD CONSTRAINT "contrato_cliente_avisos_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contrato_cliente_avisos" ADD CONSTRAINT "contrato_cliente_avisos_contrato_id_contratos_cliente_id_fk" FOREIGN KEY ("contrato_id") REFERENCES "public"."contratos_cliente"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contrato_vinculos" ADD CONSTRAINT "contrato_vinculos_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contrato_vinculos" ADD CONSTRAINT "contrato_vinculos_contrato_id_contratos_id_fk" FOREIGN KEY ("contrato_id") REFERENCES "public"."contratos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contrato_vinculos" ADD CONSTRAINT "contrato_vinculos_ativo_id_ativos_id_fk" FOREIGN KEY ("ativo_id") REFERENCES "public"."ativos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contrato_vinculos" ADD CONSTRAINT "contrato_vinculos_licenca_id_licencas_id_fk" FOREIGN KEY ("licenca_id") REFERENCES "public"."licencas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contratos" ADD CONSTRAINT "contratos_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contratos" ADD CONSTRAINT "contratos_fornecedor_id_fornecedores_id_fk" FOREIGN KEY ("fornecedor_id") REFERENCES "public"."fornecedores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contratos" ADD CONSTRAINT "contratos_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contratos" ADD CONSTRAINT "contratos_responsavel_id_usuarios_id_fk" FOREIGN KEY ("responsavel_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contratos_cliente" ADD CONSTRAINT "contratos_cliente_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contratos_cliente" ADD CONSTRAINT "contratos_cliente_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "escalacoes" ADD CONSTRAINT "escalacoes_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "escalacoes" ADD CONSTRAINT "escalacoes_chamado_id_chamados_id_fk" FOREIGN KEY ("chamado_id") REFERENCES "public"."chamados"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "escalacoes" ADD CONSTRAINT "escalacoes_fornecedor_id_fornecedores_id_fk" FOREIGN KEY ("fornecedor_id") REFERENCES "public"."fornecedores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "escalacoes" ADD CONSTRAINT "escalacoes_contrato_id_contratos_id_fk" FOREIGN KEY ("contrato_id") REFERENCES "public"."contratos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "escalacoes" ADD CONSTRAINT "escalacoes_autor_id_usuarios_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fornecedores" ADD CONSTRAINT "fornecedores_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planos_preventiva" ADD CONSTRAINT "planos_preventiva_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planos_preventiva" ADD CONSTRAINT "planos_preventiva_ativo_id_ativos_id_fk" FOREIGN KEY ("ativo_id") REFERENCES "public"."ativos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planos_preventiva" ADD CONSTRAINT "planos_preventiva_cliente_id_clientes_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planos_preventiva" ADD CONSTRAINT "planos_preventiva_categoria_id_categorias_id_fk" FOREIGN KEY ("categoria_id") REFERENCES "public"."categorias"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planos_preventiva" ADD CONSTRAINT "planos_preventiva_tecnico_id_usuarios_id_fk" FOREIGN KEY ("tecnico_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planos_preventiva" ADD CONSTRAINT "planos_preventiva_criado_por_id_usuarios_id_fk" FOREIGN KEY ("criado_por_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planta_marcadores" ADD CONSTRAINT "planta_marcadores_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planta_marcadores" ADD CONSTRAINT "planta_marcadores_planta_id_plantas_id_fk" FOREIGN KEY ("planta_id") REFERENCES "public"."plantas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planta_marcadores" ADD CONSTRAINT "planta_marcadores_sala_id_salas_id_fk" FOREIGN KEY ("sala_id") REFERENCES "public"."salas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planta_marcadores" ADD CONSTRAINT "planta_marcadores_ativo_id_ativos_id_fk" FOREIGN KEY ("ativo_id") REFERENCES "public"."ativos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plantas" ADD CONSTRAINT "plantas_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plantas" ADD CONSTRAINT "plantas_unidade_id_unidades_id_fk" FOREIGN KEY ("unidade_id") REFERENCES "public"."unidades"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "apontamentos_ambiente_idx" ON "apontamentos" USING btree ("ambiente_id");--> statement-breakpoint
CREATE INDEX "apontamentos_cliente_data_idx" ON "apontamentos" USING btree ("cliente_id","data");--> statement-breakpoint
CREATE INDEX "apontamentos_chamado_idx" ON "apontamentos" USING btree ("chamado_id");--> statement-breakpoint
CREATE UNIQUE INDEX "contrato_vinculos_ativo_uq" ON "contrato_vinculos" USING btree ("contrato_id","ativo_id");--> statement-breakpoint
CREATE UNIQUE INDEX "contrato_vinculos_licenca_uq" ON "contrato_vinculos" USING btree ("contrato_id","licenca_id");--> statement-breakpoint
CREATE INDEX "contratos_ambiente_idx" ON "contratos" USING btree ("ambiente_id");--> statement-breakpoint
CREATE INDEX "contratos_fornecedor_idx" ON "contratos" USING btree ("fornecedor_id");--> statement-breakpoint
CREATE INDEX "contratos_fim_idx" ON "contratos" USING btree ("fim");--> statement-breakpoint
CREATE INDEX "contratos_cliente_ambiente_idx" ON "contratos_cliente" USING btree ("ambiente_id");--> statement-breakpoint
CREATE INDEX "contratos_cliente_cliente_idx" ON "contratos_cliente" USING btree ("cliente_id");--> statement-breakpoint
CREATE INDEX "escalacoes_ambiente_idx" ON "escalacoes" USING btree ("ambiente_id");--> statement-breakpoint
CREATE INDEX "escalacoes_chamado_idx" ON "escalacoes" USING btree ("chamado_id");--> statement-breakpoint
CREATE INDEX "escalacoes_fornecedor_idx" ON "escalacoes" USING btree ("fornecedor_id");--> statement-breakpoint
CREATE INDEX "fornecedores_ambiente_idx" ON "fornecedores" USING btree ("ambiente_id");--> statement-breakpoint
CREATE UNIQUE INDEX "fornecedores_nome_amb_uq" ON "fornecedores" USING btree ("ambiente_id",lower("nome"));--> statement-breakpoint
CREATE UNIQUE INDEX "fornecedores_documento_amb_uq" ON "fornecedores" USING btree ("ambiente_id","documento");--> statement-breakpoint
CREATE INDEX "planos_preventiva_ambiente_idx" ON "planos_preventiva" USING btree ("ambiente_id");--> statement-breakpoint
CREATE INDEX "planos_preventiva_proxima_idx" ON "planos_preventiva" USING btree ("ativo","proxima_em");--> statement-breakpoint
CREATE INDEX "planta_marcadores_planta_idx" ON "planta_marcadores" USING btree ("planta_id");--> statement-breakpoint
CREATE UNIQUE INDEX "planta_marcadores_sala_uq" ON "planta_marcadores" USING btree ("ambiente_id","sala_id");--> statement-breakpoint
CREATE UNIQUE INDEX "planta_marcadores_ativo_uq" ON "planta_marcadores" USING btree ("ambiente_id","ativo_id");--> statement-breakpoint
CREATE INDEX "plantas_ambiente_idx" ON "plantas" USING btree ("ambiente_id");--> statement-breakpoint
CREATE INDEX "plantas_unidade_idx" ON "plantas" USING btree ("unidade_id");--> statement-breakpoint
ALTER TABLE "anexos" ADD CONSTRAINT "anexos_contrato_id_contratos_id_fk" FOREIGN KEY ("contrato_id") REFERENCES "public"."contratos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chamados" ADD CONSTRAINT "chamados_preventiva_id_planos_preventiva_id_fk" FOREIGN KEY ("preventiva_id") REFERENCES "public"."planos_preventiva"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "apontamentos" AS PERMISSIVE FOR ALL TO public USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "contrato_avisos" AS PERMISSIVE FOR ALL TO public USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "contrato_cliente_avisos" AS PERMISSIVE FOR ALL TO public USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "contrato_vinculos" AS PERMISSIVE FOR ALL TO public USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "contratos" AS PERMISSIVE FOR ALL TO public USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "contratos_cliente" AS PERMISSIVE FOR ALL TO public USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "escalacoes" AS PERMISSIVE FOR ALL TO public USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "fornecedores" AS PERMISSIVE FOR ALL TO public USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "planos_preventiva" AS PERMISSIVE FOR ALL TO public USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "planta_marcadores" AS PERMISSIVE FOR ALL TO public USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);--> statement-breakpoint
CREATE POLICY "isolamento_ambiente" ON "plantas" AS PERMISSIVE FOR ALL TO public USING ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid) WITH CHECK ("ambiente_id" = nullif(current_setting('app.ambiente_id', true), '')::uuid);
--> statement-breakpoint
-- O dono da tabela também obedece ao isolamento entre ambientes
ALTER TABLE "planos_preventiva" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "fornecedores" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "contratos" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "contrato_vinculos" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "contrato_avisos" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "escalacoes" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "apontamentos" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "contratos_cliente" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "contrato_cliente_avisos" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "plantas" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "planta_marcadores" FORCE ROW LEVEL SECURITY;
