import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

// O navegador só fala com o próprio app e com o Supabase (login/sessão).
// As chamadas ao Fluig e ao LYNN saem do servidor, nunca do navegador.
const supabaseOrigin = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").origin;
  } catch {
    return "";
  }
})();
const supabaseWs = supabaseOrigin.replace(/^http/, "ws");

/** Domínio principal (Vercel: fluighubble.com.br → 308 → www) e o domínio antigo da Vercel. */
const CANONICAL_ORIGIN = "https://www.fluighubble.com.br";
const LEGACY_HOST = "fluig-suporte.vercel.app";

/**
 * CSP sem nonce: nonces exigem renderização dinâmica e são incompatíveis com o
 * Partial Prerendering usado pelo app (ver node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md).
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' blob: data:${supabaseOrigin ? ` ${supabaseOrigin}` : ""}`,
  "font-src 'self'",
  `connect-src 'self'${supabaseOrigin ? ` ${supabaseOrigin} ${supabaseWs}` : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  // Ignorado pelos navegadores em http (localhost); vale na Vercel (https).
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  async redirects() {
    return [
      // Domínio antigo da Vercel → domínio principal (308, mantém caminho e query). Ficam de fora:
      // /api/widget (o servidor do Fluig do cliente chama com o domínio do Cadastro de Serviços e
      // pode não seguir redirecionamento em POST) e /api/cron (pg_cron usa a URL guardada no Vault).
      {
        source: "/:path((?!api/widget/|api/cron/).*)",
        has: [{ type: "host", value: LEGACY_HOST }],
        destination: `${CANONICAL_ORIGIN}/:path`,
        permanent: true,
      },
      { source: "/configuracoes", destination: "/ambientes", permanent: true },
      // O Inspetor virou a aba DevTools de Análises.
      { source: "/inspetor", destination: "/analise?aba=devtools", permanent: true },
      // API Tester, Laboratório SOAP e Construtor ficaram dentro do catálogo (a query string vai junto).
      { source: "/tester", destination: "/catalogo/chamada", permanent: false },
      // WSDLs SOAP: o teste fica na aba Testar dos métodos SOAP; a lista de WSDLs, em Ambientes.
      { source: "/soap", destination: "/catalogo?kind=soap", permanent: false },
      { source: "/catalogo/soap", destination: "/catalogo?kind=soap", permanent: false },
      {
        source: "/construtor",
        has: [{ type: "query", key: "entry", value: "(?<entry>[0-9a-fA-F-]{36})" }],
        destination: "/catalogo/:entry",
        permanent: false,
      },
      { source: "/construtor", destination: "/catalogo", permanent: false },
    ];
  },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
