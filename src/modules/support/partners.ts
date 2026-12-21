/**
 * Produtos de parceiros TOTVS construídos sobre o Fluig (Fluig personalizado), reconhecidos pelo
 * prefixo dos datasets. Quando um deles aparece no log, na análise ou no DevTools, a tela avisa de
 * qual produto se trata. Funções puras.
 */
import type { AnalysisResult } from "./stream-reader";

export type PartnerProduct = {
  id: string;
  partner: string;
  product: string;
  /** Prefixo dos datasets do produto (sem diferenciar maiúsculas). */
  datasetPrefix: string;
};

export const PARTNER_PRODUCTS: PartnerProduct[] = [{ id: "digite-admissao", partner: "Digite", product: "Admissão Digital", datasetPrefix: "ds_dpf" }];

/** "Admissão Digital (Digite)". */
export const partnerLabel = (p: PartnerProduct) => `${p.product} (${p.partner})`;

/** Frase que explica o produto (telas, relatório e contexto da IA). */
export const partnerNote = (p: PartnerProduct) =>
  `Os datasets com o prefixo ${p.datasetPrefix} são do ${p.product}, solução da parceira ${p.partner} construída sobre o Fluig (Fluig personalizado).`;

/** Produto do parceiro dono do dataset, ou null. */
export function partnerOfDataset(name: string | null | undefined): PartnerProduct | null {
  if (!name) return null;
  const n = name.trim().toLowerCase();
  return PARTNER_PRODUCTS.find((p) => n.startsWith(p.datasetPrefix)) ?? null;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Nomes de dataset de parceiros citados num texto (ex.: "DatasetFactory.getDataset.ds_dpf_candidato"). */
export function partnerDatasetsInText(text: string): { product: PartnerProduct; dataset: string }[] {
  const out: { product: PartnerProduct; dataset: string }[] = [];
  for (const p of PARTNER_PRODUCTS) {
    const re = new RegExp(`(?<![A-Za-z0-9_])${escape(p.datasetPrefix)}[A-Za-z0-9_]*`, "gi");
    for (const m of text.matchAll(re)) out.push({ product: p, dataset: m[0] });
  }
  return out;
}

/**
 * Datasets de parceiros encontrados na análise do log: nas operações lentas (e em atenção), nos erros
 * agrupados, nos problemas conhecidos e nos eventos guardados. Um item por produto, com os datasets.
 */
export function partnerDatasetsInAnalysis(result: AnalysisResult | null | undefined): { product: PartnerProduct; datasets: string[] }[] {
  if (!result) return [];
  const texts: string[] = [];
  for (const op of [...result.slowOperations, ...(result.slowAttention ?? [])]) {
    texts.push(op.name);
    for (const d of op.datasets ?? []) texts.push(d.name);
  }
  for (const g of result.summary.errorGroups) texts.push(g.sample);
  for (const f of result.findings) texts.push(f.sample);
  for (const e of result.keptErrorEvents.slice(0, 2000)) texts.push(e.message);
  const byProduct = new Map<string, { product: PartnerProduct; datasets: Map<string, string> }>();
  for (const t of texts) {
    for (const { product, dataset } of partnerDatasetsInText(t)) {
      const entry = byProduct.get(product.id) ?? { product, datasets: new Map<string, string>() };
      // Mesmo dataset com caixa diferente conta uma vez (mantém a primeira grafia).
      if (!entry.datasets.has(dataset.toLowerCase())) entry.datasets.set(dataset.toLowerCase(), dataset);
      byProduct.set(product.id, entry);
    }
  }
  return [...byProduct.values()].map(({ product, datasets }) => ({ product, datasets: [...datasets.values()].sort((a, b) => a.localeCompare(b)) }));
}
