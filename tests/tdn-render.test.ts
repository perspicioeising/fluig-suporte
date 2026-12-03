import { test } from "node:test";
import assert from "node:assert/strict";
import * as cheerio from "cheerio";
import { chunkWikiContent } from "../scripts/ingest/lib/tdn-render";

// Estrutura real de uma página do TDN salva no navegador: abas (macro deck/card) com código cru.
const PAGE = `<div id="main-content" class="wiki-content">
<h2>Configuração</h2>
<div class="deck conf-macro output-block" data-macro-name="deck">
  <ul class="tabs-menu"><li class="menu-item"><a>A partir da 2.0</a></li><li class="menu-item"><a>1.7 até 1.8.2</a></li></ul>
  <div class="deck-cards tabs-pane active-pane">
    <div class="tabs-pane active-pane" label="A partir da 2.0"><p>Altere o standalone.xml:</p>
      <div class="code panel pdl conf-macro output-block" data-macro-name="code"><div class="codeContent panelContent pdl">
        <pre class="syntaxhighlighter-pre" data-syntaxhighlighter-params="brush: xml">&lt;coordinator-environment default-timeout="600"/&gt;</pre>
      </div></div>
    </div>
    <div class="tabs-pane" label="1.7 até 1.8.2"><p>Altere o domain.xml:</p>
      <div class="code panel pdl conf-macro output-block" data-macro-name="code"><div class="codeContent panelContent pdl">
        <pre class="syntaxhighlighter-pre">&lt;subsystem xmlns="urn:jboss:domain:transactions:5.0"&gt;</pre>
      </div></div>
    </div>
  </div>
</div>
</div>`;

test("tdn-render: código cru dentro de abas é importado", () => {
  const text = chunkWikiContent(cheerio.load(PAGE), "Timeout").map((c) => c.content).join("\n");
  assert.match(text, /coordinator-environment default-timeout="600"/);
  assert.match(text, /urn:jboss:domain:transactions:5\.0/);
});

test("tdn-render: cada aba leva o próprio título, e o menu das abas não vira texto solto", () => {
  const text = chunkWikiContent(cheerio.load(PAGE), "Timeout").map((c) => c.content).join("\n");
  assert.match(text, /Aba: A partir da 2\.0\nAltere o standalone\.xml/);
  assert.match(text, /Aba: 1\.7 até 1\.8\.2\nAltere o domain\.xml/);
  assert.equal(text.match(/A partir da 2\.0/g)?.length, 1);
});

test("tdn-render: realce já aplicado (div.line) continua funcionando", () => {
  const html = `<div id="main-content" class="wiki-content"><div class="syntaxhighlighter"><table><tr><td class="code">
    <div class="line">var dataset = DatasetFactory.getDataset("colleague");</div><div class="line">log.info(dataset.rowsCount);</div></td></tr></table></div></div>`;
  const text = chunkWikiContent(cheerio.load(html), "Código").map((c) => c.content).join("\n");
  assert.match(text, /```\nvar dataset = DatasetFactory\.getDataset\("colleague"\);\nlog\.info\(dataset\.rowsCount\);\n```/);
});
