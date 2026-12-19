/**
 * Regras puras da avaliação automática dos casos de teste (testadas em tests/eval.test.ts).
 *
 * Um caso é uma avaliação marcada como "virou caso de teste" na revisão: a pergunta e a anotação
 * do revisor (a resposta esperada; URLs na anotação são as fontes que a resposta deve citar).
 */

export type Verdict = "certo" | "parcial" | "errado";
export type CaseStatus = "passou" | "parcial" | "falhou";

/** URLs http(s) de um texto, sem a pontuação final que costuma grudar nelas. */
export function extractUrls(text: string | null | undefined): string[] {
  const out = new Set<string>();
  for (const m of (text ?? "").matchAll(/https?:\/\/[^\s<>"')\]]+/gi)) out.add(m[0].replace(/[.,;:!?]+$/, ""));
  return [...out];
}

/** Forma comparável de uma URL: host em minúsculas, sem fragmento nem barra final; mantém pageId. */
export function normalizeUrl(raw: string): string {
  try {
    const u = new URL(raw);
    const pageId = u.searchParams.get("pageId");
    const path = u.pathname.replace(/\/+$/, "");
    return `${u.hostname.toLowerCase()}${path}${pageId ? `?pageId=${pageId}` : ""}`;
  } catch {
    return raw.trim().toLowerCase().replace(/\/+$/, "");
  }
}

/** A resposta citou alguma das fontes esperadas? Null quando o caso não definiu fonte. */
export function sourceHit(expected: string[], got: string[]): boolean | null {
  if (expected.length === 0) return null;
  const have = got.map(normalizeUrl);
  return expected.map(normalizeUrl).some((e) => have.some((h) => h === e || h.startsWith(`${e}/`) || e.startsWith(`${h}/`)));
}

/** Pedido ao juiz (IA): compara a resposta obtida com a esperada e devolve só JSON. */
export function judgePrompt(question: string, expected: string, answer: string): string {
  return [
    "Você avalia respostas de um assistente de suporte do TOTVS Fluig.",
    "Compare a RESPOSTA OBTIDA com a RESPOSTA ESPERADA (escrita por um revisor humano).",
    "Critérios: a obtida contém o essencial da esperada, sem contradizê-la? Detalhes a mais não penalizam; omissões do essencial e informações erradas penalizam.",
    'Responda APENAS com JSON, sem texto fora dele: {"nota":"certo"|"parcial"|"errado","motivo":"uma frase"}',
    "",
    `PERGUNTA:\n${question}`,
    "",
    `RESPOSTA ESPERADA:\n${expected}`,
    "",
    `RESPOSTA OBTIDA:\n${answer.slice(0, 8000)}`,
  ].join("\n");
}

/** Lê a nota do juiz: o JSON pedido ou, na falta dele, a primeira palavra de nota no texto. */
export function parseJudge(text: string): { nota: Verdict; motivo: string } | null {
  const json = /\{[\s\S]*\}/.exec(text)?.[0];
  if (json) {
    try {
      const o = JSON.parse(json) as { nota?: unknown; motivo?: unknown };
      const nota = String(o.nota ?? "").toLowerCase();
      if (nota === "certo" || nota === "parcial" || nota === "errado") return { nota, motivo: String(o.motivo ?? "").slice(0, 300) };
    } catch {
      /* cai no texto */
    }
  }
  const m = /\b(cert[oa]|parcial|errad[oa])\b/i.exec(text);
  if (!m) return null;
  const w = m[1].toLowerCase();
  const nota: Verdict = w.startsWith("cert") ? "certo" : w.startsWith("errad") ? "errado" : "parcial";
  return { nota, motivo: text.replace(/\s+/g, " ").trim().slice(0, 300) };
}

/**
 * Situação do caso: falha se não citou a fonte esperada ou se o juiz disse "errado"; parcial se o
 * juiz disse "parcial". Sem fonte definida e sem juiz, não há como reprovar (passa).
 */
export function caseStatus(hit: boolean | null, verdict: Verdict | null): CaseStatus {
  if (hit === false || verdict === "errado") return "falhou";
  if (verdict === "parcial") return "parcial";
  return "passou";
}

export type CaseResult = {
  id: string;
  question: string;
  status: CaseStatus;
  sourceHit: boolean | null;
  verdict: Verdict | null;
  reason: string;
  citedUrls: string[];
};

/** Diferença entre duas rodadas: o que deixou de passar (regressão) e o que passou a passar. */
export function compareRuns(previous: CaseResult[], current: CaseResult[]) {
  const before = new Map(previous.map((r) => [r.id, r.status]));
  const regressions = current.filter((r) => before.get(r.id) === "passou" && r.status !== "passou");
  const fixed = current.filter((r) => before.has(r.id) && before.get(r.id) !== "passou" && r.status === "passou");
  return { regressions, fixed };
}

export function summarizeRun(results: CaseResult[]) {
  const count = (s: CaseStatus) => results.filter((r) => r.status === s).length;
  const total = results.length;
  return { total, passou: count("passou"), parcial: count("parcial"), falhou: count("falhou"), pct: total ? Math.round((count("passou") / total) * 100) : 0 };
}
