import { Suspense } from "react";
import * as z from "zod";
import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/modules/auth/components/forgot-password-form";

export const metadata: Metadata = { title: "Esqueci minha senha" };

/** Entrada da URL é não confiável: `erro` só vale como "link" (vindo do callback do e-mail). */
const SearchSchema = z.object({ erro: z.enum(["link"]).optional().catch(undefined) });

export default function ForgotPasswordPage({ searchParams }: PageProps<"/esqueci-senha">) {
  return (
    <Suspense fallback={<ForgotPasswordForm linkExpired={false} />}>
      <Content searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  const erro = Array.isArray(raw.erro) ? raw.erro[0] : raw.erro;
  const { erro: parsed } = SearchSchema.parse({ erro });
  return <ForgotPasswordForm linkExpired={parsed === "link"} />;
}
