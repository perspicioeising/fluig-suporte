/**
 * Guarda a última consulta do DevTools (solicitação e dataset) no sessionStorage, por ambiente,
 * para ela continuar na tela ao trocar de aba ou de tela e voltar. Mesmo critério da análise de
 * logs: dura enquanto a aba do navegador está aberta e não vai para servidor. Dados de cliente
 * (campos de formulário, linhas de dataset) não ficam depois de fechar a aba.
 */
type Part = "solicitacao" | "dataset" | "raio-x";

const PREFIX = "fis:devtools:";
const key = (part: Part, environmentId: string) => `${PREFIX}${part}:${environmentId}`;

export function loadDevtools<T>(part: Part, environmentId: string): T | null {
  try {
    const raw = sessionStorage.getItem(key(part, environmentId));
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/**
 * Apaga as consultas do DevTools guardadas neste navegador, de todos os ambientes (usado pelo
 * "Limpar análise"). Devolve quantas foram apagadas.
 */
export function clearDevtools(): number {
  try {
    const keys: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k?.startsWith(PREFIX)) keys.push(k);
    }
    for (const k of keys) sessionStorage.removeItem(k);
    return keys.length;
  } catch {
    return 0;
  }
}

export function saveDevtools(part: Part, environmentId: string, value: unknown): void {
  try {
    sessionStorage.setItem(key(part, environmentId), JSON.stringify(value));
  } catch {
    // Cota do navegador estourada (resultado muito grande): guarda sem o resultado, só a consulta.
    try {
      if (value && typeof value === "object" && "outcome" in value) {
        sessionStorage.setItem(key(part, environmentId), JSON.stringify({ ...(value as object), outcome: null }));
      }
    } catch {
      /* sem storage: segue sem guardar */
    }
  }
}
