import {
  Activity,
  BookOpen,
  Building2,
  Bug,
  FileSearch,
  FlaskConical,
  History,
  UserRound,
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
    description: "APIs REST, SOAP e SDK da documentação oficial, com teste e código.",
    icon: BookOpen,
  },
  {
    href: "/construtor",
    advanced: true,
    label: "Construtor",
    description: "Exemplos de código gerados a partir da documentação oficial.",
    icon: Wrench,
  },
  {
    href: "/tester",
    advanced: true,
    label: "API Tester",
    description: "Requisições REST contra os ambientes; credenciais aplicadas no servidor.",
    icon: Send,
  },
  {
    href: "/soap",
    label: "Webservices SOAP",
    advanced: true,
    description: "WSDLs, operações e envelopes; escrita só em ambientes liberados.",
    icon: FlaskConical,
  },
  {
    href: "/analise",
    label: "Análises",
    description: "Logs, configurações, diagnóstico e DevTools (solicitações e datasets) num lugar só.",
    icon: FileSearch,
  },
  {
    href: "/monitoramento",
    label: "Monitoramento",
    description: "Saúde, recursos, serviços e licenças; somente leitura.",
    icon: Activity,
  },
  {
    href: "/assistente",
    label: "Assistente IA",
    description: "Perguntas sobre APIs, respondidas com a documentação oficial.",
    icon: Sparkles,
  },
  {
    href: "/diagnostico",
    advanced: true,
    label: "Diagnóstico",
    description: "Erros de integração com causas prováveis e próximos passos.",
    icon: Bug,
  },
  {
    href: "/historico",
    advanced: true,
    label: "Histórico",
    description: "Execuções REST e SOAP do workspace, com credenciais mascaradas.",
    icon: History,
  },
  {
    href: "/ambientes",
    accountMenu: true,
    label: "Ambientes",
    description: "Ambientes Fluig e credenciais, cifradas no servidor.",
    icon: Settings,
  },
  {
    href: "/clientes",
    accountMenu: true,
    label: "Workspaces",
    description: "Times e clientes: quem tem acesso aos ambientes, o papel de cada um e os convites (e-mail ou link).",
    icon: Building2,
  },
  {
    href: "/conta",
    accountMenu: true,
    label: "Perfil",
    description: "Seu nome, e-mail de acesso e troca de senha.",
    icon: UserRound,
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
 * Ferramentas avançadas (Construtor, API Tester, SOAP, Diagnóstico, Histórico): já acessíveis
 * dentro do detalhe da API no catálogo; aqui ficam numa seção recolhível no rodapé.
 */
export const ADVANCED_NAV_ITEMS = NAV_ITEMS.filter((item) => item.advanced);
