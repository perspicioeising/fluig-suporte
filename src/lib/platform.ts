import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

/**
 * Papel de plataforma (analista TOTVS), migration 0017. Gravado só pelo servidor/SQL; o usuário não
 * consegue se promover. "analyst" lê todos os clientes; "admin" também cria clientes e gerencia
 * membros. Null para usuários de cliente (ou sem a migration).
 */
export type PlatformRole = "analyst" | "admin";

export const getPlatformRole = cache(async (): Promise<PlatformRole | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("platform_role");
  if (error || (data !== "analyst" && data !== "admin")) return null;
  return data;
});
