import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { displayName, initialsOf } from "@/modules/profile/display";
import { NameSchema } from "@/modules/auth/schemas";

describe("exibição do perfil", () => {
  test("usa o nome cadastrado, sem espaços sobrando", () => {
    assert.equal(displayName("  Bruno   Santos ", "b.hsantos@totvs.com.br"), "Bruno Santos");
  });

  test("sem nome, usa a parte do e-mail antes do @", () => {
    assert.equal(displayName(null, "b.hsantos@totvs.com.br"), "b.hsantos");
    assert.equal(displayName("   ", "ana@x.com"), "ana");
  });

  test("iniciais do primeiro e do último nome", () => {
    assert.equal(initialsOf("Bruno Henrique Santos"), "BS");
    assert.equal(initialsOf("Bruno"), "B");
    assert.equal(initialsOf("b.hsantos"), "BH");
    assert.equal(initialsOf("élcio ávila"), "ÉÁ");
    assert.equal(initialsOf("  "), "?");
  });

  test("nome do perfil segue a mesma regra do cadastro", () => {
    assert.equal(NameSchema.safeParse("B").success, false);
    assert.equal(NameSchema.safeParse("x".repeat(81)).success, false);
    assert.equal(NameSchema.parse("  Bruno Santos  "), "Bruno Santos");
  });
});
