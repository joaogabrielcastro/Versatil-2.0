import Link from "next/link";
import { VersatilLogo } from "@/components/brand/versatil-logo";
import { Button } from "@/components/ui/button";

/**
 * Entrada do site: só o acesso da equipe. O terminal do aluno e as demais
 * telas ficam disponíveis depois do login, no menu do balcão.
 */
export default function HomePage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-5 py-12">
      <div className="flex w-full max-w-sm flex-col items-center text-center">
        <VersatilLogo height={72} priority />
        <h1 className="mt-8 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          Sistema da academia
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Acesso exclusivo para a equipe da academia.
        </p>
        <Button asChild size="lg" className="mt-8 h-12 w-full text-base">
          <Link href="/login">Entrar no sistema →</Link>
        </Button>
      </div>
    </main>
  );
}
