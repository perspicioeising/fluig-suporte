import { test } from "node:test";
import assert from "node:assert/strict";
import { KNOWN_ISSUES } from "@/modules/support/known-issues";
import { officialSolution, referenceTitle } from "@/modules/support/solutions-types";

test("título do procedimento a partir da URL (Central, TDN e Agent Skills)", () => {
  assert.equal(
    referenceTitle("https://centraldeatendimento.totvs.com/hc/pt-br/articles/56867176234899-Fluig-Plataforma-BPM-Autentica%C3%A7%C3%A3o-em-WS-com-identity"),
    "Fluig - Plataforma - BPM - Autenticação em WS com identity",
  );
  assert.equal(referenceTitle("https://centraldeatendimento.totvs.com/hc/pt-br/articles/27663436384663"), "Procedimento na Central de Atendimento TOTVS");
  assert.equal(referenceTitle("https://tdn.totvs.com/display/fluig/hAPI"), "hAPI");
  assert.equal(referenceTitle("https://tdn.totvs.com/display/fluig/Como+aumentar+o+limite+de+upload+da+plataforma"), "Como aumentar o limite de upload da plataforma");
  assert.equal(referenceTitle("https://tdn.totvs.com/pages/viewpage.action?pageId=198955678"), "Página oficial no TDN");
  assert.equal(referenceTitle("https://github.com/totvs/fluig-agent-skills/blob/main/rules/x.md"), "Regra oficial (Agent Skills Fluig, TOTVS)");
});

test("regra com procedimento oficial usa ele como artigo; sem procedimento, fica para a busca", () => {
  const identity = KNOWN_ISSUES.find((i) => i.id === "identity-ws-auth-401")!;
  const sol = officialSolution(identity)!;
  assert.equal(sol.url, identity.reference);
  assert.match(sol.title, /Autenticação em WS com identity/);
  assert.equal(officialSolution({ id: "x" }), null);
});

test("todo procedimento do catálogo gera um título específico", () => {
  for (const i of KNOWN_ISSUES.filter((k) => k.reference)) {
    const t = officialSolution(i)!.title;
    assert.ok(!/^(Procedimento na Central|Página oficial no TDN|Procedimento oficial)$/.test(t), `${i.id}: título genérico`);
    assert.ok(t.length > 3, i.id);
    assert.ok(!/%[0-9A-F]{2}/i.test(t), `${i.id}: ${t}`);
  }
});
