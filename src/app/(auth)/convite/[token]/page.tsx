import { Suspense } from "react";
import Link from "next/link";
import * as z from "zod";
import type { Metadata } from "next";
import { CircleAlert } from "lucide-react";
import { LoadingState } from "@/components/ui/loading-state";
import { createClient } from "@/lib/supabase/server";
import { logout } from "@/modules/auth/actions";
import { AuthForm } from "@/modules/auth/components/auth-form";
import { findInvite } from "@/modules/workspaces/invites";
import { INVITE_STATE_MESSAGE, emailMatchesDomain, inviteState } from "@/modules/workspaces/invite-token";
import { ROLE_HINT, ROLE_LABEL } from "@/modules/workspaces/members-view";
import { AcceptInviteButton } from "@/modules/workspaces/components/accept-invite";

export const metadata: Metadata = { title: "Convite", robots: { index: false, follow: false } };

type RawSearchParams = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * Link de convite para um workspace. Logado: aceita com um clique. Sem conta: cadastro (sem
 * workspace pessoal) ou login, e volta para cá para aceitar.
 */
export default function InvitePage({ params, searchParams }: PageProps<"/convite/[token]">) {
  return (
    <Suspense fallback={<LoadingState label="Abrindo o convite..." />}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}

function Problem({ message }: { message: string }) {
  return (
    <div className="space-y-6 animate-fade-in">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Convite</h1>
        <p role="alert" className="flex items-start gap-2 rounded-xl bg-danger/10 px-3.5 py-2.5 text-sm text-danger">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {message}
        </p>
      </div>
      <Link href="/login" className="text-sm text-accent hover:underline">
        Ir para o login
      </Link>
    </div>
  );
}

async function Content({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<RawSearchParams> }) {
  const [{ token }, raw] = await Promise.all([params, searchParams]);
  const mode = z.enum(["entrar", "cadastro"]).catch("cadastro").parse(first(raw.modo));
  const found = await findInvite(decodeURIComponent(token));
  if (!found) return <Problem message="Link de convite inválido. Confira se copiou o endereço inteiro." />;
  const state = inviteState(found.invite);
  if (state !== "ativo") return <Problem message={INVITE_STATE_MESSAGE[state]} />;
  const { invite, workspaceName } = found;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return (
      <AuthForm
        mode={mode === "entrar" ? "login" : "signup"}
        invite={{ token: decodeURIComponent(token), workspaceName, domain: invite.allowed_domain }}
      />
    );
  }

  const email = user.email ?? "";
  const allowed = emailMatchesDomain(email, invite.allowed_domain);
  return (
    <div className="space-y-6 animate-fade-in">
      <div className="space-y-2">
        <p className="text-xs font-medium tracking-wide text-muted uppercase">Convite</p>
        <h1 className="text-2xl font-semibold tracking-tight">{workspaceName}</h1>
        <p className="text-sm text-muted">
          Você vai entrar como <strong className="text-foreground">{ROLE_LABEL[invite.role]}</strong>: {ROLE_HINT[invite.role].toLowerCase()}
        </p>
      </div>
      <p className="rounded-xl bg-surface-2/60 px-3.5 py-2.5 text-sm">
        Conectado como <strong>{email}</strong>
      </p>
      {allowed ? (
        <AcceptInviteButton token={decodeURIComponent(token)} />
      ) : (
        <p role="alert" className="rounded-xl bg-danger/10 px-3.5 py-2.5 text-sm text-danger">
          Este convite é só para e-mails @{invite.allowed_domain}. Saia e entre com a conta certa.
        </p>
      )}
      <form action={logout}>
        <button type="submit" className="text-sm text-muted hover:text-foreground hover:underline">
          Não é você? Sair
        </button>
      </form>
    </div>
  );
}
