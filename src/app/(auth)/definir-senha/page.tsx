import type { Metadata } from "next";
import { SetPasswordForm } from "./set-password-form";

export const metadata: Metadata = { title: "Definir senha" };

/** Primeiro acesso de quem foi convidado para um cliente (ou redefinição de senha). */
export default function SetPasswordPage() {
  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">Definir senha</h1>
        <p className="text-sm text-muted">Crie a senha de acesso. Depois você entra direto no Fluig Hubble.</p>
      </div>
      <SetPasswordForm />
    </div>
  );
}
