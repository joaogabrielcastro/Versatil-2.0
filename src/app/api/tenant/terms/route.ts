import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { logAudit } from "@/lib/audit/log";
import { jsonError } from "@/lib/api/json";
import { isSessionError, requireTenantAdmin, requireTenantSession } from "@/lib/auth/guards";
import { tenants } from "@/lib/db/schema";
import { withTenantTransaction } from "@/lib/db/with-tenant";
import {
  currentTermsDocument,
  listTermsVersions,
  publishTerms,
  termsTemplate,
} from "@/lib/services/lgpd/consents";

export const dynamic = "force-dynamic";

/** Termos de uso / aviso de privacidade da academia: versão atual e histórico. */
export async function GET() {
  const session = await requireTenantSession();
  if (isSessionError(session)) return session;
  const tenantId = session.tid;

  const data = await withTenantTransaction(tenantId, async (tx) => {
    const [t] = await tx
      .select({ name: tenants.name })
      .from(tenants)
      .where(eq(tenants.id, tenantId))
      .limit(1);
    const current = await currentTermsDocument(tx, tenantId);
    const versions = await listTermsVersions(tx, tenantId);
    return {
      current,
      versions,
      template: termsTemplate(t?.name ?? "Academia"),
    };
  });
  return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
}

const publishSchema = z.object({ body: z.string().max(60000) });

/** Publica uma nova versão (só administrador). Versões anteriores não mudam. */
export async function POST(request: Request) {
  const session = await requireTenantAdmin();
  if (isSessionError(session)) return session;
  const tenantId = session.tid;

  const parsed = publishSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError(400, "Texto inválido.");

  const result = await withTenantTransaction(tenantId, (tx) =>
    publishTerms(tx, { tenantId, body: parsed.data.body, userId: session.sub }),
  );
  if (result.status === "invalid") return jsonError(400, result.message);

  await logAudit({
    tenantId,
    actorUserId: session.sub,
    action: "terms.published",
    entity: "legal_document",
    entityId: result.id,
    payload: { version: result.version },
  });
  return NextResponse.json({ id: result.id, version: result.version }, { status: 201 });
}
