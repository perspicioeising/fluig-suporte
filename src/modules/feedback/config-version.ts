import "server-only";
import { createHash } from "node:crypto";
import { SYSTEM_PROMPT } from "@/modules/assistant/prompt";
import { readKbId } from "@/modules/assistant/lynn-kb-core";
import { LOG_CHAT_SYSTEM_PROMPT } from "@/modules/support/chat/prompt";
import type { Surface } from "./schemas";

const short = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 8);
const ASSISTANT_PROMPT = short(SYSTEM_PROMPT);
const LOG_PROMPT = short(LOG_CHAT_SYSTEM_PROMPT);

export type ConfigVersion = { build: string | null; prompt: string | null; kb: string | null };

/**
 * Versão da configuração que gerou a resposta: commit publicado (Vercel), assinatura do prompt da
 * tela e a base do LYNN. Guardada com a avaliação para comparar antes e depois de cada mudança.
 */
export function configVersion(surface: Surface): ConfigVersion {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA?.trim();
  return {
    build: sha ? sha.slice(0, 7) : null,
    prompt: surface === "log" ? LOG_PROMPT : surface === "artigo" ? null : ASSISTANT_PROMPT,
    kb: readKbId(),
  };
}
