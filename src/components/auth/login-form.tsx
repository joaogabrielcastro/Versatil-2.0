"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";
import { LoginShowcase } from "@/components/auth/login-showcase";
import { VersatilLogo } from "@/components/brand/versatil-logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { FlashMessage } from "@/components/ui/flash-message";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type DemoCredentials = { tenantSlug: string; email: string; password: string };

type LoginFormProps = {
  subdomainSlug?: string | null;
  initialSlug?: string;
  /** Só vem preenchido fora de produção (SHOW_DEMO_CREDENTIALS=true). */
  demo?: DemoCredentials | null;
};

export function LoginForm({
  subdomainSlug,
  initialSlug = "",
  demo = null,
}: LoginFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") ?? "/balcao";
  const DEMO = demo;
  const isDemo = Boolean(DEMO) && searchParams.get("demo") === "1";

  // ?demo=1 sempre usa a academia "demo", mesmo se o domínio principal
  // (ex.: versatil.jwsoftware.com.br) tiver sido lido por engano como slug.
  const resolvedSlug = isDemo
    ? DEMO!.tenantSlug
    : (subdomainSlug ?? initialSlug);
  const slugLocked = Boolean(isDemo || subdomainSlug || initialSlug);

  const [tenantSlug, setTenantSlug] = useState(resolvedSlug);
  const [email, setEmail] = useState(isDemo ? DEMO!.email : "");
  const [password, setPassword] = useState(isDemo ? DEMO!.password : "");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const slug = (
        isDemo ? DEMO!.tenantSlug : (subdomainSlug ?? tenantSlug)
      ).trim();
      if (!slug) {
        setError("Informe o identificador da academia.");
        return;
      }
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantSlug: slug,
          email: email.trim(),
          password,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? "Falha no login.");
        return;
      }
      router.push(nextPath.startsWith("/") ? nextPath : "/balcao");
      router.refresh();
    } catch {
      setError("Erro de rede. Tente de novo.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="grid min-h-screen bg-background lg:grid-cols-[1.1fr_1fr]">
      <div className="hidden lg:block">
        <LoginShowcase />
      </div>
      <div className="lg:hidden">
        <LoginShowcase compact />
      </div>

      <div className="flex flex-col items-center justify-center px-6 py-10 lg:py-12">
        <div className="w-full max-w-sm space-y-6">
          <header className="flex flex-col items-center gap-3 text-center lg:items-start lg:text-left">
            <VersatilLogo height={56} priority />
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
              Entrar
            </h1>
            <p className="text-sm text-muted-foreground">
              Acesso da equipe da academia.
            </p>
          </header>

          <Card>
            <CardContent className="space-y-4 pt-6">
              {isDemo ? (
                <p className="rounded-md border border-primary/20 bg-primary/5 px-3 py-2 text-sm text-foreground">
                  Conta de demonstração preenchida. Clique em{" "}
                  <strong>Entrar</strong>.
                </p>
              ) : null}
              {slugLocked && resolvedSlug ? (
                <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-foreground">
                  Academia: <strong>{resolvedSlug}</strong>
                  {subdomainSlug && !isDemo ? (
                    <span className="mt-1 block text-xs text-muted-foreground">
                      Identificada automaticamente pelo endereço do site.
                    </span>
                  ) : null}
                </p>
              ) : null}

              <form
                onSubmit={onSubmit}
                className="flex flex-col gap-4"
                aria-busy={loading}
              >
                {!slugLocked ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="tenant-slug">
                      Identificador da academia
                    </Label>
                    <Input
                      id="tenant-slug"
                      value={tenantSlug}
                      onChange={(e) => setTenantSlug(e.target.value)}
                      placeholder="ex.: minha-academia"
                      autoComplete="organization"
                      autoFocus
                      required
                    />
                    <p className="text-xs text-muted-foreground">
                      Código informado pelo administrador.
                    </p>
                  </div>
                ) : null}
                <div className="space-y-1.5">
                  <Label htmlFor="email">E-mail</Label>
                  <Input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoFocus={slugLocked}
                    required
                    autoComplete="username"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="password">Senha</Label>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      autoComplete="current-password"
                      className="pr-10"
                    />
                    <button
                      type="button"
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={
                        showPassword ? "Ocultar senha" : "Mostrar senha"
                      }
                    >
                      {showPassword ? (
                        <EyeOff className="size-4" />
                      ) : (
                        <Eye className="size-4" />
                      )}
                    </button>
                  </div>
                </div>
                <FlashMessage error={error} onDismiss={() => setError(null)} />
                <Button type="submit" disabled={loading} className="w-full">
                  {loading ? "Entrando…" : "Entrar"}
                </Button>
              </form>
            </CardContent>
          </Card>

          {DEMO ? (
            <p className="text-center text-sm text-muted-foreground">
              <Link
                href="/login?demo=1"
                className="underline underline-offset-4"
              >
                Usar conta demo
              </Link>
            </p>
          ) : null}
        </div>
      </div>
    </main>
  );
}
