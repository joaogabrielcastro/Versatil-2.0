import { and, desc, eq, max, sql } from "drizzle-orm";
import { legalDocuments, studentConsents, students, tenantUsers } from "@/lib/db/schema";
import type { DbTransaction } from "@/lib/db/with-tenant";

/**
 * Termos de uso / aviso de privacidade da academia e registro de aceite do aluno.
 *
 * - O texto é da academia (controladora dos dados). O sistema oferece um MODELO
 *   com campos [PREENCHER: ...] que precisam ser completados antes de publicar.
 * - Cada publicação cria uma nova versão; versões antigas não são alteradas.
 * - O aceite fica ligado à versão aceita. Registros são só de inclusão: recusar
 *   ou revogar cria um novo registro, nada é apagado.
 * - "biometric" é o consentimento destacado para reconhecimento facial
 *   (dado sensível, LGPD art. 11), separado dos termos.
 */

export {
  CONSENT_KINDS,
  CONSENT_KIND_LABELS,
  CONSENT_METHODS,
  CONSENT_METHOD_LABELS,
  TERMS_KIND,
  type ConsentKind,
  type ConsentMethod,
} from "@/lib/services/lgpd/consent-labels";
import { TERMS_KIND, type ConsentKind, type ConsentMethod } from "@/lib/services/lgpd/consent-labels";

export const PLACEHOLDER_MARK = "[PREENCHER";

export function hasPlaceholders(body: string): boolean {
  return body.includes(PLACEHOLDER_MARK);
}

/** Modelo inicial. Não é parecer jurídico: a academia deve revisar com advogado. */
export function termsTemplate(gymName: string): string {
  return `TERMOS DE USO E AVISO DE PRIVACIDADE — ${gymName}

1. Quem somos
${gymName}, inscrita no CNPJ [PREENCHER: CNPJ], com endereço em [PREENCHER: endereço completo], é a responsável (controladora) pelos dados pessoais dos alunos. Contato para assuntos de privacidade: [PREENCHER: e-mail ou telefone].

2. Regras de uso da academia
2.1. O acesso é pessoal e intransferível, liberado na catraca conforme o plano contratado.
2.2. A mensalidade vence na data indicada na matrícula. Com fatura vencida em aberto, o acesso pode ser bloqueado até o pagamento.
2.3. Cancelamento: [PREENCHER: prazo de aviso e regras de cancelamento].
2.4. O aluno declara estar apto à prática de atividade física e se compromete a informar a equipe sobre qualquer restrição de saúde.
2.5. [PREENCHER: demais regras internas — horários, uso de equipamentos, armários, trajes].

3. Dados pessoais que tratamos e para quê
- Nome, CPF, data de nascimento, e-mail e WhatsApp: cadastro, identificação, contato e cobrança (execução do contrato).
- Matrículas, faturas e pagamentos: cobrança e cumprimento de obrigações legais e fiscais.
- Registros de entrada na catraca: controle de acesso e segurança.
- Fichas de treino: prescrição e acompanhamento dos exercícios.

4. Reconhecimento facial (dado biométrico)
O uso do reconhecimento facial na catraca depende de consentimento específico, registrado separadamente. O aluno pode recusar ou revogar a qualquer momento, e terá outra forma de acesso: [PREENCHER: alternativa de acesso, ex.: código na recepção].

5. Compartilhamento
Os dados são armazenados no sistema de gestão contratado pela academia, que atua como operador. [PREENCHER: outros compartilhamentos, ex.: empresa de maquininha de cartão, contabilidade.] Não vendemos dados pessoais.

6. Por quanto tempo guardamos
Durante a matrícula e, depois dela, pelo prazo exigido por lei para registros financeiros e fiscais. [PREENCHER: prazo adotado pela academia.]

7. Direitos do aluno
O aluno pode pedir, pelo contato do item 1: confirmação e acesso aos dados, correção, cópia (portabilidade), eliminação dos dados não obrigatórios por lei, e informações sobre compartilhamento. Também pode revogar consentimentos.

8. Alterações
Se estes termos mudarem, a nova versão será apresentada ao aluno para novo aceite.

Versão publicada pela academia no sistema. Data do aceite registrada no cadastro do aluno.`;
}

export async function currentTermsDocument(tx: DbTransaction, tenantId: string) {
  const [doc] = await tx
    .select({
      id: legalDocuments.id,
      version: legalDocuments.version,
      body: legalDocuments.body,
      createdAt: legalDocuments.createdAt,
    })
    .from(legalDocuments)
    .where(and(eq(legalDocuments.tenantId, tenantId), eq(legalDocuments.kind, TERMS_KIND)))
    .orderBy(desc(legalDocuments.version))
    .limit(1);
  return doc ?? null;
}

export async function listTermsVersions(tx: DbTransaction, tenantId: string) {
  return tx
    .select({
      id: legalDocuments.id,
      version: legalDocuments.version,
      createdAt: legalDocuments.createdAt,
      createdByEmail: tenantUsers.email,
    })
    .from(legalDocuments)
    .leftJoin(tenantUsers, eq(tenantUsers.id, legalDocuments.createdBy))
    .where(and(eq(legalDocuments.tenantId, tenantId), eq(legalDocuments.kind, TERMS_KIND)))
    .orderBy(desc(legalDocuments.version));
}

export type PublishResult =
  | { status: "published"; id: string; version: number }
  | { status: "invalid"; message: string };

export async function publishTerms(
  tx: DbTransaction,
  input: { tenantId: string; body: string; userId: string },
): Promise<PublishResult> {
  const body = input.body.replace(/\r\n/g, "\n").trim();
  if (body.length < 50) {
    return { status: "invalid", message: "Texto muito curto." };
  }
  if (body.length > 60000) {
    return { status: "invalid", message: "Texto muito longo (máximo de 60 mil caracteres)." };
  }
  if (hasPlaceholders(body)) {
    return {
      status: "invalid",
      message: "Complete todos os campos marcados com [PREENCHER: ...] antes de publicar.",
    };
  }
  // Serializa publicações simultâneas da mesma academia.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`legal:${input.tenantId}`}))`);
  const current = await currentTermsDocument(tx, input.tenantId);
  if (current && current.body === body) {
    return { status: "invalid", message: "O texto é igual ao da versão atual." };
  }
  const [row] = await tx
    .select({ v: max(legalDocuments.version) })
    .from(legalDocuments)
    .where(and(eq(legalDocuments.tenantId, input.tenantId), eq(legalDocuments.kind, TERMS_KIND)));
  const version = (row?.v ?? 0) + 1;
  const [created] = await tx
    .insert(legalDocuments)
    .values({
      tenantId: input.tenantId,
      kind: TERMS_KIND,
      version,
      body,
      createdBy: input.userId,
    })
    .returning({ id: legalDocuments.id });
  return { status: "published", id: created!.id, version };
}

export type RecordConsentResult =
  | { status: "recorded"; id: string }
  | { status: "not_found" }
  | { status: "invalid"; message: string };

export async function recordConsent(
  tx: DbTransaction,
  input: {
    tenantId: string;
    studentId: string;
    kind: ConsentKind;
    granted: boolean;
    method: ConsentMethod;
    userId: string;
  },
): Promise<RecordConsentResult> {
  const [student] = await tx
    .select({ id: students.id, anonymizedAt: students.anonymizedAt })
    .from(students)
    .where(and(eq(students.id, input.studentId), eq(students.tenantId, input.tenantId)))
    .limit(1);
  if (!student) return { status: "not_found" };
  if (student.anonymizedAt) {
    return { status: "invalid", message: "Aluno anonimizado." };
  }

  let documentId: string | null = null;
  if (input.kind === TERMS_KIND) {
    const doc = await currentTermsDocument(tx, input.tenantId);
    if (!doc && input.granted) {
      return {
        status: "invalid",
        message:
          "A academia ainda não publicou os termos. Um administrador precisa publicá-los em Configurações → Termos e privacidade.",
      };
    }
    documentId = doc?.id ?? null;
  }

  const [row] = await tx
    .insert(studentConsents)
    .values({
      tenantId: input.tenantId,
      studentId: input.studentId,
      kind: input.kind,
      granted: input.granted,
      documentId,
      method: input.method,
      recordedBy: input.userId,
    })
    .returning({ id: studentConsents.id });
  return { status: "recorded", id: row!.id };
}

export type ConsentEntry = {
  id: string;
  kind: ConsentKind;
  granted: boolean;
  method: ConsentMethod;
  version: number | null;
  recordedAt: Date;
  recordedByEmail: string | null;
};

export type ConsentState = {
  currentTermsVersion: number | null;
  terms: (ConsentEntry & { outdated: boolean }) | null;
  biometric: ConsentEntry | null;
  history: ConsentEntry[];
};

export async function studentConsentState(
  tx: DbTransaction,
  tenantId: string,
  studentId: string,
): Promise<ConsentState> {
  const rows = await tx
    .select({
      id: studentConsents.id,
      kind: studentConsents.kind,
      granted: studentConsents.granted,
      method: studentConsents.method,
      version: legalDocuments.version,
      recordedAt: studentConsents.recordedAt,
      recordedByEmail: tenantUsers.email,
    })
    .from(studentConsents)
    .leftJoin(legalDocuments, eq(legalDocuments.id, studentConsents.documentId))
    .leftJoin(tenantUsers, eq(tenantUsers.id, studentConsents.recordedBy))
    .where(and(eq(studentConsents.tenantId, tenantId), eq(studentConsents.studentId, studentId)))
    .orderBy(desc(studentConsents.recordedAt), desc(studentConsents.id));

  const history = rows.map((r) => ({
    ...r,
    kind: r.kind as ConsentKind,
    method: r.method as ConsentMethod,
    version: r.version ?? null,
  }));
  const doc = await currentTermsDocument(tx, tenantId);
  const currentTermsVersion = doc?.version ?? null;
  const lastTerms = history.find((h) => h.kind === "terms_privacy") ?? null;
  return {
    currentTermsVersion,
    terms: lastTerms
      ? {
          ...lastTerms,
          outdated:
            lastTerms.granted &&
            currentTermsVersion !== null &&
            (lastTerms.version ?? 0) < currentTermsVersion,
        }
      : null,
    biometric: history.find((h) => h.kind === "biometric") ?? null,
    history,
  };
}
