import { Suspense } from "react";
import type { Metadata } from "next";
import type { LucideIcon } from "lucide-react";
import { CalendarDays, Clock, KeyRound, Mail, ShieldCheck, UserRound } from "lucide-react";
import { LoadingState } from "@/components/ui/loading-state";
import { ChangePasswordForm } from "@/modules/auth/components/change-password-form";
import { ProfileNameForm } from "@/modules/profile/components/profile-name-form";
import { ROLE_LABEL, displayName, initialsOf } from "@/modules/profile/display";
import { getProfile } from "@/modules/profile/queries";

export const metadata: Metadata = { title: "Perfil" };

export default function ProfilePage() {
  return (
    <section className="mx-auto w-full max-w-5xl space-y-5">
      <Suspense fallback={<LoadingState />}>
        <ProfileContent />
      </Suspense>
    </section>
  );
}

const TZ = "America/Sao_Paulo";

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", year: "numeric", timeZone: TZ }).format(new Date(iso));
}

function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: TZ }).format(new Date(iso));
}

async function ProfileContent() {
  const profile = await getProfile();
  if (!profile) {
    return <p className="text-sm text-muted">Sua sessão expirou. Entre de novo para ver o perfil.</p>;
  }
  const name = displayName(profile.fullName, profile.email);

  return (
    <>
      {/* Cabeçalho do perfil: quem é, papel no workspace e datas da conta. */}
      <div className="overflow-hidden rounded-2xl bg-surface shadow-sm">
        <div aria-hidden className="h-24 bg-linear-to-br from-primary/30 via-accent/15 to-transparent" />
        <div className="flex flex-col gap-4 px-6 pb-6 @2xl/main:flex-row @2xl/main:items-end">
          <span
            aria-hidden
            className="-mt-10 grid size-20 shrink-0 place-items-center rounded-full bg-linear-to-br from-primary to-accent text-2xl font-semibold text-primary-foreground shadow-md ring-4 ring-surface"
          >
            {initialsOf(name)}
          </span>
          <div className="min-w-0 flex-1 space-y-2">
            <div className="min-w-0">
              <h2 className="truncate text-xl font-semibold tracking-tight" title={name}>
                {name}
              </h2>
              <p className="flex min-w-0 items-center gap-1.5 text-sm text-muted">
                <Mail className="size-3.5 shrink-0" aria-hidden />
                <span className="truncate" title={profile.email}>
                  {profile.email}
                </span>
              </p>
            </div>
            <ul className="flex flex-wrap gap-2 text-xs">
              {profile.role && (
                <Chip icon={ShieldCheck} title="Seu papel no workspace">
                  {ROLE_LABEL[profile.role]}
                  {profile.workspaceName && <span className="text-muted"> · {profile.workspaceName}</span>}
                </Chip>
              )}
              {profile.createdAt && (
                <Chip icon={CalendarDays} title="Data de criação da conta">
                  Membro desde {formatDate(profile.createdAt)}
                </Chip>
              )}
              {profile.lastSignInAt && (
                <Chip icon={Clock} title="Último login no Hubble">
                  Último acesso {formatDateTime(profile.lastSignInAt)}
                </Chip>
              )}
            </ul>
          </div>
        </div>
      </div>

      <div className="grid gap-5 @4xl/main:grid-cols-2">
        <Card icon={UserRound} title="Dados pessoais" description="Como você aparece no Hubble.">
          <ProfileNameForm fullName={profile.fullName} email={profile.email} />
        </Card>
        <Card
          icon={KeyRound}
          title="Senha"
          description="Ao trocar, os outros dispositivos conectados são desconectados e precisam entrar com a senha nova."
        >
          <ChangePasswordForm />
        </Card>
      </div>
    </>
  );
}

function Chip({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: React.ReactNode }) {
  return (
    <li title={title} className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-1 ring-1 ring-border/60">
      <Icon className="size-3.5 text-accent" aria-hidden />
      <span>{children}</span>
    </li>
  );
}

function Card({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex h-full flex-col gap-5 rounded-2xl bg-surface p-6 shadow-sm">
      <div className="flex min-h-12 items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent/10 text-accent">
          <Icon className="size-4.5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h3 className="text-base font-semibold">{title}</h3>
          <p className="text-sm text-muted">{description}</p>
        </div>
      </div>
      {/* O formulário ocupa o resto do cartão: com os cartões lado a lado, os botões ficam alinhados embaixo. */}
      <div className="flex flex-1 flex-col">{children}</div>
    </div>
  );
}
