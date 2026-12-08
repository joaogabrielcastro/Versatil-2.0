import { LoginForm } from "@/components/auth/login-form";
import { getTenantSlugFromRequest } from "@/lib/tenant/request-slug";
import { shouldShowDemoCredentials } from "@/lib/ui/show-demo-credentials";

type PageProps = {
  searchParams: Promise<{ demo?: string; next?: string; slug?: string }>;
};

const DEMO_CREDENTIALS = {
  tenantSlug: "demo",
  email: "recep@demo.com",
  password: "demo12345678",
};

export default async function LoginPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const subdomainSlug = await getTenantSlugFromRequest();
  const querySlug = params.slug?.trim() || undefined;

  return (
    <LoginForm
      subdomainSlug={subdomainSlug}
      initialSlug={querySlug}
      // Em produção a conta demo nunca é oferecida nem pré-preenchida, e as
      // credenciais não chegam ao navegador.
      demo={
        shouldShowDemoCredentials({
          NODE_ENV: process.env.NODE_ENV,
          SHOW_DEMO_CREDENTIALS: process.env.SHOW_DEMO_CREDENTIALS,
        })
          ? DEMO_CREDENTIALS
          : null
      }
    />
  );
}
