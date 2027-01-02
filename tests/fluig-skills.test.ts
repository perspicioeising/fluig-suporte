import { test } from "node:test";
import assert from "node:assert/strict";
import { isKnowledgeFile, parseFrontmatter, splitMarkdown } from "../scripts/ingest/fluig-skills";
import { issueMatches, KNOWN_ISSUES } from "../src/modules/support/known-issues";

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

test("problemas conhecidos: script que não compila aponta a causa no Caused by, sem supor sintaxe ES6", () => {
  const compile = find("script-compile-failed");
  const rhino = find("rhino-es6-syntax");
  // Log real (200-QA): o compilador disse "Invalid return", não é sintaxe ES6.
  const invalidReturn = [
    "Não foi possível compilar os scripts para customização afterTaskCreate.: com.datasul.technology.webdesk.customization.CustomizationException: Não foi possível compilar os scripts para customização afterTaskCreate.",
    "\tat deployment.fluig-server.ear.ecm-ejb.jar//com.datasul.technology.webdesk.customization.JavascriptRunner.eval(JavascriptRunner.java:120)",
    "Caused by: org.mozilla.javascript.EvaluatorException: Invalid return (afterTaskCreate#48)",
    "Caused by: com.datasul.technology.webdesk.customization.CustomizationException: Invalid return (afterTaskCreate#48)",
  ].join("\n");
  assert.equal(issueMatches(compile, invalidReturn), true);
  assert.equal(issueMatches(rhino, invalidReturn), false, "Invalid return não é sintaxe ES6");
  // A mesma falha com mensagem de sintaxe ES6 fica só com a regra do Rhino (não repete).
  const es6 = "Não foi possível compilar os scripts para customização beforeTaskSave.\nCaused by: org.mozilla.javascript.EvaluatorException: missing ; before statement (beforeTaskSave#12)";
  assert.equal(issueMatches(rhino, es6), true);
  assert.equal(issueMatches(compile, es6), false);
  // Erro em tempo de execução (EcmaError) não é compilação nem sintaxe.
  const runtime = "Caused by: org.mozilla.javascript.EcmaError: TypeError: Cannot read property \"value\" from null (workflow.x.beforeStateEntry#23)";
  assert.equal(issueMatches(rhino, runtime), false);
  assert.equal(issueMatches(compile, runtime), false);
  assert.match(compile.reference ?? "", /tdn\.totvs\.com\/display\/fluig\/Eventos\+de\+Processos/);
});
