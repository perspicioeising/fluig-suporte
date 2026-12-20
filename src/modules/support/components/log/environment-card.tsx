"use client";

import { useState } from "react";
import { Check, Copy, Cpu, Globe, HardDrive, Server, type LucideIcon } from "lucide-react";
import type { EnvInfo } from "../../log-analysis";

const GROUPS: { title: string; icon: LucideIcon; keys: string[] }[] = [
  { title: "Plataforma", icon: Globe, keys: ["FLUIG_URL"] },
  { title: "Java", icon: Cpu, keys: ["java.version", "java.vendor"] },
  { title: "Sistema operacional", icon: HardDrive, keys: ["os.name", "os.version", "user.timezone"] },
  { title: "Servidor", icon: Server, keys: ["jboss.server.name", "jboss.node.name", "org.jboss.boot.log.file"] },
];

/**
 * Ambiente detectado no BootStrap do log: versão do Fluig em destaque e os demais dados em
 * blocos por assunto, com botão para copiar tudo (útil no ticket).
 */
export function EnvironmentCard({ environment }: { environment: EnvInfo[] }) {
  const [copied, setCopied] = useState(false);
  const get = (key: string) => environment.find((e) => e.key === key);
  const version = get("fluig.version");
  const codename = get("fluig.version.name");
  const grouped = new Set(["fluig.version", "fluig.version.name", ...GROUPS.flatMap((g) => g.keys)]);
  const others = environment.filter((e) => !grouped.has(e.key));

  async function copy() {
    try {
      await navigator.clipboard.writeText(environment.map((e) => `${e.label}: ${e.value}`).join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // sem permissão de área de transferência: nada a fazer
    }
  }

  return (
    <section className="rounded-xl bg-surface p-5 shadow-[var(--elevation-panel)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] tracking-wide text-muted uppercase">Ambiente detectado no BootStrap</p>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <p className="text-2xl font-semibold tracking-tight">{version ? `Fluig ${version.value}` : "Versão não informada"}</p>
            {codename && <span className="rounded-full bg-accent/12 px-2.5 py-0.5 text-xs font-medium text-accent">{codename.value}</span>}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void copy()}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-medium transition-colors hover:bg-surface-2"
        >
          {copied ? <Check className="size-3.5 text-success" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
          {copied ? "Copiado" : "Copiar ambiente"}
        </button>
      </div>

      <div className="mt-4 grid gap-3 @3xl/main:grid-cols-2">
        {GROUPS.map((g) => {
          const rows = g.keys.map(get).filter((e): e is EnvInfo => !!e);
          if (rows.length === 0) return null;
          const Icon = g.icon;
          return (
            <div key={g.title} className="rounded-lg bg-surface-2/60 p-3">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-medium">
                <Icon className="size-3.5 text-accent" aria-hidden />
                {g.title}
              </p>
              <dl className="space-y-1.5">
                {rows.map((e) => (
                  <div key={e.key} className="min-w-0">
                    <dt className="text-[11px] text-muted">{e.label}</dt>
                    <dd className="truncate font-mono text-xs" title={e.value}>{e.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          );
        })}
        {others.length > 0 && (
          <div className="rounded-lg bg-surface-2/60 p-3">
            <dl className="space-y-1.5">
              {others.map((e) => (
                <div key={e.key} className="min-w-0">
                  <dt className="text-[11px] text-muted">{e.label}</dt>
                  <dd className="truncate font-mono text-xs" title={e.value}>{e.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </div>
    </section>
  );
}
