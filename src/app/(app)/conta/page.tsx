import { Suspense } from "react";
import type { Metadata } from "next";
import { KeyRound } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { Skeleton } from "@/components/ui/skeleton";
import { ChangePasswordForm } from "@/modules/auth/components/change-password-form";

export const metadata: Metadata = { title: "Minha conta" };

export default function AccountPage() {
  return (
    <section className="space-y-6">
      <Suspense fallback={<Skeleton className="h-96 max-w-xl rounded-xl" />}>
        <AccountContent />
      </Suspense>
    </section>
  );
}

async function AccountContent() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <div className="max-w-xl space-y-4 rounded-xl bg-surface p-5 shadow-sm">
      <div className="space-y-1">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <KeyRound className="size-4 text-accent" aria-hidden />
          Alterar senha
        </h2>
        <p className="text-sm text-muted">
          Conta: <span className="text-foreground">{user?.email ?? "—"}</span>. Ao trocar, os outros dispositivos conectados são desconectados.
        </p>
      </div>
      <ChangePasswordForm />
    </div>
  );
}
