/**
 * Casos resolvidos (Zendesk e Jira) usados para deixar as análises do Fluig Hubble mais precisas.
 * Um "caso" é um ticket resolvido já limpo, anonimizado e estruturado: o problema, o trecho de log,
 * a causa e o que foi feito, cada um com a evidência (trecho) de onde saiu.
 */

/**
 * Grupos de atendimento do Fluig cujos casos entram na base. É o mesmo escopo nos dois sistemas: o
 * Zendesk (group_name) e o Jira (campo "Grupo Atendimento Ticket", comparado sem diferenciar caixa).
 * Escolhidos com o time em 01/2027: squads do Fluig, Prime Fluig e Consultoria/Fábrica. Ficam de fora
 * os grupos Cloud (AGT, CPT, Suporte e Sustentação: muitos pedidos operacionais) e o Painel Administrativo.
 */
export const CASE_GROUPS = [
  "Fluig Squad Portais",
  "Fluig Squad Integração",
  "Fluig Squad Documentos",
  "Fluig Squad Fundação",
  "Fluig Squad Processos",
  "Fluig Squad Identidade",
  "Prime Fluig",
  "Consultoria / Fabrica FLUIG",
] as const;

/** Grupos do Zendesk (nome exato em zendesk_gold_tickets.group_name): os mesmos de CASE_GROUPS. */
export const ZENDESK_CASE_GROUPS = CASE_GROUPS;

/** Tickets do Zendesk criados a partir desta data entram na base. */
export const ZENDESK_SINCE = "2020-01-01";

export type CaseKind = "erro" | "duvida" | "indefinido";

export type CaseUsefulness = "diagnostico" | "orientacao" | "operacional";

/**
 * O caso é do Fluig? "fora" = problema e solução fora do produto (restauração de banco, ferramenta
 * interna como Bamboo/Jenkins, outro produto, infraestrutura sem relação com o Fluig): não entra.
 * O grupo do Zendesk não garante isso.
 */
export type CaseScope = "fluig" | "fora" | "indefinido";

/** Um comentário do ticket, na ordem em que foi escrito. */
export type TicketComment = {
  id: string;
  /** Agente (equipe) ou cliente. Quem resolve costuma ser o agente. */
  author: "agente" | "cliente" | "desconhecido";
  public: boolean;
  createdAt: string;
  body: string;
  /**
   * De onde veio o texto. O produto não registra a solução no Jira (ela fica no Zendesk), então
   * solução ou resposta sustentada só por texto do Jira não vale. Sem valor: o sistema do ticket.
   */
  source?: CaseSystem;
};

export type CaseSystem = "zendesk" | "jira";

/** Categoria da issue do Jira (o campo Tipo): Apoio vira caso resolvido; Manutenção, correção do produto. */
export type JiraKind = "apoio" | "manutencao" | "melhoria" | "outro";

/** Ticket do Zendesk ou issue do Jira, já lido da origem e normalizado para o processamento. */
export type SourceTicket = {
  system: CaseSystem;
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
  /** Só Jira: categoria (Apoio, Manutenção...), versões e componentes. */
  jira?: {
    kind: JiraKind;
    /** Valor original do campo Tipo. */
    issueType: string;
    affectedVersions: string[];
    fixVersions: string[];
    components: string[];
    /** Tickets do Zendesk que originaram a issue (campo do chamado ou citados no texto). */
    zendeskIds: string[];
    /** Campos "Tipo de Apoio" e "Motivo Solução" (classificação feita pelo time). */
    supportType?: string | null;
    solutionReason?: string | null;
  };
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
  /** Escopo segundo a IA, conferido pelas regras (ver CaseScope). */
  scope: CaseScope;
  /** Para que o caso serve (IA): diagnóstico, orientação de dúvida ou pedido operacional. Null: não informado. */
  usefulness?: CaseUsefulness | null;
  signals: LogSignal[];
  /** 0 a 1: quanto o caso é confiável (tem causa e correção sustentadas por trecho). */
  confidence: number;
  /** Por que o caso tem essa confiança (para revisão). */
  notes: string[];
  /** Origem do caso: ticket, issue de apoio ou correção no produto (manutenção). */
  origin: "ticket" | JiraKind;
  /** Manutenção: versões em que a correção saiu (do Jira; não da IA). */
  fixedIn: string[];
  source: { system: CaseSystem; instance: string | null; id: string; group: string | null; solvedAt: string | null; jiraKeys: string[]; zendeskIds?: string[]; /** Criação do ticket (define se ele abre na instância atual do Zendesk). */ createdAt?: string | null };
};
