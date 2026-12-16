import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { describeChangePasswordError, describeResetError, describeSignupError } from "@/modules/auth/errors";
import { safeNextPath } from "@/modules/auth/redirect";
import { ChangePasswordSchema, EmailSchema, LoginSchema, SignupSchema, passwordProblem } from "@/modules/auth/schemas";

describe("e-mail", () => {
  test("remove espaços das pontas e converte para minúsculas antes de validar", () => {
    assert.equal(EmailSchema.parse("  Bruno.Santos@TOTVS.com.br "), "bruno.santos@totvs.com.br");
    assert.equal(EmailSchema.parse("Nome@Empresa.com\t"), "nome@empresa.com");
  });

  test("aceita os caracteres especiais permitidos antes do @", () => {
    for (const ok of ["o'brien@totvs.com.br", "a+b@totvs.com.br", "a_b-c.d@totvs.com.br", "a!b@totvs.com.br", "a&b@totvs.com.br", "a=b@totvs.com.br", "x@sub.dominio.com.br"]) {
      assert.equal(EmailSchema.safeParse(ok).success, true, ok);
    }
  });

  test("recusa endereços malformados, com acento ou espaço no meio", () => {
    for (const bad of ["", "semarroba", "a@b", "@totvs.com.br", "joão@totvs.com.br", "a b@totvs.com.br", "a..b@totvs.com.br", ".a@totvs.com.br", "a.@totvs.com.br", "a@-totvs.com.br", "a@totvs..com"]) {
      assert.equal(EmailSchema.safeParse(bad).success, false, JSON.stringify(bad));
    }
  });
});

describe("senha", () => {
  test("aceita maiúsculas, acentos, espaços e símbolos", () => {
    for (const ok of ["Senha@Forte1", "SENHAFORTE1", "Sênha#Fórte9", "Senha Forte 1", "a1!@#$%^&*()_+-=[]{};:,.<>?/|~`'\"\\"]) {
      assert.equal(passwordProblem(ok), null, ok);
    }
  });

  test("diz qual regra falhou", () => {
    assert.match(passwordProblem("Ab1") ?? "", /ao menos 8/);
    assert.match(passwordProblem("12345678") ?? "", /letra/);
    assert.match(passwordProblem("Senha@Forte") ?? "", /número/);
  });

  test("recusa mais de 72 bytes (limite do bcrypt), contando acentos como 2 bytes", () => {
    assert.equal(passwordProblem("a1" + "b".repeat(70)), null);
    assert.match(passwordProblem("a1" + "b".repeat(71)) ?? "", /longa demais/);
    assert.match(passwordProblem("a1" + "é".repeat(36)) ?? "", /longa demais/);
  });
});

describe("cadastro e login", () => {
  test("cadastro normaliza o e-mail e mantém a senha exatamente como digitada", () => {
    const r = SignupSchema.parse({ name: "  Ana  ", email: " Ana.Silva@TOTVS.com.br ", password: " Senha@Forte1 " });
    assert.equal(r.email, "ana.silva@totvs.com.br");
    assert.equal(r.name, "Ana");
    assert.equal(r.password, " Senha@Forte1 ");
  });

  test("nome acima de 80 caracteres é recusado (o banco limita o workspace a 120)", () => {
    assert.equal(SignupSchema.safeParse({ name: "a".repeat(81), email: "a@totvs.com.br", password: "Senha@Forte1" }).success, false);
    assert.equal(SignupSchema.safeParse({ name: "a".repeat(80), email: "a@totvs.com.br", password: "Senha@Forte1" }).success, true);
  });

  test("login aceita e-mail com maiúsculas e não aplica a política de senha", () => {
    const r = LoginSchema.parse({ email: "Ana@TOTVS.com.br", password: "x" });
    assert.equal(r.email, "ana@totvs.com.br");
  });
});

describe("troca de senha", () => {
  const base = { currentPassword: "Antiga@123", newPassword: "Nova@Senha9", confirm: "Nova@Senha9" };

  test("aceita quando tudo confere", () => {
    assert.equal(ChangePasswordSchema.safeParse(base).success, true);
  });

  test("recusa confirmação diferente e nova senha igual à atual", () => {
    const diff = ChangePasswordSchema.safeParse({ ...base, confirm: "outra" });
    assert.equal(diff.success, false);
    assert.deepEqual(diff.error?.issues.map((i) => i.path[0]), ["confirm"]);
    const same = ChangePasswordSchema.safeParse({ ...base, newPassword: "Antiga@123", confirm: "Antiga@123" });
    assert.equal(same.success, false);
    assert.deepEqual(same.error?.issues.map((i) => i.path[0]), ["newPassword"]);
  });
});

describe("mensagens de erro do Supabase", () => {
  test("senha fraca para a política do projeto explica o motivo", () => {
    assert.match(describeSignupError({ code: "weak_password", reasons: ["characters"] }), /maiúsculas e minúsculas, números e símbolos/);
    assert.match(describeSignupError({ code: "weak_password", reasons: ["length", "pwned"] }), /curta demais e já apareceu em vazamentos/);
    assert.match(describeSignupError({ code: "weak_password" }), /fraca/);
  });

  test("limite de envios vira aviso de espera, em qualquer fluxo", () => {
    for (const e of [{ code: "over_email_send_rate_limit" }, { status: 429 }]) {
      assert.match(describeSignupError(e), /Aguarde/);
      assert.match(describeResetError(e), /Aguarde/);
      assert.match(describeChangePasswordError(e), /Aguarde/);
    }
  });

  test("e-mail já cadastrado não confirma que a conta existe", () => {
    const msg = describeSignupError({ code: "user_already_exists" });
    assert.doesNotMatch(msg, /já existe|já está cadastrado/i);
    assert.match(msg, /Esqueci minha senha/);
  });

  test("erro desconhecido cai numa mensagem genérica sem vazar detalhes", () => {
    assert.doesNotMatch(describeSignupError({ message: "Database error saving new user" }), /Database/);
    assert.match(describeChangePasswordError({ code: "same_password" }), /diferente da atual/);
  });
});

describe("destino pós-link (?next=)", () => {
  test("aceita só caminho interno", () => {
    assert.equal(safeNextPath("/definir-senha"), "/definir-senha");
    for (const bad of ["https://evil.com", "//evil.com", "/\\evil.com", "evil", "", null, undefined]) {
      assert.equal(safeNextPath(bad), null, String(bad));
    }
    assert.equal(safeNextPath("//x", "/dashboard"), "/dashboard");
  });
});
