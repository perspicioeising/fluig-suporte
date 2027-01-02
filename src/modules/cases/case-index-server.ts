import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import type { CaseSummary } from "./case-search";
import { cleanStoredNorm, distinctSignalNorms } from "./signal-match";
import type { CaseKind, Grounded } from "./types";

/** Etiqueta do cache: a carga dos casos pode invalidar com revalidateTag. */
export const SUPPORT_CASES_TAG = "support-cases";
const PAGE = 1000;
/** Teto de segurança do índice em memória. */
const MAX_CASES = 60_000;

type CaseRow = {
  id: string;
  kind: CaseKind;
  title: string;
  problem: Grounded | null;
  cause: Grounded | null;
  resolution: Grounded | null;
  answer: Grounded | null;
  fluig_version: string | null;
  solved_at: string | null;
  group_name: string | null;
  confidence: number | string;
};

/**
 * Casos resolvidos com os sinais de log, em cache por horas (o conjunto é o mesmo para todos e só muda
 * na carga). Casos e sinais são de leitura para qualquer usuário logado (RLS "using (true)"); dentro de
 * "use cache" não há cookies, então a leitura usa o cliente de serviço. O NÚMERO DO TICKET não entra
 * aqui: ele fica em support_case_refs e só é lido com a sessão do usuário (RLS da equipe/time).
 * Tabela ausente (migration 0027 não aplicada) ou falha: lança erro, para não guardar vazio no cache.
 */
export async function loadSupportCases(): Promise<CaseSummary[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(SUPPORT_CASES_TAG);
  const db = createAdminClient();
  const cases = new Map<string, CaseSummary>();
  for (let from = 0; from < MAX_CASES; from += PAGE) {
    const { data, error } = await db
      .from("support_cases")
      .select("id, kind, title, problem, cause, resolution, answer, fluig_version, solved_at, group_name, confidence")
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`Casos indisponíveis (${error.code ?? "erro"}).`);
    for (const r of (data ?? []) as CaseRow[]) {
      cases.set(r.id, {
        id: r.id,
        kind: r.kind,
        title: r.title,
        problem: r.problem,
        cause: r.cause,
        resolution: r.resolution,
        answer: r.answer,
        fluigVersion: r.fluig_version,
        solvedAt: r.solved_at,
        group: r.group_name,
        confidence: Number(r.confidence),
        signals: [],
      });
    }
    if (!data || data.length < PAGE) break;
  }
  if (cases.size === 0) return [];
  for (let from = 0; from < MAX_CASES * 4; from += PAGE) {
    const { data, error } = await db.from("support_case_signals").select("case_id, level, norm").order("case_id").order("norm").range(from, from + PAGE - 1);
    if (error) throw new Error(`Sinais dos casos indisponíveis (${error.code ?? "erro"}).`);
    for (const s of (data ?? []) as { case_id: string; level: string; norm: string }[]) {
      // Sem restos de HTML do ticket (mesma limpeza do índice); duas gravações que ficam iguais contam uma vez.
      const list = cases.get(s.case_id)?.signals;
      const norm = cleanStoredNorm(s.norm);
      if (list && !list.some((x) => x.norm === norm)) list.push({ level: s.level, norm });
    }
    if (!data || data.length < PAGE) break;
  }
  return [...cases.values()];
}

/** Carrega sem quebrar quem chama: sem tabela, sem casos ou com erro, lista vazia. */
export async function supportCasesOrEmpty(): Promise<CaseSummary[]> {
  try {
    return await loadSupportCases();
  } catch {
    return [];
  }
}

/**
 * Assinaturas distintas dos casos (limpas de restos de HTML), para a análise do log
 * casar no navegador. Lê só support_case_signals (sem o texto dos casos), por isso é bem mais leve que
 * loadSupportCases. Mesmo resultado de buildSignalIndex(loadSupportCases()) filtrado pelo teto: a
 * frequência é o número de casos distintos por assinatura. Mesma etiqueta de cache (a carga invalida as duas).
 */
export async function loadCaseSignalIndex(): Promise<string[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(SUPPORT_CASES_TAG);
  const db = createAdminClient();
  const rows: { case_id: string; norm: string }[] = [];
  for (let from = 0; from < MAX_CASES * 4; from += PAGE) {
    const { data, error } = await db.from("support_case_signals").select("case_id, norm").order("case_id").order("norm").range(from, from + PAGE - 1);
    if (error) throw new Error(`Sinais dos casos indisponíveis (${error.code ?? "erro"}).`);
    for (const s of (data ?? []) as { case_id: string; norm: string }[]) rows.push({ case_id: s.case_id, norm: cleanStoredNorm(s.norm) });
    if (!data || data.length < PAGE) break;
  }
  return distinctSignalNorms(rows);
}

/** Índice sem quebrar quem chama: falha ou tabela ausente, lista vazia (o cartão some). */
export async function caseSignalIndexOrEmpty(): Promise<string[]> {
  try {
    return await loadCaseSignalIndex();
  } catch {
    return [];
  }
}
