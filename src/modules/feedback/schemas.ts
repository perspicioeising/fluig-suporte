import * as z from "zod";

export const SURFACES = ["assistente", "log", "catalogo", "artigo"] as const;
export type Surface = (typeof SURFACES)[number];

export const SURFACE_LABEL: Record<Surface, string> = {
  assistente: "Assistente IA",
  log: "Análise do log",
  catalogo: "Catálogo",
  artigo: "Artigo indicado (log)",
};

export const ORIGINS = ["usuario", "automatico"] as const;
export type Origin = (typeof ORIGINS)[number];
export const ORIGIN_LABEL: Record<Origin, string> = { usuario: "Avaliação do usuário", automatico: "Detectada automaticamente" };

export const REASONS = ["incorreta", "incompleta", "fonte", "desatualizada", "nao_respondeu", "outro"] as const;
export type Reason = (typeof REASONS)[number];

export const REASON_LABEL: Record<Reason, string> = {
  incorreta: "Informação incorreta",
  incompleta: "Incompleta",
  fonte: "Fonte errada ou fora do assunto",
  desatualizada: "Desatualizada para a versão",
  nao_respondeu: "Não respondeu a pergunta",
  outro: "Outro motivo",
};

export const STATUSES = ["novo", "revisado", "virou_teste", "descartado"] as const;
export type FeedbackStatus = (typeof STATUSES)[number];

export const STATUS_LABEL: Record<FeedbackStatus, string> = {
  novo: "Para revisar",
  revisado: "Revisado",
  virou_teste: "Virou caso de teste",
  descartado: "Descartado",
};

const SourceSchema = z.object({ title: z.string().max(300).catch(""), url: z.string().max(1000).catch("") });

/** Avaliação enviada pela tela. Tudo é revalidado e cortado no servidor. */
export const FeedbackInputSchema = z.object({
  surface: z.enum(SURFACES),
  messageKey: z.string().trim().min(1).max(100),
  rating: z.union([z.literal(1), z.literal(-1)]),
  reason: z.enum(REASONS).nullish(),
  comment: z.string().max(1000).nullish(),
  question: z.string().max(20_000).nullish(),
  answer: z.string().max(60_000).nullish(),
  sources: z.array(SourceSchema).max(30).catch([]).default([]),
});
export type FeedbackInput = z.input<typeof FeedbackInputSchema>;

export const STATUS_TABS = ["novo", "revisado", "virou_teste", "descartado", "todas"] as const;
export type StatusTab = (typeof STATUS_TABS)[number];
export const STATUS_TAB_LABEL: Record<StatusTab, string> = {
  novo: "Para revisar",
  revisado: "Revisadas",
  virou_teste: "Casos de teste",
  descartado: "Descartadas",
  todas: "Todas",
};

/**
 * Filtros da tela de revisão (?status=, ?tela=, ?nota=, ?motivo=, ?q=, ?pagina=). Sem status, abre
 * na fila "Para revisar". Valor inválido cai no padrão.
 */
export const ReviewFiltersSchema = z.object({
  status: z.enum(STATUS_TABS).default("novo").catch("novo"),
  tela: z.enum(SURFACES).optional().catch(undefined),
  nota: z.enum(["boa", "ruim"]).optional().catch(undefined),
  motivo: z.enum(REASONS).optional().catch(undefined),
  q: z.string().trim().max(120).optional().catch(undefined),
  origem: z.enum(ORIGINS).optional().catch(undefined),
  pagina: z.coerce.number().int().min(1).max(500).catch(1).default(1),
});
export type ReviewFilters = z.infer<typeof ReviewFiltersSchema>;
