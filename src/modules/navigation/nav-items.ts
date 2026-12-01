import {
  Activity,
  BookOpen,
  Bug,
  FileSearch,
  FlaskConical,
  History,
  LayoutDashboard,
  LifeBuoy,
  Send,
  Settings,
  Sparkles,
  Wrench,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  href: string;
  label: string;
  description: string;
  icon: LucideIcon;
  /**
   * true = ferramenta acessível também dentro do detalhe da API (catálogo).
   * Na sidebar, esses itens ficam na seção recolhível "Ferramentas avançadas".
   */
  advanced?: boolean;
  /** true = fica no menu da conta (avatar), fora da sidebar. */
  accountMenu?: boolean;
};

/** Fonte única dos módulos: usada na sidebar, no dashboard e nas páginas. */
export const NAV_ITEMS: NavItem[] = [
  {
    href: "/dashboard",
    label: "Início",
    description: "O que precisa de atenção agora e atalhos para começar.",
    icon: LayoutDashboard,
  },
  {
    href: "/catalogo",
    label: "Catálogo",
    description: "Catálogo pesquisável de APIs REST, SOAP e SDK.",
    icon: BookOpen,
  },
  {
    href: "/construtor",
    advanced: true,
    label: "Construtor",
    description: "Gere exemplos de código a partir da documentação oficial.",
    icon: Wrench,
  },
  {
    href: "/tester",
    advanced: true,
    label: "API Tester",
    description: "Execute e salve requisições contra ambientes Fluig.",
    icon: Send,
  },
  {
    href: "/soap",
    label: "Webservices SOAP",
    advanced: true,
    description: "Importe WSDL, monte envelopes e teste chamadas.",
    icon: FlaskConical,
  },
  {
    href: "/analise",
    label: "Logs e Configurações",
    description: "Analise server.log e valide as configurações do Fluig para investigar problemas.",
    icon: FileSearch,
  },
  {
    href: "/monitoramento",
    label: "Monitoramento",
    description: "Saúde do ambiente: memória, banco, pools, disco e artefatos, com alertas.",
    icon: Activity,
  },
  {
    href: "/assistente",
    advanced: true,
    label: "Assistente IA",
    description: "Pergunte sobre APIs com respostas baseadas na documentação.",
    icon: Sparkles,
  },
  {
    href: "/diagnostico",
    advanced: true,
    label: "Diagnóstico",
    description: "Analise erros de integração e receba próximos passos.",
    icon: Bug,
  },
  {
    href: "/historico",
    advanced: true,
    label: "Histórico",
    description: "Execuções REST e SOAP do workspace, com filtros.",
    icon: History,
  },
  {
    href: "/ambientes",
    accountMenu: true,
    label: "Ambientes",
    description: "Cadastro de ambientes Fluig e credenciais.",
    icon: Settings,
  },
  {
    href: "/ajuda",
    accountMenu: true,
    label: "Ajuda",
    description: "Guia de uso, solução de problemas e glossário.",
    icon: LifeBuoy,
  },
];

export function getNavItem(href: string) {
  return NAV_ITEMS.find((item) => item.href === href);
}

/** Itens primários (topo da sidebar). */
export const PRIMARY_NAV_ITEMS = NAV_ITEMS.filter((item) => !item.advanced && !item.accountMenu);

/**
 * Ferramentas avançadas (Construtor, API Tester, Assistente, Diagnóstico): já acessíveis
 * dentro do detalhe da API no catálogo; aqui ficam numa seção recolhível no rodapé.
 */
export const ADVANCED_NAV_ITEMS = NAV_ITEMS.filter((item) => item.advanced);
