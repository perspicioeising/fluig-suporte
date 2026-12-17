import * as z from "zod";

/**
 * E-mail: espaços nas pontas são removidos e tudo vira minúsculo ANTES de validar. (Antes a validação
 * rodava primeiro, então "Nome@empresa.com " com espaço, comum ao colar ou no autocompletar do celular,
 * era recusado.) O padrão aceita os caracteres especiais permitidos no trecho antes do "@"
 * (. _ + - ' ! # $ % & * / = ? ^ ` { | } ~), exige domínio com ponto e recusa acentos e espaços.
 */
const EMAIL_PATTERN =
  /^(?!\.)(?!.*\.\.)[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}(?<!\.)@(?=.{1,255}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,}$/;

const EMAIL_ERROR = "Informe um e-mail válido, sem espaços nem acentos.";

export const EmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.string().regex(EMAIL_PATTERN, { error: EMAIL_ERROR }));

/**
 * Política de senha única (cadastro, redefinição e troca): 8 a 72 bytes, com letra e número.
 * Maiúsculas, minúsculas, acentos, espaços e símbolos são aceitos. O teto de 72 bytes é o limite do
 * bcrypt usado pelo Supabase; acima disso o servidor recusaria a senha com um erro genérico.
 */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_BYTES = 72;
export const PASSWORD_HINT = "Mínimo de 8 caracteres, com letras e números. Maiúsculas e símbolos são aceitos.";

export const PasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, { error: `A senha deve ter ao menos ${PASSWORD_MIN_LENGTH} caracteres.` })
  .refine((v) => new TextEncoder().encode(v).length <= PASSWORD_MAX_BYTES, {
    error: "A senha é longa demais (máximo de 72 bytes; acentos e símbolos contam mais de 1).",
  })
  .regex(/\p{L}/u, { error: "Inclua ao menos uma letra." })
  .regex(/[0-9]/, { error: "Inclua ao menos um número." });

/** Primeira regra de senha que falhou, ou null se a senha serve. Usado onde não há formulário Zod. */
export function passwordProblem(password: string): string | null {
  const result = PasswordSchema.safeParse(password);
  return result.success ? null : (result.error.issues[0]?.message ?? "Senha inválida.");
}

export const LoginSchema = z.object({
  email: EmailSchema,
  // No login a senha não passa pela política: contas antigas precisam continuar entrando.
  password: z.string().min(1, { error: "Informe a senha." }),
});

/** Nome do usuário (cadastro e Perfil). */
export const NameSchema = z
  .string()
  .trim()
  .min(2, { error: "Informe seu nome." })
  // O nome vira "<nome> - workspace" no cadastro e o banco limita o workspace a 120 caracteres.
  .max(80, { error: "Use até 80 caracteres no nome." });

export const SignupSchema = z.object({
  name: NameSchema,
  email: EmailSchema,
  password: PasswordSchema,
});

export const ForgotPasswordSchema = z.object({ email: EmailSchema });

export const ChangePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, { error: "Informe a senha atual." }),
    newPassword: PasswordSchema,
    confirm: z.string(),
  })
  .refine((v) => v.newPassword === v.confirm, { path: ["confirm"], error: "As senhas não conferem." })
  .refine((v) => v.newPassword !== v.currentPassword, {
    path: ["newPassword"],
    error: "A nova senha deve ser diferente da atual.",
  });

export type AuthFormState =
  | {
      errors?: { name?: string[]; email?: string[]; password?: string[] };
      /** true quando `message` é uma confirmação (ex.: conta criada), não um erro. */
      ok?: boolean;
      message?: string;
    }
  | undefined;

/** Estado dos formulários de recuperação e troca de senha. `ok` troca o aviso de erro por confirmação. */
export type PasswordFormState =
  | {
      ok?: boolean;
      message?: string;
      errors?: { email?: string[]; currentPassword?: string[]; newPassword?: string[]; confirm?: string[] };
    }
  | undefined;
