/**
 * Tipos e constantes de "solução oficial" compartilhados entre servidor e cliente.
 * Sem `server-only` para poder ser importado pelo componente de resultados (client).
 */

export type IssueSolution = {
  /** Id do problema conhecido, ou "slow-operations" para o grupo de lentidão. */
  issueId: string;
  /** Título da página oficial encontrada. */
  title: string;
  /** URL da página oficial (TDN) para abrir a fonte. */
  url: string;
  /** Pequeno resumo do trecho (para exibir inline). */
  snippet: string;
};

/**
 * Título legível de um procedimento oficial a partir da URL:
 *  - Central: "articles/<id>-Fluig-Plataforma-ECM-Ao-indexar..." → "Fluig - Plataforma - ECM - Ao indexar...";
 *  - TDN: "display/fluig/Como+aumentar+o+limite" → "Como aumentar o limite"; "viewpage.action?pageId=" → genérico;
 *  - Fluig Agent Skills (GitHub) → rótulo fixo.
 */
export function referenceTitle(url: string): string {
  if (/github\.com\/totvs\//i.test(url)) return "Regra oficial (Agent Skills Fluig, TOTVS)";
  const central = /centraldeatendimento\.(?:totvs|fluig)\.com\/.*\/articles\/\d+-([^/?#]+)/i.exec(url);
  if (central) {
    const words = decodeURIComponent(central[1]).replace(/-+/g, " ").trim();
    // "Fluig Plataforma ECM ..." volta ao formato dos títulos da Central: "Fluig - Plataforma - ECM - ...".
    return words.replace(/^(Fluig)\s+(Plataforma|Identity)\s+([A-Z]{2,4})\s+/, "$1 - $2 - $3 - ");
  }
  if (/centraldeatendimento\./i.test(url)) return "Procedimento na Central de Atendimento TOTVS";
  const tdn = /tdn\.totvs\.com\/display\/[^/]+\/([^?#]+)/i.exec(url);
  if (tdn) return decodeURIComponent(tdn[1].replace(/\+/g, " ")).trim();
  if (/tdn\.totvs\.com/i.test(url)) return "Página oficial no TDN";
  return "Procedimento oficial";
}

/**
 * Artigo a mostrar para um problema conhecido que já tem procedimento oficial definido na regra.
 * Nesse caso a busca automática na base não é usada: ela às vezes trazia outro artigo, fora do assunto.
 */
export function officialSolution(issue: { id: string; reference?: string; referenceTitle?: string }): IssueSolution | null {
  if (!issue.reference) return null;
  return { issueId: issue.id, title: issue.referenceTitle ?? referenceTitle(issue.reference), url: issue.reference, snippet: "" };
}

/** Id sintético do grupo de operações lentas (JSChronos). */
export const SLOW_SOLUTION_ID = "slow-operations";

/** Passos de investigação para operações lentas (JSChronos). */
export const SLOW_CHECKS: string[] = [
  "Identifique a operação/dataset mais lento da lista e verifique se é consulta a banco externo, serviço remoto ou processamento pesado.",
  "Busque pela thread da operação (ex.: default task-39) no Explorador: as linhas dela mostram o encadeamento (datasets chamados, webservices, consultas) até o tempo alto.",
  "Correlacione o horário das execuções lentas com picos de uso no servidor (CPU, memória, I/O).",
  "Para dataset que acessa banco externo, revise a query e os índices da tabela consultada.",
  "Se a lentidão for em serviço externo, meça o tempo de resposta dele isoladamente a partir do servidor do Fluig.",
];
