import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { AVATAR_HUES, avatarHue, displayName, initialsOf } from "@/modules/profile/display";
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

describe("cor do avatar", () => {
  test("estável por nome, sem diferenciar maiúsculas, e sempre da paleta", () => {
    assert.equal(avatarHue("Bruno Eising"), avatarHue("  bruno eising "));
    const names = ["Bruno Eising", "Fernando Zimmermann", "caliane.z@totvs.com.br", "ABNER DE ASSIS", "Alexandre", "jonathan.hsantos", "leandro.rcarvalho", "Tiago"];
    for (const n of names) assert.ok((AVATAR_HUES as readonly number[]).includes(avatarHue(n)), n);
    // Nomes diferentes se espalham pela paleta (não caem todos na mesma cor).
    assert.ok(new Set(names.map(avatarHue)).size >= 4);
  });
});

