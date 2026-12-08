import { NextResponse } from "next/server";
import { z } from "zod";
import { parseApiDate } from "@/lib/dates/api-date";
import { logAudit } from "@/lib/audit/log";
import { CONSENT_METHODS, recordConsent } from "@/lib/services/lgpd/consents";
import { jsonError } from "@/lib/api/json";
import { getSession } from "@/lib/auth/session";
import { cpfRejectionMessage, parseCpfInput } from "@/lib/cpf";
import { students } from "@/lib/db/schema";
import { withTenantTransaction } from "@/lib/db/with-tenant";
import { listStudentsPage } from "@/lib/services/student-effective-status";
import { recalculateStudentStatus } from "@/lib/services/student-status";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  fullName: z.string().min(2).max(255),
  cpf: z.string().max(32),
  email: z.union([z.string().email(), z.literal("")]).optional(),
  whatsapp: z.string().max(32).optional().nullable(),
  birthDate: z.string().optional().nullable(),
  facialVectorRef: z.string().max(2000).optional().nullable(),
  // Opcional: registra o aceite já no cadastro (ver /api/students/:id/consents).
  consents: z
    .object({
      terms: z.boolean().optional(),
      biometric: z.boolean().optional(),
      method: z.enum(CONSENT_METHODS),
    })
    .optional(),
});

export async function GET(request: Request) {
  const session = await getSession();
  if (!session || session.typ !== "tenant" || !session.tid) {
    return jsonError(401, "Não autenticado como equipe da academia.");
  }

  const tenantId = session.tid;

  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim();
  const statusParam = searchParams.get("status")?.trim() ?? "";
  const statusFilter =
    statusParam === "active" ||
    statusParam === "delinquent" ||
    statusParam === "inactive"
      ? statusParam
      : null;

  const limit = Math.min(
    100,
    Math.max(1, Number(searchParams.get("limit") ?? 50) || 50),
  );
  const offset = Math.max(0, Number(searchParams.get("offset") ?? 0) || 0);

  const rows = await withTenantTransaction(tenantId, (tx) =>
    listStudentsPage(tx, tenantId, {
      q,
      status: statusFilter,
      limit,
      offset,
    }),
  );

  return NextResponse.json({
    items: rows.items,
    total: rows.total,
    limit,
    offset,
  });
}

class ConsentError extends Error {}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session || session.typ !== "tenant" || !session.tid) {
    return jsonError(401, "Não autenticado como equipe da academia.");
  }

  const tenantId = session.tid;

  let body: z.infer<typeof createSchema>;
  try {
    body = createSchema.parse(await request.json());
  } catch {
    return jsonError(400, "Payload inválido.");
  }

  const birthDate =
    body.birthDate && body.birthDate.length > 0
      ? parseApiDate(body.birthDate)
      : null;
  if (birthDate && Number.isNaN(birthDate.getTime())) {
    return jsonError(400, "Data de nascimento inválida.");
  }

  const email =
    body.email && body.email.length > 0 ? body.email : null;

  const cpfMessage = cpfRejectionMessage(body.cpf);
  if (cpfMessage) {
    return jsonError(400, cpfMessage);
  }
  const cpf = parseCpfInput(body.cpf)!;

  try {
    const [created] = await withTenantTransaction(tenantId, async (tx) => {
      const [row] = await tx
        .insert(students)
        .values({
          tenantId,
          fullName: body.fullName,
          cpf,
          email,
          whatsapp: body.whatsapp ?? null,
          birthDate,
          facialVectorRef: body.facialVectorRef ?? null,
        })
        .returning({
          id: students.id,
          fullName: students.fullName,
          cpf: students.cpf,
          email: students.email,
          status: students.status,
        });
      const consents = body.consents;
      if (consents) {
        const wanted = [
          consents.terms ? ("terms_privacy" as const) : null,
          consents.biometric ? ("biometric" as const) : null,
        ].filter((k) => k !== null);
        for (const kind of wanted) {
          const r = await recordConsent(tx, {
            tenantId,
            studentId: row!.id,
            kind,
            granted: true,
            method: consents.method,
            userId: session.sub,
          });
          if (r.status !== "recorded") {
            throw new ConsentError(r.status === "invalid" ? r.message : "Aluno não encontrado.");
          }
        }
      }
      return [row];
    });
    await recalculateStudentStatus(tenantId, created!.id);
    await logAudit({
      tenantId,
      actorUserId: session.sub,
      action: "student.created",
      entity: "student",
      entityId: created!.id,
      // LGPD: o aluno é identificado por entityId; dados pessoais não vão para a auditoria.
      payload: {},
    });
    return NextResponse.json({ student: created }, { status: 201 });
  } catch (e) {
    if (e instanceof ConsentError) return jsonError(400, e.message);
    return jsonError(
      409,
      "Não foi possível criar o aluno (CPF duplicado ou dados inválidos).",
    );
  }
}
