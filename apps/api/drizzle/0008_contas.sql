CREATE TABLE "conta_espacos" (
	"conta_id" uuid NOT NULL,
	"ambiente_id" uuid NOT NULL,
	"usuario_id" uuid NOT NULL,
	"ultimo_acesso" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "conta_espacos_conta_id_ambiente_id_pk" PRIMARY KEY("conta_id","ambiente_id")
);
--> statement-breakpoint
CREATE TABLE "contas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"nome" text NOT NULL,
	"origem" "origem_auth" DEFAULT 'LOCAL' NOT NULL,
	"senha_hash" text,
	"senha_provisoria" boolean DEFAULT false NOT NULL,
	"criada_por_ambiente_id" uuid,
	"versao_sessao" integer DEFAULT 1 NOT NULL,
	"passo_a_passo_oculto" boolean DEFAULT false NOT NULL,
	"termos_aceitos" text,
	"ultimo_acesso" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "convites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ambiente_id" uuid NOT NULL,
	"codigo" text NOT NULL,
	"perfil" "perfil" DEFAULT 'COLABORADOR' NOT NULL,
	"cliente_id" uuid,
	"dominio" text,
	"ativo" boolean DEFAULT true NOT NULL,
	"expira_em" timestamp with time zone,
	"usos" integer DEFAULT 0 NOT NULL,
	"criado_por_id" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "convites_codigo_unique" UNIQUE("codigo")
);
--> statement-breakpoint
CREATE TABLE "tokens_senha" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conta_id" uuid NOT NULL,
	"hash" text NOT NULL,
	"expira_em" timestamp with time zone NOT NULL,
	"usado_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tokens_senha_hash_unique" UNIQUE("hash")
);
--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "conta_id" uuid;--> statement-breakpoint
ALTER TABLE "conta_espacos" ADD CONSTRAINT "conta_espacos_conta_id_contas_id_fk" FOREIGN KEY ("conta_id") REFERENCES "public"."contas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conta_espacos" ADD CONSTRAINT "conta_espacos_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conta_espacos" ADD CONSTRAINT "conta_espacos_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contas" ADD CONSTRAINT "contas_criada_por_ambiente_id_ambientes_id_fk" FOREIGN KEY ("criada_por_ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "convites" ADD CONSTRAINT "convites_ambiente_id_ambientes_id_fk" FOREIGN KEY ("ambiente_id") REFERENCES "public"."ambientes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tokens_senha" ADD CONSTRAINT "tokens_senha_conta_id_contas_id_fk" FOREIGN KEY ("conta_id") REFERENCES "public"."contas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "conta_espacos_usuario_uq" ON "conta_espacos" USING btree ("usuario_id");--> statement-breakpoint
CREATE INDEX "conta_espacos_ambiente_idx" ON "conta_espacos" USING btree ("ambiente_id");--> statement-breakpoint
CREATE UNIQUE INDEX "contas_email_local_uq" ON "contas" USING btree (lower("email")) WHERE "contas"."origem" = 'LOCAL';--> statement-breakpoint
CREATE INDEX "convites_ambiente_idx" ON "convites" USING btree ("ambiente_id");--> statement-breakpoint
CREATE INDEX "tokens_senha_conta_idx" ON "tokens_senha" USING btree ("conta_id");--> statement-breakpoint
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_conta_id_contas_id_fk" FOREIGN KEY ("conta_id") REFERENCES "public"."contas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "usuarios_conta_idx" ON "usuarios" USING btree ("conta_id");--> statement-breakpoint
-- ---------------------------------------------------------------------------------
-- Cada pessoa que já usa o sistema vira uma CONTA da plataforma.
-- Mesmo e-mail em vários espaços = uma conta só, com a senha do espaço usado por último.
-- (A migration roda como dona das tabelas; sem o FORCE ela enxerga todos os espaços.)
-- ---------------------------------------------------------------------------------
ALTER TABLE "usuarios" NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
INSERT INTO "contas" ("email", "nome", "origem", "senha_hash", "ultimo_acesso", "criado_em")
SELECT DISTINCT ON (lower("email")) lower("email"), "nome", 'LOCAL', "senha_hash", "ultimo_login", "criado_em"
FROM "usuarios"
WHERE "origem_auth" = 'LOCAL' AND "email" NOT LIKE '%@sem-email.local'
ORDER BY lower("email"), ("senha_hash" IS NULL), "ultimo_login" DESC NULLS LAST, "criado_em";
--> statement-breakpoint
UPDATE "usuarios" u SET "conta_id" = c."id"
FROM "contas" c
WHERE c."origem" = 'LOCAL' AND u."origem_auth" = 'LOCAL' AND lower(u."email") = lower(c."email");
--> statement-breakpoint
-- Nome e e-mail passam a ser da conta: iguais em todos os espaços
UPDATE "usuarios" u SET "nome" = c."nome", "email" = c."email"
FROM "contas" c WHERE u."conta_id" = c."id" AND (u."nome" <> c."nome" OR u."email" <> c."email");
--> statement-breakpoint
-- Login de rede: uma conta por usuário (o AD de um espaço só responde por aquele espaço)
CREATE TEMP TABLE "_contas_rede" AS
SELECT "id" AS "usuario_id", gen_random_uuid() AS "conta_id" FROM "usuarios" WHERE "conta_id" IS NULL;
--> statement-breakpoint
INSERT INTO "contas" ("id", "email", "nome", "origem", "ultimo_acesso", "criado_em")
SELECT r."conta_id", u."email", u."nome", 'LDAP', u."ultimo_login", u."criado_em"
FROM "_contas_rede" r JOIN "usuarios" u ON u."id" = r."usuario_id";
--> statement-breakpoint
UPDATE "usuarios" u SET "conta_id" = r."conta_id" FROM "_contas_rede" r WHERE u."id" = r."usuario_id";
--> statement-breakpoint
DROP TABLE "_contas_rede";
--> statement-breakpoint
INSERT INTO "conta_espacos" ("conta_id", "ambiente_id", "usuario_id", "ultimo_acesso")
SELECT "conta_id", "ambiente_id", "id", "ultimo_login" FROM "usuarios" WHERE "conta_id" IS NOT NULL;
--> statement-breakpoint
ALTER TABLE "usuarios" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Tabelas da plataforma: nada de API REST automática do Supabase
DO $$
DECLARE papel text;
BEGIN
  FOREACH papel IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = papel) THEN
      EXECUTE format('REVOKE ALL ON "contas", "conta_espacos", "convites", "tokens_senha" FROM %I', papel);
    END IF;
  END LOOP;
END $$;
