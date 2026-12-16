import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { analyzeEvents, createLogAggregator, signatureOf } from "@/modules/support/log-analysis";
import { createIssueAccumulator } from "@/modules/support/known-issues";
import { parseLog, type LogEvent, type LogLevel } from "@/modules/support/log-parser";
import { detach } from "@/modules/support/detach";
import { analyzeLogFile } from "@/modules/support/stream-reader";

/**
 * Referência: o cálculo antigo da timeline e das contagens por padrão, que guardava todos os
 * eventos e só escolhia a janela no fim. O agregador em fluxo precisa chegar exatamente ao mesmo.
 */
const STEPS = [1_000, 5_000, 15_000, 30_000, 60_000, 300_000, 900_000, 1_800_000, 3_600_000, 21_600_000, 86_400_000];
function referenceTimeline(events: LogEvent[]) {
  const epochs = events.map((e) => e.epochMs);
  const first = Math.min(...epochs);
  const last = Math.max(...epochs);
  const bucketMs = last > first ? (STEPS.find((s) => s >= (last - first) / 120) ?? STEPS[STEPS.length - 1]) : 60_000;
  const timeline = new Map<number, { startEpochMs: number; total: number; errors: number; warns: number }>();
  const perGroup: Record<string, Record<string, number>> = {};
  for (const e of events) {
    const start = Math.floor(e.epochMs / bucketMs) * bucketMs;
    const b = timeline.get(start) ?? { startEpochMs: start, total: 0, errors: 0, warns: 0 };
    timeline.set(start, b);
    b.total++;
    if (e.level === "ERROR" || e.level === "FATAL") b.errors++;
    else if (e.level === "WARN") b.warns++;
    if (e.level === "ERROR" || e.level === "FATAL" || e.level === "WARN") {
      const per = (perGroup[signatureOf(e)] ??= {});
      per[String(start)] = (per[String(start)] ?? 0) + 1;
    }
  }
  return { bucketMs, timeline: [...timeline.values()].sort((a, b) => a.startEpochMs - b.startEpochMs), perGroup };
}

/** Gerador determinístico (os testes não podem variar entre execuções). */
function rng(seed: number) {
  return () => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return seed / 2_147_483_648;
  };
}

const LEVELS: LogLevel[] = ["INFO", "INFO", "INFO", "WARN", "ERROR", "FATAL"];

function randomEvents(seed: number, count: number, spanMs: number): LogEvent[] {
  const r = rng(seed);
  const base = Date.UTC(2026, 11, 11);
  return Array.from({ length: count }, (_, i) => {
    const epochMs = base + Math.floor(r() * spanMs);
    return {
      timestamp: new Date(epochMs).toISOString(),
      epochMs,
      level: LEVELS[Math.floor(r() * LEVELS.length)],
      category: `c.${Math.floor(r() * 4)}`,
      thread: "t",
      message: `falha ${Math.floor(r() * 7)} no item ${i}`,
      detail: "",
      line: i + 1,
    };
  });
}

const sortKeys = (o: Record<string, Record<string, number>>) =>
  Object.fromEntries(Object.keys(o).sort().map((k) => [k, Object.fromEntries(Object.entries(o[k]).sort())]));

describe("agregador em fluxo", () => {
  // Períodos de 2 s a 400 dias: força a troca de janela várias vezes durante a leitura, inclusive
  // com eventos fora de ordem (o primeiro evento não é o mais antigo).
  for (const [seed, spanMs] of [
    [1, 2_000],
    [2, 90_000],
    [3, 3 * 3_600_000],
    [4, 26 * 3_600_000],
    [5, 400 * 86_400_000],
  ] as const) {
    test(`timeline e contagens por padrão iguais ao cálculo com todos os eventos (período de ${spanMs} ms)`, () => {
      const events = randomEvents(seed, 3_000, spanMs);
      const summary = analyzeEvents(events);
      const ref = referenceTimeline(events);
      assert.equal(summary.bucketMs, ref.bucketMs);
      assert.deepEqual(summary.timeline, ref.timeline);
      // Todos os padrões são acompanhados aqui (menos de 500).
      assert.deepEqual(sortKeys(summary.groupBuckets ?? {}), sortKeys(ref.perGroup));
      assert.equal(summary.totalEvents, events.length);
      assert.equal(summary.timeline.reduce((a, b) => a + b.total, 0), events.length);
    });
  }

  test("log num único instante usa janela de 1 minuto", () => {
    const events = randomEvents(9, 10, 0);
    const summary = analyzeEvents(events);
    assert.equal(summary.bucketMs, 60_000);
    assert.equal(summary.timeline.length, 1);
    assert.equal(summary.timeline[0].total, 10);
  });

  test("log vazio não quebra", () => {
    const summary = createLogAggregator().result();
    assert.equal(summary.totalEvents, 0);
    assert.deepEqual(summary.timeline, []);
    assert.deepEqual(summary.errorGroups, []);
  });

  test("causa de falha na subida considera o stack trace (detalhe) do erro", () => {
    const log = [
      "2026-07-09 08:00:00,000 INFO  [org.jboss.as] (MSC) WFLYSRV0050: stopped in 10ms",
      "2026-07-09 08:01:00,000 INFO  [org.jboss.as] (MSC) WFLYSRV0025: started in 900ms",
      "2026-07-09 08:02:00,000 ERROR [c] (t) Falha ao iniciar",
      "java.lang.RuntimeException: x",
      "Caused by: com.mysql.CommunicationsException: Communications link failure",
    ].join("\n");
    const summary = analyzeEvents(parseLog(log).events);
    assert.equal(summary.availability.restarts.length, 1);
    assert.equal(summary.availability.restarts[0].startupFailureCause, "db-connection");
  });
});

describe("operações lentas", () => {
  test("continua detectando e ignora mensagens longas sem 'executou por' sem custo", () => {
    const acc = createIssueAccumulator();
    const ev = (message: string, line: number): LogEvent => ({
      timestamp: "", epochMs: line, level: "WARN", category: "c", thread: "t", message, detail: "", line,
    });
    const long = "x".repeat(200_000);
    const t = performance.now();
    acc.feed(ev(long, 1));
    assert.ok(performance.now() - t < 200, "mensagem longa sem o termo não deve ser lenta");
    acc.feed(ev("dsClientes executou por   45 segundos", 2));
    acc.feed(ev("dsClientes EXECUTOU POR 2 minutos", 3));
    const [op] = acc.slowOperations();
    assert.equal(op.name, "dsClientes");
    assert.equal(op.count, 2);
    assert.equal(op.maxSeconds, 120);
  });
});

describe("linhas com caracteres de controle", () => {
  test("retorno de carro no meio da mensagem não esconde o evento (ex.: C:\\Users\\rodrigo)", () => {
    const log = [
      "2026-12-11 03:00:08,170 INFO  [c] (t) antes",
      "2026-12-11 03:00:08,171 WARN  [com.datasul.DocumentAbstractBO] (w-5) O arquivo C:Users\rodrigo.almeidaDesktop.png não existe",
      "2026-12-11 03:00:08,172 WARN  [c] (t) separador\u2028de linha Unicode",
    ].join("\n");
    const { events } = parseLog(log);
    assert.equal(events.length, 3);
    assert.equal(events[1].level, "WARN");
    // "\r" virou retorno de carro: a mensagem chega inteira, com o caractere, até o fim.
    assert.ok(events[1].message.includes("Users\rodrigo.almeidaDesktop.png não existe"));
    assert.equal(events[2].level, "WARN");
    assert.equal(events[0].detail, "");
  });
});

describe("detach", () => {
  test("devolve um texto igual", () => {
    const big = "a".repeat(1000) + "ção";
    assert.equal(detach(big.slice(10, 900)), big.slice(10, 900));
    assert.equal(detach("curto"), "curto");
    assert.equal(detach('aspas " e \\ barra\nlinha'), 'aspas " e \\ barra\nlinha');
  });
});

describe("leitura do arquivo (analyzeLogFile)", () => {
  test("chega ao mesmo resumo da análise com o texto inteiro, em vários blocos", async () => {
    const lines: string[] = [];
    for (let i = 0; i < 4_000; i++) {
      const s = String(i % 60).padStart(2, "0");
      const m = String(Math.floor(i / 60) % 60).padStart(2, "0");
      const level = i % 7 === 0 ? "ERROR" : i % 5 === 0 ? "WARN " : "INFO ";
      lines.push(`2026-07-09 08:${m}:${s},${String(i % 1000).padStart(3, "0")} ${level} [com.fluig.X${i % 3}] (t-${i % 4}) mensagem ${i % 9} ação`);
      if (level === "ERROR") lines.push("\tat com.fluig.Classe.metodo(Classe.java:10)");
    }
    const text = lines.join("\n");
    assert.ok(text.length > 200_000, "precisa passar de vários blocos de leitura");
    const file = Object.assign(new Blob([text]), { name: "server.log" }) as unknown as File;
    const result = await analyzeLogFile(file);
    const expected = analyzeEvents(parseLog(text).events);
    assert.deepEqual(result.summary, expected);
    assert.equal(result.summary.totalEvents, 4_000);
  });
});
