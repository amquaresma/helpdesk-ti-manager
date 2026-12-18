CREATE TABLE "parametros" (
	"chave" text PRIMARY KEY NOT NULL,
	"valor" jsonb NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "usuario_rede" text;--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "receber_email" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_usuario_rede_unique" UNIQUE("usuario_rede");