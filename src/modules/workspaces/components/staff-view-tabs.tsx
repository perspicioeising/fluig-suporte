"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Building2, LoaderCircle, Users } from "lucide-react";
import { Tabs, type TabItem } from "@/components/ui/tabs";

type View = "workspaces" | "pessoas";

/** Abas da equipe na tela Workspaces, no mesmo padrão da Análise de logs e do Monitoramento. */
export function StaffViewTabs({ view, workspaces, people }: { view: View; workspaces: number; people: number | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const items: TabItem<View>[] = [
    { id: "workspaces", label: "Workspaces", icon: Building2, count: workspaces },
    { id: "pessoas", label: "Pessoas", icon: Users, count: people ?? undefined },
  ];
  return (
    <div className="flex items-center gap-2 border-b border-border/60">
      <Tabs
        label="Visão da equipe"
        items={items}
        value={view}
        onChange={(next) => start(() => router.push(next === "pessoas" ? "/clientes?visao=pessoas" : "/clientes", { scroll: false }))}
        className="min-w-0 flex-1"
      />
      {pending && <LoaderCircle className="size-4 animate-spin text-muted motion-reduce:animate-none" aria-label="Abrindo" />}
    </div>
  );
}
