"use client";

import { ShieldCheck } from "lucide-react";
import { CollapsiblePanel } from "@/components/ui/collapsible-panel";
import type { AuditRow } from "../audit-queries";

const LABEL: Record<string, string> = {
  "environment.create": "Criou o ambiente",
  "environment.update": "Alterou o ambiente",
  "environment.delete": "Excluiu o ambiente",
  "credentials.save": "Salvou as credenciais",
  "credentials.clear": "Removeu as credenciais",
  "portal_credentials.save": "Salvou o acesso ao portal",
  "portal_credentials.clear": "Removeu o acesso ao portal",
  "portal_credentials.copy": "Copiou o acesso ao portal",
  "monitoring.interval": "Mudou o intervalo da coleta",
  "inspector.request": "Consultou solicitação no DevTools",
  "inspector.dataset": "Consultou dataset no DevTools",
  "log.download": "Baixou o log do servidor",
  "staff.access": "Analista TOTVS acessou o ambiente",
  "staff.join": "Analista TOTVS entrou como admin",
  "workspace.create": "Criou o workspace",
  "workspace.update": "Alterou o workspace",
  "workspace.delete": "Staff excluiu um workspace vazio",
  "member.add": "Adicionou membro",
  "member.invite_resend": "Reenviou o convite",
  "member.role": "Mudou o papel de um membro",
  "member.remove": "Removeu membro",
  "member.transfer": "Staff transferiu um membro",
  "invite.create": "Criou link de convite",
  "invite.revoke": "Cancelou link de convite",
  "invite.accept": "Entrou por link de convite",
  "environment.move": "Staff moveu o ambiente de workspace",
};

function summary(r: AuditRow): string {
  const d = r.detail;
  if (r.action === "inspector.request" && d.request) return `#${d.request}`;
  if (r.action === "inspector.dataset" && d.dataset) return String(d.dataset);
  if (r.action === "monitoring.interval" && d.minutes) return `a cada ${d.minutes} min`;
  if (r.action === "credentials.save" && d.auth_type) return String(d.auth_type);
  if (r.action === "environment.update" && d.credentials_removed) return "tipo de autenticação trocado (credenciais removidas)";
  if (r.action === "portal_credentials.copy" && d.source_deactivated) return "origem desativada";
  if (typeof d.name === "string") return d.name;
  return "";
}

/**
 * Atividade recente do workspace (trilha de auditoria): alterações de ambientes e credenciais e
 * consultas a dados do cliente pelo DevTools. Visível só para owner/admin (RLS).
 */
export function AuditPanel({ rows, envNames }: { rows: AuditRow[]; envNames: Record<string, string> }) {
  return (
    <CollapsiblePanel
      title="Atividade recente"
      icon={ShieldCheck}
      aside={<span className="text-xs text-muted">{rows.length === 0 ? "nenhum registro" : `${rows.length} registro(s)`}</span>}
    >
      {rows.length === 0 ? (
        <p className="text-sm text-muted">Ainda não há registros. Alterações de ambientes e credenciais e consultas no DevTools aparecem aqui.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="py-2 pr-4 font-medium">Quando</th>
                <th className="py-2 pr-4 font-medium">Quem</th>
                <th className="py-2 pr-4 font-medium">O quê</th>
                <th className="py-2 pr-4 font-medium">Ambiente</th>
                <th className="py-2 font-medium">Detalhe</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-border/60">
                  <td className="py-2 pr-4 text-xs whitespace-nowrap text-muted tabular-nums">
                    {new Date(r.createdAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                  </td>
                  <td className="py-2 pr-4 text-xs">{r.user ?? "—"}</td>
                  <td className="py-2 pr-4">{LABEL[r.action] ?? r.action}</td>
                  <td className="py-2 pr-4 text-xs">{r.environmentId ? (envNames[r.environmentId] ?? "excluído") : "—"}</td>
                  <td className="py-2 font-mono text-xs text-muted">{summary(r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-[11px] text-muted">Os registros ficam 365 dias e não podem ser alterados nem apagados pelo app.</p>
    </CollapsiblePanel>
  );
}
