import { createElement } from "react";
import {
  Boxes,
  CircleCheck,
  Database,
  FileText,
  Gauge,
  HeartPulse,
  KeyRound,
  Layers,
  ListChecks,
  Network,
  OctagonAlert,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { Markdown } from "@/modules/assistant/components/markdown";
import { cn } from "@/lib/utils";
import type { MonitoringStatus } from "../analysis";
import { splitSummary } from "../overview";

const ICONS: [RegExp, LucideIcon][] = [
  [/alerta/i, TriangleAlert],
  [/indicador/i, Gauge],
  [/banco/i, Database],
  [/pool/i, Layers],
  [/healthcheck/i, HeartPulse],
  [/servi[cç]o/i, Network],
  [/licen/i, KeyRound],
  [/artefato/i, Boxes],
  [/verificamos|recomenda/i, ListChecks],
];
const iconFor = (title: string) => ICONS.find(([re]) => re.test(title))?.[1] ?? FileText;
/** Seções que leem melhor na largura toda. */
const WIDE = /alerta|verificamos/i;

const STATUS: Record<MonitoringStatus, { label: string; icon: LucideIcon; cls: string }> = {
  ok: { label: "Saudável", icon: CircleCheck, cls: "bg-success/12 text-success" },
  atencao: { label: "Atenção", icon: TriangleAlert, cls: "bg-warning/15 text-warning" },
  critico: { label: "Crítico", icon: OctagonAlert, cls: "bg-danger/15 text-danger" },
};

/**
 * Visão formatada do resumo: cabeçalho com a situação e cada seção do Markdown num cartão, em duas
 * colunas. É o mesmo texto que vai para o "Copiar", só organizado para leitura na tela.
 */
export function SummaryVisual({ markdown, status }: { markdown: string; status: MonitoringStatus }) {
  const { title, intro, sections } = splitSummary(markdown);
  const st = STATUS[status];
  const StatusIcon = st.icon;
  return (
    <div className="space-y-3">
      <div className="rounded-xl bg-surface-2/50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {title && <h3 className="text-base font-semibold">{title}</h3>}
          <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium", st.cls)}>
            <StatusIcon className="size-3.5" aria-hidden />
            {st.label}
          </span>
        </div>
        {intro && (
          <div className="mt-2 text-muted">
            <Markdown text={intro} />
          </div>
        )}
      </div>
      {sections.filter((s) => WIDE.test(s.title)).map((s) => (
        <SectionCard key={s.title} title={s.title} body={s.body} />
      ))}
      {/* Colunas no estilo mural: cartões de alturas diferentes sem buracos entre eles. */}
      <div className="gap-3 @3xl/main:columns-2">
        {sections.filter((s) => !WIDE.test(s.title)).map((s) => (
          <SectionCard key={s.title} title={s.title} body={s.body} className="mb-3 break-inside-avoid" />
        ))}
      </div>
    </div>
  );
}

function SectionCard({ title, body, className }: { title: string; body: string; className?: string }) {
  return (
    <section className={cn("rounded-xl border border-border/60 p-4", className)}>
      <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <span className="grid size-6 place-items-center rounded-md bg-accent/12 text-accent">
          {createElement(iconFor(title), { className: "size-3.5", "aria-hidden": true })}
        </span>
        {title}
      </h4>
      <div className="[&_li]:my-0.5 [&_ul]:space-y-0.5">
        <Markdown text={body} />
      </div>
    </section>
  );
}
