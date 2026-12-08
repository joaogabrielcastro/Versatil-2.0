import { notFound, redirect } from "next/navigation";
import { and, asc, eq, gt, gte, isNull, or } from "drizzle-orm";
import { StudentDetailNav } from "@/components/balcao/student-detail-nav";
import { StudentEditForm } from "@/components/balcao/student-edit-form";
import { StudentAttendancePanel } from "@/components/balcao/student-attendance-panel";
import { StudentBillingPanel } from "@/components/balcao/student-billing-panel";
import { StudentSubscriptionsPanel } from "@/components/balcao/student-subscriptions-panel";
import { StudentWorkoutsPanel } from "@/components/balcao/student-workouts-panel";
import { StudentPrivacyPanel } from "@/components/balcao/student-privacy-panel";
import { StudentConsentsPanel } from "@/components/balcao/student-consents-panel";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { StudentStatusBadge } from "@/components/ui/status-badge";
import { formatCpf } from "@/lib/labels";
import { getSession } from "@/lib/auth/session";
import { isStoneEnabled } from "@/lib/payments/stone-feature";
import { invoices, plans, studentSubscriptions, students } from "@/lib/db/schema";
import { formatDateBr } from "@/lib/dates/br";
import { isInvoiceOverdue } from "@/lib/billing/due-day";
import { withTenantTransaction } from "@/lib/db/with-tenant";
import { effectiveStudentStatusSql } from "@/lib/services/student-effective-status";
import { recordRenewalBillingGap, renewalCoverageForStudent } from "@/lib/billing/renewal-access";

export const dynamic = "force-dynamic";

export default async function AlunoDetalhePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getSession();
  if (!session || session.typ !== "tenant" || !session.tid) {
    redirect("/login");
  }
  const tenantId = session.tid;
  const { id } = await params;

  const student = await withTenantTransaction(tenantId, async (tx) => {
    const [row] = await tx
      .select({
        id: students.id,
        fullName: students.fullName,
        cpf: students.cpf,
        email: students.email,
        whatsapp: students.whatsapp,
        birthDate: students.birthDate,
        facialVectorRef: students.facialVectorRef,
        anonymizedAt: students.anonymizedAt,
        status: effectiveStudentStatusSql(),
      })
      .from(students)
      .where(and(eq(students.id, id), eq(students.tenantId, tenantId)))
      .limit(1);
    if (!row) return null;
    const now = new Date();
    const planRows = await tx
      .select({ name: plans.name })
      .from(studentSubscriptions)
      .innerJoin(plans, eq(plans.id, studentSubscriptions.planId))
      .where(
        and(
          eq(studentSubscriptions.tenantId, tenantId),
          eq(studentSubscriptions.studentId, id),
          eq(studentSubscriptions.active, true),
          or(isNull(studentSubscriptions.endsAt), gte(studentSubscriptions.endsAt, now)),
          or(
            isNull(studentSubscriptions.cancelEffectiveAt),
            gt(studentSubscriptions.cancelEffectiveAt, now),
          ),
        ),
      )
      .orderBy(asc(studentSubscriptions.startsAt));
    const openRows = await tx
      .select({ amountCents: invoices.amountCents, dueAt: invoices.dueAt })
      .from(invoices)
      .where(
        and(
          eq(invoices.tenantId, tenantId),
          eq(invoices.studentId, id),
          eq(invoices.status, "open"),
        ),
      )
      .orderBy(asc(invoices.dueAt));
    const overdueRows = openRows.filter((r) => isInvoiceOverdue(r.dueAt, now));
    const summary = {
      plans: planRows.map((p) => p.name),
      openCents: openRows.reduce((acc, r) => acc + r.amountCents, 0),
      overdueCount: overdueRows.length,
      nextDueAt: openRows[0]?.dueAt ?? null,
    };
    const renewal = await renewalCoverageForStudent(tx, tenantId, id);
    if (renewal.review) await recordRenewalBillingGap(tx, tenantId, renewal.review);
    return {
      ...row,
      summary,
      renewalChargeMissing: renewal.coversNow && renewal.chargeMissing && row.status !== "delinquent",
    };
  });

  if (!student) {
    notFound();
  }

  return (
    <main className="w-full px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <PageHeader
        title={student.fullName}
        description={formatCpf(student.cpf)}
        backHref="/balcao/alunos"
        backLabel="Alunos"
      >
        <StudentStatusBadge status={student.status} />
      </PageHeader>
      <StudentSummary summary={student.summary} />
      {student.renewalChargeMissing ? (
        <p className="mt-4 rounded-md border border-warn/40 bg-warn-soft px-3 py-2 text-sm text-warn">
          A renovação já começou, mas a cobrança deste período não foi gerada.
          Isso não é inadimplência. Em Cobrança, use Gerar faturas do período.
          A catraca permanece fechada até essa cobrança existir.
        </p>
      ) : null}

      <StudentDetailNav />

      <section id="student-dados" className="scroll-mt-36">
        <Card>
          <CardContent className="pt-5">
            <h2 className="text-lg font-medium">Dados do aluno</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Atualize contato e informações cadastrais.
            </p>
            <div className="mt-4 max-w-md">
              <StudentEditForm
                studentId={student.id}
                initial={{
                  fullName: student.fullName,
                  email: student.email,
                  whatsapp: student.whatsapp,
                  birthDate: student.birthDate,
                }}
              />
            </div>
          </CardContent>
        </Card>
      </section>

      <section id="student-presenca" className="mt-8 scroll-mt-36">
        <h2 className="text-lg font-medium">Presença na academia</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Dias em que o aluno passou na catraca (reconhecimento facial).
        </p>
        <div className="mt-4">
          <StudentAttendancePanel studentId={student.id} />
        </div>
      </section>

      <section id="student-treinos" className="mt-8 scroll-mt-36">
        <h2 className="text-lg font-medium">Treinos</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Atribua um modelo pré-fixado, edite exercícios e imprima para o aluno.
        </p>
        <div className="mt-4">
          <StudentWorkoutsPanel studentId={student.id} />
        </div>
      </section>

      <section id="student-assinaturas" className="mt-8 scroll-mt-36">
        <h2 className="text-lg font-medium">Assinaturas</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Vincule planos ao aluno (mensalidade, pacotes).
        </p>
        <div className="mt-4">
          <StudentSubscriptionsPanel
            studentId={student.id}
            isAdmin={session.role === "tenant_admin"}
          />
        </div>
      </section>

      <section id="student-cobranca" className="mt-8 scroll-mt-36 pb-4">
        <h2 className="text-lg font-medium">Cobrança</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Faturas, liquidação manual na recepção e linha do tempo.
        </p>
        <div className="mt-4">
          <StudentBillingPanel
            studentId={student.id}
            isAdmin={session.role === "tenant_admin"}
            stoneEnabled={isStoneEnabled()}
          />
        </div>
      </section>

      <section id="student-termos" className="mt-8 scroll-mt-36 pb-4">
        <h2 className="text-lg font-medium">Termos e consentimentos</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Aceite dos termos da academia e autorização do reconhecimento facial.
        </p>
        <div className="mt-4">
          <StudentConsentsPanel
            studentId={student.id}
            anonymized={Boolean(student.anonymizedAt)}
          />
        </div>
      </section>

      {session.role === "tenant_admin" ? (
        <section id="student-privacidade" className="mt-8 scroll-mt-36 pb-4">
          <h2 className="text-lg font-medium">Privacidade (LGPD)</h2>
          <div className="mt-4">
            <StudentPrivacyPanel
              studentId={student.id}
              anonymized={Boolean(student.anonymizedAt)}
            />
          </div>
        </section>
      ) : null}
    </main>
  );
}

function money(cents: number) {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Resumo do que a recepção mais pergunta: plano, próximo vencimento e quanto falta pagar. */
function StudentSummary({
  summary,
}: {
  summary: { plans: string[]; openCents: number; overdueCount: number; nextDueAt: Date | null };
}) {
  const overdue = summary.overdueCount > 0;
  return (
    <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
      <SummaryItem label="Plano atual">
        {summary.plans.length > 0 ? (
          summary.plans.join(" + ")
        ) : (
          <span className="text-muted-foreground">Sem plano vigente</span>
        )}
      </SummaryItem>
      <SummaryItem label="Próximo vencimento">
        {summary.nextDueAt ? (
          <span className={overdue ? "text-stop" : undefined}>
            {formatDateBr(summary.nextDueAt)}
            {overdue ? " (vencida)" : ""}
          </span>
        ) : (
          <span className="text-muted-foreground">Nada em aberto</span>
        )}
      </SummaryItem>
      <SummaryItem label="Em aberto">
        <span className={overdue ? "text-stop" : undefined}>{money(summary.openCents)}</span>
        {overdue ? (
          <span className="ml-2 text-xs font-normal text-stop">
            {summary.overdueCount} vencida(s)
          </span>
        ) : null}
        {summary.openCents > 0 ? (
          <a
            href="#student-cobranca"
            className="mt-1 block text-xs font-normal text-muted-foreground underline underline-offset-2 hover:text-foreground"
          >
            Ver faturas e registrar pagamento
          </a>
        ) : null}
      </SummaryItem>
    </dl>
  );
}

function SummaryItem({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-border bg-card px-4 py-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 font-medium tabular-nums">{children}</dd>
    </div>
  );
}
