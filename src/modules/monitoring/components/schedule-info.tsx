"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { getMonitoringInterval, type IntervalState } from "../actions";
import { INTERVAL_LABEL } from "../schedule";

/**
 * Mostra o intervalo da coleta automática do ambiente (servidor, mesmo com a tela fechada). O
 * intervalo é escolhido no cadastro do ambiente; aqui fica só a informação, com o atalho para lá.
 */
export function ScheduleInfo({ environmentId }: { environmentId: string }) {
  const [state, setState] = useState<{ envId: string; value: IntervalState | null }>({ envId: "", value: null });
  useEffect(() => {
    let alive = true;
    void getMonitoringInterval(environmentId).then((v) => {
      if (alive) setState({ envId: environmentId, value: v });
    });
    return () => {
      alive = false;
    };
  }, [environmentId]);
  const current = state.envId === environmentId ? state.value : null;
  if (!current) return null;
  const label = current.available ? INTERVAL_LABEL[current.minutes] : null;
  const content = (
    <>
      <CalendarClock className="size-3.5" aria-hidden />
      {label ? <>Coleta automática a cada {label}</> : <>Coleta automática</>}
    </>
  );
  const cls = "inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs text-muted transition-colors";
  if (current.available && current.canEdit) {
    return (
      <Link href="/ambientes" className={`${cls} hover:bg-surface-2 hover:text-foreground`} title="Roda no servidor, mesmo com a tela fechada. Altere o intervalo no cadastro do ambiente.">
        {content}
      </Link>
    );
  }
  return (
    <span className={cls} title={current.available ? "Roda no servidor, mesmo com a tela fechada. O intervalo é definido no cadastro do ambiente (owner ou admin)." : current.reason}>
      {content}
    </span>
  );
}
