import { NextResponse } from "next/server";
import { z } from "zod";
import { logAudit } from "@/lib/audit/log";
import { jsonError } from "@/lib/api/json";
import { isSessionError, requireTenantSession } from "@/lib/auth/guards";
import { withTenantTransaction } from "@/lib/db/with-tenant";
import {
  CONSENT_KINDS,
  CONSENT_METHODS,
  recordConsent,
  studentConsentState,
} from "@/lib/services/lgpd/consents";

export const dynamic = "force-dynamic";

const idSchema = z.string().uuid();

/** Situação dos termos e do consentimento biométrico do aluno, com histórico. */
export async function GET(
  _request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const session = await requireTenantSession();
  if (isSessionError(session)) return session;
  const { id } = await ctx.params;
  if (!idSchema.safeParse(id).success) return jsonError(400, "ID inválido.");

  const state = await withTenantTransaction(session.tid, (tx) =>
    studentConsentState(tx, session.tid, id),
  );
  return NextResponse.json(state, { headers: { "Cache-Control": "no-store" } });
}

const recordSchema = z.object({
  kind: z.enum(CONSENT_KINDS),
  granted: z.boolean(),
  method: z.enum(CONSENT_METHODS),
});

/** Registra aceite, recusa ou revogação. Não apaga registros anteriores. */
export async function POST(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const session = await requireTenantSession();
  if (isSessionError(session)) return session;
  const tenantId = session.tid;
  const { id } = await ctx.params;
  if (!idSchema.safeParse(id).success) return jsonError(400, "ID inválido.");

  const parsed = recordSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError(400, "Dados inválidos.");

  const result = await withTenantTransaction(tenantId, (tx) =>
    recordConsent(tx, { tenantId, studentId: id, userId: session.sub, ...parsed.data }),
  );
  if (result.status === "not_found") return jsonError(404, "Aluno não encontrado.");
  if (result.status === "invalid") return jsonError(400, result.message);

  await logAudit({
    tenantId,
    actorUserId: session.sub,
    action: parsed.data.granted ? "consent.granted" : "consent.refused",
    entity: "student",
    entityId: id,
    payload: { kind: parsed.data.kind, method: parsed.data.method },
  });
  return NextResponse.json({ id: result.id }, { status: 201 });
}
