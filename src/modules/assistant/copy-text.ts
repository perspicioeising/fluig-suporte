/**
 * Texto para colar no ticket: a resposta sem as marcas de citação ([1], [2], [1, 3], [1][2]).
 * Blocos de código (```) e código em linha (`...`) ficam intactos: ali "[1]" é código (ex.: lista[1]).
 */
const CITATION_RE = /[ \t]?\[\d+(?:\s*[,;–-]\s*\d+)*\](?!\()/g;

function stripOutsideInlineCode(line: string): string {
  // Partes ímpares do split por crase são código em linha.
  return line
    .split("`")
    .map((part, i) => (i % 2 === 1 ? part : part.replace(CITATION_RE, "")))
    .join("`");
}

export function textForCopy(markdown: string): string {
  let inFence = false;
  const out = markdown.split("\n").map((line) => {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      return line;
    }
    return inFence ? line : stripOutsideInlineCode(line).replace(/[ \t]+([.,;:!?])/g, "$1");
  });
  return out.join("\n").trim();
}

export type ConversationGroup<T> = { label: string; items: T[] };

const DAY = 86_400_000;

/**
 * Agrupa as conversas pela data da última atualização: Hoje, Ontem, Últimos 7 dias e, daí para trás,
 * um grupo por mês ("Novembro de 2026"), para um histórico longo continuar navegável.
 */
export function groupConversations<T extends { updated_at: string }>(list: T[], now: number): ConversationGroup<T>[] {
  const startToday = new Date(now);
  startToday.setHours(0, 0, 0, 0);
  const t0 = startToday.getTime();
  const groups = new Map<string, T[]>();
  for (const c of list) {
    const t = Date.parse(c.updated_at);
    let label: string;
    if (t >= t0) label = "Hoje";
    else if (t >= t0 - DAY) label = "Ontem";
    else if (t >= t0 - 6 * DAY) label = "Últimos 7 dias";
    else {
      const m = new Date(t).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
      label = m.charAt(0).toUpperCase() + m.slice(1);
    }
    groups.set(label, [...(groups.get(label) ?? []), c]);
  }
  return [...groups.entries()].map(([label, items]) => ({ label, items }));
}
