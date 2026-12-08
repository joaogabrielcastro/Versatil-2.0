"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { Check, Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { FlashMessage } from "@/components/ui/flash-message";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ToneBadge } from "@/components/ui/status-badge";
import { Skeleton } from "@/components/ui/skeleton";
import { StoneChargeButton } from "@/components/balcao/stone-charge-button";
import {
  MANUAL_PAYMENT_LABELS,
  MANUAL_PAYMENT_METHODS,
  type ManualPaymentMethod,
} from "@/lib/billing/payment-methods";
import { readApiError } from "@/lib/api/read-error";
import { formatDateBr, toIsoDateInTz } from "@/lib/dates/br";
import {
  canSendToPos,
  financeLabel,
  financeSituation,
  manualSettlementBlockReason,
  posLabel,
  posSituation,
} from "@/lib/billing/invoice-situation";
import { invoiceStatusLabel } from "@/lib/labels";

type OpenInvoice = {
  invoiceId: string;
  studentId: string;
  studentName: string;
  amountCents: number;
  currency: string;
  dueAt: string;
  status: string;
  overdue: boolean;
  purpose?: string | null;
  accessEffect?: string | null;
  gatewayChargeStatus?: string | null;
  externalId?: string | null;
  gatewayIdempotencyKey?: string | null;
  lastChargeError?: string | null;
};

async function fetchOpen() {
  const res = await fetch("/api/billing/open-invoices", { credentials: "include" });
  if (!res.ok) throw new Error("Falha ao carregar faturas em aberto.");
  return (await res.json()) as { items: OpenInvoice[] };
}

function money(cents: number, currency: string) {
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency,
  });
}

type ConflictItem = {
  id: string;
  invoiceId: string;
  invoiceStatus: string;
  studentName: string;
  chargeId: string;
  eventId: string;
  amountCents: number;
  currency: string;
  reason: string;
};

export function CobrancaBalcaoClient({
  isAdmin,
  stoneEnabled = false,
}: {
  isAdmin: boolean;
  stoneEnabled?: boolean;
}) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["open-invoices"], queryFn: fetchOpen });
  const conflicts = useQuery({
    queryKey: ["payment-conflicts"],
    queryFn: async () => {
      const res = await fetch("/api/billing/payment-conflicts", { credentials: "include" });
      if (!res.ok) throw new Error("Falha ao carregar conciliações.");
      return (await res.json()) as {
        items?: ConflictItem[];
        reviewRequired?: boolean;
      };
    },
  });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [genBusy, setGenBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [methodByInvoice, setMethodByInvoice] = useState<
    Record<string, ManualPaymentMethod>
  >({});

  async function settle(inv: OpenInvoice) {
    // A forma de pagamento é escolhida no painel da linha; o botão "Confirmar" é a confirmação.
    const paymentMethod = methodByInvoice[inv.invoiceId];
    if (!paymentMethod) return;
    setBusyId(inv.invoiceId);
    setErr(null);
    setMsg(null);
    try {
      const res = await fetch(`/api/invoices/${inv.invoiceId}/settle-manual`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentMethod }),
      });
      if (!res.ok) {
        setErr(await readApiError(res, "Não foi possível registrar o pagamento."));
        return;
      }
      setMsg(
        `Pagamento de ${money(inv.amountCents, inv.currency)} registrado para ${inv.studentName} (${MANUAL_PAYMENT_LABELS[paymentMethod]}).`,
      );
      setPayingId(null);
      await qc.invalidateQueries({ queryKey: ["open-invoices"] });
    } finally {
      setBusyId(null);
    }
  }

  async function generateInvoices() {
    setGenBusy(true);
    setMsg(null);
    setErr(null);
    try {
      const res = await fetch("/api/billing/generate-invoices", {
        method: "POST",
        credentials: "include",
      });
      const j = (await res.json().catch(() => ({}))) as {
        error?: string;
        created?: number;
      };
      if (!res.ok) {
        setErr(j.error ?? "Erro ao gerar faturas.");
        return;
      }
      setMsg(`${j.created ?? 0} fatura(s) criada(s).`);
      await qc.invalidateQueries({ queryKey: ["open-invoices"] });
    } finally {
      setGenBusy(false);
    }
  }

  if (q.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }
  if (q.isError) {
    return <p className="text-sm text-stop">{(q.error as Error).message}</p>;
  }

  const items = q.data?.items ?? [];
  const overdue = items.filter((i) => i.overdue);
  const blockingOverdue = overdue.filter(
    (item) => !(item.purpose === "fee" && item.accessEffect === "none"),
  );
  const serviceOverdue = overdue.filter(
    (item) => item.purpose === "fee" && item.accessEffect === "none",
  );

  const todayKey = toIsoDateInTz(new Date());
  const groups = {
    overdue: items.filter((i) => i.overdue),
    today: items.filter((i) => !i.overdue && toIsoDateInTz(new Date(i.dueAt)) === todayKey),
    upcoming: items.filter((i) => !i.overdue && toIsoDateInTz(new Date(i.dueAt)) > todayKey),
  };
  const term = search.trim().toLocaleLowerCase("pt-BR");
  const match = (i: OpenInvoice) =>
    !term || i.studentName.toLocaleLowerCase("pt-BR").includes(term);
  const filtered = {
    overdue: groups.overdue.filter(match),
    today: groups.today.filter(match),
    upcoming: groups.upcoming.filter(match),
  };
  const visibleCount = filtered.overdue.length + filtered.today.length + filtered.upcoming.length;

  function renderRow(inv: OpenInvoice, group: "overdue" | "today" | "upcoming") {
    const finance = financeSituation(inv.status, inv.dueAt);
    const pos = posSituation(inv);
    const block = manualSettlementBlockReason(pos);
    const posText = posLabel(pos);
    const service = inv.purpose === "fee" && inv.accessEffect === "none";
    const open = payingId === inv.invoiceId;
    const chosen = methodByInvoice[inv.invoiceId];
    return (
      <li key={inv.invoiceId} className="p-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <Link
              href={`/balcao/alunos/${inv.studentId}`}
              className="font-medium text-foreground underline-offset-4 hover:underline"
            >
              {inv.studentName}
            </Link>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
              <span className="font-medium tabular-nums text-foreground">
                {money(inv.amountCents, inv.currency)}
              </span>
              <span>Venc. {formatDateBr(inv.dueAt)}</span>
              {group === "overdue" ? (
                <ToneBadge tone={service ? "warn" : "stop"}>{financeLabel(finance)}</ToneBadge>
              ) : group === "today" ? (
                <ToneBadge tone="warn">Vence hoje</ToneBadge>
              ) : null}
              {service ? <span className="text-xs">Não bloqueia a catraca.</span> : null}
            </div>
            {posText ? <p className="mt-1 text-xs text-muted-foreground">{posText}</p> : null}
            {pos === "refused" && inv.lastChargeError ? (
              <p className="mt-1 text-xs text-muted-foreground">{inv.lastChargeError}</p>
            ) : null}
            {block ? <p className="mt-1 text-xs text-muted-foreground">{block}</p> : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {open ? null : (
              <Button
                type="button"
                size="sm"
                disabled={Boolean(block)}
                onClick={() => setPayingId(inv.invoiceId)}
              >
                Registrar pagamento
              </Button>
            )}
            {stoneEnabled ? (
              <StoneChargeButton
                invoiceId={inv.invoiceId}
                disabledReason={
                  canSendToPos(pos, finance)
                    ? null
                    : block ?? "Esta fatura não pode ser enviada de novo agora."
                }
              />
            ) : null}
          </div>
        </div>
        {open ? (
          <div className="mt-3 rounded-md border border-border bg-muted/40 p-3">
            <p className="text-xs font-medium text-muted-foreground" id={`pay-${inv.invoiceId}`}>
              Como o aluno pagou?
            </p>
            <div
              className="mt-2 flex flex-wrap gap-2"
              role="radiogroup"
              aria-labelledby={`pay-${inv.invoiceId}`}
            >
              {MANUAL_PAYMENT_METHODS.map((m) => (
                <Button
                  key={m}
                  type="button"
                  size="sm"
                  role="radio"
                  aria-checked={chosen === m}
                  variant="outline"
                  className={
                    chosen === m
                      ? "border-foreground bg-foreground text-background transition-none hover:bg-foreground hover:text-background"
                      : "transition-none"
                  }
                  onClick={() => setMethodByInvoice((prev) => ({ ...prev, [inv.invoiceId]: m }))}
                >
                  {chosen === m ? <Check aria-hidden /> : null}
                  {MANUAL_PAYMENT_LABELS[m]}
                </Button>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                disabled={!chosen || busyId === inv.invoiceId}
                onClick={() => void settle(inv)}
              >
                {busyId === inv.invoiceId
                  ? "Registrando…"
                  : `Confirmar ${money(inv.amountCents, inv.currency)}`}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setPayingId(null)}>
                Cancelar
              </Button>
            </div>
          </div>
        ) : null}
      </li>
    );
  }

  return (
    <div className="space-y-6">
      <FlashMessage
        error={err}
        success={msg}
        onDismiss={() => {
          setErr(null);
          setMsg(null);
        }}
      />
      {isAdmin && (conflicts.data?.items?.length ?? 0) > 0 ? (
        <Card>
          <CardContent className="space-y-2 py-4 text-sm">
            <h2 className="font-medium">Conciliação pendente</h2>
            <p className="text-xs text-muted-foreground">
              Somente consulta. Esta tela não quita, estorna nem reativa a assinatura.
            </p>
            <ul className="space-y-2">
              {conflicts.data?.items?.map((item) => (
                <li key={item.id} className="rounded-md border border-border p-2">
                  <div className="font-medium">{item.studentName}</div>
                  <div>
                    {(item.amountCents / 100).toLocaleString("pt-BR", {
                      style: "currency",
                      currency: "BRL",
                    })}
                  </div>
                  <div>
                    {item.invoiceStatus === "void"
                      ? "Fatura anulada"
                      : invoiceStatusLabel(item.invoiceStatus)}
                    . Pendência aberta.
                  </div>
                  <div className="text-xs">{item.reason}</div>
                  <details className="mt-1 text-xs text-muted-foreground">
                    <summary>Detalhes para suporte</summary>
                    <div>Fatura {item.invoiceId}</div>
                    <div>Cobrança {item.chargeId}</div>
                    <div>Evento {item.eventId}</div>
                  </details>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
      {!isAdmin && conflicts.data?.reviewRequired ? (
        <p className="text-sm">
          Pagamento precisa de conferência pelo administrador.
        </p>
      ) : null}
      <Card>
        <CardContent className="pt-5 text-sm text-muted-foreground">
          {stoneEnabled ? (
            <p>
              Use <strong className="text-foreground">Registrar pagamento</strong> quando o
              dinheiro já foi recebido (dinheiro, Pix ou cartão passado na maquininha
              fora do sistema). Use{" "}
              <strong className="text-foreground">Cobrar na maquininha</strong> para enviar
              a fatura ao POS: ela só é baixada quando a Stone confirmar. Não use os dois
              para a mesma fatura. Alunos com fatura vencida ficam bloqueados na catraca.
            </p>
          ) : (
            <p>
              Quando o aluno pagar (dinheiro, Pix ou cartão na maquininha), escolha a
              forma e clique em <strong className="text-foreground">Registrar pagamento</strong>.
              Alunos com fatura vencida ficam bloqueados na catraca.
            </p>
          )}
          {isAdmin ? (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={genBusy}
                onClick={() => void generateInvoices()}
              >
                Gerar faturas do período
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {items.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title="Nenhuma fatura em aberto"
          description="Associe planos aos alunos ou gere faturas do período."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="outline" size="sm" asChild>
                <Link href="/balcao/planos">Ver planos</Link>
              </Button>
              <Button variant="outline" size="sm" asChild>
                <Link href="/balcao/alunos">Ver alunos</Link>
              </Button>
            </div>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <QueueStat
              label="Vencidas"
              count={groups.overdue.length}
              cents={sum(groups.overdue)}
              tone={groups.overdue.length > 0 ? "stop" : undefined}
              hint={
                blockingOverdue.length > 0
                  ? `${blockingOverdue.length} bloqueiam a catraca`
                  : undefined
              }
            />
            <QueueStat label="Vencem hoje" count={groups.today.length} cents={sum(groups.today)} />
            <QueueStat label="A vencer" count={groups.upcoming.length} cents={sum(groups.upcoming)} />
          </div>

          <div className="max-w-sm">
            <Label htmlFor="queue-search" className="sr-only">
              Buscar aluno
            </Label>
            <Input
              id="queue-search"
              placeholder="Buscar aluno pelo nome"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {serviceOverdue.length > 0 ? (
            <p className="text-sm text-muted-foreground">
              {serviceOverdue.length} serviço(s) vencido(s) seguem no financeiro e não bloqueiam a
              catraca.
            </p>
          ) : null}

          {visibleCount === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum aluno encontrado com esse nome.</p>
          ) : null}

          {(
            [
              ["overdue", "Vencidas", "mais antigas primeiro"],
              ["today", "Vencem hoje", null],
              ["upcoming", "A vencer", null],
            ] as const
          ).map(([key, title, hint]) => {
            const list = filtered[key];
            if (list.length === 0) return null;
            return (
              <section key={key} aria-label={title}>
                <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {title} ({list.length}){hint ? ` · ${hint}` : ""}
                </h2>
                <ul className="mt-2 divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
                  {list.map((inv) => renderRow(inv, key))}
                </ul>
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}

function sum(list: OpenInvoice[]) {
  return list.reduce((acc, i) => acc + i.amountCents, 0);
}

function QueueStat({
  label,
  count,
  cents,
  tone,
  hint,
}: {
  label: string;
  count: number;
  cents: number;
  tone?: "stop";
  hint?: string;
}) {
  return (
    <div className="rounded-lg border border-border bg-card px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p
        className={`mt-0.5 text-lg font-semibold tabular-nums ${tone === "stop" ? "text-stop" : "text-foreground"}`}
      >
        {money(cents, "BRL")}
      </p>
      <p className="text-xs text-muted-foreground">
        {count} fatura(s){hint ? ` · ${hint}` : ""}
      </p>
    </div>
  );
}
