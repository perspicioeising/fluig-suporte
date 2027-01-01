/**
 * Conversas do Assistente IA no widget do Fluig. No Fluig Hubble elas ficam no banco, por usuário do
 * Fluig Hubble; no Fluig não há esse usuário, então ficam neste navegador (localStorage), separadas por
 * portal e usuário do Fluig. Nada vai a servidor além da pergunta e do histórico recente.
 */
import type { ChatMessage, ConversationSummary, Source } from "@/modules/assistant/types";

type Stored = ConversationSummary & { messages: ChatMessage[] };

/** Limites para não encher o armazenamento do navegador. */
const MAX_CONVERSATIONS = 50;
const MAX_MESSAGES = 60;
/** Turnos enviados como histórico (o mesmo limite da rota do Fluig Hubble). */
const HISTORY_TURNS = 10;

let owner = "anon";
/** Define o dono (portal + usuário do Fluig) antes de usar. */
export function setAssistantOwner(id: string) {
  owner = id || "anon";
}

const key = () => `fis:widget-assistant:${owner}`;

function readAll(): Stored[] {
  try {
    const raw = localStorage.getItem(key());
    const list = raw ? (JSON.parse(raw) as Stored[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function writeAll(list: Stored[]) {
  const sorted = [...list].sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at)).slice(0, MAX_CONVERSATIONS);
  try {
    localStorage.setItem(key(), JSON.stringify(sorted));
  } catch {
    // Cota estourada: guarda só as conversas mais recentes.
    try {
      localStorage.setItem(key(), JSON.stringify(sorted.slice(0, 10)));
    } catch {
      /* sem armazenamento: a conversa vale só enquanto a tela estiver aberta */
    }
  }
}

export function listConversations(search = ""): ConversationSummary[] {
  const term = search.trim().toLowerCase();
  return readAll()
    .filter((c) => !term || (c.title ?? "").toLowerCase().includes(term))
    .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))
    .map(({ id, title, updated_at }) => ({ id, title, updated_at }));
}

export function conversationMessages(id: string | null): ChatMessage[] {
  if (!id) return [];
  return readAll().find((c) => c.id === id)?.messages ?? [];
}

export function deleteStoredConversation(id: string) {
  writeAll(readAll().filter((c) => c.id !== id));
}

/** Histórico recente (papéis alternados) para mandar com a pergunta. */
export function historyOf(id: string | null): { role: "user" | "assistant"; content: string }[] {
  return conversationMessages(id)
    .slice(-HISTORY_TURNS)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 8000) }));
}

export const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `c-${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** Grava a pergunta e a resposta; cria a conversa se for nova. Devolve os ids usados. */
export function recordExchange(conversationId: string | null, question: string, answer: string, sources: Source[]): { conversationId: string; messageId: string } {
  const list = readAll();
  const now = new Date().toISOString();
  let conv = conversationId ? list.find((c) => c.id === conversationId) : undefined;
  if (!conv) {
    conv = { id: conversationId ?? newId(), title: question.replace(/\s+/g, " ").slice(0, 80), updated_at: now, messages: [] };
    list.push(conv);
  }
  const messageId = newId();
  conv.messages = [
    ...conv.messages,
    { id: newId(), role: "user" as const, content: question, citations: [], created_at: now },
    { id: messageId, role: "assistant" as const, content: answer, citations: sources, created_at: now },
  ].slice(-MAX_MESSAGES);
  conv.updated_at = now;
  writeAll(list);
  return { conversationId: conv.id, messageId };
}
