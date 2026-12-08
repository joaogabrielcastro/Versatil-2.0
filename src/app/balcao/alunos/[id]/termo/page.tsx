import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { PrintToolbar } from "@/components/balcao/print-toolbar";
import { getSession } from "@/lib/auth/session";
import { formatCpf } from "@/lib/labels";
import { formatDateBr } from "@/lib/dates/br";
import { students, tenants } from "@/lib/db/schema";
import { withTenantTransaction } from "@/lib/db/with-tenant";
import { currentTermsDocument } from "@/lib/services/lgpd/consents";

export const dynamic = "force-dynamic";

/** Termo em A4 para o aluno ler e assinar no balcão. */
export default async function TermoAlunoPage({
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

  const data = await withTenantTransaction(tenantId, async (tx) => {
    const [student] = await tx
      .select({
        fullName: students.fullName,
        cpf: students.cpf,
        anonymizedAt: students.anonymizedAt,
      })
      .from(students)
      .where(and(eq(students.id, id), eq(students.tenantId, tenantId)))
      .limit(1);
    if (!student || student.anonymizedAt) return null;
    const [t] = await tx
      .select({ name: tenants.name })
      .from(tenants)
      .where(eq(tenants.id, tenantId))
      .limit(1);
    const doc = await currentTermsDocument(tx, tenantId);
    return { student, gymName: t?.name ?? "Academia", doc };
  });
  if (!data) notFound();

  if (!data.doc) {
    return (
      <main className="mx-auto max-w-2xl px-6 py-10 text-sm">
        <h1 className="text-xl font-semibold">Termos ainda não publicados</h1>
        <p className="mt-2 text-muted-foreground">
          Um administrador precisa revisar e publicar o texto em Configurações → Termos e
          privacidade antes de imprimir.
        </p>
        <Link href={`/balcao/alunos/${id}`} className="mt-4 inline-block underline">
          ← Voltar à ficha
        </Link>
      </main>
    );
  }

  return (
    <>
      <PrintToolbar backHref={`/balcao/alunos/${id}`} paper="a4" />
      <article className="a4-print mx-auto max-w-2xl bg-white px-6 pb-12 text-black">
        <p className="text-xs">
          {data.gymName} · versão {data.doc.version} de {formatDateBr(data.doc.createdAt)}
        </p>
        <div className="mt-4 whitespace-pre-wrap">{data.doc.body}</div>

        <section className="mt-8 break-inside-avoid border-t border-black pt-4">
          <p>
            Aluno: <strong>{data.student.fullName}</strong> · CPF {formatCpf(data.student.cpf)}
          </p>
          <p className="mt-4">( &nbsp; ) Li e aceito os termos de uso e o aviso de privacidade acima.</p>
          <p className="mt-2">
            ( &nbsp; ) Autorizo o uso de reconhecimento facial na catraca (opcional; posso
            revogar a qualquer momento).
          </p>
          <p className="mt-8">Data: ____/____/________</p>
          <p className="mt-10 border-t border-black pt-1 sm:w-2/3">Assinatura do aluno</p>
          <p className="mt-10 border-t border-black pt-1 sm:w-2/3">
            Responsável legal, se o aluno for menor de 18 anos (nome e assinatura)
          </p>
        </section>
      </article>
    </>
  );
}
