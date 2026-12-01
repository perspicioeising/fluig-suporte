import * as z from "zod";

/** Consulta de dataset (GET /dataset/api/v2/dataset-handle/search) e geração do código equivalente. */

export const CONSTRAINT_TYPES = ["MUST", "MUST_NOT", "SHOULD"] as const;

const ident = z.string().trim().min(1).max(200).regex(/^[\w.$-]+$/, { error: "Use só letras, números, ponto, hífen ou sublinhado." });

export const DatasetQuerySchema = z.object({
  environmentId: z.uuid(),
  datasetId: ident,
  fields: z.array(ident).max(50).default([]),
  constraints: z
    .array(
      z.object({
        field: ident,
        initial: z.string().max(500),
        final: z.string().max(500).optional(),
        type: z.enum(CONSTRAINT_TYPES).default("MUST"),
      }),
    )
    .max(20)
    .default([]),
  orderBy: z.string().trim().max(200).regex(/^[\w.$-]*(_ASC|_DESC)?$/).optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(100),
});
export type DatasetQuery = z.infer<typeof DatasetQuerySchema>;

export function datasetSearchPath(q: Omit<DatasetQuery, "environmentId">): string {
  const p = new URLSearchParams();
  p.set("datasetId", q.datasetId);
  for (const f of q.fields) p.append("field", f);
  for (const c of q.constraints) {
    p.append("constraintsField", c.field);
    p.append("constraintsInitialValue", c.initial);
    p.append("constraintsFinalValue", c.final ?? c.initial);
    p.append("constraintsType", c.type);
  }
  if (q.orderBy) p.set("orderby", q.orderBy);
  p.set("limit", String(q.limit));
  return `/dataset/api/v2/dataset-handle/search?${p.toString()}`;
}

export type DatasetResult = { columns: string[]; rows: Record<string, string | null>[] };

export function parseDatasetResult(json: unknown): DatasetResult | null {
  if (typeof json !== "object" || json === null) return null;
  const o = json as { columns?: unknown; values?: unknown };
  if (!Array.isArray(o.values)) return null;
  const rows = (o.values as unknown[]).map((v) => {
    const row: Record<string, string | null> = {};
    for (const [k, val] of Object.entries((v ?? {}) as Record<string, unknown>)) row[k] = val === null || val === undefined ? null : String(val);
    return row;
  });
  const columns = Array.isArray(o.columns) && o.columns.length > 0 ? (o.columns as unknown[]).map(String) : [...new Set(rows.flatMap((r) => Object.keys(r)))];
  return { columns, rows };
}

const js = (s: string) => JSON.stringify(s);

/** Código JavaScript (eventos, widgets, formulários) que faz a mesma consulta com DatasetFactory. */
export function datasetSnippet(q: Omit<DatasetQuery, "environmentId">): string {
  const lines: string[] = [];
  lines.push(`var fields = ${q.fields.length ? `[${q.fields.map(js).join(", ")}]` : "null"};`);
  if (q.constraints.length) {
    lines.push("var constraints = [");
    lines.push(
      q.constraints
        .map((c) => `  DatasetFactory.createConstraint(${js(c.field)}, ${js(c.initial)}, ${js(c.final ?? c.initial)}, ConstraintType.${c.type})`)
        .join(",\n"),
    );
    lines.push("];");
  } else {
    lines.push("var constraints = null;");
  }
  lines.push(`var sortingFields = ${q.orderBy ? `[${js(q.orderBy.replace(/_(ASC|DESC)$/, (m, d) => (d === "DESC" ? ";desc" : "")))}]` : "null"};`);
  lines.push(`var dataset = DatasetFactory.getDataset(${js(q.datasetId)}, fields, constraints, sortingFields);`);
  lines.push("// dataset.values (array de objetos) / dataset.rowsCount no servidor: dataset.getRowsCount()");
  return lines.join("\n");
}

/** CSV simples (separador ponto e vírgula, para abrir direto no Excel em pt-BR). */
export function toCsv(r: DatasetResult): string {
  const esc = (v: string | null) => {
    const s = v ?? "";
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [r.columns.map(esc).join(";"), ...r.rows.map((row) => r.columns.map((c) => esc(row[c] ?? null)).join(";"))].join("\r\n");
}
