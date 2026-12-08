"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { BrDateInput } from "@/components/ui/br-date-input";
import { Select } from "@/components/ui/select";
import { billingIntervalLabel, isBillingInterval } from "@/lib/billing/interval-labels";
import { suggestedSubscriptionEnd } from "@/lib/billing/term-end";
import { groupPlansByCategory, planChargeLabel } from "@/lib/catalog/versatil-table";
import { parseDateBr, toDateInputBr } from "@/lib/dates/br";
import { Button } from "@/components/ui/button";
import { FlashMessage } from "@/components/ui/flash-message";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { readApiError } from "@/lib/api/read-error";
import { cpfRejectionMessage } from "@/lib/cpf";
import { CONSENT_METHOD_LABELS, type ConsentMethod } from "@/lib/services/lgpd/consent-labels";

type Props = {
  onCreated: () => void;
};

type Plan = {
  id: string;
  name: string;
  priceCents: number;
  billingInterval: string;
  active: boolean;
  category: string | null;
  kind: string;
  termMonths: number | null;
  code?: string | null;
};

function money(cents: number) {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** dd/mm/aaaa → AAAA-MM-DD (a API interpreta como meio-dia em São Paulo). */
function brToIso(value: string): string | null {
  const d = parseDateBr(value);
  if (!d) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function NewStudentForm({ onCreated }: Props) {
  const [fullName, setFullName] = useState("");
  const [cpf, setCpf] = useState("");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cpfError, setCpfError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [biometric, setBiometric] = useState(false);
  const [consentMethod, setConsentMethod] = useState<ConsentMethod | null>(null);
  const wantsConsent = termsAccepted || biometric;
  const [planId, setPlanId] = useState("");
  const [startDate, setStartDate] = useState(() => toDateInputBr(new Date()));
  const [created, setCreated] = useState<{ id: string; name: string } | null>(null);
  const plansQuery = useQuery({
    queryKey: ["plans"],
    queryFn: async () => {
      const res = await fetch("/api/plans", { credentials: "include" });
      if (!res.ok) throw new Error("Falha ao carregar planos.");
      return ((await res.json()) as { items: Plan[] }).items;
    },
  });
  const plans = (plansQuery.data ?? []).filter((p) => p.active && p.kind !== "fee");
  const plan = plans.find((p) => p.id === planId) ?? null;
  const startIso = brToIso(startDate);

  function resetForm() {
    setFullName("");
    setCpf("");
    setEmail("");
    setTermsAccepted(false);
    setBiometric(false);
    setConsentMethod(null);
    setPlanId("");
    setStartDate(toDateInputBr(new Date()));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setCpfError(null);
    setSuccess(null);
    setCreated(null);
    const cpfMessage = cpfRejectionMessage(cpf);
    if (cpfMessage) {
      setCpfError(cpfMessage);
      return;
    }
    if (plan && !startIso) {
      setError("Data de início do plano inválida. Use dd/mm/aaaa.");
      return;
    }
    if (wantsConsent && !consentMethod) {
      setError("Informe como o aluno aceitou (termo assinado ou confirmação no balcão).");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/students", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: fullName.trim(),
          cpf: cpf.trim(),
          email: email.trim() || undefined,
          consents:
            wantsConsent && consentMethod
              ? { terms: termsAccepted, biometric, method: consentMethod }
              : undefined,
        }),
      });
      if (!res.ok) {
        const message = await readApiError(res, "Não foi possível cadastrar o aluno.");
        if (message.startsWith("Informe um CPF")) setCpfError(message);
        else setError(message);
        return;
      }
      const { student } = (await res.json()) as { student: { id: string } };
      const studentName = fullName.trim();

      let planMessage = "";
      if (plan && startIso) {
        const start = new Date(`${startIso}T12:00:00-03:00`);
        const end = isBillingInterval(plan.billingInterval)
          ? suggestedSubscriptionEnd(start, plan.billingInterval, plan.termMonths)
          : null;
        const subRes = await fetch(`/api/students/${student.id}/subscriptions`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            planId: plan.id,
            startsAt: startIso,
            ...(end ? { endsAt: end.toISOString() } : {}),
          }),
        });
        if (!subRes.ok) {
          const reason = await readApiError(subRes, "erro ao associar o plano");
          setError(
            `Aluno cadastrado, mas o plano não foi associado (${reason}). Associe o plano na ficha do aluno.`,
          );
          setCreated({ id: student.id, name: studentName });
          onCreated();
          resetForm();
          return;
        }
        planMessage = ` Plano ${plan.name}: primeira cobrança de ${money(plan.priceCents)} com vencimento em ${startDate}.`;
      }

      setCreated({ id: student.id, name: studentName });
      resetForm();
      onCreated();
      setSuccess(`Aluno cadastrado com sucesso.${planMessage}`);
    } catch {
      setError("Erro de rede ou servidor indisponível.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
      <FlashMessage
        error={error}
        success={success}
        onDismiss={() => {
          setError(null);
          setSuccess(null);
          setCreated(null);
        }}
      />
      {created ? (
        <p className="text-sm">
          <Link
            href={`/balcao/alunos/${created.id}`}
            className="font-medium underline underline-offset-4"
          >
            Abrir a ficha de {created.name}
          </Link>
        </p>
      ) : null}
      <div className="space-y-1.5">
        <Label htmlFor="new-student-name">Nome completo</Label>
        <Input
          id="new-student-name"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          required
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="new-student-cpf">CPF</Label>
        <Input
          id="new-student-cpf"
          value={cpf}
          onChange={(e) => {
            setCpf(e.target.value);
            setCpfError(null);
          }}
          placeholder="000.000.000-00"
          required
          aria-invalid={cpfError ? true : undefined}
          aria-describedby={cpfError ? "new-student-cpf-error" : undefined}
        />
        {cpfError ? (
          <p id="new-student-cpf-error" className="text-sm text-stop">
            {cpfError}
          </p>
        ) : null}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="new-student-email">E-mail (opcional)</Label>
        <Input
          id="new-student-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="new-student-plan">Plano</Label>
        <Select
          id="new-student-plan"
          value={planId}
          onChange={(e) => setPlanId(e.target.value)}
          disabled={plansQuery.isLoading}
        >
          <option value="">Sem plano por enquanto</option>
          {groupPlansByCategory(plans).map(([category, group]) => (
            <optgroup key={category} label={category}>
              {group.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {planChargeLabel(p)}
                </option>
              ))}
            </optgroup>
          ))}
        </Select>
        {plansQuery.isError ? (
          <p className="text-xs text-stop">Não foi possível carregar os planos.</p>
        ) : null}
      </div>
      {plan ? (
        <div className="space-y-2 rounded-md border border-border bg-muted/40 p-3 text-sm">
          <label className="block text-xs text-muted-foreground" htmlFor="new-student-start">
            Início do plano (dd/mm/aaaa)
          </label>
          <BrDateInput
            id="new-student-start"
            value={startDate}
            onChange={setStartDate}
            required
          />
          <dl className="grid grid-cols-2 gap-2 pt-1">
            <div>
              <dt className="text-xs text-muted-foreground">Valor</dt>
              <dd className="font-medium tabular-nums">
                {money(plan.priceCents)}
                <span className="ml-1 text-xs font-normal text-muted-foreground">
                  {isBillingInterval(plan.billingInterval)
                    ? billingIntervalLabel(plan.billingInterval).toLowerCase()
                    : ""}
                </span>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">1ª cobrança vence</dt>
              <dd className="font-medium tabular-nums">{startIso ? startDate : "—"}</dd>
            </div>
          </dl>
          <p className="text-xs text-muted-foreground">
            {plan.billingInterval === "monthly"
              ? "As próximas faturas são geradas sozinhas todo mês, no mesmo dia."
              : "As próximas faturas são geradas sozinhas a cada período do plano."}
          </p>
        </div>
      ) : null}
      <fieldset className="space-y-2 rounded-md border border-border p-3 text-sm">
        <legend className="px-1 text-sm font-medium">Termos (opcional)</legend>
        <p className="text-xs text-muted-foreground">
          Também dá para registrar depois, na ficha do aluno.
        </p>
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={termsAccepted}
            onChange={(e) => setTermsAccepted(e.target.checked)}
          />
          Aceitou os termos de uso e o aviso de privacidade
        </label>
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={biometric}
            onChange={(e) => setBiometric(e.target.checked)}
          />
          Autorizou o reconhecimento facial na catraca
        </label>
        {wantsConsent ? (
          <div className="flex flex-wrap gap-4 pt-1">
            {(Object.keys(CONSENT_METHOD_LABELS) as ConsentMethod[]).map((m) => (
              <label key={m} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="new-student-consent-method"
                  checked={consentMethod === m}
                  onChange={() => setConsentMethod(m)}
                />
                {CONSENT_METHOD_LABELS[m]}
              </label>
            ))}
          </div>
        ) : null}
      </fieldset>
      <Button type="submit" disabled={loading} className="w-full">
        {loading ? "Salvando…" : "Cadastrar aluno"}
      </Button>
    </form>
  );
}
