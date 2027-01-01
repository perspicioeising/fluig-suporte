/**
 * Cliente mínimo e SOMENTE LEITURA do BigQuery (API REST), para a carga de casos do Zendesk/Jira.
 * Sem dependências: o token da conta de serviço (GSA da Carol) é assinado com node:crypto (JWT RS256).
 *
 * Proteções:
 *  - só aceita SELECT / WITH (nada de DML, DDL ou scripts);
 *  - cada consulta tem teto de bytes cobrados (maximumBytesBilled) e pode ser estimada antes (dryRun);
 *  - a chave é lida do arquivo indicado em CASES_GSA_KEY_FILE e nunca é impressa.
 */
import { createSign } from "node:crypto";
import fs from "node:fs";

export type ServiceAccount = { client_email: string; private_key: string; project_id?: string; token_uri?: string };

const SCOPE = "https://www.googleapis.com/auth/bigquery";
const API = "https://bigquery.googleapis.com/bigquery/v2";
/** Teto padrão por consulta: 2 GB cobrados. */
export const DEFAULT_MAX_BYTES = 2 * 1024 ** 3;

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

/** JWT de asserção da conta de serviço (troca por access token no token_uri). Exportado para teste. */
export function serviceAccountJwt(sa: ServiceAccount, nowSec = Math.floor(Date.now() / 1000)): string {
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({ iss: sa.client_email, scope: SCOPE, aud: sa.token_uri ?? "https://oauth2.googleapis.com/token", iat: nowSec, exp: nowSec + 3600 }),
  );
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  return `${header}.${claims}.${b64url(signer.sign(sa.private_key))}`;
}

/** Só leitura: SELECT ou WITH, um comando, sem DML/DDL. Exportado para teste. */
export function assertReadOnly(sql: string): void {
  const t = sql
    .replace(/--[^\n]*/g, " ")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .trim();
  if (!/^(select|with)\b/i.test(t)) throw new Error("Só consultas SELECT/WITH são permitidas.");
  if (/;\s*\S/.test(t)) throw new Error("Só um comando por consulta.");
  if (/\b(insert|update|delete|merge|create|drop|alter|truncate|grant|revoke|call|execute|declare|set)\b\s/i.test(t.replace(/'[^']*'|`[^`]*`/g, ""))) {
    throw new Error("A consulta contém um comando que altera dados.");
  }
}

export class BigQuery {
  private token: { value: string; exp: number } | null = null;
  constructor(
    private sa: ServiceAccount,
    /** Projeto onde as consultas rodam (cobrança). Padrão: o da chave. */
    readonly project: string,
    readonly location = "US",
  ) {}

  static fromEnv(): BigQuery {
    const file = process.env.CASES_GSA_KEY_FILE;
    if (!file) throw new Error("Defina CASES_GSA_KEY_FILE no .env com o caminho do JSON da conta de serviço (GSA).");
    const sa = JSON.parse(fs.readFileSync(file, "utf8")) as ServiceAccount;
    if (!sa.client_email || !sa.private_key) throw new Error("O arquivo da GSA não parece uma chave de conta de serviço (faltam client_email/private_key).");
    const project = process.env.CASES_BQ_PROJECT || sa.project_id;
    if (!project) throw new Error("Defina CASES_BQ_PROJECT (o projeto do BigQuery da tenant).");
    return new BigQuery(sa, project, process.env.CASES_BQ_LOCATION || "US");
  }

  get account(): string {
    return this.sa.client_email;
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.exp > Date.now() + 60_000) return this.token.value;
    const res = await fetch(this.sa.token_uri ?? "https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: serviceAccountJwt(this.sa) }),
    });
    const body = (await res.json()) as { access_token?: string; expires_in?: number; error_description?: string; error?: string };
    if (!res.ok || !body.access_token) throw new Error(`Token recusado: ${body.error_description ?? body.error ?? res.status}`);
    this.token = { value: body.access_token, exp: Date.now() + (body.expires_in ?? 3600) * 1000 };
    return this.token.value;
  }

  private async call<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${API}${path}`, { ...init, headers: { Authorization: `Bearer ${await this.accessToken()}`, "Content-Type": "application/json", ...init?.headers } });
    const body = (await res.json()) as T & { error?: { message?: string } };
    if (!res.ok) throw new Error(`BigQuery ${res.status}: ${body.error?.message ?? "erro"}`);
    return body;
  }

  async listDatasets(project = this.project): Promise<string[]> {
    const r = await this.call<{ datasets?: { datasetReference: { datasetId: string } }[] }>(`/projects/${project}/datasets?all=true&maxResults=1000`);
    return (r.datasets ?? []).map((d) => d.datasetReference.datasetId);
  }

  async listTables(dataset: string, project = this.project): Promise<{ id: string; type: string }[]> {
    const r = await this.call<{ tables?: { tableReference: { tableId: string }; type: string }[] }>(`/projects/${project}/datasets/${dataset}/tables?maxResults=1000`);
    return (r.tables ?? []).map((t) => ({ id: t.tableReference.tableId, type: t.type }));
  }

  /** Metadados da tabela (colunas e número de linhas): não cobra consulta. */
  async table(dataset: string, table: string, project = this.project) {
    const r = await this.call<{ numRows?: string; numBytes?: string; schema?: { fields?: { name: string; type: string; mode?: string }[] }; type: string }>(
      `/projects/${project}/datasets/${dataset}/tables/${table}`,
    );
    return { rows: Number(r.numRows ?? 0), bytes: Number(r.numBytes ?? 0), type: r.type, columns: (r.schema?.fields ?? []).map((f) => ({ name: f.name, type: f.type, mode: f.mode ?? "NULLABLE" })) };
  }

  /** Bytes que a consulta vai ler (dryRun, sem custo). */
  async estimate(sql: string): Promise<number> {
    assertReadOnly(sql);
    const r = await this.call<{ totalBytesProcessed?: string }>(`/projects/${this.project}/queries`, {
      method: "POST",
      body: JSON.stringify({ query: sql, useLegacySql: false, dryRun: true, location: this.location }),
    });
    return Number(r.totalBytesProcessed ?? 0);
  }

  /**
   * Executa um SELECT e entrega as linhas página por página (o resultado não fica inteiro na memória).
   * Ler as páginas não cobra de novo: o custo é o da consulta (teto em maxBytes).
   */
  async queryEach<T = Record<string, unknown>>(sql: string, opts: { maxBytes: number }, onRows: (rows: T[]) => void | Promise<void>): Promise<number> {
    assertReadOnly(sql);
    type Page = { jobReference?: { jobId: string }; jobComplete?: boolean; schema?: { fields: { name: string }[] }; rows?: { f: { v: unknown }[] }[]; pageToken?: string };
    let page = await this.call<Page>(`/projects/${this.project}/queries`, {
      method: "POST",
      body: JSON.stringify({ query: sql, useLegacySql: false, location: this.location, maximumBytesBilled: String(opts.maxBytes), timeoutMs: 60_000, maxResults: 5000 }),
    });
    const jobId = page.jobReference?.jobId;
    let total = 0;
    for (let i = 0; i < 100_000; i++) {
      if (page.jobComplete && page.schema) {
        const names = page.schema.fields.map((f) => f.name);
        const rows = (page.rows ?? []).map((r) => Object.fromEntries(r.f.map((c, j) => [names[j], c.v])) as T);
        total += rows.length;
        if (rows.length) await onRows(rows);
        if (!page.pageToken) break;
      }
      if (!jobId) break;
      const token = page.pageToken ? `&pageToken=${encodeURIComponent(page.pageToken)}` : "";
      page = await this.call<Page>(`/projects/${this.project}/queries/${jobId}?location=${this.location}&timeoutMs=60000&maxResults=5000${token}`);
    }
    return total;
  }

  /** Executa um SELECT e devolve as linhas como objetos (com paginação). */
  async query<T = Record<string, unknown>>(sql: string, opts: { maxBytes?: number; params?: Record<string, string | number> } = {}): Promise<T[]> {
    assertReadOnly(sql);
    const queryParameters = Object.entries(opts.params ?? {}).map(([name, value]) => ({
      name,
      parameterType: { type: typeof value === "number" ? "INT64" : "STRING" },
      parameterValue: { value: String(value) },
    }));
    type Page = { jobReference?: { jobId: string }; jobComplete?: boolean; schema?: { fields: { name: string }[] }; rows?: { f: { v: unknown }[] }[]; pageToken?: string };
    let page = await this.call<Page>(`/projects/${this.project}/queries`, {
      method: "POST",
      body: JSON.stringify({
        query: sql,
        useLegacySql: false,
        location: this.location,
        maximumBytesBilled: String(opts.maxBytes ?? DEFAULT_MAX_BYTES),
        timeoutMs: 60_000,
        parameterMode: "NAMED",
        queryParameters,
      }),
    });
    const jobId = page.jobReference?.jobId;
    const out: T[] = [];
    for (let i = 0; i < 500; i++) {
      if (page.jobComplete && page.schema) {
        const names = page.schema.fields.map((f) => f.name);
        for (const r of page.rows ?? []) out.push(Object.fromEntries(r.f.map((c, j) => [names[j], c.v])) as T);
        if (!page.pageToken) break;
      }
      if (!jobId) break;
      const token = page.pageToken ? `&pageToken=${encodeURIComponent(page.pageToken)}` : "";
      page = await this.call<Page>(`/projects/${this.project}/queries/${jobId}?location=${this.location}&timeoutMs=60000${token}`);
    }
    return out;
  }
}
