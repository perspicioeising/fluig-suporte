"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const field = "h-11 w-full rounded-lg bg-surface px-3 text-sm ring-1 ring-border transition placeholder:text-muted focus:ring-2 focus:ring-accent focus:outline-none";

/**
 * O link do convite do Supabase volta com a sessão no fragmento da URL (#access_token=...). O
 * fragmento não chega ao servidor, então a sessão é aplicada aqui no navegador e o fragmento é
 * apagado da barra de endereços logo em seguida. Quem já está logado só troca a senha.
 */
export function SetPasswordForm() {
  const router = useRouter();
  const [ready, setReady] = useState<"checking" | "ok" | "invalid">("checking");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const access = hash.get("access_token");
    const refresh = hash.get("refresh_token");
    const apply = access && refresh ? supabase.auth.setSession({ access_token: access, refresh_token: refresh }) : Promise.resolve(null);
    void apply
      .then(() => {
        if (access) window.history.replaceState(null, "", window.location.pathname);
        return supabase.auth.getUser();
      })
      .then((res) => setReady(res.data.user ? "ok" : "invalid"))
      .catch(() => setReady("invalid"));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 10) return setError("Use pelo menos 10 caracteres.");
    if (password !== confirm) return setError("As senhas não conferem.");
    setSaving(true);
    const { error: err } = await createClient().auth.updateUser({ password });
    setSaving(false);
    if (err) return setError(/weak|pwned|leaked/i.test(err.message) ? "Essa senha é fraca ou já apareceu em vazamentos. Escolha outra." : "Não foi possível salvar a senha. Tente de novo.");
    router.replace("/dashboard");
    router.refresh();
  }

  if (ready === "checking") {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-muted">
        <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> Validando o link…
      </p>
    );
  }
  if (ready === "invalid") {
    return (
      <p className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
        O link expirou ou já foi usado. Peça um novo convite ao responsável pelo cliente, ou entre pela tela de login.
      </p>
    );
  }
  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-3">
      <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Nova senha" aria-label="Nova senha" className={field} />
      <input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Repita a senha" aria-label="Repita a senha" className={field} />
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <button type="submit" disabled={saving} className="h-11 w-full rounded-lg bg-primary text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:opacity-60">
        {saving ? "Salvando..." : "Salvar senha e entrar"}
      </button>
    </form>
  );
}
