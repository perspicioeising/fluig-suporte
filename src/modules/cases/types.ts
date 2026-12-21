/**
 * Casos resolvidos (Zendesk e Jira) usados para deixar as análises do Hubble mais precisas.
 * Um "caso" é um ticket resolvido já limpo, anonimizado e estruturado: o problema, o trecho de log,
 * a causa e o que foi feito, cada um com a evidência (trecho) de onde saiu.
 */

/** Grupos do Zendesk cujos tickets alimentam a base (Fluig padrão, Fluig Prime e Identity). */
export const CASE_GROUPS = [
  // Fluig padrão
  "Fluig Squad Documentos",
  "Fluig Squad Fundação",
  "Fluig Squad Integração",
  "Fluig Squad Portais",
  "Fluig Squad Processos",
  "TOTVS Collab",
  // Fluig Prime
  "AMS Fluig",
  "Consultoria / Fabrica FLUIG",
  "Prime Fluig",
  "Prime Fluig Manutenção",
  // Identity
  "Fluig Squad Identity",
] as const;

export type CaseKind = "erro" | "duvida" | "indefinido";

/** Um comentário do ticket, na ordem em que foi escrito. */
export type TicketComment = {
  id: string;
  /** Agente (equipe) ou cliente. Quem resolve costuma ser o agente. */
  author: "agente" | "cliente" | "desconhecido";
  public: boolean;
  createdAt: string;
  body: string;
};

/** Ticket já lido da origem (Zendesk) e normalizado para o processamento. */
export type SourceTicket = {
  system: "zendesk";
  /** Instância de origem ("nova" / "antiga"), quando houver mais de uma. */
  instance: string | null;
  id: string;
  subject: string;
  status: string;
  /** Tipo do Zendesk: question, incident, problem, task. */
  type: string | null;
  group: string | null;
  tags: string[];
  createdAt: string;
  solvedAt: string | null;
  /** Versão do Fluig informada no ticket (campo personalizado), se houver. */
  fluigVersion: string | null;
  /** Issues do Jira citadas ou ligadas ao ticket (ex.: FLUIG-1234). */
  jiraKeys: string[];
  comments: TicketComment[];
  /** Nomes conhecidos (organização, solicitante, agentes) para retirar do texto. */
  knownNames: string[];
};

/** Linha ou mensagem de log encontrada no ticket, normalizada como as assinaturas do Explorador. */
export type LogSignal = { level: string; message: string; norm: string; commentId: string };

/** Campo extraído pela IA e conferido no texto: o valor e o trecho literal que o sustenta. */
export type Grounded = { value: string; evidence: string; commentId: string };

/** Caso pronto para gravar (sem nada que identifique o cliente). */
export type ResolvedCase = {
  kind: CaseKind;
  title: string;
  /** Resumo do problema relatado. */
  problem: Grounded | null;
  /** Causa raiz confirmada no ticket. */
  cause: Grounded | null;
  /** O que foi feito para resolver, em passos. */
  resolution: Grounded | null;
  /** Para dúvidas: a resposta dada. */
  answer: Grounded | null;
  fluigVersion: string | null;
  signals: LogSignal[];
  /** 0 a 1: quanto o caso é confiável (tem causa e correção sustentadas por trecho). */
  confidence: number;
  /** Por que o caso tem essa confiança (para revisão). */
  notes: string[];
  source: { system: "zendesk"; instance: string | null; id: string; group: string | null; solvedAt: string | null; jiraKeys: string[] };
};
