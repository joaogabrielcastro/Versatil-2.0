"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Search, UserPlus, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { NewStudentForm } from "@/components/balcao/new-student-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { TableSkeleton } from "@/components/ui/skeleton";
import { StudentStatusBadge } from "@/components/ui/status-badge";
import { formatCpf } from "@/lib/labels";

const PAGE_SIZE = 25;

type StudentRow = {
  id: string;
  fullName: string;
  cpf: string;
  email: string | null;
  status: string;
};

async function fetchStudents(q: string, offset: number, status: string) {
  const params = new URLSearchParams({
    limit: String(PAGE_SIZE),
    offset: String(offset),
  });
  if (q.trim()) params.set("q", q.trim());
  if (status) params.set("status", status);
  const res = await fetch(`/api/students?${params.toString()}`, {
    credentials: "include",
  });
  if (!res.ok) {
    throw new Error("Falha ao carregar alunos.");
  }
  return (await res.json()) as {
    items: StudentRow[];
    total: number;
    limit: number;
    offset: number;
  };
}

export default function AlunosPage() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [offset, setOffset] = useState(0);
  const debounced = useDebouncedValue(q, 300);

  const query = useQuery({
    queryKey: ["students", debounced, status, offset],
    queryFn: () => fetchStudents(debounced, offset, status),
  });

  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const page = Math.floor(offset / PAGE_SIZE) + 1;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const from = total === 0 ? 0 : offset + 1;
  const to = Math.min(offset + PAGE_SIZE, total);

  return (
    <main className="w-full px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      <PageHeader
        title="Alunos"
        description="Busca por nome, CPF ou e-mail."
        backHref="/balcao"
        backLabel="Painel"
      />

      <div className="mt-6 relative max-w-md">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          placeholder="Buscar aluno…"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOffset(0);
          }}
          className="pl-9"
          aria-label="Buscar aluno"
        />
      </div>
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Filtrar por situação">
        {(
          [
            ["", "Todos"],
            ["active", "Ativo"],
            ["delinquent", "Inadimplente"],
            ["inactive", "Inativo"],
          ] as const
        ).map(([value, label]) => (
          <Button
            key={label}
            type="button"
            size="sm"
            variant={status === value ? "default" : "outline"}
            onClick={() => {
              setStatus(value);
              setOffset(0);
            }}
          >
            {label}
          </Button>
        ))}
      </div>

      <section className="mt-8 grid gap-8 lg:grid-cols-2">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-medium text-muted-foreground">Resultados</h2>
            {total > 0 ? (
              <p className="text-xs text-muted-foreground">
                {from}–{to} de {total}
              </p>
            ) : null}
          </div>
          <div className="mt-2 space-y-2 sm:hidden">
            {query.isLoading ? (
              <TableSkeleton rows={4} cols={1} />
            ) : query.isError ? (
              <p className="text-sm text-stop">{(query.error as Error).message}</p>
            ) : items.length === 0 ? (
              <EmptyState
                icon={Users}
                title="Nenhum aluno encontrado"
                description={
                  debounced || status
                    ? "Tente outro termo ou filtro."
                    : "Cadastre o primeiro aluno ao lado."
                }
              />
            ) : (
              items.map((r) => (
                <Link
                  key={r.id}
                  href={`/balcao/alunos/${r.id}`}
                  className="block rounded-lg border border-border bg-card p-3"
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="block font-medium break-words">{r.fullName}</span>
                    <ChevronRight className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                  </span>
                  <span className="mt-1 flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-muted-foreground">
                      {formatCpf(r.cpf)}
                    </span>
                    <StudentStatusBadge status={r.status} />
                  </span>
                </Link>
              ))
            )}
          </div>
          <div className="mt-2 hidden overflow-x-auto rounded-lg border border-border bg-card shadow-sm sm:block">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted/60">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Nome</th>
                  <th className="px-3 py-2.5 font-medium">CPF</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  <th className="px-3 py-2.5">
                    <span className="sr-only">Abrir ficha</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {query.isLoading ? (
                  <TableSkeleton rows={6} cols={4} />
                ) : query.isError ? (
                  <tr>
                    <td colSpan={4} className="px-3 py-6 text-stop">
                      {(query.error as Error).message}
                    </td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="p-0">
                      <EmptyState
                        icon={Users}
                        title="Nenhum aluno encontrado"
                        description={
                          debounced
                            ? "Tente outro termo de busca."
                            : "Cadastre o primeiro aluno ao lado."
                        }
                        className="border-0 bg-transparent"
                      />
                    </td>
                  </tr>
                ) : (
                  items.map((r) => (
                    <tr
                      key={r.id}
                      className="cursor-pointer border-t border-border transition-colors hover:bg-muted/40"
                      onClick={() => router.push(`/balcao/alunos/${r.id}`)}
                    >
                      <td className="px-3 py-2.5">
                        <Link
                          className="font-medium text-foreground underline-offset-4 hover:underline"
                          href={`/balcao/alunos/${r.id}`}
                        >
                          {r.fullName}
                        </Link>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs text-muted-foreground">
                        {formatCpf(r.cpf)}
                      </td>
                      <td className="px-3 py-2.5">
                        <StudentStatusBadge status={r.status} />
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <Button variant="outline" size="sm" asChild>
                          <Link
                            href={`/balcao/alunos/${r.id}`}
                            onClick={(e) => e.stopPropagation()}
                            aria-label={`Ver ficha de ${r.fullName}`}
                          >
                            Ver ficha
                            <ChevronRight aria-hidden />
                          </Link>
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {totalPages > 1 ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={offset === 0 || query.isFetching}
                onClick={() => setOffset((o) => Math.max(0, o - PAGE_SIZE))}
              >
                Anterior
              </Button>
              <span className="text-sm text-muted-foreground">
                Página {page} de {totalPages}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={offset + PAGE_SIZE >= total || query.isFetching}
                onClick={() => setOffset((o) => o + PAGE_SIZE)}
              >
                Próxima
              </Button>
            </div>
          ) : null}
        </div>

        <div>
          <h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <UserPlus className="size-4" aria-hidden />
            Novo aluno
          </h2>
          <Card className="mt-2">
            <CardContent className="pt-5">
              <NewStudentForm
                onCreated={() => {
                  void query.refetch().catch(() => {});
                }}
              />
            </CardContent>
          </Card>
        </div>
      </section>
    </main>
  );
}

function useDebouncedValue<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return debounced;
}
