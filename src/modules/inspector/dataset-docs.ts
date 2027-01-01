/**
 * Documentação oficial ligada ao que o Raio-X de datasets encontra no código. Cada fato (banco,
 * serviço, sincronização...) e cada alerta aponta para os artigos da base que tratam daquilo, pela
 * URL oficial (estável; o título pode mudar). Esses artigos aparecem na tela, na documentação
 * copiada e são as fontes da explicação com IA (no lugar de uma busca genérica, que trazia os
 * endpoints REST de gerenciamento de datasets). Código puro.
 */
import type { DatasetAnalysis } from "./dataset-scan";

export type DatasetRefKey =
  | "desenvolvimento"
  | "avancado"
  | "scaffolding"
  | "convencoes"
  | "arquitetura"
  | "banco"
  | "banco-conexao"
  | "sql-injection"
  | "api"
  | "sincronizacao"
  | "offline"
  | "lentidao"
  | "constraints"
  | "acessando"
  | "rhino";

/** URL oficial de cada artigo (como gravada em kb_documents.url). */
export const DATASET_REFS: Record<DatasetRefKey, string> = {
  desenvolvimento: "https://tdn.totvs.com/display/fluig/Desenvolvimento+de+Datasets",
  avancado: "https://tdn.totvs.com/pages/viewpage.action?pageId=412888219",
  scaffolding: "https://github.com/totvs/fluig-agent-skills/blob/main/skills/fluig-scaffolding-dataset/SKILL.md",
  convencoes: "https://github.com/totvs/fluig-agent-skills/blob/main/context/conventions.md",
  arquitetura: "https://github.com/totvs/fluig-agent-skills/blob/main/context/architecture.md",
  banco: "https://tdn.totvs.com/display/fluig/Datasets+acessando+banco+de+dados+externo",
  "banco-conexao":
    "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56890647233171-Fluig-Plataforma-DES-Conex%C3%A3o-com-outro-banco-de-dados-para-cria%C3%A7%C3%A3o-de-datasets",
  "sql-injection":
    "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56867199273747-Fluig-Plataforma-DES-Erro-Possible-SQL-Injection-ao-consultar-dataset-customizado",
  api: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56891219659667-Fluig-Plataforma-DES-Realizar-uma-chamada-de-API-em-um-dataset-customizado",
  sincronizacao: "https://tdn.totvs.com/pages/viewpage.action?pageId=212899013",
  offline: "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56892200589843-Fluig-Plataforma-DES-Habilitar-dataset-offline-no-mobile",
  lentidao:
    "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56892788208531-Fluig-Plataforma-DES-Como-avaliar-lentid%C3%A3o-em-Datasets-avan%C3%A7ados",
  constraints:
    "https://centraldeatendimento.totvs.com/hc/pt-br/articles/56867192629651-Fluig-Plataforma-DES-Como-gerenciar-datasets-no-TOTVS-Fluig-utilizando-constraints-din%C3%A2micas",
  acessando: "https://tdn.totvs.com/display/fluig/Acessando+Datasets",
  rhino: "https://tdn.totvs.com/pages/viewpage.action?pageId=757236193",
};

/**
 * Título de cada artigo, como está na base (para mostrar sem consultar o banco, ex.: no widget do
 * Fluig). No Fluig Hubble web o título vem do banco e este é só o reserva.
 */
export const DATASET_REF_TITLES: Record<DatasetRefKey, string> = {
  desenvolvimento: "Desenvolvimento de Datasets",
  avancado: "Construção do Dataset Avançado",
  scaffolding: "Fluig Agent Skills › fluig-scaffolding-dataset › Scaffolding de Dataset (customizado, server-side)",
  convencoes: "Fluig Agent Skills › Convenções de Código Fluig",
  arquitetura: "Fluig Agent Skills › Arquitetura dos Artefatos de Customização Fluig",
  banco: "Datasets acessando banco de dados externo",
  "banco-conexao": "Fluig - Plataforma - DES - Conexão com outro banco de dados para criação de datasets",
  "sql-injection": 'Fluig - Plataforma - DES - Erro "Possible SQL Injection" ao consultar dataset customizado',
  api: "Fluig - Plataforma - DES - Realizar uma chamada de API em um dataset customizado",
  sincronizacao: "Sincronização de datasets",
  offline: "Fluig - Plataforma - DES - Habilitar dataset offline no mobile",
  lentidao: "Fluig - Plataforma- DES - Como avaliar lentidão em Datasets avançados",
  constraints: "Fluig - Plataforma - DES - Como gerenciar datasets no TOTVS Fluig utilizando constraints dinâmicas",
  acessando: "Acessando Datasets",
  rhino: "Características da programação no Rhino",
};

/** Todos os artigos com título e URL (sem consultar o banco). */
export function staticRefs(): Record<DatasetRefKey, ResolvedRef> {
  return Object.fromEntries(
    (Object.keys(DATASET_REFS) as DatasetRefKey[]).map((key) => [key, { key, title: DATASET_REF_TITLES[key], url: DATASET_REFS[key] }]),
  ) as Record<DatasetRefKey, ResolvedRef>;
}

/** Artigos de cada alerta do Raio-X (o primeiro é o principal). */
export const ALERT_REFS: Record<string, DatasetRefKey[]> = {
  credencial: ["api", "convencoes"],
  "sem-createDataset": ["desenvolvimento", "avancado"],
  es6: ["rhino", "arquitetura"],
  "values-json": ["acessando", "arquitetura", "rhino"],
  "conexao-aberta": ["banco"],
  "conexao-sem-finally": ["banco"],
  "sql-concatenado": ["sql-injection", "banco"],
  "sql-externo": ["sql-injection", "banco"],
  "dataset-em-laco": ["lentidao", "acessando"],
  "erro-ignorado": ["convencoes"],
  "ip-fixo": ["api"],
  "sem-https": ["api"],
  "sem-filtro": ["constraints", "acessando"],
  grava: ["desenvolvimento"],
};

export type ResolvedRef = { key: DatasetRefKey; title: string; url: string };

/** Ordem entre alertas do mesmo nível (o que vem antes ganha a fonte principal da explicação). */
const ALERT_PRIORITY = ["sql-externo", "sql-concatenado", "credencial", "conexao-aberta", "sem-createDataset", "values-json", "es6", "dataset-em-laco"];

/**
 * Artigos para um dataset, por ordem de importância: primeiro os dos alertas altos, depois os dos
 * fatos (banco, serviço, sincronização, offline, filtros) e por fim os gerais de desenvolvimento.
 * Sem repetição.
 */
export function refsForDataset(a: DatasetAnalysis, item: { offline?: boolean; mobileCache?: boolean } = {}): DatasetRefKey[] {
  const out: DatasetRefKey[] = [];
  const add = (...keys: DatasetRefKey[]) => {
    for (const k of keys) if (!out.includes(k)) out.push(k);
  };
  // Mesmo nível: segurança antes de recurso (SQL injection e credencial antes de conexão aberta).
  const rank = (code: string) => {
    const i = ALERT_PRIORITY.indexOf(code);
    return i < 0 ? ALERT_PRIORITY.length : i;
  };
  for (const level of ["alto", "medio"] as const) {
    for (const al of a.alerts.filter((x) => x.level === level).sort((x, y) => rank(x.code) - rank(y.code))) add(...(ALERT_REFS[al.code] ?? []));
  }
  if (a.jdbc.length || a.dbAccess || a.tables.length) add("banco", "banco-conexao");
  if (a.services.length || a.urls.length || a.sdk.includes("getAuthorizeClientService")) add("api");
  if (a.synced || a.functions.onSync || item.offline) add("sincronizacao");
  if (item.mobileCache || a.functions.onMobileSync) add("offline");
  // Chama outros datasets (getDataset ou datasets.get): como acessar, constraints especiais e retorno.
  if (a.datasets.length || a.dynamicDatasets) add("acessando");
  if (a.constraints.length) add("constraints");
  for (const al of a.alerts.filter((x) => x.level === "baixo")) add(...(ALERT_REFS[al.code] ?? []));
  add("desenvolvimento", "avancado", "scaffolding");
  return out;
}
