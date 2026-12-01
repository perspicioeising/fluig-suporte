import type { LucideIcon } from "lucide-react";

/**
 * Cartão padrão do app: título com ícone, ação opcional à direita e conteúdo.
 * Compartilhado pelas telas de Análise e Monitoramento para manter o mesmo visual.
 */
export function Panel({
  title,
  icon: Icon,
  aside,
  children,
}: {
  title: string;
  icon: LucideIcon;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3 rounded-xl bg-surface p-5 shadow-[0_1px_2px_rgb(0_0_0/0.04),0_1px_6px_rgb(0_0_0/0.03)]">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Icon className="size-4 text-accent" aria-hidden />
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}
