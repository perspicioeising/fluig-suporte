var HubblePainel = SuperWidget.extend({
  tab: "assistente",
  assistantTurns: null,
  logTurns: null,
  logResult: null,
  monitoring: null,
  busy: false,

  bindings: {
    local: {
      "hb-tab": ["click_selectTab"],
      "hb-ask": ["click_askAssistant"],
      "hb-ask-input": ["keydown_onAskKey"],
      "hb-suggest": ["click_useSuggestion"],
      "hb-new": ["click_newConversation"],
      "hb-file": ["change_pickLogFile"],
      "hb-download": ["click_downloadLog"],
      "hb-log-ask": ["click_askLog"],
      "hb-log-input": ["keydown_onLogKey"],
      "hb-log-suggest": ["click_useLogSuggestion"],
      "hb-refresh": ["click_refreshMonitoring"],
    },
    global: {},
  },

  init: function () {
    this.assistantTurns = [];
    this.logTurns = [];
    this.renderAssistant();
    this.renderLogIdle();
  },

  /* ------------------------------- navegação ------------------------------- */

  selectTab: function (el, ev) {
    if (ev) ev.preventDefault();
    const tab = el.getAttribute("data-hb-tab");
    this.tab = tab;
    const root = this.root();
    root.querySelectorAll("[data-hb-tab]").forEach((item) => {
      const active = item.getAttribute("data-hb-tab") === tab;
      item.parentElement.classList.toggle("active", active);
      item.setAttribute("aria-selected", active ? "true" : "false");
    });
    root.querySelectorAll("[data-hb-pane]").forEach((pane) => {
      pane.hidden = pane.getAttribute("data-hb-pane") !== tab;
    });
    if (tab === "monitoramento" && !this.monitoring) this.refreshMonitoring();
  },

  root: function () {
    return document.getElementById("HubblePainel_" + this.instanceId);
  },

  part: function (name) {
    return this.root().querySelector('[data-hb-part="' + name + '"]');
  },

  /* ------------------------------ Assistente IA ----------------------------- */

  renderAssistant: function () {
    const list = this.part("assistant-messages");
    if (this.assistantTurns.length === 0) {
      list.innerHTML = Mustache.render(TEMPLATES.empty, {
        title: TEXT.assistantEmptyTitle,
        text: TEXT.assistantEmptyText,
        suggestions: ASSISTANT_SUGGESTIONS.map((s) => ({ text: s })),
        attr: "data-hb-suggest",
      });
      return;
    }
    list.innerHTML = this.assistantTurns.map((t) => renderTurn(t)).join("");
    list.scrollTop = list.scrollHeight;
  },

  useSuggestion: function (el) {
    this.part("assistant-input").value = el.getAttribute("data-text");
    this.askAssistant();
  },

  onAskKey: function (el, ev) {
    if (ev.key === "Enter" && !ev.shiftKey) {
      ev.preventDefault();
      this.askAssistant();
    }
  },

  newConversation: function () {
    if (this.busy) return;
    this.assistantTurns = [];
    this.renderAssistant();
    this.part("assistant-input").focus();
  },

  askAssistant: async function () {
    const input = this.part("assistant-input");
    const question = input.value.trim();
    if (question.length < 2 || this.busy) return;
    const history = this.assistantTurns.filter((t) => !t.error && !t.pending).map((t) => ({ role: t.role, content: t.content }));
    input.value = "";
    this.assistantTurns.push({ role: "user", content: question });
    const pending = { role: "assistant", content: "", pending: true };
    this.assistantTurns.push(pending);
    this.setBusy(true);
    this.renderAssistant();
    try {
      const res = await callHubble("assistente", { message: question, history: history.slice(-10) });
      pending.content = res.answer;
      pending.sources = res.sources || [];
    } catch (err) {
      pending.error = true;
      pending.content = errorText(err);
    } finally {
      pending.pending = false;
      this.setBusy(false);
      this.renderAssistant();
    }
  },

  setBusy: function (busy) {
    this.busy = busy;
    this.root()
      .querySelectorAll("[data-hb-ask], [data-hb-log-ask], [data-hb-new]")
      .forEach((btn) => {
        btn.disabled = busy;
      });
  },

  /* ---------------------------- Analisador de logs --------------------------- */

  renderLogIdle: function () {
    this.part("log-result").innerHTML = "";
    this.part("log-chat").hidden = true;
  },

  pickLogFile: function (el) {
    const file = el.files && el.files[0];
    el.value = "";
    if (file) this.analyzeLog(file);
  },

  downloadLog: async function () {
    if (this.busy) return;
    this.setLogStatus(TEXT.logDownloading, null);
    this.setBusy(true);
    try {
      const file = await HubbleLogEngine.downloadFromFluig(WCMAPI.getServerURL(), (bytes) => {
        this.setLogStatus(TEXT.logDownloading + " " + formatBytes(bytes), null);
      });
      this.setBusy(false);
      await this.analyzeLog(file);
    } catch (err) {
      this.setBusy(false);
      const msg = err && err.message === "forbidden" ? TEXT.logDownloadForbidden : TEXT.logDownloadUnavailable;
      this.setLogStatus(null, null);
      FLUIGC.toast({ title: "", message: msg, type: "warning" });
    }
  },

  setLogStatus: function (text, fraction) {
    const status = this.part("log-status");
    if (!text) {
      status.hidden = true;
      status.innerHTML = "";
      return;
    }
    status.hidden = false;
    const pct = fraction === null ? 100 : Math.round(fraction * 100);
    status.innerHTML = Mustache.render(TEMPLATES.progress, { text: text, pct: pct, striped: fraction === null });
  },

  analyzeLog: async function (file) {
    if (this.busy) return;
    this.setBusy(true);
    this.logTurns = [];
    this.part("log-chat").hidden = true;
    this.part("log-result").innerHTML = "";
    this.setLogStatus(TEXT.logReading + " " + file.name, 0);
    try {
      this.logResult = await HubbleLogEngine.analyze(file, (f) => this.setLogStatus(TEXT.logReading + " " + file.name, f));
      this.setLogStatus(null, null);
      this.renderLogResult();
      this.renderLogChat();
      this.part("log-chat").hidden = false;
    } catch (err) {
      this.setLogStatus(null, null);
      FLUIGC.toast({ title: "", message: TEXT.logReadError, type: "danger" });
    } finally {
      this.setBusy(false);
    }
  },

  renderLogResult: function () {
    const r = this.logResult;
    const s = r.summary;
    const counts = s.counts || {};
    const restarts = (s.availability && s.availability.restarts) || [];
    this.part("log-result").innerHTML = Mustache.render(TEMPLATES.logResult, {
      fileName: r.fileName,
      size: formatBytes(r.fileSize),
      period: HubbleLogEngine.formatTime(s.firstEpochMs) + " → " + HubbleLogEngine.formatTime(s.lastEpochMs),
      cards: [
        { label: TEXT.logEvents, value: formatNumber(s.totalEvents) },
        { label: TEXT.logErrors, value: formatNumber((counts.ERROR || 0) + (counts.FATAL || 0)), tone: "text-danger" },
        { label: TEXT.logWarnings, value: formatNumber(counts.WARN || 0), tone: "text-warning" },
        { label: TEXT.logRestarts, value: formatNumber(restarts.length) },
      ],
      hasFindings: r.findings.length > 0,
      findings: r.findings.map((f) => ({
        title: f.issue.title,
        count: formatNumber(f.count),
        hint: f.issue.hint,
        severity: SEVERITY[f.issue.severity].label,
        tone: SEVERITY[f.issue.severity].tone,
        checks: (f.issue.checks || []).map((c) => ({ text: c })),
        reference: f.issue.reference || null,
        when: HubbleLogEngine.formatTime(f.firstEpochMs),
      })),
      hasGroups: s.errorGroups.length > 0,
      groups: s.errorGroups.slice(0, 10).map((g) => ({ count: formatNumber(g.count), level: g.level, sample: g.sample.slice(0, 220) })),
      hasSlow: r.slowOperations.length > 0,
      slow: r.slowOperations.slice(0, 5).map((o) => ({ name: o.name, max: o.maxSeconds, count: formatNumber(o.count) })),
      text: TEXT,
    });
  },

  renderLogChat: function () {
    const list = this.part("log-messages");
    if (this.logTurns.length === 0) {
      list.innerHTML = Mustache.render(TEMPLATES.empty, {
        title: TEXT.logChatTitle,
        text: TEXT.logChatText,
        suggestions: HubbleLogEngine.suggestions(this.logResult).map((q) => ({ text: q })),
        attr: "data-hb-log-suggest",
      });
      return;
    }
    list.innerHTML = this.logTurns.map((t) => renderTurn(t)).join("");
    list.scrollTop = list.scrollHeight;
  },

  useLogSuggestion: function (el) {
    this.part("log-input").value = el.getAttribute("data-text");
    this.askLog();
  },

  onLogKey: function (el, ev) {
    if (ev.key === "Enter" && !ev.shiftKey) {
      ev.preventDefault();
      this.askLog();
    }
  },

  askLog: async function () {
    const input = this.part("log-input");
    const question = input.value.trim();
    if (question.length < 2 || this.busy || !this.logResult) return;
    const history = this.logTurns.filter((t) => !t.error && !t.pending).map((t) => ({ role: t.role, content: t.content }));
    input.value = "";
    this.logTurns.push({ role: "user", content: question });
    const pending = { role: "assistant", content: "", pending: true };
    this.logTurns.push(pending);
    this.setBusy(true);
    this.renderLogChat();
    try {
      const context = HubbleLogEngine.chatContext(this.logResult, question);
      const res = await callHubble("log", { message: question, history: history.slice(-10), context: context });
      pending.content = res.answer;
      pending.sources = res.sources || [];
    } catch (err) {
      pending.error = true;
      pending.content = errorText(err);
    } finally {
      pending.pending = false;
      this.setBusy(false);
      this.renderLogChat();
    }
  },

  /* ------------------------------- Monitoramento ------------------------------ */

  refreshMonitoring: async function () {
    const box = this.part("monitoring");
    const btn = this.root().querySelector("[data-hb-refresh]");
    btn.disabled = true;
    if (!this.monitoring) box.innerHTML = Mustache.render(TEMPLATES.loading, { text: TEXT.monLoading });
    try {
      const res = await callHubble("monitoramento", null);
      this.monitoring = res.monitoring;
      this.renderMonitoring();
    } catch (err) {
      box.innerHTML = Mustache.render(TEMPLATES.error, { text: errorText(err) });
    } finally {
      btn.disabled = false;
    }
  },

  renderMonitoring: function () {
    const m = this.monitoring;
    const status = STATUS[m.status] || STATUS.ok;
    const disk = m.disk.days !== null
      ? TEXT.monDiskFull.replace("{dias}", String(m.disk.days)).replace("{cresce}", formatBytes(m.disk.growthPerDay))
      : m.disk.note === "estavel"
        ? TEXT.monDiskStable
        : TEXT.monDiskUnknown;
    this.part("monitoring").innerHTML = Mustache.render(TEMPLATES.monitoring, {
      environment: m.environment,
      statusLabel: status.label,
      statusTone: status.tone,
      collected: TEXT.monCollected.replace("{hora}", new Date(m.collectedAt).toLocaleString()),
      node: m.clusterNode,
      health: m.health ? (m.health.ok ? TEXT.monHealthOk.replace("{ms}", String(m.health.ms)) : TEXT.monHealthDown) : "—",
      healthTone: m.health && m.health.ok ? "" : "text-danger",
      kpis: [
        { label: TEXT.monUsers, value: formatNumber(m.kpis.users) },
        { label: TEXT.monThreads, value: formatNumber(m.kpis.threads) + (m.kpis.threadsPeak ? " / " + formatNumber(m.kpis.threadsPeak) : "") },
        { label: TEXT.monUptime, value: formatDuration(m.kpis.uptimeMs) },
      ],
      gauges: m.gauges.map((g) => ({
        label: g.label,
        pct: g.pct,
        width: Math.min(100, Math.max(0, g.pct)),
        detail: formatBytes(g.used) + " / " + formatBytes(g.max),
        bar: g.pct >= 90 ? "progress-bar-danger" : g.pct >= 80 ? "progress-bar-warning" : "progress-bar-success",
      })),
      hasAlerts: m.alerts.length > 0,
      alerts: m.alerts.map((a) => ({ title: a.title, detail: a.detail, box: SEVERITY[a.severity].alert, severity: SEVERITY[a.severity].label })),
      hasServices: m.services.length > 0,
      services: m.services.map((s) => ({ label: s.label, state: SERVICE[s.status].label, tone: SERVICE[s.status].tone })),
      hasLicenses: m.licenses.length > 0,
      licenses: m.licenses.map((l) => ({ tenant: l.tenantId === null ? "—" : l.tenantId, active: formatNumber(l.activeUsers), total: formatNumber(l.total) })),
      disk: disk,
      hasTrend: m.trend.length > 1,
      heapChart: sparkline(m.trend.map((p) => p.heapPct), 100),
      diskChart: sparkline(m.trend.map((p) => p.diskPct), 100),
      usersChart: sparkline(m.trend.map((p) => p.users), null),
      text: TEXT,
    });
  },
});

/* =============================== fora do .extend =============================== */

const TEXT = {
  assistantEmptyTitle: "[=i18n.getTranslation('hubble.assistant.emptyTitle')]",
  assistantEmptyText: "[=i18n.getTranslation('hubble.assistant.emptyText')]",
  thinking: "[=i18n.getTranslation('hubble.thinking')]",
  sources: "[=i18n.getTranslation('hubble.sources')]",
  errorGeneric: "[=i18n.getTranslation('hubble.error.generic')]",
  errorService: "[=i18n.getTranslation('hubble.error.service')]",
  logDownloading: "[=i18n.getTranslation('hubble.log.downloading')]",
  logDownloadForbidden: "[=i18n.getTranslation('hubble.log.downloadForbidden')]",
  logDownloadUnavailable: "[=i18n.getTranslation('hubble.log.downloadUnavailable')]",
  logReading: "[=i18n.getTranslation('hubble.log.reading')]",
  logReadError: "[=i18n.getTranslation('hubble.log.readError')]",
  logEvents: "[=i18n.getTranslation('hubble.log.events')]",
  logErrors: "[=i18n.getTranslation('hubble.log.errors')]",
  logWarnings: "[=i18n.getTranslation('hubble.log.warnings')]",
  logRestarts: "[=i18n.getTranslation('hubble.log.restarts')]",
  logFindings: "[=i18n.getTranslation('hubble.log.findings')]",
  logNoFindings: "[=i18n.getTranslation('hubble.log.noFindings')]",
  logHowTo: "[=i18n.getTranslation('hubble.log.howTo')]",
  logReference: "[=i18n.getTranslation('hubble.log.reference')]",
  logFirstSeen: "[=i18n.getTranslation('hubble.log.firstSeen')]",
  logGroups: "[=i18n.getTranslation('hubble.log.groups')]",
  logSlow: "[=i18n.getTranslation('hubble.log.slow')]",
  logChatTitle: "[=i18n.getTranslation('hubble.log.chatTitle')]",
  logChatText: "[=i18n.getTranslation('hubble.log.chatText')]",
  monLoading: "[=i18n.getTranslation('hubble.mon.loading')]",
  monCollected: "[=i18n.getTranslation('hubble.mon.collected')]",
  monNode: "[=i18n.getTranslation('hubble.mon.node')]",
  monHealth: "[=i18n.getTranslation('hubble.mon.health')]",
  monHealthOk: "[=i18n.getTranslation('hubble.mon.healthOk')]",
  monHealthDown: "[=i18n.getTranslation('hubble.mon.healthDown')]",
  monUsers: "[=i18n.getTranslation('hubble.mon.users')]",
  monThreads: "[=i18n.getTranslation('hubble.mon.threads')]",
  monUptime: "[=i18n.getTranslation('hubble.mon.uptime')]",
  monResources: "[=i18n.getTranslation('hubble.mon.resources')]",
  monAlerts: "[=i18n.getTranslation('hubble.mon.alerts')]",
  monNoAlerts: "[=i18n.getTranslation('hubble.mon.noAlerts')]",
  monServices: "[=i18n.getTranslation('hubble.mon.services')]",
  monLicenses: "[=i18n.getTranslation('hubble.mon.licenses')]",
  monTenant: "[=i18n.getTranslation('hubble.mon.tenant')]",
  monActive: "[=i18n.getTranslation('hubble.mon.active')]",
  monTotal: "[=i18n.getTranslation('hubble.mon.total')]",
  monDisk: "[=i18n.getTranslation('hubble.mon.disk')]",
  monDiskFull: "[=i18n.getTranslation('hubble.mon.diskFull')]",
  monDiskStable: "[=i18n.getTranslation('hubble.mon.diskStable')]",
  monDiskUnknown: "[=i18n.getTranslation('hubble.mon.diskUnknown')]",
  monTrend: "[=i18n.getTranslation('hubble.mon.trend')]",
  monHeap: "[=i18n.getTranslation('hubble.mon.heap')]",
  monDiskUse: "[=i18n.getTranslation('hubble.mon.diskUse')]",
};

const ASSISTANT_SUGGESTIONS = [
  "[=i18n.getTranslation('hubble.assistant.suggestion1')]",
  "[=i18n.getTranslation('hubble.assistant.suggestion2')]",
  "[=i18n.getTranslation('hubble.assistant.suggestion3')]",
];

const SEVERITY = {
  alta: { label: "[=i18n.getTranslation('hubble.severity.high')]", tone: "label-danger", alert: "alert-danger" },
  media: { label: "[=i18n.getTranslation('hubble.severity.medium')]", tone: "label-warning", alert: "alert-warning" },
  baixa: { label: "[=i18n.getTranslation('hubble.severity.low')]", tone: "label-default", alert: "alert-info" },
};

const STATUS = {
  ok: { label: "[=i18n.getTranslation('hubble.status.ok')]", tone: "label-success" },
  atencao: { label: "[=i18n.getTranslation('hubble.status.warning')]", tone: "label-warning" },
  critico: { label: "[=i18n.getTranslation('hubble.status.critical')]", tone: "label-danger" },
};

const SERVICE = {
  ok: { label: "[=i18n.getTranslation('hubble.service.ok')]", tone: "text-success" },
  falha: { label: "[=i18n.getTranslation('hubble.service.down')]", tone: "text-danger" },
  "nao-monitorado": { label: "[=i18n.getTranslation('hubble.service.notMonitored')]", tone: "text-muted" },
};

/** Chama a API do Fluig Hubble pelo dataset dsHubble (server-side; o token fica no Cadastro de Serviços). */
function callHubble(acao, payload) {
  return new Promise((resolve, reject) => {
    const constraints = [DatasetFactory.createConstraint("acao", acao, acao, ConstraintType.MUST)];
    if (payload) {
      const json = JSON.stringify(payload);
      constraints.push(DatasetFactory.createConstraint("payload", json, json, ConstraintType.MUST));
    }
    DatasetFactory.getDataset("dsHubble", null, constraints, null, {
      success: (ds) => {
        try {
          const row = ds && ds.values && ds.values[0];
          if (!row) throw new Error(TEXT.errorService);
          if (row.ERROR) throw new Error(String(row.ERROR));
          const data = JSON.parse(row.RESULT);
          if (!data.ok) throw new Error(data.error || TEXT.errorService);
          resolve(data);
        } catch (err) {
          reject(err);
        }
      },
      error: () => reject(new Error(TEXT.errorService)),
    });
  });
}

function errorText(err) {
  return (err && err.message) || TEXT.errorGeneric;
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Markdown simples e seguro: o texto é escapado antes; só links http(s) viram âncoras. */
function markdownToHtml(md, sources) {
  const blocks = String(md || "").split(/```/);
  return blocks
    .map((block, i) => {
      if (i % 2 === 1) {
        const body = block.replace(/^[\w+-]*\n/, "");
        return "<pre class=\"hubble-code\"><code>" + escapeHtml(body.replace(/\n$/, "")) + "</code></pre>";
      }
      const lines = escapeHtml(block).split("\n");
      const out = [];
      let list = null;
      const flush = () => {
        if (list) out.push("<" + list.tag + ">" + list.items.join("") + "</" + list.tag + ">");
        list = null;
      };
      lines.forEach((raw) => {
        const line = raw.trimEnd();
        const ul = /^\s*[-*]\s+(.*)$/.exec(line);
        const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
        const h = /^(#{1,4})\s+(.*)$/.exec(line);
        if (ul || ol) {
          const tag = ul ? "ul" : "ol";
          if (!list || list.tag !== tag) {
            flush();
            list = { tag: tag, items: [] };
          }
          list.items.push("<li>" + inline((ul || ol)[1], sources) + "</li>");
          return;
        }
        flush();
        if (h) out.push("<p class=\"hubble-heading\"><strong>" + inline(h[2], sources) + "</strong></p>");
        else if (line.trim()) out.push("<p>" + inline(line, sources) + "</p>");
      });
      flush();
      return out.join("");
    })
    .join("");
}

function inline(text, sources) {
  return text
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\[(\d{1,2})\]/g, (all, n) => {
      const src = (sources || []).find((s) => String(s.index) === n);
      return src && /^https?:\/\//.test(src.url)
        ? "<a href=\"" + escapeHtml(src.url) + "\" target=\"_blank\" rel=\"noopener noreferrer\" title=\"" + escapeHtml(src.title) + "\"><sup>[" + n + "]</sup></a>"
        : all;
    })
    .replace(/(^|\s)(https?:\/\/[^\s<]+)/g, (all, sp, url) => sp + "<a href=\"" + url + "\" target=\"_blank\" rel=\"noopener noreferrer\">" + url + "</a>");
}

function renderTurn(turn) {
  if (turn.role === "user") return Mustache.render(TEMPLATES.user, { content: turn.content });
  if (turn.pending) return Mustache.render(TEMPLATES.thinking, { text: TEXT.thinking });
  const cited = (turn.sources || []).filter((s) => s.cited);
  return Mustache.render(TEMPLATES.answer, {
    html: turn.error ? "<p class=\"text-danger\">" + escapeHtml(turn.content) + "</p>" : markdownToHtml(turn.content, turn.sources),
    hasSources: cited.length > 0,
    sourcesLabel: TEXT.sources,
    sources: cited.map((s) => ({ index: s.index, title: s.title, url: /^https?:\/\//.test(s.url) ? s.url : "#" })),
  });
}

function formatNumber(n) {
  return n === null || n === undefined ? "—" : Number(n).toLocaleString();
}

function formatBytes(bytes) {
  if (bytes === null || bytes === undefined || !isFinite(bytes)) return "—";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = Math.abs(bytes);
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return (bytes < 0 ? "-" : "") + value.toFixed(value >= 100 || i === 0 ? 0 : 1) + " " + units[i];
}

function formatDuration(ms) {
  if (ms === null || ms === undefined) return "—";
  const min = Math.floor(ms / 60000);
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  return d > 0 ? d + "d " + h + "h" : h + "h " + (min % 60) + "min";
}

/** Mini-gráfico SVG (sem biblioteca). `max` fixo para percentuais; null = escala pelos dados. */
function sparkline(values, max) {
  const pts = values.map((v, i) => ({ v: v, i: i })).filter((p) => p.v !== null && p.v !== undefined);
  if (pts.length < 2) return "";
  const top = max || Math.max.apply(null, pts.map((p) => p.v)) || 1;
  const w = 240;
  const h = 48;
  const step = w / Math.max(1, values.length - 1);
  const d = pts.map((p, k) => (k ? "L" : "M") + (p.i * step).toFixed(1) + " " + (h - (p.v / top) * (h - 4) - 2).toFixed(1)).join(" ");
  const last = pts[pts.length - 1].v;
  return (
    "<svg class=\"hubble-spark\" viewBox=\"0 0 " + w + " " + h + "\" preserveAspectRatio=\"none\" aria-hidden=\"true\"><path d=\"" + d + "\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"/></svg>" +
    "<span class=\"hubble-spark-last\">" + escapeHtml(max ? last.toFixed(1) + "%" : formatNumber(last)) + "</span>"
  );
}

const TEMPLATES = {
  empty:
    "<div class=\"hubble-empty\"><h4>{{title}}</h4><p class=\"text-muted\">{{text}}</p>" +
    "<div class=\"hubble-suggestions\">{{#suggestions}}<button type=\"button\" class=\"btn btn-default btn-sm\" {{attr}} data-text=\"{{text}}\">{{text}}</button>{{/suggestions}}</div></div>",
  user: "<div class=\"hubble-msg hubble-msg-user\"><div class=\"hubble-bubble\">{{content}}</div></div>",
  thinking: "<div class=\"hubble-msg\"><div class=\"hubble-bubble hubble-bubble-ai text-muted\"><span class=\"fluigicon fluigicon-loading fluigicon-sm\"></span> {{text}}</div></div>",
  answer:
    "<div class=\"hubble-msg\"><div class=\"hubble-bubble hubble-bubble-ai\">{{{html}}}" +
    "{{#hasSources}}<div class=\"hubble-sources\"><strong>{{sourcesLabel}}</strong><ol>{{#sources}}<li value=\"{{index}}\"><a href=\"{{url}}\" target=\"_blank\" rel=\"noopener noreferrer\">{{title}}</a></li>{{/sources}}</ol></div>{{/hasSources}}</div></div>",
  progress:
    "<p class=\"text-muted\">{{text}}</p><div class=\"progress\"><div class=\"progress-bar {{#striped}}progress-bar-striped active{{/striped}}\" style=\"width: {{pct}}%\"></div></div>",
  loading: "<p class=\"text-muted\"><span class=\"fluigicon fluigicon-loading fluigicon-sm\"></span> {{text}}</p>",
  error: "<div class=\"alert alert-danger\" role=\"alert\">{{text}}</div>",
  logResult:
    "<p class=\"text-muted\"><strong>{{fileName}}</strong> · {{size}} · {{period}}</p>" +
    "<div class=\"row\">{{#cards}}<div class=\"col-sm-3 col-xs-6\"><div class=\"hubble-card\"><span class=\"text-muted\">{{label}}</span><strong class=\"{{tone}}\">{{value}}</strong></div></div>{{/cards}}</div>" +
    "<h4>{{text.logFindings}}</h4>{{^hasFindings}}<p class=\"text-muted\">{{text.logNoFindings}}</p>{{/hasFindings}}" +
    "{{#findings}}<div class=\"panel panel-default\"><div class=\"panel-body\"><p><span class=\"label {{tone}}\">{{severity}}</span> <strong>{{title}}</strong> <span class=\"text-muted\">× {{count}} · {{text.logFirstSeen}} {{when}}</span></p><p>{{hint}}</p>" +
    "{{#checks.length}}<p class=\"text-muted\"><strong>{{text.logHowTo}}</strong></p><ul>{{#checks}}<li>{{text}}</li>{{/checks}}</ul>{{/checks.length}}" +
    "{{#reference}}<a href=\"{{reference}}\" target=\"_blank\" rel=\"noopener noreferrer\">{{text.logReference}}</a>{{/reference}}</div></div>{{/findings}}" +
    "{{#hasSlow}}<h4>{{text.logSlow}}</h4><table class=\"table table-condensed\"><tbody>{{#slow}}<tr><td>{{name}}</td><td class=\"text-right\">{{max}} s</td><td class=\"text-right\">× {{count}}</td></tr>{{/slow}}</tbody></table>{{/hasSlow}}" +
    "{{#hasGroups}}<h4>{{text.logGroups}}</h4><table class=\"table table-condensed hubble-groups\"><tbody>{{#groups}}<tr><td class=\"text-right\">{{count}}</td><td><span class=\"label label-default\">{{level}}</span></td><td><code>{{sample}}</code></td></tr>{{/groups}}</tbody></table>{{/hasGroups}}",
  monitoring:
    "<div class=\"hubble-mon-head\"><span class=\"label {{statusTone}}\">{{statusLabel}}</span> <strong>{{environment}}</strong> " +
    "<span class=\"text-muted\">· {{collected}}{{#node}} · {{text.monNode}} {{node}}{{/node}} · {{text.monHealth}}: <span class=\"{{healthTone}}\">{{health}}</span></span></div>" +
    "<div class=\"row\">{{#kpis}}<div class=\"col-sm-4\"><div class=\"hubble-card\"><span class=\"text-muted\">{{label}}</span><strong>{{value}}</strong></div></div>{{/kpis}}</div>" +
    "<h4>{{text.monAlerts}}</h4>{{^hasAlerts}}<p class=\"text-muted\">{{text.monNoAlerts}}</p>{{/hasAlerts}}" +
    "{{#alerts}}<div class=\"alert {{box}}\" role=\"alert\"><strong>{{severity}} · {{title}}</strong><br>{{detail}}</div>{{/alerts}}" +
    "<h4>{{text.monResources}}</h4>{{#gauges}}<div class=\"hubble-gauge\"><div class=\"hubble-gauge-label\"><span>{{label}}</span><span class=\"text-muted\">{{pct}}% · {{detail}}</span></div>" +
    "<div class=\"progress\"><div class=\"progress-bar {{bar}}\" style=\"width: {{width}}%\"></div></div></div>{{/gauges}}" +
    "<p><strong>{{text.monDisk}}:</strong> {{disk}}</p>" +
    "{{#hasTrend}}<h4>{{text.monTrend}}</h4><div class=\"row\"><div class=\"col-sm-4\"><div class=\"hubble-card\"><span class=\"text-muted\">{{text.monHeap}}</span>{{{heapChart}}}</div></div>" +
    "<div class=\"col-sm-4\"><div class=\"hubble-card\"><span class=\"text-muted\">{{text.monDiskUse}}</span>{{{diskChart}}}</div></div>" +
    "<div class=\"col-sm-4\"><div class=\"hubble-card\"><span class=\"text-muted\">{{text.monUsers}}</span>{{{usersChart}}}</div></div></div>{{/hasTrend}}" +
    "{{#hasServices}}<h4>{{text.monServices}}</h4><table class=\"table table-condensed\"><tbody>{{#services}}<tr><td>{{label}}</td><td class=\"{{tone}}\">{{state}}</td></tr>{{/services}}</tbody></table>{{/hasServices}}" +
    "{{#hasLicenses}}<h4>{{text.monLicenses}}</h4><table class=\"table table-condensed\"><thead><tr><th>{{text.monTenant}}</th><th class=\"text-right\">{{text.monActive}}</th><th class=\"text-right\">{{text.monTotal}}</th></tr></thead>" +
    "<tbody>{{#licenses}}<tr><td>{{tenant}}</td><td class=\"text-right\">{{active}}</td><td class=\"text-right\">{{total}}</td></tr>{{/licenses}}</tbody></table>{{/hasLicenses}}",
};
