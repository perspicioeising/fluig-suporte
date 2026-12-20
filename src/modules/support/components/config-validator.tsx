"use client";

import { useState, type ReactNode } from "react";
import {
  CircleCheck,
  Cpu,
  Database,
  FileCode2,
  FilePlus2,
  GitCompareArrows,
  Layers,
  Info,
  ListTree,
  OctagonAlert,
  ScrollText,
  Settings2,
  ShieldCheck,
  Trash2,
  X,
  TriangleAlert,
  Upload,
  Variable,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { CollapsibleGroup, CollapsiblePanel, ExpandAllToggle } from "@/components/ui/collapsible-panel";
import { Tabs } from "@/components/ui/tabs";
import { KIND_INFO, maskConfigSecrets, parseConfig, type ParsedConfig } from "../config-parser";
import { CATEGORY_LABEL, validateConfig, validateConfigSet, type ConfigCategory, type ConfigIssue } from "../config-validation";
import { PLATFORM_DATASOURCES, describeJdbc, displayNames, formatBytes, formatMemory, logLevelTone } from "../config-format";
import type { Severity } from "../known-issues";
import { SolutionLink, useSolutions } from "./solution-link";
import { ConfigCompare } from "./config-compare";

const SEVERITY_ORDER: Severity[] = ["alta", "media", "baixa"];
const SEVERITY = {
  alta: { label: "Crítico", chip: "border-danger/40 bg-danger/10 text-danger", box: "border-l-danger bg-danger/5", icon: OctagonAlert, text: "text-danger" },
  media: { label: "Atenção", chip: "border-warning-line bg-warning-soft text-warning", box: "border-l-warning bg-warning-soft/60", icon: TriangleAlert, text: "text-warning" },
  baixa: { label: "Informativo", chip: "border-border bg-surface-2 text-muted", box: "border-l-border bg-surface-2/60", icon: Info, text: "text-muted" },
} as const;
const CATEGORY_ORDER: ConfigCategory[] = ["versao", "memoria", "banco", "desempenho", "https", "rede", "logs"];
const TONE_TEXT = { danger: "text-danger", warning: "text-warning", accent: "text-accent", muted: "text-muted" } as const;

const MAX_FILE_BYTES = 5 * 1024 * 1024;

type Analyzed = { fileName: string; parsed: ParsedConfig; issues: ConfigIssue[]; text?: string; label?: string };


/**
 * Validador de configurações do Fluig. Lê o arquivo no navegador (não envia a servidor),
 * mascara senhas e aplica as regras de validação.
 */
export type ConfigAnalyzed = Analyzed;

const worstSeverity = (issues: ConfigIssue[]): Severity | null => SEVERITY_ORDER.find((s) => issues.some((i) => i.severity === s)) ?? null;

export function ConfigValidator({
  onResults,
  initialFiles = [],
}: {
  onResults?: (list: Analyzed[]) => void;
  /** Configs restauradas (sessionStorage) para reexibir ao voltar à tela. */
  initialFiles?: Analyzed[];
} = {}) {
  // Análise restaurada: as regras são reaplicadas, para valerem as da versão atual.
  const [files, setFiles] = useState<Analyzed[]>(() => initialFiles.map((f) => ({ ...f, issues: validateConfig(f.parsed) })));
  const [selected, setSelected] = useState(0);
  const [mode, setMode] = useState<"validacao" | "comparar">("validacao");
  // Acordeões: cada cartão abre como o padrão dele; "Expandir/Recolher todos" força o grupo inteiro.
  const [expand, setExpand] = useState<{ open: boolean; nonce: number } | null>(null);
  const grouped = (node: ReactNode) =>
    expand ? (
      <CollapsibleGroup key={expand.nonce} open={expand.open}>
        {node}
      </CollapsibleGroup>
    ) : (
      node
    );
  const [error, setError] = useState<string | null>(null);

  async function handleFiles(list: FileList | null) {
    if (!list || list.length === 0) return;
    setError(null);
    const analyzed: Analyzed[] = [];
    for (const file of Array.from(list)) {
      if (file.size > MAX_FILE_BYTES) {
        setError(`"${file.name}" excede 5 MB.`);
        continue;
      }
      const text = maskConfigSecrets(await file.text()); // mascara ANTES de guardar/exibir
      const parsed = parseConfig(text, file.name);
      analyzed.push({ fileName: file.name, parsed, issues: validateConfig(parsed), text });
    }
    if (analyzed.length === 0) return;
    setSelected(files.length); // abre o primeiro arquivo recém-enviado
    setFiles((prev) => {
      const next = [...prev, ...analyzed];
      onResults?.(next);
      return next;
    });
  }

  function update(next: Analyzed[]) {
    setFiles(next);
    onResults?.(next);
  }
  function remove(index: number) {
    update(files.filter((_, i) => i !== index));
    setSelected((s) => (s >= index ? Math.max(0, s - 1) : s));
  }
  function rename(index: number, label: string) {
    update(files.map((f, i) => (i === index ? { ...f, label: label.slice(0, 40) } : f)));
  }

  function clear() {
    setFiles([]);
    setSelected(0);
    onResults?.([]);
  }

  const currentIndex = Math.min(selected, files.length - 1);
  const current = files[currentIndex];
  const names = displayNames(files);
  const setIssues = validateConfigSet(files);
  const all = [...files.flatMap((f) => f.issues), ...setIssues];
  const count = (s: Severity) => all.filter((i) => i.severity === s).length;

  return (
    <div className="space-y-4">
      {files.length === 0 ? (
        <DropZone onFiles={(l) => void handleFiles(l)} />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface px-4 py-3 shadow-sm">
          <p className="flex items-center gap-2 text-sm">
            <Settings2 className="size-4 text-accent" aria-hidden />
            <span className="font-medium">{files.length === 1 ? "1 arquivo analisado" : `${files.length} arquivos analisados`}</span>
            <span className="hidden text-xs text-muted @xl/main:inline">· processados só no navegador, com as senhas mascaradas</span>
          </p>
          <div className="flex items-center gap-2">
            <FilePicker label="Adicionar arquivos" icon={FilePlus2} onFiles={(l) => void handleFiles(l)} variant="secondary" />
            <button
              type="button"
              onClick={clear}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs text-muted transition-colors hover:bg-surface-2 hover:text-danger"
            >
              <Trash2 className="size-3.5" aria-hidden />
              Limpar
            </button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="rounded-md border border-danger/40 bg-danger/10 p-3 text-sm text-danger">{error}</p>
      )}

      {files.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60">
          <Tabs
            label="Modo"
            items={[
              { id: "validacao" as const, label: "Validação", icon: ShieldCheck },
              { id: "comparar" as const, label: "Comparar dois arquivos", icon: GitCompareArrows },
            ]}
            value={mode}
            onChange={setMode}
            className="min-w-0 flex-1"
          />
          {mode === "validacao" && (
            <ExpandAllToggle open={expand?.open ?? false} onChange={(open) => setExpand((e) => ({ open, nonce: (e?.nonce ?? 0) + 1 }))} />
          )}
        </div>
      )}

      {files.length > 0 && mode === "comparar" && <ConfigCompare files={files.map((f, i) => ({ ...f, displayName: names[i] }))} />}

      {files.length > 0 && mode === "validacao" && (
        <>
          <div className="grid gap-3 @xl/main:grid-cols-2 @4xl/main:grid-cols-4">
            <Kpi label="Arquivos" value={files.length} icon={FileCode2} tone="accent" hint={kindsSummary(files)} />
            <Kpi label="Críticos" value={count("alta")} icon={OctagonAlert} tone="danger" hint="Impedem o funcionamento ou contrariam a documentação" />
            <Kpi label="Atenção" value={count("media")} icon={TriangleAlert} tone="warning" hint="Podem causar lentidão ou falha sob carga" />
            <Kpi label="Informativos" value={count("baixa")} icon={Info} tone="muted" hint="Boas práticas para avaliar" />
          </div>

          {setIssues.length > 0 && grouped(<FindingsCard issues={setIssues} title="Entre os arquivos enviados" icon={Layers} />)}

          {files.length > 1 && (
            <div role="tablist" aria-label="Arquivos analisados" className="flex flex-wrap gap-2">
              {files.map((f, i) => {
                const worst = worstSeverity(f.issues);
                const active = f === current;
                return (
                  <div
                    key={`${f.fileName}-${i}`}
                    className={cn(
                      "inline-flex items-center rounded-lg border text-xs transition-colors",
                      active ? "border-accent/60 bg-accent/10 font-medium text-foreground" : "border-border bg-surface text-muted hover:text-foreground",
                    )}
                  >
                    <button type="button" role="tab" aria-selected={active} onClick={() => setSelected(i)} className="inline-flex items-center gap-2 py-1.5 pr-1.5 pl-3">
                      <span className={cn(!f.label && "font-mono")}>{names[i]}</span>
                      {(f.label || KIND_INFO[f.parsed.kind].label !== f.fileName) && (
                        <span className="font-mono text-[10px] text-muted">{f.label ? f.fileName : KIND_INFO[f.parsed.kind].label}</span>
                      )}
                      {f.issues.length > 0 && (
                        <span className={cn("rounded-full border px-1.5 text-[10px] tabular-nums", worst ? SEVERITY[worst].chip : "")}>{f.issues.length}</span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(i)}
                      aria-label={`Remover ${names[i]}`}
                      title="Remover este arquivo"
                      className="mr-1 rounded p-0.5 text-muted transition-colors hover:bg-surface-2 hover:text-danger"
                    >
                      <X className="size-3.5" aria-hidden />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {current &&
            grouped(
            <FileView
              key={`${current.fileName}-${currentIndex}`}
              analyzed={current}
              onRename={(label) => rename(currentIndex, label)}
              onRemove={files.length === 1 ? undefined : () => remove(currentIndex)}
            />,
            )}
        </>
      )}
    </div>
  );
}

function kindsSummary(files: Analyzed[]): string {
  const kinds = [...new Set(files.map((f) => KIND_INFO[f.parsed.kind].label))];
  return kinds.join(" · ");
}

function DropZone({ onFiles }: { onFiles: (l: FileList | null) => void }) {
  const [over, setOver] = useState(false);
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        onFiles(e.dataTransfer.files);
      }}
      className={cn(
        "rounded-xl border-2 border-dashed bg-surface p-8 text-center transition-colors",
        over ? "border-accent bg-accent/5" : "border-border",
      )}
    >
      <span className="mx-auto grid size-11 place-items-center rounded-xl bg-accent/12 text-accent">
        <Settings2 className="size-5" aria-hidden />
      </span>
      <p className="mt-3 text-sm font-medium">Arraste os arquivos de configuração do Fluig ou selecione</p>
      <div className="mx-auto mt-3 grid max-w-xl gap-2 text-left text-xs @xl/main:grid-cols-2">
        <div className="rounded-lg bg-surface-2/60 px-3 py-2">
          <p className="font-medium">A partir da 2.0</p>
          <p className="mt-0.5 font-mono text-muted">standalone.xml · standalone.conf</p>
        </div>
        <div className="rounded-lg bg-surface-2/60 px-3 py-2">
          <p className="font-medium">Até a 1.8.2</p>
          <p className="mt-0.5 font-mono text-muted">domain.xml · host.xml</p>
        </div>
      </div>
      <div className="mt-4">
        <FilePicker label="Selecionar arquivos" icon={Upload} onFiles={onFiles} />
      </div>
      <p className="mt-3 text-xs text-muted">
        Processados no seu navegador: <strong>não são enviados</strong> a nenhum servidor. Senhas são mascaradas. Pode
        enviar vários de uma vez.
      </p>
    </div>
  );
}

function FilePicker({
  label,
  icon: Icon,
  onFiles,
  variant = "primary",
}: {
  label: string;
  icon: LucideIcon;
  onFiles: (l: FileList | null) => void;
  variant?: "primary" | "secondary";
}) {
  return (
    <label
      className={cn(
        "inline-flex cursor-pointer items-center gap-1.5 rounded-lg font-medium transition active:scale-[0.98]",
        variant === "primary"
          ? "h-9 bg-primary px-4 text-sm text-primary-foreground hover:opacity-90"
          : "h-8 border border-border bg-surface px-3 text-xs hover:bg-surface-2",
      )}
    >
      <Icon className={variant === "primary" ? "size-4" : "size-3.5"} aria-hidden />
      {label}
      <input
        type="file"
        multiple
        accept=".xml,.conf,.bat,text/xml,application/xml,text/plain"
        className="hidden"
        onChange={(e) => {
          onFiles(e.target.files);
          e.target.value = ""; // permite reenviar o mesmo arquivo
        }}
      />
    </label>
  );
}

function Kpi({ label, value, icon: Icon, tone, hint }: { label: string; value: number; icon: LucideIcon; tone: keyof typeof TONE_TEXT; hint: string }) {
  const zero = value === 0;
  return (
    <div className="flex flex-col gap-1 rounded-xl bg-surface p-4 shadow-sm">
      <span className="flex items-center gap-2 text-xs font-medium text-muted">
        <Icon className={cn("size-4", zero ? "text-muted" : TONE_TEXT[tone])} aria-hidden />
        {label}
      </span>
      <span className={cn("text-3xl font-semibold tabular-nums", zero ? "text-foreground" : TONE_TEXT[tone])}>{value}</span>
      <span className="truncate text-xs text-muted" title={hint}>{hint}</span>
    </div>
  );
}

/** Cartão recolhível (acordeão) do padrão do app; achados abrem por padrão, detalhes ficam fechados. */
function Card({ title, icon, aside, defaultOpen = false, children }: { title: string; icon: LucideIcon; aside?: ReactNode; defaultOpen?: boolean; children: ReactNode }) {
  return (
    <CollapsiblePanel title={title} icon={icon} aside={aside} defaultOpen={defaultOpen}>
      {children}
    </CollapsiblePanel>
  );
}

function Tile({ label, value, sub, title, tone }: { label: string; value: string; sub?: string | null; title?: string; tone?: keyof typeof TONE_TEXT }) {
  return (
    <div className="min-w-0 rounded-lg bg-surface-2/60 px-3 py-2.5" title={title}>
      <p className="text-[11px] tracking-wide text-muted uppercase">{label}</p>
      <p className={cn("mt-0.5 truncate text-sm font-medium tabular-nums", tone && TONE_TEXT[tone])}>{value}</p>
      {sub && <p className="truncate text-[11px] text-muted">{sub}</p>}
    </div>
  );
}

function FileView({ analyzed, onRename, onRemove }: { analyzed: Analyzed; onRename: (label: string) => void; onRemove?: () => void }) {
  const { fileName, parsed, issues } = analyzed;
  const info = KIND_INFO[parsed.kind];
  const facts = parsed.facts;
  // Achado com procedimento fixo usa o link direto; os demais buscam a página na base.
  const solutions = useSolutions({
    queries: issues.filter((i) => i.kbQuery && !i.reference).map((i) => ({ id: i.id, query: i.kbQuery as string })),
  });
  const tiles = summaryTiles(parsed);

  return (
    <div className="space-y-4">
      {/* Cabeçalho do arquivo */}
      <section className="rounded-xl bg-surface p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="grid size-9 place-items-center rounded-lg bg-accent/12 text-accent">
            <FileCode2 className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-mono text-sm font-semibold">{fileName}</p>
            <p className="text-xs text-muted">
              {parsed.kind === "conf" && parsed.facts?.confFormat
                ? parsed.facts.confFormat === "bat"
                  ? "standalone.conf.bat (Windows)"
                  : "standalone.conf (Linux)"
                : info.label}
              {info.versionHint ? ` · Fluig ${info.versionHint}` : ""}
              {parsed.rootNamespace ? ` · ${parsed.rootNamespace}` : ""}
              {facts?.serverName ? ` · servidor ${facts.serverName}` : ""}
            </p>
          </div>
          <label className="flex items-center gap-2 text-xs text-muted">
            Identificação
            <input
              defaultValue={analyzed.label ?? ""}
              onBlur={(e) => onRename(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
              maxLength={40}
              placeholder="Ex.: Produção · nó core"
              className="h-8 w-48 rounded-lg border border-border bg-surface px-2 text-xs text-foreground focus:ring-2 focus:ring-accent focus:outline-none"
            />
          </label>
          {onRemove && (
            <button
              type="button"
              onClick={onRemove}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs text-muted transition-colors hover:bg-surface-2 hover:text-danger"
            >
              <Trash2 className="size-3.5" aria-hidden />
              Remover
            </button>
          )}
        </div>
        {parsed.warnings.length > 0 && (
          <ul className="mt-3 space-y-1">
            {parsed.warnings.map((w, i) => (
              <li key={i} className="flex items-center gap-1.5 text-xs text-warning">
                <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
                {w}
              </li>
            ))}
          </ul>
        )}
        {tiles.length > 0 && (
          <div className="mt-4 grid gap-2 @xl/main:grid-cols-2 @4xl/main:grid-cols-4">
            {tiles.map((t) => (
              <Tile key={t.label} {...t} />
            ))}
          </div>
        )}
        {facts && facts.envExpressions > 0 && (
          <p className="mt-3 flex items-start gap-1.5 text-xs text-muted">
            <Variable className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            {facts.envExpressions} valores estão no formato <code className="font-mono">{"${VARIAVEL:padrão}"}</code>. A tela
            mostra o padrão; se a variável de ambiente existir no servidor, ela vale no lugar dele.
          </p>
        )}
      </section>

      <FindingsCard issues={issues} solutions={solutions} />

      {parsed.datasources.length > 0 && <DatasourcesCard parsed={parsed} />}

      {(parsed.loggers.length > 0 || (facts?.logHandlers.length ?? 0) > 0) && <LogsCard parsed={parsed} />}

      {facts && (facts.jvmOptions.length > 0 || facts.systemProperties.length > 0) && <PropertiesCard parsed={parsed} />}
    </div>
  );
}

type TileData = { label: string; value: string; sub?: string | null; title?: string; tone?: keyof typeof TONE_TEXT };

/** Blocos de resumo: só o que o arquivo informa (o que não tem, não vira "—"). */
function summaryTiles(parsed: ParsedConfig): TileData[] {
  const f = parsed.facts;
  const out: TileData[] = [];
  const heapMax = f?.heapMax ?? parsed.jvm?.xmx ?? null;
  const heapInitial = f?.heapInitial ?? parsed.jvm?.xms ?? null;
  const metaspace = f?.maxMetaspace ?? parsed.jvm?.maxMetaspace ?? null;
  if (heapMax || heapInitial) {
    out.push({
      label: "Memória da JVM",
      value: `${formatMemory(heapMax) ?? "?"} máx.`,
      sub: heapInitial ? `inicial ${formatMemory(heapInitial)}` : null,
      title:
        parsed.kind === "host"
          ? "<heap max-size> do servidor no host.xml"
          : f?.confVariables?.FLUIG_SERVER_MEMORY_MAX
            ? "-Xmx / -Xms do JAVA_OPTS, vindos de FLUIG_SERVER_MEMORY_MAX / FLUIG_SERVER_MEMORY_MIN"
            : "-Xmx / -Xms do JAVA_OPTS",
    });
  }
  if (metaspace) out.push({ label: "Metaspace máximo", value: formatMemory(metaspace) ?? metaspace, title: "-XX:MaxMetaspaceSize" });
  if (!f) return out;
  const cv = f.confVariables ?? {};
  if (cv.JAVA_HOME) out.push({ label: "JAVA_HOME", value: cv.JAVA_HOME, title: cv.JAVA_HOME });

  const http = f.httpListeners[0];
  if (http) {
    out.push({
      label: "Upload máximo",
      value: formatBytes(http.maxPostSize) ?? "padrão do servidor",
      sub: f.httpsListeners[0] ? `HTTPS: ${formatBytes(f.httpsListeners[0].maxPostSize) ?? "sem max-post-size"}` : "max-post-size do http-listener",
    });
  }
  if (parsed.kind === "standalone" || parsed.kind === "domain") {
    const https = f.httpsListeners[0];
    out.push(
      https
        ? { label: "HTTPS na plataforma", value: https.enabledProtocols?.replace(/,/g, ", ") ?? "Ativo", sub: https.enabledProtocols ? "enabled-protocols" : "protocolos padrão da JVM", tone: "accent" }
        : {
            label: "HTTPS na plataforma",
            value: "Não configurado",
            sub: http?.proxyAddressForwarding ? "proxy-address-forwarding ativo (proxy/balanceador)" : null,
          },
    );
  }
  if (f.transactionTimeout != null) {
    out.push({ label: "Tempo de transação", value: `${f.transactionTimeout} s`, sub: f.transactionTimeout === 300 ? "padrão" : "padrão é 300 s" });
  }
  const pool = (name: string) => f.ejbPools.find((p) => p.name === name)?.maxPoolSize;
  if (f.ejbPools.length > 0) {
    out.push({
      label: "Filas assíncronas (EJB)",
      value: `slsb ${pool("slsb-strict-max-pool") ?? "?"} · mdb ${pool("mdb-strict-max-pool") ?? "?"}`,
      sub: `multi ${pool("mdb-strict-multi-pool") ?? "?"} · permissão ${pool("permission-ejb-pool") ?? "?"}`,
      title: "max-pool-size dos strict-max-pool",
    });
  }
  const file = f.logHandlers.find((h) => h.name === "FILE");
  if (file) {
    out.push({
      label: "server.log",
      value: file.rotation === "size" ? `Por tamanho · ${formatMemory(file.rotateSize) ?? "?"}` : file.suffix?.includes("HH") ? "Um arquivo por hora" : "Um arquivo por dia",
      sub: [file.level ? `nível ${file.level}` : null, file.maxBackupIndex != null ? `${file.maxBackupIndex} arquivos guardados` : null].filter(Boolean).join(" · ") || null,
    });
  }
  if (parsed.rootLoggerLevel) {
    out.push({ label: "Nível do log raiz", value: parsed.rootLoggerLevel, tone: logLevelTone(parsed.rootLoggerLevel) === "muted" ? undefined : logLevelTone(parsed.rootLoggerLevel) });
  }
  if (f.wsdlHost) {
    out.push({
      label: "wsdl-host",
      value: f.wsdlHost,
      sub: f.wsdlHost === "jbossws.undefined.host" ? "usa o endereço da requisição" : "endereço fixo nos WSDLs",
    });
  }
  return out;
}

function FindingsCard({
  issues,
  solutions,
  title = "Conformidade com a documentação",
  icon = ShieldCheck,
}: {
  issues: ConfigIssue[];
  solutions?: ReturnType<typeof useSolutions>;
  title?: string;
  icon?: LucideIcon;
}) {
  const groups = CATEGORY_ORDER.map((c) => ({
    category: c,
    items: issues
      .filter((i) => (i.category ?? "versao") === c)
      .sort((a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity)),
  })).filter((g) => g.items.length > 0);

  return (
    <Card title={title} icon={icon} aside={issues.length > 0 ? <SeverityCounts issues={issues} /> : null} defaultOpen>
      {issues.length === 0 ? (
        <p className="flex items-center gap-2 rounded-lg bg-success/10 px-3 py-2.5 text-sm text-success">
          <CircleCheck className="size-4 shrink-0" aria-hidden />
          Nenhum ponto fora do recomendado pelas regras atuais.
        </p>
      ) : (
        <div className="space-y-4">
          {groups.map((g) => (
            <div key={g.category}>
              <p className="mb-1.5 text-[11px] font-medium tracking-wide text-muted uppercase">
                {CATEGORY_LABEL[g.category]} · {g.items.length}
              </p>
              <ul className="space-y-2">
                {g.items.map((i) => (
                  <IssueItem key={i.id} issue={i} solution={solutions?.get(i.id)} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function SeverityCounts({ issues }: { issues: ConfigIssue[] }) {
  return (
    <div className="flex items-center gap-1.5">
      {SEVERITY_ORDER.map((s) => {
        const n = issues.filter((i) => i.severity === s).length;
        if (n === 0) return null;
        return (
          <span key={s} className={cn("rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums", SEVERITY[s].chip)}>
            {n} {SEVERITY[s].label.toLowerCase()}
            {n > 1 && s !== "media" ? "s" : ""}
          </span>
        );
      })}
    </div>
  );
}

function IssueItem({ issue: i, solution }: { issue: ConfigIssue; solution: ReturnType<ReturnType<typeof useSolutions>["get"]> }) {
  const sev = SEVERITY[i.severity];
  const Icon = sev.icon;
  return (
    <li className={cn("rounded-lg border-l-4 p-3", sev.box)}>
      <div className="flex flex-wrap items-start gap-2">
        <Icon className={cn("mt-0.5 size-4 shrink-0", sev.text)} aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{i.title}</p>
          <p className="mt-1 text-sm text-muted">{i.detail}</p>
          {(i.current || i.expected) && (
            <div className="mt-2 flex flex-wrap gap-2 text-xs">
              {i.current && (
                <span className="rounded-md bg-surface px-2 py-1">
                  <span className="text-muted">Atual </span>
                  <code className="font-mono font-medium">{i.current}</code>
                </span>
              )}
              {i.expected && (
                <span className="rounded-md bg-success/10 px-2 py-1 text-success">
                  <span className="opacity-80">Recomendado </span>
                  <code className="font-mono font-medium">{i.expected}</code>
                </span>
              )}
            </div>
          )}
          {i.reference && (
            <a
              href={i.reference}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:underline"
            >
              {i.referenceTitle ?? "Procedimento oficial"}
            </a>
          )}
          {i.alsoSee && i.alsoSee.length > 0 && (
            <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted">
              Veja também:
              {i.alsoSee.map((a) => (
                <a key={a.url} href={a.url} target="_blank" rel="noopener noreferrer" className="font-medium text-accent hover:underline">
                  {a.title}
                </a>
              ))}
            </p>
          )}
          {!i.reference && solution && <SolutionLink solution={solution} />}
        </div>
        <span className={cn("shrink-0 rounded border px-1.5 py-0.5 text-[11px] font-medium", sev.chip)}>{sev.label}</span>
      </div>
    </li>
  );
}

function DatasourcesCard({ parsed }: { parsed: ParsedConfig }) {
  const list = [...parsed.datasources].sort(
    (a, b) => Number(PLATFORM_DATASOURCES.has(b.poolName)) - Number(PLATFORM_DATASOURCES.has(a.poolName)),
  );
  return (
    <Card title={`Datasources (${list.length})`} icon={Database}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] text-left text-xs">
          <thead className="text-[11px] tracking-wide text-muted uppercase">
            <tr>
              <th className="py-1.5 pr-3 font-medium">Datasource</th>
              <th className="py-1.5 pr-3 font-medium">Banco</th>
              <th className="py-1.5 pr-3 font-medium">Pool mín. / máx.</th>
              <th className="py-1.5 pr-3 font-medium">Usuário</th>
              <th className="py-1.5 font-medium">Observações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {list.map((ds) => {
              const db = describeJdbc(ds.connectionUrl);
              const platform = PLATFORM_DATASOURCES.has(ds.poolName);
              const noSsl = /useSSL=false/i.test(ds.connectionUrl);
              return (
                <tr key={ds.poolName + ds.jndi} className="align-top">
                  <td className="py-2 pr-3">
                    <p className="font-mono font-medium">{ds.poolName || "(sem nome)"}</p>
                    <p className="text-[11px] text-muted">{platform ? "Plataforma" : "Customização / integração"}</p>
                  </td>
                  <td className="max-w-[20rem] py-2 pr-3" title={ds.connectionUrl}>
                    <p className="font-medium">{db.engine ?? ds.driver ?? "?"}</p>
                    <p className="truncate font-mono text-[11px] text-muted">
                      {db.host ?? ds.connectionUrl}
                      {db.database ? ` / ${db.database}` : ""}
                    </p>
                  </td>
                  <td className="py-2 pr-3 font-medium tabular-nums">
                    {ds.minPoolSize ?? "?"} / {ds.maxPoolSize ?? "?"}
                  </td>
                  <td className="py-2 pr-3 font-mono">{ds.userName ?? "—"}</td>
                  <td className="py-2">
                    <div className="flex flex-wrap gap-1">
                      {!ds.enabled && <Badge tone="danger">desativado</Badge>}
                      {ds.jta && <Badge>JTA</Badge>}
                      {noSsl && <Badge>sem SSL</Badge>}
                      {(ds.envVars?.length ?? 0) > 0 && (
                        <Badge title={`Pode ser sobrescrito por: ${ds.envVars!.join(", ")}`}>variável de ambiente</Badge>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function Badge({ children, tone, title }: { children: ReactNode; tone?: "danger"; title?: string }) {
  return (
    <span
      title={title}
      className={cn(
        "rounded border px-1.5 py-0.5 text-[10px] font-medium",
        tone === "danger" ? "border-danger/40 bg-danger/10 text-danger" : "border-border bg-surface-2 text-muted",
      )}
    >
      {children}
    </span>
  );
}

function LogsCard({ parsed }: { parsed: ParsedConfig }) {
  const handlers = parsed.facts?.logHandlers ?? [];
  return (
    <Card title="Logs" icon={ScrollText} aside={parsed.rootLoggerLevel ? <span className="text-xs text-muted">raiz: {parsed.rootLoggerLevel}</span> : null}>
      {handlers.length > 0 && (
        <div className="mb-3 grid gap-2 @xl/main:grid-cols-2 @4xl/main:grid-cols-3">
          {handlers.map((h) => (
            <div key={h.name} className={cn("rounded-lg bg-surface-2/60 px-3 py-2", !h.enabled && "opacity-60")}>
              <p className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-mono font-medium">{h.file ?? h.name}</span>
                {h.level && <span className={cn("text-[11px] font-medium", TONE_TEXT[logLevelTone(h.level)])}>{h.level}</span>}
              </p>
              <p className="mt-0.5 text-[11px] text-muted">
                {!h.enabled
                  ? "desativado"
                  : h.rotation === "size"
                    ? `por tamanho · ${formatMemory(h.rotateSize) ?? "?"} × ${h.maxBackupIndex ?? "?"} arquivos`
                    : h.suffix?.includes("HH")
                      ? "um arquivo por hora"
                      : "um arquivo por dia"}
              </p>
            </div>
          ))}
        </div>
      )}
      {parsed.loggers.length > 0 && (
        <div>
          <p className="text-[11px] font-medium tracking-wide text-muted uppercase">Loggers configurados · {parsed.loggers.length}</p>
          <ul className="mt-1.5 grid gap-x-6 gap-y-1 text-xs @3xl/main:grid-cols-2">
            {parsed.loggers.map((l) => (
              <li key={l.category} className="flex items-center justify-between gap-3 border-b border-border/60 py-1">
                <span className="min-w-0 truncate font-mono" title={l.category}>{l.category}</span>
                <span className={cn("shrink-0 font-medium", TONE_TEXT[logLevelTone(l.level)])}>{l.level}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

function PropertiesCard({ parsed }: { parsed: ParsedConfig }) {
  const f = parsed.facts!;
  return (
    <Card
      title="JVM e propriedades do sistema"
      icon={parsed.kind === "host" || parsed.kind === "conf" ? Cpu : ListTree}
      aside={<span className="text-xs text-muted tabular-nums">{f.jvmOptions.length} opções · {f.systemProperties.length} propriedades</span>}
    >
      {f.jvmOptions.length > 0 && (
        <div>
        <p className="mb-1.5 text-[11px] font-medium tracking-wide text-muted uppercase">Opções da JVM · {f.jvmOptions.length}</p>
        <div className="flex flex-wrap gap-1.5">
          {f.jvmOptions.map((o) => (
            <code key={o} className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[11px]">{o}</code>
          ))}
        </div>
        </div>
      )}
      {f.systemProperties.length > 0 && (
        <div>
          <p className="text-[11px] font-medium tracking-wide text-muted uppercase">Propriedades do sistema · {f.systemProperties.length}</p>
          <dl className="mt-1.5 grid gap-x-6 gap-y-1 text-xs @3xl/main:grid-cols-2">
            {f.systemProperties.map((p) => (
              <div key={p.name} className="flex min-w-0 items-baseline justify-between gap-3 border-b border-border/60 py-1">
                <dt className="min-w-0 truncate font-mono" title={p.name}>{p.name}</dt>
                <dd className="max-w-[55%] truncate font-mono text-muted" title={p.value}>{p.value || "—"}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </Card>
  );
}
