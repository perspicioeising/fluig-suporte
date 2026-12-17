"use server";

import * as z from "zod";
import { refresh } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { NameSchema } from "@/modules/auth/schemas";

export type ProfileFormState = { ok?: boolean; message?: string; errors?: { name?: string[] } } | undefined;

/**
 * Atualiza o nome de quem está logado: na tabela `profiles` (RLS: só o próprio registro) e nos
 * metadados do login, que o cabeçalho e o menu da conta leem sem consulta extra.
 */
export async function updateProfileName(_state: ProfileFormState, formData: FormData): Promise<ProfileFormState> {
  const parsed = z.object({ name: NameSchema }).safeParse({ name: formData.get("name") ?? "" });
  if (!parsed.success) return { errors: z.flattenError(parsed.error).fieldErrors };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { message: "Sua sessão expirou. Entre de novo para alterar o perfil." };

  const name = parsed.data.name.replace(/\s+/g, " ");
  const { error: profileError } = await supabase.from("profiles").update({ full_name: name }).eq("id", user.id);
  const { error: authError } = await supabase.auth.updateUser({ data: { full_name: name } });
  if (profileError || authError) {
    // Só códigos (sem dados do usuário) para diagnosticar nos logs do servidor.
    console.error("[perfil] nome não salvo", { profile: profileError?.code, auth: authError?.code });
    return { message: "Não foi possível salvar o nome agora. Tente de novo em alguns instantes." };
  }

  // Cabeçalho e menu mostram o nome novo sem recarregar a página.
  refresh();
  return { ok: true, message: "Nome atualizado." };
}
