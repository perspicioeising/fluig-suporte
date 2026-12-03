<script src="/webdesk/vcXMLRPC.js" type="text/javascript"></script>
<div id="HubblePainel_${instanceId}" class="super-widget wcm-widget-class fluig-style-guide hubble-painel" data-params="HubblePainel.instance()">
  <ul class="nav nav-tabs" role="tablist">
    <li class="active" role="presentation">
      <a href="#" role="tab" aria-selected="true" data-hb-tab="assistente">${i18n.getTranslation('hubble.tab.assistant')}</a>
    </li>
    <li role="presentation">
      <a href="#" role="tab" aria-selected="false" data-hb-tab="logs">${i18n.getTranslation('hubble.tab.logs')}</a>
    </li>
    <li role="presentation">
      <a href="#" role="tab" aria-selected="false" data-hb-tab="monitoramento">${i18n.getTranslation('hubble.tab.monitoring')}</a>
    </li>
  </ul>

  <div class="hubble-pane" data-hb-pane="assistente" role="tabpanel">
    <div class="hubble-toolbar">
      <span class="text-muted">${i18n.getTranslation('hubble.assistant.intro')}</span>
      <button type="button" class="btn btn-link btn-sm" data-hb-new>${i18n.getTranslation('hubble.assistant.new')}</button>
    </div>
    <div class="hubble-messages" data-hb-part="assistant-messages" aria-live="polite"></div>
    <div class="hubble-composer">
      <label class="sr-only" for="hubble-ask-${instanceId}">${i18n.getTranslation('hubble.assistant.placeholder')}</label>
      <textarea id="hubble-ask-${instanceId}" class="form-control" rows="2" maxlength="4000" data-hb-part="assistant-input" data-hb-ask-input placeholder="${i18n.getTranslation('hubble.assistant.placeholder')}"></textarea>
      <button type="button" class="btn btn-primary" data-hb-ask>${i18n.getTranslation('hubble.send')}</button>
    </div>
    <p class="hubble-note text-muted">${i18n.getTranslation('hubble.assistant.note')}</p>
  </div>

  <div class="hubble-pane" data-hb-pane="logs" role="tabpanel" hidden>
    <div class="hubble-dropzone">
      <p><strong>${i18n.getTranslation('hubble.log.pickTitle')}</strong></p>
      <p class="text-muted">${i18n.getTranslation('hubble.log.privacy')}</p>
      <label class="btn btn-primary">
        ${i18n.getTranslation('hubble.log.pick')}
        <input type="file" accept=".log,.txt,text/plain" class="sr-only" data-hb-file>
      </label>
      <button type="button" class="btn btn-default" data-hb-download>${i18n.getTranslation('hubble.log.download')}</button>
    </div>
    <div data-hb-part="log-status" hidden></div>
    <div data-hb-part="log-result"></div>
    <div class="hubble-log-chat" data-hb-part="log-chat" hidden>
      <h4>${i18n.getTranslation('hubble.log.askTitle')}</h4>
      <div class="hubble-messages" data-hb-part="log-messages" aria-live="polite"></div>
      <div class="hubble-composer">
        <label class="sr-only" for="hubble-log-${instanceId}">${i18n.getTranslation('hubble.log.placeholder')}</label>
        <textarea id="hubble-log-${instanceId}" class="form-control" rows="2" maxlength="2000" data-hb-part="log-input" data-hb-log-input placeholder="${i18n.getTranslation('hubble.log.placeholder')}"></textarea>
        <button type="button" class="btn btn-primary" data-hb-log-ask>${i18n.getTranslation('hubble.send')}</button>
      </div>
      <p class="hubble-note text-muted">${i18n.getTranslation('hubble.log.note')}</p>
    </div>
  </div>

  <div class="hubble-pane" data-hb-pane="monitoramento" role="tabpanel" hidden>
    <div class="hubble-toolbar">
      <span class="text-muted">${i18n.getTranslation('hubble.mon.intro')}</span>
      <button type="button" class="btn btn-default btn-sm" data-hb-refresh>${i18n.getTranslation('hubble.mon.refresh')}</button>
    </div>
    <div data-hb-part="monitoring"></div>
  </div>
</div>
