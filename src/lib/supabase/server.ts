import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { getSupabaseEnv } from "./env";

/** Cliente Supabase para Server Components, Server Actions e Route Handlers. */
export async function createClient() {
  const cookieStore = await cookies();
  // O cliente lê a hora ao carregar a sessão (Date.now() dentro do supabase-js). Na pré-renderização
  // em tempo de execução do Cache Components os cookies já existem, mas ler a hora ainda não é
  // permitido: sem isto, toda rota que consulta o banco registrava "encountered the unstable value
  // Date.now() while prerendering" no log. io() só suspende nessa pré-renderização; em requisições,
  // Server Actions e Route Handlers resolve na hora (node_modules/next/dist/docs/.../functions/io.md).
  await io();
  const { url, anonKey } = getSupabaseEnv();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // Chamado a partir de um Server Component (somente leitura).
          // Seguro ignorar: o proxy renova a sessão.
        }
      },
    },
  });
}
