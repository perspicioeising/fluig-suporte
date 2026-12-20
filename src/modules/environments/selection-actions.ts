"use server";

import * as z from "zod";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { WORKSPACE_COOKIE } from "@/modules/workspaces/active";
import { ENV_COOKIE, RECENT_COOKIE, parseRecent, pushRecent } from "./selection-shared";

const YEAR = 365 * 24 * 3600;

/** Seleciona o ambiente do cabeçalho (vale para todas as telas). Só aceita ambiente visível ao usuário (RLS). */
export async function selectEnvironment(environmentId: string): Promise<{ ok: boolean }> {
  const id = z.uuid().safeParse(environmentId);
  if (!id.success) return { ok: false };
  const supabase = await createClient();
  const { data } = await supabase.from("fluig_environments").select("id, workspace_id").eq("id", id.data).maybeSingle();
  if (!data) return { ok: false };
  const jar = await cookies();
  const opts = { path: "/", maxAge: YEAR, sameSite: "lax" as const, httpOnly: true, secure: process.env.NODE_ENV === "production" };
  jar.set(ENV_COOKIE, id.data, opts);
  jar.set(RECENT_COOKIE, pushRecent(parseRecent(jar.get(RECENT_COOKIE)?.value), id.data).join(","), opts);
  // O workspace do ambiente passa a ser o ativo (coleções, conversas e avisos seguem o ambiente).
  jar.set(WORKSPACE_COOKIE, data.workspace_id as string, opts);
  return { ok: true };
}
