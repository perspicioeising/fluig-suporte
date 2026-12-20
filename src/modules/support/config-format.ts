/**
 * Formatação dos valores de configuração para a tela (funções puras, testadas).
 */

/** 1073741824 → "1 GB"; 5242880 → "5 MB". Usa base 1024 (como o max-post-size do Fluig). */
export function formatBytes(n: number | null | undefined): string | null {
  if (n == null || !Number.isFinite(n)) return null;
  const units = ["bytes", "KB", "MB", "GB", "TB"];
  let v = n;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  const s = Number.isInteger(v) ? String(v) : v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  return `${s} ${units[i]}`;
}

/** "4g" → "4 GB", "1024m" → "1024 MB", "5120k" → "5120 KB". Mantém o original se não reconhecer. */
export function formatMemory(v: string | null | undefined): string | null {
  if (!v) return null;
  const m = /^(\d+(?:\.\d+)?)\s*([kmgt])b?$/i.exec(v.trim());
  if (!m) return v;
  return `${m[1]} ${m[2].toUpperCase()}B`;
}

export type JdbcInfo = { engine: string | null; host: string | null; database: string | null };

/**
 * Banco, servidor e base de uma URL JDBC (MySQL, SQL Server, Oracle, PostgreSQL).
 * Só lê o texto: não conecta. Campos não reconhecidos ficam null.
 */
export function describeJdbc(url: string): JdbcInfo {
  const u = url.trim();
  let m = /^jdbc:(mysql|mariadb|postgresql):\/\/([^/?;]+)\/([^?;]*)/i.exec(u);
  if (m) {
    const engine = { mysql: "MySQL", mariadb: "MariaDB", postgresql: "PostgreSQL" }[m[1].toLowerCase()] ?? m[1];
    return { engine, host: m[2], database: m[3] || null };
  }
  m = /^jdbc:sqlserver:\/\/([^;]+)(.*)$/i.exec(u);
  if (m) {
    const db = /;\s*(?:databaseName|database)=([^;]+)/i.exec(m[2])?.[1] ?? null;
    return { engine: "SQL Server", host: m[1], database: db };
  }
  m = /^jdbc:oracle:[^:]+:@(?:\/\/)?([^/:]+(?::\d+)?)[/:]([^?]+)/i.exec(u);
  if (m) return { engine: "Oracle", host: m[1], database: m[2] };
  if (/^jdbc:oracle:/i.test(u)) return { engine: "Oracle", host: null, database: null };
  return { engine: null, host: null, database: null };
}

/** Datasources que a própria plataforma usa (os demais são de customização/integração). */
export const PLATFORM_DATASOURCES = new Set(["FluigDS", "FluigDSRO", "AppDS"]);

/** Tom do nível de log: o que suprime informação (OFF/ERROR) ou gera volume (DEBUG/TRACE/ALL). */
export function logLevelTone(level: string | null | undefined): "danger" | "warning" | "accent" | "muted" {
  const l = (level ?? "").toUpperCase();
  if (l === "OFF" || l === "FATAL" || l === "ERROR") return "danger";
  if (l === "WARN" || l === "WARNING") return "warning";
  if (l === "DEBUG" || l === "TRACE" || l === "ALL" || l === "FINE" || l === "FINEST") return "accent";
  return "muted";
}

/**
 * Nome exibido de cada arquivo: a identificação dada pelo analista ou o nome do arquivo, com
 * "(2)", "(3)" quando há nomes repetidos (ex.: o domain.xml de produção e o de homologação).
 */
export function displayNames(files: { fileName: string; label?: string }[]): string[] {
  const seen = new Map<string, number>();
  const total = new Map<string, number>();
  for (const f of files) total.set(f.fileName, (total.get(f.fileName) ?? 0) + 1);
  return files.map((f) => {
    const n = (seen.get(f.fileName) ?? 0) + 1;
    seen.set(f.fileName, n);
    if (f.label?.trim()) return f.label.trim();
    return (total.get(f.fileName) ?? 0) > 1 ? `${f.fileName} (${n})` : f.fileName;
  });
}
