import { Activity, BookOpen, FileSearch, Radar } from "lucide-react";
import { APP_NAME, APP_TAGLINE } from "@/lib/brand";

const HIGHLIGHTS = [
  { icon: Activity, title: "Monitoramento", text: "Saúde do ambiente, previsão de disco e avisos no Google Chat." },
  { icon: FileSearch, title: "Análise de logs", text: "server.log de vários GB lido no navegador, com reinícios e causas." },
  { icon: BookOpen, title: "Catálogo oficial", text: "APIs REST, SOAP e SDK com teste, código e IA no mesmo lugar." },
];

/** Login e cadastro em duas colunas: o que o produto faz à esquerda, o formulário à direita. */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="grid min-h-dvh flex-1 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <section className="relative hidden flex-col justify-between overflow-hidden bg-chrome p-12 text-chrome-foreground lg:flex">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-lg bg-[#753399] text-white">
            <Radar className="size-5" aria-hidden />
          </span>
          <span className="text-lg font-semibold">{APP_NAME}</span>
        </div>

        <div className="max-w-md space-y-8">
          <div className="space-y-3">
            <h2 className="text-3xl leading-tight font-semibold">Do alerta à causa, sem trocar de ferramenta.</h2>
            <p className="text-chrome-muted">{APP_TAGLINE}. Feito para o time de suporte investigar atendimentos com fonte oficial.</p>
          </div>
          <ul className="space-y-5">
            {HIGHLIGHTS.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/8 text-chrome-accent">
                  <Icon className="size-4.5" aria-hidden />
                </span>
                <span>
                  <span className="block text-sm font-medium">{title}</span>
                  <span className="block text-sm text-chrome-muted">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-chrome-muted">Somente leitura por padrão · credenciais cifradas · logs não saem do navegador</p>
      </section>

      <section className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-sm space-y-8">
          <div className="flex items-center gap-2.5 lg:hidden">
            <span className="grid size-9 place-items-center rounded-lg bg-[#753399] text-white">
              <Radar className="size-5" aria-hidden />
            </span>
            <span className="text-lg font-semibold">{APP_NAME}</span>
          </div>
          {children}
        </div>
      </section>
    </main>
  );
}
