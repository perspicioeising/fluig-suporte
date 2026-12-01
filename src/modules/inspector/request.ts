/**
 * Leitura de uma solicitação de processo (process-management v2) em um formato fácil de investigar:
 * resumo, atividade atual, tarefas, histórico, anexos, campos do formulário (com pai-filho agrupado)
 * e pontos de atenção. Função pura e tolerante: campos ausentes viram null.
 */

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const obj = (v: unknown): Obj => (isObj(v) ? v : {});
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : typeof v === "number" ? String(v) : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() && !Number.isNaN(Number(v)) ? Number(v) : null);
const items = (v: unknown): unknown[] => (Array.isArray(v) ? v : isObj(v) && Array.isArray(v.items) ? v.items : []);

export type Person = { code: string | null; name: string | null };
const person = (v: unknown): Person | null => {
  const o = obj(v);
  const code = str(o.code);
  const name = str(o.name);
  return code || name ? { code, name } : null;
};

export type StateRef = { sequence: number | null; name: string | null; bpmnType: string | null };
const stateRef = (v: unknown): StateRef | null => {
  const o = obj(v);
  if (!isObj(v)) return null;
  return { sequence: num(o.sequence), name: str(o.stateName) ?? str(o.stateDescription), bpmnType: str(o.bpmnType) };
};

export type TaskInfo = {
  movementSequence: number | null;
  state: StateRef | null;
  assignee: Person | null;
  status: string | null;
  slaStatus: string | null;
  startDate: string | null;
  endDate: string | null;
  threadSequence: number | null;
};

export type HistoryItem = {
  type: "MOVEMENT" | "OBSERVATION" | string;
  movementSequence: number | null;
  date: string | null;
  user: Person | null;
  from: StateRef | null;
  to: StateRef | null;
  text: string | null;
  byManager: boolean;
};

export type Attachment = { name: string; documentId: number | null; version: number | null; date: string | null; user: Person | null; mainForm: boolean };

export type FormField = { name: string; value: string };
export type ChildTable = { name: string; columns: string[]; rows: { index: number; values: Record<string, string> }[] };

export type Hint = { severity: "alta" | "media" | "baixa"; text: string };

export type RequestReport = {
  id: number;
  processId: string | null;
  processDescription: string | null;
  processVersion: number | null;
  status: string | null;
  slaStatus: string | null;
  active: boolean;
  requester: Person | null;
  startDate: string | null;
  endDate: string | null;
  deadlineDate: string | null;
  parentRequestId: number | null;
  formId: number | null;
  formRecordId: number | null;
  currentStates: StateRef[];
  tasks: TaskInfo[];
  history: HistoryItem[];
  attachments: Attachment[];
  fields: FormField[];
  childTables: ChildTable[];
  hints: Hint[];
};

const CHILD_RE = /^(.+?)___(\d+)$/;

/** Separa os campos simples dos campos de tabela pai-filho (nome___1, nome___2...). */
export function groupFormFields(raw: { field: string; value: string }[]): { fields: FormField[]; childTables: ChildTable[] } {
  const fields: FormField[] = [];
  const rowsByIndex = new Map<number, Record<string, string>>();
  const columns = new Set<string>();
  for (const f of raw) {
    const m = CHILD_RE.exec(f.field);
    if (!m) {
      fields.push({ name: f.field, value: f.value });
      continue;
    }
    const [, col, idx] = m;
    columns.add(col);
    const row = rowsByIndex.get(Number(idx)) ?? {};
    row[col] = f.value;
    rowsByIndex.set(Number(idx), row);
  }
  fields.sort((a, b) => a.name.localeCompare(b.name));
  // A API não informa o nome da tabela: as colunas de todas as tabelas pai-filho ficam juntas numa só.
  const childTables: ChildTable[] =
    rowsByIndex.size > 0
      ? [{ name: "Campos pai-filho", columns: [...columns].sort(), rows: [...rowsByIndex.entries()].sort((a, b) => a[0] - b[0]).map(([index, values]) => ({ index, values })) }]
      : [];
  return { fields, childTables };
}

const DAY = 86_400_000;
const AUTOMATIC = /TASK_SERVICE|TASK_SCRIPT|TASK_BUSINESS_RULE|TASK_MAIL|INTERMEDIATE_EVENT_TIMER|GATEWAY/;
const SUBPROCESS = /SUBPROCESS/;

export function buildRequestReport(input: { request: unknown; tasks?: unknown; histories?: unknown; attachments?: unknown }, now = Date.now()): RequestReport {
  const r = obj(input.request);
  const tasks: TaskInfo[] = items(input.tasks).map((t) => {
    const o = obj(t);
    return {
      movementSequence: num(o.movementSequence),
      state: stateRef(o.state),
      assignee: person(o.assignee),
      status: str(o.status),
      slaStatus: str(o.slaStatus),
      startDate: str(o.startDate),
      endDate: str(o.endDate),
      threadSequence: num(o.threadSequence),
    };
  });
  const history: HistoryItem[] = items(input.histories)
    .map((h) => {
      const o = obj(h);
      return {
        type: str(o.type) ?? "?",
        movementSequence: num(o.movementSequence),
        date: str(o.date) ?? str(o.movementDate) ?? str(o.startDate),
        user: person(o.user),
        from: stateRef(o.state),
        to: stateRef(o.targetState),
        text: str(o.observationDescription),
        byManager: o.byManager === true,
      };
    })
    .sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || (a.movementSequence ?? 0) - (b.movementSequence ?? 0));
  const attachments: Attachment[] = items(input.attachments).map((a) => {
    const o = obj(a);
    return {
      name: str(o.documentDescription) ?? str(o.documentName) ?? "(sem nome)",
      documentId: num(o.documentId),
      version: num(o.documentVersion),
      date: str(o.date),
      user: person(o.user),
      mainForm: o.mainForm === true,
    };
  });
  const rawFields = (Array.isArray(r.formFields) ? r.formFields : [])
    .map((f) => ({ field: str(obj(f).field) ?? "", value: str(obj(f).value) ?? "" }))
    .filter((f) => f.field);
  const { fields, childTables } = groupFormFields(rawFields);
  const currentStates = (Array.isArray(r.currentMovements) ? r.currentMovements : [])
    .map((m) => stateRef(obj(m).state))
    .filter((s): s is StateRef => !!s);

  const status = str(r.status);
  const slaStatus = str(r.slaStatus);
  const open = status === "OPEN" || (status === null && r.active === true);
  const pending = tasks.filter((t) => t.status === "NOT_COMPLETED");

  const hints: Hint[] = [];
  const waitingSubprocess = currentStates.some((s) => s.bpmnType && SUBPROCESS.test(s.bpmnType));
  if (open && waitingSubprocess) {
    hints.push({ severity: "baixa", text: "A solicitação está numa atividade de subprocesso: ela só avança quando o subprocesso terminar. Investigue a solicitação filha." });
  }
  if (open && !waitingSubprocess && tasks.length > 0 && pending.length === 0) {
    hints.push({
      severity: "alta",
      text: "A solicitação está aberta, mas não há tarefa pendente. Costuma indicar que ela parou numa atividade automática (serviço, script, gateway ou temporizador). Veja o server.log no horário da última movimentação.",
    });
  }
  for (const s of currentStates) {
    if (open && s.bpmnType && AUTOMATIC.test(s.bpmnType)) {
      hints.push({
        severity: "media",
        text: `A atividade atual "${s.name ?? s.sequence}" é automática (${s.bpmnType}). Se a solicitação não avança, o erro costuma estar no evento ou serviço dessa atividade.`,
      });
    }
  }
  if (slaStatus === "EXPIRED") hints.push({ severity: "media", text: "Prazo (SLA) vencido." });
  else if (slaStatus === "WARNING") hints.push({ severity: "baixa", text: "Prazo (SLA) em alerta." });
  const lastMove = [...history].reverse().find((h) => h.type === "MOVEMENT" && h.date);
  if (open && lastMove?.date) {
    const days = Math.floor((now - Date.parse(lastMove.date)) / DAY);
    if (days >= 7) hints.push({ severity: "baixa", text: `Última movimentação há ${days} dias.` });
  }
  if (num(r.parentRequestId)) hints.push({ severity: "baixa", text: `É um subprocesso da solicitação ${num(r.parentRequestId)}.` });

  return {
    id: num(r.processInstanceId) ?? 0,
    processId: str(r.processId),
    processDescription: str(r.processDescription),
    processVersion: num(r.processVersion),
    status,
    slaStatus,
    active: r.active === true,
    requester: person(r.requester),
    startDate: str(r.startDate),
    endDate: str(r.endDate),
    deadlineDate: str(r.deadlineDate),
    parentRequestId: num(r.parentRequestId),
    formId: num(r.formId),
    formRecordId: num(r.formRecordId),
    currentStates,
    tasks,
    history,
    attachments,
    fields,
    childTables,
    hints,
  };
}

/** Mensagem de erro do Fluig (code/message/detailedMessage) em texto legível. */
export function fluigErrorMessage(json: unknown, status: number): string {
  const o = obj(json);
  const detailed = str(o.detailedMessage);
  const message = str(o.message);
  const code = str(o.code);
  const text = detailed || message;
  return text ? `${text}${code ? ` (${code})` : ""}` : `O Fluig respondeu HTTP ${status}.`;
}
