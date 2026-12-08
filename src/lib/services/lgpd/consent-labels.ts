/** Constantes e rótulos de consentimento (seguro para componentes do navegador). */

export const TERMS_KIND = "terms_privacy" as const;
export const CONSENT_KINDS = ["terms_privacy", "biometric"] as const;
export type ConsentKind = (typeof CONSENT_KINDS)[number];
export const CONSENT_METHODS = ["paper_signed", "in_person"] as const;
export type ConsentMethod = (typeof CONSENT_METHODS)[number];

export const CONSENT_KIND_LABELS: Record<ConsentKind, string> = {
  terms_privacy: "Termos de uso e aviso de privacidade",
  biometric: "Reconhecimento facial na catraca",
};

export const CONSENT_METHOD_LABELS: Record<ConsentMethod, string> = {
  paper_signed: "Assinou o termo impresso",
  in_person: "Confirmou no balcão",
};
