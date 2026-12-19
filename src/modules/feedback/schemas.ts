import * as z from "zod";

export const SURFACES = ["assistente", "log", "catalogo"] as const;
export type Surface = (typeof SURFACES)[number];

export const SURFACE_LABEL: Record<Surface, string> = {
  assistente: "Assistente IA",
  log: "Análise do log",
  catalogo: "Catálogo",
};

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

/** Filtros da tela de revisão (?tela=, ?nota=, ?status=, ?motivo=). Valor inválido cai no padrão. */
export const ReviewFiltersSchema = z.object({
  tela: z.enum(SURFACES).optional().catch(undefined),
  nota: z.enum(["boa", "ruim"]).optional().catch(undefined),
  status: z.enum(STATUSES).optional().catch(undefined),
  motivo: z.enum(REASONS).optional().catch(undefined),
  pagina: z.coerce.number().int().min(1).max(500).catch(1).default(1),
});
export type ReviewFilters = z.infer<typeof ReviewFiltersSchema>;
