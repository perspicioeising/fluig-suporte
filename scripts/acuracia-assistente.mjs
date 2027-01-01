/**
 * Teste de acurácia do Assistente IA — preenche a coluna "Resposta do Assistente IA"
 * na planilha de homologação, fazendo uma pergunta por vez à API do Fluig Hubble.
 *
 * Uso:
 *   node --use-system-ca scripts/acuracia-assistente.mjs
 *
 * Retomada automática: perguntas que já têm resposta na coluna D são puladas.
 * Interrompa com Ctrl+C a qualquer momento; rode de novo para continuar.
 */

import https from "node:https";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

// ── Configuração ──────────────────────────────────────────────────────────────

const XLSX_PATH  = path.join(ROOT, "teste hubble", "Testes Funcionais - Assistente AI Suporte - Preenchido v4.xlsx");
const APP_URL    = "https://www.fluighubble.com.br";
const SB_URL     = "https://xswwgdsoubwhgzbdgxab.supabase.co";

/** Intervalo entre chamadas (ms). 5 s → ~12 req/min, bem abaixo do limite do LYNN. */
const DELAY_MS   = 5_000;
/** Timeout por chamada ao assistente (ms). */
const TIMEOUT_MS = 90_000;

// ── Dependências ──────────────────────────────────────────────────────────────

const { default: XLSX } = await import("xlsx");

const envRaw = fs.readFileSync(path.join(ROOT, ".env"), "utf8");
const env = Object.fromEntries(
  envRaw.split("\n")
    .filter(l => l.includes("=") && !l.startsWith("#"))
    .map(l => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; })
);
const ANON_KEY = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!ANON_KEY) throw new Error("NEXT_PUBLIC_SUPABASE_ANON_KEY não encontrado no .env");
// Credenciais do usuário que faz as perguntas: só no .env (nunca no código).
const EMAIL    = env.HUBBLE_EVAL_EMAIL;
const PASSWORD = env.HUBBLE_EVAL_PASSWORD;
if (!EMAIL || !PASSWORD) throw new Error("Defina HUBBLE_EVAL_EMAIL e HUBBLE_EVAL_PASSWORD no .env");

// ── Utilitários HTTP ──────────────────────────────────────────────────────────

function request(url, options = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = https.request({
      hostname: u.hostname,
      path: u.pathname + u.search,
      method: options.method ?? "GET",
      headers: options.headers ?? {},
    }, res => {
      const chunks = [];
      res.on("data", c => chunks.push(c));
      res.on("end", () => resolve({
        status: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks).toString("utf8"),
      }));
    });
    req.on("error", reject);
    req.setTimeout(options.timeoutMs ?? 30_000, () => req.destroy(new Error("timeout")));
    if (options.body) req.write(options.body);
    req.end();
  });
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

// ── Autenticação ──────────────────────────────────────────────────────────────

/**
 * Autentica e devolve o cookie de sessão no formato que o @supabase/ssr espera.
 * O SSR divide tokens grandes em chunks: sb-<ref>-auth-token.0, .1, etc.
 * Usamos o supabase-js para fazer o login e extraímos o token resultante,
 * depois montamos os cookies manualmente no mesmo formato que o SSR usa.
 */
async function getSessionCookies() {
  process.stdout.write(`Autenticando ${EMAIL}... `);

  const supabase = createClient(SB_URL, ANON_KEY);
  const { data, error } = await supabase.auth.signInWithPassword({ email: EMAIL, password: PASSWORD });
  if (error) throw new Error(`Auth falhou: ${error.message}`);
  console.log("OK");

  const session = data.session;
  const ref = new URL(SB_URL).hostname.split(".")[0]; // xswwgdsoubwhgzbdgxab
  const cookieName = `sb-${ref}-auth-token`;

  // O @supabase/ssr serializa a sessão como JSON e a divide em chunks de 3180 chars.
  const sessionJson = JSON.stringify({
    access_token:  session.access_token,
    refresh_token: session.refresh_token,
    expires_at:    session.expires_at,
    expires_in:    session.expires_in,
    token_type:    session.token_type,
    user:          session.user,
  });

  const CHUNK_SIZE = 3180;
  const chunks = [];
  for (let i = 0; i < sessionJson.length; i += CHUNK_SIZE) {
    chunks.push(sessionJson.slice(i, i + CHUNK_SIZE));
  }

  let cookieHeader;
  if (chunks.length === 1) {
    cookieHeader = `${cookieName}=${encodeURIComponent(chunks[0])}`;
  } else {
    // Múltiplos chunks: .0, .1, ...
    cookieHeader = chunks
      .map((c, i) => `${cookieName}.${i}=${encodeURIComponent(c)}`)
      .join("; ");
  }

  return cookieHeader;
}

// ── Chamada ao assistente ─────────────────────────────────────────────────────

async function askAssistant(question, cookie) {
  const body = JSON.stringify({ message: question, history: [] });

  const res = await request(`${APP_URL}/api/assistant/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Cookie": cookie,
      "Origin": APP_URL,
      "Sec-Fetch-Site": "same-origin",
      "User-Agent": "Mozilla/5.0",
      "Content-Length": Buffer.byteLength(body),
    },
    body,
    timeoutMs: TIMEOUT_MS,
  });

  if (res.status === 307 || res.status === 302) throw new Error("Sessão não aceita pelo app (redirecionou para login).");
  if (res.status === 401) throw new Error("Sessão expirada.");
  if (res.status === 429) throw new Error("Rate limit / budget LYNN atingido.");
  if (res.status !== 200) throw new Error(`HTTP ${res.status}: ${res.body.slice(0, 200)}`);

  let answer = "";
  let sources = [];
  for (const line of res.body.split("\n")) {
    if (!line.trim()) continue;
    try {
      const ev = JSON.parse(line);
      if (ev.type === "delta" && ev.text) answer += ev.text;
      if (ev.type === "done" && Array.isArray(ev.sources)) sources = ev.sources;
      if (ev.type === "error") throw new Error(`Assistente: ${ev.message}`);
    } catch (e) {
      if (e.message.startsWith("Assistente:")) throw e;
    }
  }

  // URLs das fontes citadas (cited=true), sem duplicatas, uma por linha.
  const urls = [...new Set(
    sources
      .filter(s => s.cited && s.url)
      .map(s => s.url)
  )].join("\n");

  return { answer: answer.trim() || "(sem resposta)", urls };
}

// ── Planilha ──────────────────────────────────────────────────────────────────

function loadSheet() {
  const wb = XLSX.readFile(XLSX_PATH);
  const ws = wb.Sheets[wb.SheetNames[0]];
  return { wb, ws };
}

function saveSheet(wb) {
  XLSX.writeFile(wb, XLSX_PATH);
}

function getQuestions(ws) {
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1 });
  const result = [];
  for (let i = 6; i < rows.length; i++) {
    const row = rows[i];
    const pergunta = row?.[2] ? String(row[2]).trim() : "";
    if (!pergunta) continue;
    const resposta = row?.[3] ? String(row[3]).trim() : "";
    // Considera respondida só se tiver resposta E não for um erro anterior.
    const jaRespondida = resposta.length > 0 && !resposta.startsWith("[ERRO:");
    result.push({ rowIndex: i, pergunta, jaRespondida });
  }
  return result;
}

function writeAnswer(ws, rowIndex, answer, urls) {
  const rD = XLSX.utils.encode_cell({ r: rowIndex, c: 3 }); // coluna D — resposta
  const rE = XLSX.utils.encode_cell({ r: rowIndex, c: 4 }); // coluna E — links
  ws[rD] = { t: "s", v: answer };
  ws[rE] = { t: "s", v: urls || "" };
  const range = XLSX.utils.decode_range(ws["!ref"]);
  if (rowIndex > range.e.r) range.e.r = rowIndex;
  if (4 > range.e.c) range.e.c = 4;
  ws["!ref"] = XLSX.utils.encode_range(range);
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  const cookie = await getSessionCookies();

  // Teste de sessão com 1 pergunta antes de disparar todas
  process.stdout.write("Testando sessão... ");
  const teste = await askAssistant("Como alterar o servidor de licenças no Fluig?", cookie);
  if (!teste.answer || teste.answer.startsWith("[ERRO")) throw new Error("Teste inicial falhou: " + teste.answer);
  console.log(`OK (${teste.answer.length} chars, ${teste.urls ? teste.urls.split("\n").filter(Boolean).length : 0} fontes)\n`);

  const { wb, ws } = loadSheet();
  const questions  = getQuestions(ws);
  const pendentes  = questions.filter(q => !q.jaRespondida);
  const jaFeitas   = questions.length - pendentes.length;

  console.log(`Planilha: ${questions.length} perguntas | ${jaFeitas} já respondidas | ${pendentes.length} pendentes`);
  if (pendentes.length === 0) { console.log("Nada a fazer."); return; }

  const tempoEstimado = Math.ceil((pendentes.length * (DELAY_MS + 15_000)) / 60_000);
  console.log(`Tempo estimado: ~${tempoEstimado} minutos\n`);

  let ok = 0, erros = 0;

  for (let i = 0; i < pendentes.length; i++) {
    const { rowIndex, pergunta } = pendentes[i];
    const num = jaFeitas + i + 1;
    process.stdout.write(`[${String(num).padStart(3)}/${questions.length}] ${pergunta.slice(0, 75)}${pergunta.length > 75 ? "…" : ""}\n       → `);

    try {
      const { answer, urls } = await askAssistant(pergunta, cookie);
      writeAnswer(ws, rowIndex, answer, urls);
      saveSheet(wb);
      const urlCount = urls ? urls.split("\n").filter(Boolean).length : 0;
      console.log(`OK (${answer.length} chars, ${urlCount} fonte${urlCount !== 1 ? "s" : ""})`);
      ok++;
    } catch (err) {
      const msg = err.message ?? String(err);
      console.log(`ERRO: ${msg}`);
      writeAnswer(ws, rowIndex, `[ERRO: ${msg}]`, "");
      saveSheet(wb);
      erros++;

      if (/budget|sessão|expirada|redirecionou/i.test(msg)) {
        console.error("\nInterrompendo. Rode de novo para continuar.");
        break;
      }
    }

    if (i < pendentes.length - 1) await sleep(DELAY_MS);
  }

  console.log(`\nConcluído: ${ok} respondidas, ${erros} erros.`);
  console.log(`Planilha: ${XLSX_PATH}`);
}

main().catch(err => { console.error("\nFalha fatal:", err.message); process.exit(1); });
