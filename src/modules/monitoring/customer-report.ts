import type { MonitoringSnapshot } from "./analysis";
import { formatBytes, formatPct, formatUptime } from "./format";
import type { DiskProjection } from "./trend";

/**
 * Relatório em linguagem simples para clientes sem equipe técnica. Traduz os números do
 * Monitoramento em "o que isso significa" e "o que fazer", sem jargão. Função pura, sem IA:
 * só afirma o que os dados mostram.
 */
export function buildCustomerReport(s: MonitoringSnapshot, environmentName: string, projection: DiskProjection | null = null): string {
  const L: string[] = [];
  const when = new Date(s.collectedAt).toLocaleString("pt-BR", { dateStyle: "long", timeStyle: "short" });
  const headline = {
    ok: "O ambiente está funcionando bem.",
    atencao: "O ambiente está funcionando, mas há pontos que merecem atenção.",
    critico: "O ambiente precisa de ação rápida para evitar lentidão ou parada.",
  }[s.status];

  L.push(`# Como está o seu Fluig — ${environmentName}`);
  L.push(`Verificação feita em ${when}.`);
  L.push("");
  L.push(`**${headline}**`);

  const todo: string[] = [];

  L.push("\n## O que verificamos");

  if (s.health) {
    L.push(
      s.health.ok
        ? `- **Disponibilidade:** o sistema respondeu normalmente (em ${s.health.durationMs} milissegundos).`
        : "- **Disponibilidade:** o sistema **não respondeu** à verificação de funcionamento. Usuários podem não conseguir acessar.",
    );
    if (!s.health.ok) todo.push("Confirmar com a equipe de infraestrutura se o servidor está ligado e acessível.");
  }

  if (s.runtime.uptimeMs !== null) {
    L.push(`- **Tempo no ar:** o serviço está rodando sem reiniciar há ${formatUptime(s.runtime.uptimeMs)}.`);
  }

  if (s.connectedUsers !== null) {
    L.push(`- **Pessoas conectadas agora:** ${s.connectedUsers.toLocaleString("pt-BR")}.`);
  }

  const heap = s.gauges.find((g) => g.id === "old-gen") ?? s.gauges.find((g) => g.id === "heap");
  if (heap) {
    const level = heap.pct >= 90 ? "muito alta" : heap.pct >= 80 ? "alta" : "normal";
    L.push(
      `- **Memória de trabalho do sistema:** ${formatPct(heap.pct)} em uso (${level}). É a memória que o Fluig usa para atender os usuários; quando fica cheia, as telas ficam lentas.`,
    );
    if (heap.pct >= 80) todo.push("Avaliar com o suporte o aumento de memória do servidor ou a revisão de rotinas pesadas (relatórios e integrações).");
  }

  const disk = s.gauges.find((g) => g.id === "disk");
  if (disk) {
    const free = disk.max - disk.used;
    const level = disk.pct >= 90 ? "quase cheio" : disk.pct >= 80 ? "ficando cheio" : "com folga";
    L.push(`- **Espaço em disco:** ${formatPct(disk.pct)} ocupado, ${formatBytes(free)} livres (${level}). Sem espaço, o sistema para de salvar documentos e registros.`);
    if (disk.pct >= 80) todo.push("Liberar espaço em disco (arquivos de log antigos e temporários) ou ampliar o disco.");
  }

  if (projection?.kind === "enche") {
    const days = projection.days < 1 ? "menos de um dia" : `cerca de ${Math.round(projection.days)} dias`;
    L.push(`- **Previsão:** no ritmo atual de crescimento (${formatBytes(projection.growthPerDay)} por dia), o disco pode encher em ${days}.`);
    if (projection.days <= 30) todo.push("Planejar a limpeza ou ampliação do disco antes da data prevista.");
  }

  if (s.os.logSize !== null && s.os.logSize > 5 * 1024 ** 3) {
    L.push(`- **Registros do sistema (logs):** ocupam ${formatBytes(s.os.logSize)}. É comum guardar só os mais recentes.`);
    todo.push("Configurar a limpeza automática dos logs antigos.");
  }

  const failing = s.services.filter((x) => x.status === "falha");
  if (s.services.length > 0) {
    if (failing.length === 0) {
      L.push("- **Serviços de apoio** (busca, e-mail, licenças e outros): todos os configurados estão funcionando.");
    } else {
      L.push(`- **Serviços de apoio com problema:** ${failing.map((f) => f.label).join(", ")}.`);
      for (const f of failing) L.push(`  - ${f.label}: ${f.effect}`);
      todo.push("Pedir ao suporte a verificação dos serviços de apoio com problema.");
    }
  }

  for (const l of s.licenses) {
    if (l.total !== null && l.activeUsers !== null && l.total > 0) {
      L.push(`- **Licenças:** ${l.activeUsers.toLocaleString("pt-BR")} usuários ativos para ${l.total.toLocaleString("pt-BR")} licenças.`);
      if (l.remaining !== null && l.remaining < 0) todo.push("Regularizar as licenças: há mais usuários ativos do que licenças contratadas.");
    }
  }

  L.push("\n## O que recomendamos");
  if (todo.length === 0) L.push("Nenhuma ação necessária agora. Seguimos acompanhando.");
  else todo.forEach((t, i) => L.push(`${i + 1}. ${t}`));

  L.push("\n_Relatório gerado automaticamente a partir dos indicadores do Fluig. Em caso de dúvida, fale com o suporte._");
  return L.join("\n");
}
