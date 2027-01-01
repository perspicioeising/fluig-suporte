/**
 * Avaliação automática dos casos de teste do Fluig Hubble.
 *
 * Lê as avaliações marcadas como "virou caso de teste" (/interno/avaliacoes), faz cada pergunta ao
 * assistente publicado e confere:
 *   1. Fonte: a resposta citou a URL esperada? (URLs escritas na anotação do revisor)
 *   2. Juiz (opcional): a IA compara a resposta obtida com a esperada (certo, parcial, errado).
 * Grava o resultado em scripts/eval/resultados/ e compara com a rodada anterior (regressões).
 *
 * Uso:   npm run avaliar [-- --sem-juiz] [-- --limite=N] [-- --url=https://...]
 * .env:  NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY,
 *        HUBBLE_EVAL_EMAIL, HUBBLE_EVAL_PASSWORD (usuário que faz as perguntas),
 *        HUBBLE_EVAL_URL (padrão: https://www.fluighubble.com.br) e, para o juiz, as LYNN_*.
 */
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { buildLynnContent, fetchTransport, readLynnConfig, runLynnAgent } from "../../src/modules/assistant/lynn-core";
import { caseStatus, compareRuns, extractUrls, judgePrompt, parseJudge, sourceHit, summarizeRun, type CaseResult, type Verdict } from "./eval-core";

const args = process.argv.slice(2);
const flag = (name: string) => args.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
const value = (name: string) => flag(name)?.split("=").slice(1).join("=") || undefined;

const APP_URL = (value("url") ?? process.env.HUBBLE_EVAL_URL ?? "https://www.fluighubble.com.br").replace(/\/+$/, "");
const LIMIT = Number(value("limite") ?? 0) || 0;
const USE_JUDGE = !flag("sem-juiz");
const DELAY_MS = 5_000;
const OUT_DIR = path.resolve("scripts/eval/resultados");

function need(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) throw new Error(`Defina ${name} no .env.`);
  return v;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Cookie de sessão no formato do @supabase/ssr (o mesmo do script de acurácia). */
async function sessionCookie(): Promise<string> {
  const url = need("NEXT_PUBLIC_SUPABASE_URL");
  const supabase = createClient(url, need("NEXT_PUBLIC_SUPABASE_ANON_KEY"));
  const { data, error } = await supabase.auth.signInWithPassword({ email: need("HUBBLE_EVAL_EMAIL"), password: need("HUBBLE_EVAL_PASSWORD") });
  if (error || !data.session) throw new Error(`Login falhou: ${error?.message ?? "sem sessão"}`);
  const s = data.session;
  const name = `sb-${new URL(url).hostname.split(".")[0]}-auth-token`;
  const json = JSON.stringify({ access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at, expires_in: s.expires_in, token_type: s.token_type, user: s.user });
  const chunks: string[] = [];
  for (let i = 0; i < json.length; i += 3180) chunks.push(json.slice(i, i + 3180));
  return chunks.length === 1 ? `${name}=${encodeURIComponent(chunks[0])}` : chunks.map((c, i) => `${name}.${i}=${encodeURIComponent(c)}`).join("; ");
}

async function ask(question: string, cookie: string): Promise<{ answer: string; cited: string[] }> {
  const res = await fetch(`${APP_URL}/api/assistant/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie, Origin: APP_URL, "Sec-Fetch-Site": "same-origin", "User-Agent": "Mozilla/5.0 (hubble-avaliacao)" },
    body: JSON.stringify({ message: question }),
    redirect: "manual",
    signal: AbortSignal.timeout(120_000),
  });
  if (res.status >= 300 && res.status < 400) throw new Error("A sessão não foi aceita (redirecionou para o login).");
  if (res.status !== 200) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 160)}`);
  let answer = "";
  let sources: { url?: string; cited?: boolean }[] = [];
  for (const line of (await res.text()).split("\n")) {
    if (!line.trim()) continue;
    const ev = JSON.parse(line) as { type: string; text?: string; sources?: typeof sources; message?: string };
    if (ev.type === "delta" && ev.text) answer += ev.text;
    if (ev.type === "done" && Array.isArray(ev.sources)) sources = ev.sources;
    if (ev.type === "error") throw new Error(`Assistente: ${ev.message}`);
  }
  return { answer: answer.trim(), cited: [...new Set(sources.filter((s) => s.cited && s.url).map((s) => s.url!))] };
}

async function judge(question: string, expected: string, answer: string): Promise<{ nota: Verdict; motivo: string } | null> {
  const cfg = readLynnConfig();
  if (!cfg.ok) return null;
  const content = buildLynnContent({ system: "Você é um avaliador rigoroso e objetivo.", turns: [{ role: "user", content: judgePrompt(question, expected, answer) }] });
  const out = await runLynnAgent(cfg.config, fetchTransport, { content, timeoutMs: 90_000 });
  return parseJudge(out.text);
}

function previousRun(): CaseResult[] {
  if (!fs.existsSync(OUT_DIR)) return [];
  const files = fs.readdirSync(OUT_DIR).filter((f) => f.endsWith(".json")).sort();
  if (files.length === 0) return [];
  return (JSON.parse(fs.readFileSync(path.join(OUT_DIR, files[files.length - 1]), "utf8")) as { results: CaseResult[] }).results ?? [];
}

async function main() {
  const admin = createClient(need("NEXT_PUBLIC_SUPABASE_URL"), need("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  let query = admin.from("ai_feedback").select("id, question, review_note").eq("status", "virou_teste").order("created_at", { ascending: true });
  if (LIMIT) query = query.limit(LIMIT);
  const { data: cases, error } = await query;
  if (error) throw new Error(`Não foi possível ler os casos: ${error.message}`);
  const valid = (cases ?? []).filter((c) => c.question);
  if (valid.length === 0) return console.log('Nenhum caso marcado como "virou caso de teste" na revisão.');

  console.log(`Casos: ${valid.length} · app: ${APP_URL} · juiz: ${USE_JUDGE && readLynnConfig().ok ? "sim" : "não"}\n`);
  const cookie = await sessionCookie();
  const results: CaseResult[] = [];

  for (let i = 0; i < valid.length; i++) {
    const c = valid[i] as { id: string; question: string; review_note: string | null };
    const label = `[${String(i + 1).padStart(3)}/${valid.length}] ${c.question.replace(/\s+/g, " ").slice(0, 70)}`;
    try {
      const { answer, cited } = await ask(c.question, cookie);
      const expectedUrls = extractUrls(c.review_note);
      const hit = sourceHit(expectedUrls, cited);
      const expectedText = (c.review_note ?? "").trim();
      const verdict = USE_JUDGE && expectedText ? await judge(c.question, expectedText, answer).catch(() => null) : null;
      const status = caseStatus(hit, verdict?.nota ?? null);
      results.push({ id: c.id, question: c.question, status, sourceHit: hit, verdict: verdict?.nota ?? null, reason: verdict?.motivo ?? "", citedUrls: cited });
      const icon = status === "passou" ? "✔" : status === "parcial" ? "~" : "✖";
      console.log(`${icon} ${label}${hit === false ? "  (não citou a fonte esperada)" : ""}${verdict ? `  [juiz: ${verdict.nota}]` : ""}`);
    } catch (e) {
      results.push({ id: c.id, question: c.question, status: "falhou", sourceHit: null, verdict: null, reason: (e as Error).message, citedUrls: [] });
      console.log(`✖ ${label}  (erro: ${(e as Error).message})`);
    }
    if (i + 1 < valid.length) await sleep(DELAY_MS);
  }

  const prev = previousRun();
  const sum = summarizeRun(results);
  const { regressions, fixed } = compareRuns(prev, results);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  const file = path.join(OUT_DIR, `${stamp}.json`);
  fs.writeFileSync(file, JSON.stringify({ at: new Date().toISOString(), url: APP_URL, summary: sum, results }, null, 2));

  console.log(`\nResultado: ${sum.passou}/${sum.total} passaram (${sum.pct}%) · ${sum.parcial} parcial(is) · ${sum.falhou} falha(s)`);
  if (prev.length) {
    console.log(`Comparado à rodada anterior: ${regressions.length} regressão(ões), ${fixed.length} corrigido(s).`);
    for (const r of regressions) console.log(`  ✖ voltou a falhar: ${r.question.slice(0, 90)}${r.reason ? ` — ${r.reason}` : ""}`);
    for (const r of fixed) console.log(`  ✔ passou a acertar: ${r.question.slice(0, 90)}`);
  }
  console.log(`Detalhes em ${path.relative(process.cwd(), file)}`);
  if (regressions.length > 0) process.exitCode = 1;
}

main().catch((e) => {
  console.error(`Falha: ${(e as Error).message}`);
  process.exitCode = 1;
});
