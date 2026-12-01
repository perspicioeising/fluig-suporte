import { BellRing, CircleCheck, Radar, ShieldCheck } from "lucide-react";
import { APP_NAME } from "@/lib/brand";

/** Alturas fixas do mini-histograma ilustrativo (não são dados reais). */
const BARS = [18, 26, 22, 30, 24, 46, 72, 40, 28, 22, 34, 26, 20, 24, 30, 22];

/**
 * Login e cadastro: à esquerda, uma prévia do produto (monitoramento, histograma de erros e aviso);
 * à direita, o formulário. Em telas pequenas só o formulário.
 */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="grid min-h-dvh flex-1 bg-background lg:grid-cols-2">
      <section className="relative m-3 hidden overflow-hidden rounded-3xl bg-chrome text-chrome-foreground ring-1 ring-white/5 lg:flex lg:flex-col">
        {/* Grade sutil ao fundo */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage: "linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)",
            backgroundSize: "44px 44px",
          }}
        />
        <div className="absolute top-0 left-0 flex items-center gap-2.5 p-10">
          <span className="grid size-9 place-items-center rounded-xl bg-white/10 text-chrome-accent">
            <Radar className="size-5" aria-hidden />
          </span>
          <span className="text-lg font-semibold tracking-tight">{APP_NAME}</span>
        </div>

        {/* Bloco central alinhado ao centro da tela, na mesma altura do formulário */}
        <div className="relative flex flex-1 flex-col justify-center gap-10 px-10 py-28">
          <div className="max-w-md space-y-3">
            <h2 className="text-4xl leading-[1.1] font-semibold tracking-tight">Do alerta à causa, num lugar só.</h2>
            <p className="text-base text-chrome-muted">
              Monitoramento, análise de logs e catálogo oficial do TOTVS Fluig para o time de suporte.
            </p>
          </div>

          {/* Prévia ilustrativa do produto */}
          <div aria-hidden className="relative h-64 max-w-xl select-none">
            <div className="absolute top-0 left-0 w-72 rounded-2xl bg-white/[0.06] p-4 ring-1 ring-white/10 backdrop-blur animate-fade-in">
              <div className="flex items-center gap-2 text-sm">
                <CircleCheck className="size-4 text-emerald-400" />
                <span className="font-medium">Produção · saudável</span>
                <span className="ml-auto text-xs text-chrome-muted">há 2 min</span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                {[
                  ["Heap", "61%"],
                  ["Disco", "54%"],
                  ["Usuários", "842"],
                ].map(([k, v]) => (
                  <div key={k} className="rounded-lg bg-white/[0.06] px-2.5 py-2">
                    <div className="text-chrome-muted">{k}</div>
                    <div className="mt-0.5 text-base font-semibold tabular-nums">{v}</div>
                  </div>
                ))}
              </div>
            </div>

            <div
              className="absolute top-32 left-16 w-96 rounded-2xl bg-white/[0.06] p-4 ring-1 ring-white/10 backdrop-blur animate-fade-in"
              style={{ animationDelay: "120ms" }}
            >
              <div className="flex items-center justify-between text-xs text-chrome-muted">
                <span>Erros no server.log</span>
                <span>reinício às 08:12</span>
              </div>
              <div className="relative mt-3 flex h-16 items-end gap-1">
                {BARS.map((h, i) => (
                  <span key={i} className={i === 6 ? "flex-1 rounded-sm bg-rose-400" : "flex-1 rounded-sm bg-white/25"} style={{ height: `${h}%` }} />
                ))}
                <span className="absolute inset-y-0 left-[37%] w-px bg-chrome-accent" />
              </div>
            </div>

            <div
              className="absolute top-6 right-0 flex w-56 items-start gap-2.5 rounded-2xl bg-white p-3 text-sm text-[#160a24] shadow-2xl animate-fade-in"
              style={{ animationDelay: "240ms" }}
            >
              <BellRing className="mt-0.5 size-4 shrink-0 text-amber-600" />
              <div>
                <p className="font-medium">Disco pode encher em 9 dias</p>
                <p className="text-xs text-[#564a67]">Homologação · aviso enviado ao Google Chat</p>
              </div>
            </div>
          </div>
        </div>

        <p className="absolute bottom-0 left-0 flex items-center gap-2 px-10 pb-8 text-xs text-chrome-muted">
          <ShieldCheck className="size-3.5" aria-hidden />
          Somente leitura por padrão · credenciais cifradas · logs não saem do navegador
        </p>
      </section>

      <section className="flex items-center justify-center px-6 py-28 sm:px-10">
        <div className="w-full max-w-[22rem]">
          <div className="mb-10 flex items-center gap-2.5 lg:hidden">
            <span className="grid size-9 place-items-center rounded-xl bg-[#753399] text-white">
              <Radar className="size-5" aria-hidden />
            </span>
            <span className="text-lg font-semibold tracking-tight">{APP_NAME}</span>
          </div>
          {children}
        </div>
      </section>
    </main>
  );
}
