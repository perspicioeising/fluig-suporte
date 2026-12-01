"use server";

import * as z from "zod";
import { fetchMonitoringReport, type MonitoringOutcome } from "./fetch";

/** Coleta o relatório de monitoramento do ambiente escolhido. Entrada validada no servidor. */
export async function refreshMonitoring(environmentId: string): Promise<MonitoringOutcome> {
  const id = z.uuid().safeParse(environmentId);
  if (!id.success) return { ok: false, status: 400, error: "Ambiente inválido." };
  return fetchMonitoringReport(id.data);
}
