/**
 * Destino interno vindo da URL (`?next=`). Só caminho do próprio app: recusa endereço externo,
 * "//host" e barra invertida (evita redirecionamento aberto). Valor inválido vira `fallback`.
 */
export function safeNextPath(raw: string | null | undefined, fallback: string | null = null): string | null {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return fallback;
  return raw;
}
