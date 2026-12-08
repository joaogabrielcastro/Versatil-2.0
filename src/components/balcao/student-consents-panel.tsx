"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FlashMessage } from "@/components/ui/flash-message";
import { Skeleton } from "@/components/ui/skeleton";
import { ToneBadge } from "@/components/ui/status-badge";
import { readApiError } from "@/lib/api/read-error";
import { formatDateBr } from "@/lib/dates/br";
import {
  CONSENT_KIND_LABELS,
  CONSENT_METHOD_LABELS,
  type ConsentKind,
  type ConsentMethod,
} from "@/lib/services/lgpd/consent-labels";

type Entry = {
  id: string;
  kind: ConsentKind;
  granted: boolean;
  method: ConsentMethod;
  version: number | null;
  recordedAt: string;
  recordedByEmail: string | null;
};

type State = {
  currentTermsVersion: number | null;
  terms: (Entry & { outdated: boolean }) | null;
  biometric: Entry | null;
  history: Entry[];
};

type Pending = { kind: ConsentKind; granted: boolean } | null;

/** Termos de uso/privacidade e consentimento de reconhecimento facial do aluno. */
export function StudentConsentsPanel({
  studentId,
  anonymized,
}: {
  studentId: string;
  anonymized: boolean;
}) {
  const qc = useQueryClient();
  const key = ["student-consents", studentId];
  const q = useQuery({
    queryKey: key,
    queryFn: async () => {
      const res = await fetch(`/api/students/${studentId}/consents`, { credentials: "include" });
      if (!res.ok) throw new Error("Falha ao carregar os termos do aluno.");
      return (await res.json()) as State;
    },
  });
  const [pending, setPending] = useState<Pending>(null);
  const [method, setMethod] = useState<ConsentMethod | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  async function save() {
    if (!pending || !method) return;
    setBusy(true);
    setErr(null);
    setOk(null);
    try {
      const res = await fetch(`/api/students/${studentId}/consents`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...pending, method }),
      });
      if (!res.ok) {
        setErr(await readApiError(res, "Não foi possível registrar."));
        return;
      }
      setOk(pending.granted ? "Aceite registrado." : "Recusa registrada.");
      setPending(null);
      setMethod(null);
      await qc.invalidateQueries({ queryKey: key });
    } finally {
      setBusy(false);
    }
  }

  if (q.isLoading) return <Skeleton className="h-28 w-full" />;
  if (q.isError || !q.data) {
    return <p className="text-sm text-stop">{(q.error as Error | null)?.message ?? "Erro."}</p>;
  }
  const s = q.data;
  const noTerms = s.currentTermsVersion === null;

  return (
    <div className="space-y-4 text-sm">
      <FlashMessage
        error={err}
        success={ok}
        onDismiss={() => {
          setErr(null);
          setOk(null);
        }}
      />
      {noTerms ? (
        <p className="rounded-md border border-warn/40 bg-warn-soft px-3 py-2 text-warn">
          A academia ainda não publicou os termos. Um administrador publica o texto em
          Configurações → Termos e privacidade.
        </p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <ConsentCard
          title={CONSENT_KIND_LABELS.terms_privacy}
          entry={s.terms}
          badge={
            !s.terms ? (
              <ToneBadge tone="warn">Pendente</ToneBadge>
            ) : !s.terms.granted ? (
              <ToneBadge tone="stop">Recusou</ToneBadge>
            ) : s.terms.outdated ? (
              <ToneBadge tone="warn">Versão antiga</ToneBadge>
            ) : (
              <ToneBadge tone="ok">Aceito</ToneBadge>
            )
          }
          extra={
            s.terms?.outdated ? (
              <p className="text-xs text-warn">
                Aceitou a versão {s.terms.version}. A versão atual é a {s.currentTermsVersion}:
                peça um novo aceite.
              </p>
            ) : null
          }
          actions={
            anonymized ? null : (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={noTerms}
                  onClick={() => setPending({ kind: "terms_privacy", granted: true })}
                >
                  Registrar aceite
                </Button>
                {noTerms ? null : (
                  <Button size="sm" variant="ghost" asChild>
                    <Link href={`/balcao/alunos/${studentId}/termo`}>Imprimir termo</Link>
                  </Button>
                )}
              </>
            )
          }
        />
        <ConsentCard
          title={CONSENT_KIND_LABELS.biometric}
          entry={s.biometric}
          badge={
            !s.biometric ? (
              <ToneBadge tone="neutral">Não registrado</ToneBadge>
            ) : s.biometric.granted ? (
              <ToneBadge tone="ok">Autorizado</ToneBadge>
            ) : (
              <ToneBadge tone="stop">Não autorizado</ToneBadge>
            )
          }
          extra={
            <p className="text-xs text-muted-foreground">
              Dado sensível (LGPD art. 11). Sem autorização, cadastre outra forma de acesso.
            </p>
          }
          actions={
            anonymized ? null : (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setPending({ kind: "biometric", granted: true })}
                >
                  Autorizou
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setPending({ kind: "biometric", granted: false })}
                >
                  Recusou / revogou
                </Button>
              </>
            )
          }
        />
      </div>

      {pending ? (
        <div className="rounded-lg border border-border bg-muted/40 p-3">
          <p className="font-medium">
            {pending.granted ? "Registrar aceite" : "Registrar recusa"}:{" "}
            {CONSENT_KIND_LABELS[pending.kind]}
            {pending.kind === "terms_privacy" && s.currentTermsVersion
              ? ` (versão ${s.currentTermsVersion})`
              : ""}
          </p>
          <fieldset className="mt-2 flex flex-wrap gap-4">
            <legend className="sr-only">Como foi</legend>
            {(Object.keys(CONSENT_METHOD_LABELS) as ConsentMethod[]).map((m) => (
              <label key={m} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="consent-method"
                  checked={method === m}
                  onChange={() => setMethod(m)}
                />
                {CONSENT_METHOD_LABELS[m]}
              </label>
            ))}
          </fieldset>
          <div className="mt-3 flex gap-2">
            <Button size="sm" disabled={!method || busy} onClick={() => void save()}>
              Confirmar
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setPending(null);
                setMethod(null);
              }}
            >
              Cancelar
            </Button>
          </div>
        </div>
      ) : null}

      {s.history.length > 0 ? (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">Histórico ({s.history.length})</summary>
          <ul className="mt-2 space-y-1">
            {s.history.map((h) => (
              <li key={h.id}>
                {formatDateBr(h.recordedAt)} · {CONSENT_KIND_LABELS[h.kind]}
                {h.version ? ` v${h.version}` : ""} · {h.granted ? "aceitou" : "recusou"} ·{" "}
                {CONSENT_METHOD_LABELS[h.method]}
                {h.recordedByEmail ? ` · por ${h.recordedByEmail}` : ""}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

function ConsentCard({
  title,
  entry,
  badge,
  extra,
  actions,
}: {
  title: string;
  entry: Entry | null;
  badge: React.ReactNode;
  extra?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="space-y-2 rounded-lg border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">{title}</p>
        {badge}
      </div>
      {entry ? (
        <p className="text-xs text-muted-foreground">
          {formatDateBr(entry.recordedAt)} · {CONSENT_METHOD_LABELS[entry.method]}
          {entry.version ? ` · versão ${entry.version}` : ""}
        </p>
      ) : null}
      {extra}
      {actions ? <div className="flex flex-wrap gap-2 pt-1">{actions}</div> : null}
    </div>
  );
}
