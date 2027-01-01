/**
 * Versão do widget do Fluig para src/modules/monitoring/actions.ts (mesmos nomes e contratos). A
 * coleta é feita pelo Fluig Hubble (acesso ao portal do ambiente do token, somente leitura), via dsHubble.
 */
import type { MonitoringOutcome } from "@/modules/monitoring/fetch";
import type { TrendResult } from "@/modules/monitoring/history";
import type { MonitoringSnapshot } from "@/modules/monitoring/analysis";
import type { MonitoringInterval } from "@/modules/monitoring/schedule";
import { callHubble } from "../runtime/fluig";

export type IntervalState =
  | { available: true; minutes: MonitoringInterval; canEdit: boolean }
  | { available: false; reason: string };

type Full = { snapshot: MonitoringSnapshot; environmentName: string; durationMs: number; trend?: TrendResult; intervalMinutes: MonitoringInterval | null };

/** Última coleta (o intervalo vem junto: não faz uma segunda coleta só para ele). */
let latest: Promise<{ ok: true; data: Full } | { ok: false; error: string }> | null = null;

export async function refreshMonitoring(_environmentId: string): Promise<MonitoringOutcome> {
  void _environmentId;
  latest = callHubble<Full>("monitoramento-completo");
  const res = await latest;
  if (!res.ok) return { ok: false, status: 502, error: res.error };
  const { snapshot, environmentName, durationMs, trend } = res.data;
  return { ok: true, snapshot, environmentName, durationMs, trend };
}

export async function getMonitoringInterval(_environmentId: string): Promise<IntervalState> {
  void _environmentId;
  // O efeito do componente do intervalo roda antes do efeito do painel que dispara a coleta (filho
  // antes do pai): espera um ciclo para aproveitar essa coleta em vez de fazer outra.
  if (!latest) await new Promise((r) => setTimeout(r, 0));
  const res = await (latest ?? refreshMonitoringOnce());
  if (!res.ok || res.data.intervalMinutes === null) return { available: false, reason: "Coleta automática feita pelo Fluig Hubble." };
  // O intervalo é alterado no cadastro do ambiente, no Fluig Hubble.
  return { available: true, minutes: res.data.intervalMinutes, canEdit: false };
}

function refreshMonitoringOnce() {
  latest = callHubble<Full>("monitoramento-completo");
  return latest;
}
