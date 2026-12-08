import { randomUUID } from "crypto";
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_COOKIE_NAME } from "@/lib/auth/constants";
import { signSessionToken } from "@/lib/auth/jwt";
import { studentConsents, students, tenantUsers } from "@/lib/db/schema";
import { withBypassRlsTransaction, withTenantTransaction } from "@/lib/db/with-tenant";
import { createTenantWithAdmin } from "@/lib/services/onboarding/create-tenant";
import { exportStudentData } from "@/lib/services/lgpd/student-privacy";
import { studentConsentState } from "@/lib/services/lgpd/consents";

const jar: { value?: string } = {};

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === AUTH_COOKIE_NAME && jar.value ? { value: jar.value } : undefined,
  }),
}));

const FILLED_TERMS =
  "Termos da academia de teste. Regras de uso, dados tratados e direitos do aluno, versão completa.";

async function setup() {
  const suffix = randomUUID().slice(0, 8);
  const created = await createTenantWithAdmin({
    name: `Termos ${suffix}`,
    slug: `termos-${suffix}`,
    adminEmail: `termos-${suffix}@example.com`,
    adminPassword: "senha-segura-12",
  });
  const tenantId = created.tenant.id;
  const { student, recep } = await withBypassRlsTransaction(async (tx) => {
    const [s] = await tx
      .insert(students)
      .values({ tenantId, fullName: "Aluno termos", cpf: `t${suffix}` })
      .returning();
    const [u] = await tx
      .insert(tenantUsers)
      .values({
        tenantId,
        email: `recep-${suffix}@example.com`,
        passwordHash: "x",
        role: "tenant_user",
      })
      .returning();
    return { student: s!, recep: u! };
  });
  const adminToken = await signSessionToken(
    { sub: created.admin.id, typ: "tenant", tid: tenantId, role: "tenant_admin", sv: 1 },
    process.env.JWT_SECRET!,
  );
  const recepToken = await signSessionToken(
    { sub: recep.id, typ: "tenant", tid: tenantId, role: "tenant_user", sv: 1 },
    process.env.JWT_SECRET!,
  );
  return { tenantId, student, adminToken, recepToken, suffix };
}

async function publish(body: string) {
  const { POST } = await import("@/app/api/tenant/terms/route");
  return POST(
    new Request("http://test/api/tenant/terms", {
      method: "POST",
      body: JSON.stringify({ body }),
    }),
  );
}

async function record(studentId: string, payload: Record<string, unknown>) {
  const { POST } = await import("@/app/api/students/[id]/consents/route");
  return POST(
    new Request(`http://test/api/students/${studentId}/consents`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
    { params: Promise.resolve({ id: studentId }) },
  );
}

describe("termos e consentimentos", () => {
  beforeEach(() => {
    jar.value = undefined;
  });

  it("modelo com [PREENCHER] não pode ser publicado; recepção não publica", async () => {
    const t = await setup();
    jar.value = t.adminToken;
    const { GET } = await import("@/app/api/tenant/terms/route");
    const data = (await (await GET()).json()) as { current: unknown; template: string };
    expect(data.current).toBeNull();
    expect(data.template).toContain("[PREENCHER");
    expect((await publish(data.template)).status).toBe(400);

    jar.value = t.recepToken;
    expect((await publish(FILLED_TERMS)).status).toBe(403);
  });

  it("aceite exige termos publicados e fica ligado à versão; nova versão marca como antigo", async () => {
    const t = await setup();
    jar.value = t.recepToken;
    const early = await record(t.student.id, {
      kind: "terms_privacy",
      granted: true,
      method: "paper_signed",
    });
    expect(early.status).toBe(400);

    jar.value = t.adminToken;
    expect((await publish(FILLED_TERMS)).status).toBe(201);
    expect((await publish(FILLED_TERMS)).status).toBe(400); // texto igual

    jar.value = t.recepToken;
    expect(
      (await record(t.student.id, { kind: "terms_privacy", granted: true, method: "paper_signed" }))
        .status,
    ).toBe(201);
    expect(
      (await record(t.student.id, { kind: "biometric", granted: true, method: "in_person" })).status,
    ).toBe(201);
    expect(
      (await record(t.student.id, { kind: "biometric", granted: false, method: "in_person" })).status,
    ).toBe(201);

    let state = await withTenantTransaction(t.tenantId, (tx) =>
      studentConsentState(tx, t.tenantId, t.student.id),
    );
    expect(state.terms).toMatchObject({ granted: true, version: 1, outdated: false });
    expect(state.biometric).toMatchObject({ granted: false });
    expect(state.history).toHaveLength(3);

    jar.value = t.adminToken;
    expect((await publish(`${FILLED_TERMS} Revisão 2.`)).status).toBe(201);
    state = await withTenantTransaction(t.tenantId, (tx) =>
      studentConsentState(tx, t.tenantId, t.student.id),
    );
    expect(state.currentTermsVersion).toBe(2);
    expect(state.terms).toMatchObject({ version: 1, outdated: true });

    const exported = await withTenantTransaction(t.tenantId, (tx) =>
      exportStudentData(tx, t.tenantId, t.student.id),
    );
    expect(exported?.consents).toHaveLength(3);
  });

  it("cadastro com aceite grava os dois registros na mesma operação", async () => {
    const t = await setup();
    jar.value = t.adminToken;
    await publish(FILLED_TERMS);
    const { POST } = await import("@/app/api/students/route");
    const res = await POST(
      new Request("http://test/api/students", {
        method: "POST",
        body: JSON.stringify({
          fullName: "Novo com termos",
          cpf: "529.982.247-25",
          consents: { terms: true, biometric: true, method: "paper_signed" },
        }),
      }),
    );
    expect(res.status).toBe(201);
    const { student } = (await res.json()) as { student: { id: string } };
    const rows = await withBypassRlsTransaction((tx) =>
      tx
        .select({ kind: studentConsents.kind })
        .from(studentConsents)
        .where(
          and(eq(studentConsents.tenantId, t.tenantId), eq(studentConsents.studentId, student.id)),
        ),
    );
    expect(rows.map((r) => r.kind).sort()).toEqual(["biometric", "terms_privacy"]);
  });

  it("isolamento: outra academia não vê nem registra consentimento", async () => {
    const a = await setup();
    const b = await setup();
    jar.value = b.adminToken;
    const res = await record(a.student.id, {
      kind: "biometric",
      granted: true,
      method: "in_person",
    });
    expect(res.status).toBe(404);
    const seen = await withTenantTransaction(b.tenantId, (tx) =>
      tx.select().from(studentConsents).where(eq(studentConsents.tenantId, a.tenantId)),
    );
    expect(seen).toHaveLength(0);
  });
});
