import { redirect } from "next/navigation";
import { TermsSettingsClient } from "@/components/balcao/terms-settings-client";
import { PageHeader } from "@/components/ui/page-header";
import { getSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function TermosPage() {
  const session = await getSession();
  if (!session || session.typ !== "tenant" || !session.tid) {
    redirect("/login");
  }
  if (session.role !== "tenant_admin") {
    redirect("/balcao");
  }

  return (
    <main className="w-full px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <PageHeader
        title="Termos e privacidade"
        description="Texto que o aluno lê e aceita no balcão. Cada publicação vira uma nova versão; o aceite de cada aluno fica ligado à versão que ele aceitou."
        backHref="/balcao"
        backLabel="Painel"
      />
      <div className="mt-8">
        <TermsSettingsClient />
      </div>
    </main>
  );
}
