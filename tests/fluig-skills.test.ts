import { test } from "node:test";
import assert from "node:assert/strict";
import { isKnowledgeFile, parseFrontmatter, splitMarkdown } from "../scripts/ingest/fluig-skills";
import { KNOWN_ISSUES } from "../src/modules/support/known-issues";

test("fluig-skills: importa só conhecimento (context e skills), não instruções de agente nem CI", () => {
  assert.equal(isKnowledgeFile("context/architecture.md"), true);
  assert.equal(isKnowledgeFile("skills/fluig-scaffolding-widget/SKILL.md"), true);
  assert.equal(isKnowledgeFile("skills/fluig-review/references/regras.md"), true);
  assert.equal(isKnowledgeFile("AGENTS.md"), false);
  assert.equal(isKnowledgeFile("CLAUDE.md"), false);
  assert.equal(isKnowledgeFile("README.md"), false);
  assert.equal(isKnowledgeFile(".github/workflows/ci.yml"), false);
  assert.equal(isKnowledgeFile("examples/widget/view.ftl"), false);
});

test("fluig-skills: frontmatter da skill vira nome e descrição", () => {
  const r = parseFrontmatter("---\nname: fluig-scaffolding-dataset\ndescription: \"Cria dataset avançado\"\n---\n# Título\ntexto");
  assert.equal(r.name, "fluig-scaffolding-dataset");
  assert.equal(r.description, "Cria dataset avançado");
  assert.equal(r.body, "# Título\ntexto");
  assert.equal(parseFrontmatter("# Sem frontmatter").body, "# Sem frontmatter");
});

test("fluig-skills: quebra por títulos sem cortar bloco de código", () => {
  const md = "# Arquivo\nIntro\n## Dataset\nTexto A\n```js\n## isto é código\nvar x = 1;\n```\n### Constraints\nTexto B";
  const parts = splitMarkdown(md);
  assert.deepEqual(parts.map((p) => p.heading), [[], ["Dataset"], ["Dataset", "Constraints"]]);
  assert.match(parts[1].text, /## isto é código/);
  assert.equal(parts[2].text, "Texto B");
});

const find = (id: string) => KNOWN_ISSUES.find((i) => i.id === id)!;

test("problemas conhecidos: DOCTYPE no descritor quebra o deploy", () => {
  const issue = find("deploy-xml-doctype");
  assert.ok(issue.pattern.test("ERROR [WCM] wcmapplicationcenter.unableToParseFile: web.xml"));
  assert.ok(issue.pattern.test("SAXParseException: DOCTYPE is disallowed when the feature \"http://apache.org/xml/features/disallow-doctype-decl\" set to true"));
  assert.equal(issue.pattern.test("Arquivo web.xml lido com sucesso"), false);
});

test("problemas conhecidos: values[i].coluna no servidor e sintaxe ES6 no Rhino", () => {
  const values = find("dataset-server-values-field");
  assert.ok(values.pattern.test('InternalError: Java class "[Ljava.lang.Object;" has no public instance field or method named "nome".'));
  const rhino = find("rhino-es6-syntax");
  assert.ok(rhino.pattern.test("org.mozilla.javascript.EvaluatorException: missing ; before statement (ds_clientes#12)"));
  assert.ok(rhino.pattern.test("EvaluatorException: syntax error (ds_teste#3)"));
  // Erro de sintaxe de SQL não é Rhino.
  assert.equal(rhino.pattern.test('ERROR: syntax error at or near "FROM"'), false);
});
