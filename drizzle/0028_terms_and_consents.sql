-- Termos de uso / aviso de privacidade (texto da academia, versionado) e
-- registro de aceite do aluno. Só cria tabelas novas; não altera dados existentes.
CREATE TABLE IF NOT EXISTS "legal_documents" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE cascade,
  "kind" varchar(32) NOT NULL,
  "version" integer NOT NULL,
  "body" text NOT NULL,
  "created_by" uuid REFERENCES "tenant_users"("id") ON DELETE set null,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "legal_documents_kind_check" CHECK ("kind" IN ('terms_privacy')),
  CONSTRAINT "legal_documents_version_check" CHECK ("version" >= 1),
  CONSTRAINT "legal_documents_body_check" CHECK (length("body") BETWEEN 50 AND 60000)
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "legal_documents_tenant_kind_version" ON "legal_documents" ("tenant_id", "kind", "version");--> statement-breakpoint

-- Histórico só de inclusão: o estado atual é o registro mais recente por tipo.
CREATE TABLE IF NOT EXISTS "student_consents" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE cascade,
  "student_id" uuid NOT NULL REFERENCES "students"("id") ON DELETE cascade,
  "kind" varchar(32) NOT NULL,
  "granted" boolean NOT NULL,
  "document_id" uuid REFERENCES "legal_documents"("id") ON DELETE restrict,
  "method" varchar(32) NOT NULL,
  "recorded_by" uuid REFERENCES "tenant_users"("id") ON DELETE set null,
  "recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "student_consents_kind_check" CHECK ("kind" IN ('terms_privacy', 'biometric')),
  CONSTRAINT "student_consents_method_check" CHECK ("method" IN ('paper_signed', 'in_person')),
  CONSTRAINT "student_consents_document_check" CHECK (
    "kind" <> 'terms_privacy' OR "granted" = false OR "document_id" IS NOT NULL
  )
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "student_consents_student_idx" ON "student_consents" ("tenant_id", "student_id", "kind", "recorded_at");--> statement-breakpoint

ALTER TABLE "legal_documents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "legal_documents" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "legal_documents_select" ON "legal_documents" FOR SELECT USING ("app"."tenant_row_ok"("tenant_id"));--> statement-breakpoint
CREATE POLICY "legal_documents_insert" ON "legal_documents" FOR INSERT WITH CHECK ("app"."tenant_row_ok"("tenant_id"));--> statement-breakpoint
CREATE POLICY "legal_documents_update" ON "legal_documents" FOR UPDATE USING ("app"."tenant_row_ok"("tenant_id")) WITH CHECK ("app"."tenant_row_ok"("tenant_id"));--> statement-breakpoint
CREATE POLICY "legal_documents_delete" ON "legal_documents" FOR DELETE USING ("app"."tenant_row_ok"("tenant_id"));--> statement-breakpoint

ALTER TABLE "student_consents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "student_consents" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "student_consents_select" ON "student_consents" FOR SELECT USING ("app"."tenant_row_ok"("tenant_id"));--> statement-breakpoint
CREATE POLICY "student_consents_insert" ON "student_consents" FOR INSERT WITH CHECK ("app"."tenant_row_ok"("tenant_id"));--> statement-breakpoint
CREATE POLICY "student_consents_update" ON "student_consents" FOR UPDATE USING ("app"."tenant_row_ok"("tenant_id")) WITH CHECK ("app"."tenant_row_ok"("tenant_id"));--> statement-breakpoint
CREATE POLICY "student_consents_delete" ON "student_consents" FOR DELETE USING ("app"."tenant_row_ok"("tenant_id"));--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE, DELETE ON "legal_documents", "student_consents" TO versatil_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "legal_documents", "student_consents" TO versatil_platform;
