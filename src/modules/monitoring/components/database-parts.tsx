import { ArrowDown, ArrowUp, Database, Layers, TriangleAlert, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { MonitoringSnapshot, PoolInfo } from "../analysis";
import { formatBytes, formatInt } from "../format";
import { pctTone } from "../overview";

const BAR = { ok: "bg-accent", warning: "bg-warning", danger: "bg-danger" } as const;

function Card({ title, icon: Icon, aside, children }: { title: string; icon: LucideIcon; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-xl bg-surface p-5 shadow-[var(--elevation-panel)]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <span className="grid size-7 place-items-center rounded-lg bg-accent/12 text-accent">
            <Icon className="size-4" aria-hidden />
          </span>
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Tile({ label, value, title, children }: { label: string; value?: string | null; title?: string; children?: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-lg bg-surface-2/60 px-3 py-2.5" title={title}>
      <p className="text-[11px] tracking-wide text-muted uppercase">{label}</p>
      {children ?? <p className="mt-0.5 truncate text-sm font-medium tabular-nums">{value ?? "—"}</p>}
    </div>
  );
}

/** "mysql-connector-j-8.0.33 (Revision: 7d6b...)" → "mysql-connector-j-8.0.33": a revisão fica só no título. */
const shortVersion = (v: string | null) => (v ? v.replace(/\s*\(Revision:[^)]*\)\s*$/i, "").trim() : null);

/**
 * Banco de dados: produto e versão em destaque e os demais dados em blocos. Dado que o Fluig não
 * informou não vira "—": o bloco some (ou explica, no caso do tamanho com erro).
 */
export function DatabaseCard({ snapshot }: { snapshot: MonitoringSnapshot }) {
  const db = snapshot.database;
  const driverVersion = shortVersion(db.driverVersion);
  const driver = db.driver ? `${db.driver}${driverVersion ? ` ${driverVersion}` : ""}` : null;
  const driverFull = db.driver ? `${db.driver}${db.driverVersion ? ` ${db.driverVersion}` : ""}` : undefined;
  const traffic = db.traffic && (db.traffic.sent !== null || db.traffic.received !== null) ? db.traffic : null;
  return (
    <Card title="Banco de dados" icon={Database}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="text-2xl font-semibold tracking-tight">{db.name ?? "Banco não informado"}</p>
        {db.version && <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-medium tabular-nums">{db.version}</span>}
      </div>
      <div className="mt-3 grid gap-2 @xl/main:grid-cols-2 @4xl/main:grid-cols-3">
        {driver && <Tile label="Driver JDBC" value={driver} title={driverFull} />}
        {traffic && (
          <Tile label="Tráfego de rede com o banco" title="Bytes enviados ao banco e recebidos dele, como informado pelo Fluig">
            <p className="mt-0.5 flex items-center gap-3 text-sm font-medium tabular-nums">
              <span className="inline-flex items-center gap-1">
                <ArrowUp className="size-3.5 text-muted" aria-hidden />
                {traffic.sent !== null ? formatBytes(traffic.sent) : "—"}
                <span className="text-xs font-normal text-muted">enviados</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <ArrowDown className="size-3.5 text-muted" aria-hidden />
                {traffic.received !== null ? formatBytes(traffic.received) : "—"}
                <span className="text-xs font-normal text-muted">recebidos</span>
              </span>
            </p>
          </Tile>
        )}
        {db.sizeError && (
          <Tile label="Tamanho do banco" title={db.sizeError.replace(/\s+/g, " ")}>
            <p className="mt-0.5 text-sm font-medium text-muted">indisponível</p>
            <p className="truncate text-[11px] text-muted">o Fluig não conseguiu medir (passe o mouse)</p>
          </Tile>
        )}
        {db.cacheConfig && <Tile label="Configuração de cache" value={db.cacheConfig} title={db.cacheConfig} />}
      </div>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: number | null }) {
  return (
    <span className="inline-flex items-baseline gap-1 text-xs text-muted">
      {label} <span className="font-semibold text-foreground tabular-nums">{value === null ? "—" : formatInt(value)}</span>
    </span>
  );
}

/** Uma linha por pool: configuração (mín/máx) e, com a estatística ligada, uso atual e pico contra o máximo. */
function PoolRow({ pool, statsOff }: { pool: PoolInfo; statsOff: boolean }) {
  const max = pool.maxPoolSize;
  const activePct = !statsOff && max && pool.active !== null ? (pool.active / max) * 100 : null;
  const peakPct = !statsOff && max && pool.maxUsed !== null ? (pool.maxUsed / max) * 100 : null;
  const tone = pctTone(peakPct ?? activePct);
  return (
    <li className="rounded-lg bg-surface-2/60 px-3.5 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="font-mono text-sm font-semibold">{pool.name}</p>
        <p className="text-xs text-muted tabular-nums">
          mín {pool.minPoolSize ?? "—"} · máx {max ?? "—"}
        </p>
      </div>
      {statsOff ? (
        <p className="mt-1.5 text-xs text-muted">Uso não informado: a estatística deste pool está desligada.</p>
      ) : (
        <>
          {activePct !== null && (
            <div className="relative mt-2.5 h-2 rounded-full bg-surface" role="meter" aria-label={`Uso do pool ${pool.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(activePct)}>
              <div className={cn("h-full rounded-full", BAR[pctTone(activePct)])} style={{ width: `${Math.max(2, Math.min(100, activePct))}%` }} />
              {peakPct !== null && peakPct > activePct + 1 && (
                <span className={cn("absolute -top-1 h-4 w-0.5 rounded", BAR[tone])} style={{ left: `${Math.min(100, peakPct)}%` }} title={`Pico: ${pool.maxUsed} de ${max}`} aria-hidden />
              )}
              <span className="absolute -top-0.5 h-3 w-px bg-warning/70" style={{ left: "80%" }} aria-hidden />
              <span className="absolute -top-0.5 h-3 w-px bg-danger/70" style={{ left: "90%" }} aria-hidden />
            </div>
          )}
          <p className="mt-2 flex flex-wrap gap-x-4 gap-y-0.5">
            <Stat label="Ativas" value={pool.active} />
            <Stat label="Pico" value={pool.maxUsed} />
            <Stat label="Disponíveis" value={pool.available} />
            <Stat label="Criadas" value={pool.created} />
            {tone !== "ok" && <span className={cn("text-xs font-medium", tone === "danger" ? "text-danger" : "text-warning")}>pico perto do máximo</span>}
          </p>
        </>
      )}
    </li>
  );
}

/**
 * Pools de conexão. Com a estatística desligada (todas as contagens zeradas), mostra só a
 * configuração e um aviso, em vez de uma tabela de zeros que pareceria pool ocioso.
 */
export function PoolsCard({ pools, statsOff }: { pools: PoolInfo[]; statsOff: boolean }) {
  if (pools.length === 0) return null;
  return (
    <Card title="Pools de conexão" icon={Layers} aside={<span className="text-xs text-muted">{pools.length} datasource(s)</span>}>
      {statsOff && (
        <p className="mb-3 flex gap-2 rounded-lg border border-warning-line bg-warning-soft p-3 text-xs">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden />
          <span>
            <span className="font-medium">Estatística dos pools desligada.</span> O Fluig devolveu todas as contagens zeradas, o que
            indica a estatística desligada no datasource, e não pool ocioso. Sem ela não dá para ver esgotamento de conexões por aqui.
          </span>
        </p>
      )}
      <ul className="grid gap-2 @3xl/main:grid-cols-2">
        {pools.map((p) => (
          <PoolRow key={p.name} pool={p} statsOff={statsOff} />
        ))}
      </ul>
    </Card>
  );
}
