import "server-only";
import { headers } from "next/headers";

/**
 * Endereço público do app, para montar links enviados por e-mail. Prefere `APP_URL`; sem ela, usa
 * o host da requisição (a Vercel informa em x-forwarded-host/proto).
 */
export async function appOrigin(): Promise<string> {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
