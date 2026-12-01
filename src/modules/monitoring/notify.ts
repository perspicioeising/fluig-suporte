import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { safeRequest } from "@/lib/security/ssrf";
import type { MonitoringSnapshot } from "./analysis";
import { alertCandidates, chatMessage, googleChatWebhook, type AlertCandidate } from "./alert-rules";
import type { DiskProjection, TrendPoint } from "./trend";

/** O mesmo aviso (ambiente + regra) não se repete dentro desta janela. */
const DEDUP_MS = 24 * 3_600_000;


export async function sendGoogleChat(text: string): Promise<boolean> {
  const url = googleChatWebhook(process.env.GOOGLE_CHAT_WEBHOOK_URL);
  if (!url) return false;
  try {
    const res = await safeRequest({
      url,
      method: "POST",
      headers: { "Content-Type": "application/json; charset=UTF-8" },
      body: JSON.stringify({ text }),
      timeoutMs: 10_000,
      maxBytes: 64 * 1024,
    });
    return res.status >= 200 && res.status < 300;
  } catch {
    return false;
  }
}

export type NotifyResult = { created: number; chat: boolean };

/**
 * Avalia as regras, grava as notificações novas (service role; o usuário só lê) e avisa no Google
 * Chat. Silencioso se a migration 0009 não foi aplicada.
 */
export async function notifyAlerts(
  env: { id: string; workspace_id: string; name: string },
  snapshot: MonitoringSnapshot,
  projection: DiskProjection | null,
  /** Coleta guardada anterior a esta (para saber se o pico da JVM ocorreu no intervalo). */
  previous?: TrendPoint | null,
): Promise<NotifyResult> {
  const candidates = alertCandidates(snapshot, projection, previous);
  if (candidates.length === 0) return { created: 0, chat: false };

  const admin = createAdminClient();
  const since = new Date(Date.now() - DEDUP_MS).toISOString();
  const { data: recent, error } = await admin
    .from("notifications")
    .select("alert_key")
    .eq("environment_id", env.id)
    .gte("created_at", since);
  if (error) return { created: 0, chat: false };

  const already = new Set((recent ?? []).map((r) => r.alert_key as string));
  const fresh: AlertCandidate[] = candidates.filter((c) => !already.has(c.key));
  if (fresh.length === 0) return { created: 0, chat: false };

  const { error: insertError } = await admin.from("notifications").insert(
    fresh.map((a) => ({
      workspace_id: env.workspace_id,
      environment_id: env.id,
      alert_key: a.key,
      severity: a.severity,
      title: a.title,
      detail: a.detail,
    })),
  );
  if (insertError) return { created: 0, chat: false };

  const appUrl = process.env.APP_URL ? `${process.env.APP_URL.replace(/\/+$/, "")}/monitoramento?env=${env.id}` : null;
  const chat = await sendGoogleChat(chatMessage(env.name, fresh, appUrl));
  return { created: fresh.length, chat };
}
