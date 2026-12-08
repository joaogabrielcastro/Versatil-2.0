"use client";

import { useState } from "react";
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

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setCpfError(null);
    setSuccess(null);
    const cpfMessage = cpfRejectionMessage(cpf);
    if (cpfMessage) {
      setCpfError(cpfMessage);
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
      setFullName("");
      setCpf("");
      setEmail("");
      setTermsAccepted(false);
      setBiometric(false);
      setConsentMethod(null);
      onCreated();
      setSuccess("Aluno cadastrado com sucesso.");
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
        }}
      />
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
