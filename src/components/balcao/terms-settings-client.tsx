"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { FlashMessage } from "@/components/ui/flash-message";
import { Skeleton } from "@/components/ui/skeleton";
import { ToneBadge } from "@/components/ui/status-badge";
import { readApiError } from "@/lib/api/read-error";
import { formatDateBr } from "@/lib/dates/br";

type TermsData = {
  current: { id: string; version: number; body: string; createdAt: string } | null;
  versions: { id: string; version: number; createdAt: string; createdByEmail: string | null }[];
  template: string;
};

const PLACEHOLDER = "[PREENCHER";

export function TermsSettingsClient() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["tenant-terms"],
    queryFn: async () => {
      const res = await fetch("/api/tenant/terms", { credentials: "include" });
      if (!res.ok) throw new Error("Falha ao carregar os termos.");
      return (await res.json()) as TermsData;
    },
  });
  // null = ainda não editado: mostra a versão atual ou o modelo.
  const [draft, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  if (q.isLoading) return <Skeleton className="h-96 w-full" />;
  if (q.isError || !q.data) {
    return <p className="text-sm text-stop">{(q.error as Error | null)?.message ?? "Erro."}</p>;
  }
  const data = q.data;
  const text = draft ?? data.current?.body ?? data.template;
  const pendingFields = text.split(PLACEHOLDER).length - 1;
  const unchanged = data.current !== null && data.current.body === text.trim();

  async function publish() {
    if (
      !window.confirm(
        data.current
          ? `Publicar como versão ${data.current.version + 1}? Os alunos que aceitaram a versão ${data.current.version} aparecerão com "Versão antiga" até aceitarem de novo.`
          : "Publicar a versão 1? A partir daí a recepção pode registrar o aceite dos alunos.",
      )
    ) {
      return;
    }
    setBusy(true);
    setErr(null);
    setOk(null);
    try {
      const res = await fetch("/api/tenant/terms", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: text }),
      });
      if (!res.ok) {
        setErr(await readApiError(res, "Não foi possível publicar."));
        return;
      }
      const j = (await res.json()) as { version: number };
      setOk(`Versão ${j.version} publicada.`);
      await qc.invalidateQueries({ queryKey: ["tenant-terms"] });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <FlashMessage
        error={err}
        success={ok}
        onDismiss={() => {
          setErr(null);
          setOk(null);
        }}
      />
      <Card>
        <CardContent className="space-y-3 pt-5 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">Situação:</span>
            {data.current ? (
              <ToneBadge tone="ok">
                Versão {data.current.version} publicada em {formatDateBr(data.current.createdAt)}
              </ToneBadge>
            ) : (
              <ToneBadge tone="warn">Nenhuma versão publicada</ToneBadge>
            )}
          </div>
          {!data.current ? (
            <p className="text-muted-foreground">
              O texto abaixo é um <strong className="text-foreground">modelo</strong> para começar.
              Ele não substitui a revisão de um advogado. Complete os campos{" "}
              <code className="rounded bg-muted px-1">[PREENCHER: ...]</code> com os dados reais da
              academia e ajuste as regras antes de publicar.
            </p>
          ) : null}
        </CardContent>
      </Card>

      <div className="space-y-2">
        <label htmlFor="terms-body" className="text-sm font-medium">
          Texto dos termos
        </label>
        <textarea
          id="terms-body"
          className="min-h-[28rem] w-full rounded-md border border-input bg-background p-3 font-mono text-xs leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          value={text}
          onChange={(e) => setText(e.target.value)}
          spellCheck
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={busy || pendingFields > 0 || unchanged} onClick={() => void publish()}>
            {data.current ? `Publicar versão ${data.current.version + 1}` : "Publicar versão 1"}
          </Button>
          {pendingFields > 0 ? (
            <span className="text-sm text-warn">
              Faltam {pendingFields} campo(s) [PREENCHER] para completar.
            </span>
          ) : unchanged ? (
            <span className="text-sm text-muted-foreground">Sem alterações.</span>
          ) : null}
        </div>
      </div>

      {data.versions.length > 0 ? (
        <section>
          <h2 className="text-base font-medium">Versões publicadas</h2>
          <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
            {data.versions.map((v) => (
              <li key={v.id}>
                Versão {v.version} · {formatDateBr(v.createdAt)}
                {v.createdByEmail ? ` · por ${v.createdByEmail}` : ""}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
