import { AlertTriangle, Ban, Check, Minus } from "lucide-react";
import { STUDENT_STATUS_STYLES, studentStatusLabel } from "@/lib/labels";

/** Situação com ícone e texto: a cor nunca é a única pista (daltonismo, impressão). */
const ICONS: Record<string, typeof Check> = {
  active: Check,
  delinquent: Ban,
  inactive: Minus,
};

export function StudentStatusBadge({ status }: { status: string }) {
  const style = STUDENT_STATUS_STYLES[status] ?? "bg-muted text-muted-foreground border-border";
  const Icon = ICONS[status] ?? Minus;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${style}`}
    >
      <Icon className="size-3" aria-hidden strokeWidth={2.5} />
      {studentStatusLabel(status)}
    </span>
  );
}

const TONE_STYLES = {
  ok: "bg-ok-soft text-ok border-ok/30",
  warn: "bg-warn-soft text-warn border-warn/30",
  stop: "bg-stop-soft text-stop border-stop/30",
  neutral: "bg-zinc-100 text-zinc-600 border-zinc-200",
} as const;

const TONE_ICONS = { ok: Check, warn: AlertTriangle, stop: Ban, neutral: Minus } as const;

/** Selo genérico com a mesma linguagem da situação do aluno (ícone + texto). */
export function ToneBadge({
  tone,
  children,
}: {
  tone: keyof typeof TONE_STYLES;
  children: React.ReactNode;
}) {
  const Icon = TONE_ICONS[tone];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${TONE_STYLES[tone]}`}
    >
      <Icon className="size-3" aria-hidden strokeWidth={2.5} />
      {children}
    </span>
  );
}
