import type { Severity } from "@/modules/support/known-issues";
import type { MonitoringSnapshot } from "./analysis";
import { formatPct } from "./format";
import type { DiskProjection } from "./trend";

/** Aviso que pode virar notificação (dentro do app e no Google Chat). */
export type AlertCandidate = { key: string; severity: Severity; title: string; detail: string };

export const DISK_HIGH_PCT = 80;
export const DISK_CRITICAL_PCT = 90;
const PROJECTION_ALTA_DAYS = 7;
const PROJECTION_MEDIA_DAYS = 15;

/**
 * Regras que geram notificação. Mais restritas que os alertas da tela para não virar ruído:
 * disco a partir de 80%, projeção de disco cheio em até 15 dias, serviços de apoio importantes em
 * falha (Solr, licenças) e qualquer alerta de severidade alta (ex.: healthCheck fora do ar, heap a 90%).
 */
export function alertCandidates(snapshot: MonitoringSnapshot, projection: DiskProjection | null): AlertCandidate[] {
  const out: AlertCandidate[] = [];
  const seen = new Set<string>();
  const push = (a: AlertCandidate) => {
    if (seen.has(a.key)) return;
    seen.add(a.key);
    out.push(a);
  };

  const disk = snapshot.gauges.find((g) => g.id === "disk");
  if (disk && disk.pct >= DISK_CRITICAL_PCT) {
    push({ key: "disk-critical", severity: "alta", title: `Disco em ${formatPct(disk.pct)}`, detail: "Espaço em disco crítico. Libere espaço (logs antigos, temporários, volume) antes que o serviço pare." });
  } else if (disk && disk.pct >= DISK_HIGH_PCT) {
    push({ key: "disk-high", severity: "media", title: `Disco em ${formatPct(disk.pct)}`, detail: "Uso de disco acima de 80%. Planeje limpeza ou ampliação." });
  }

  if (projection?.kind === "enche" && projection.days <= PROJECTION_MEDIA_DAYS) {
    const days = projection.days < 1 ? "menos de 1 dia" : `${Math.round(projection.days)} dias`;
    push({
      key: "disk-projection",
      severity: projection.days <= PROJECTION_ALTA_DAYS ? "alta" : "media",
      title: `Disco pode encher em ${days}`,
      detail: "Estimativa pelo crescimento do uso de disco nas coletas guardadas.",
    });
  }

  for (const sv of snapshot.services) {
    if (sv.status === "falha" && sv.impact !== "baixa") {
      push({ key: `service-${sv.key}`, severity: sv.impact, title: `${sv.label} indisponível`, detail: sv.effect });
    }
  }

  for (const a of snapshot.alerts) {
    // Disco já tem regra própria (80%/90%): não duplica o alerta da tela.
    if (a.severity === "alta" && !a.id.startsWith("disk")) push({ key: a.id, severity: "alta", title: a.title, detail: a.detail });
  }

  return out;
}

/** Texto da mensagem do Google Chat (formato de texto simples do webhook). */
export function chatMessage(environmentName: string, alerts: AlertCandidate[], appUrl: string | null): string {
  const icon = { alta: "🔴", media: "🟠", baixa: "⚪" } as const;
  const lines = [`*Fluig Integration Studio · ${environmentName}*`, ...alerts.map((a) => `${icon[a.severity]} *${a.title}* — ${a.detail}`)];
  if (appUrl) lines.push(`Abrir: ${appUrl}`);
  return lines.join("\n");
}

/** Só aceita webhook do Google Chat (evita que a variável de ambiente vire um SSRF para qualquer host). */
export function googleChatWebhook(raw: string | undefined): URL | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.hostname !== "chat.googleapis.com" || !url.pathname.startsWith("/v1/spaces/")) return null;
    return url;
  } catch {
    return null;
  }
}
