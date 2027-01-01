/* HA のダッシュボードの作りのうち、プラグインが触る部分だけをまねる（hui-root の _selectView など） */
(function () {
  'use strict';
  var env = window.ENV;
  function stub(target, props) {
    Object.keys(props).forEach(function (k) {
      Object.defineProperty(target, k, { value: props[k], configurable: true });
    });
  }
  stub(navigator, { userAgent: env.ua, maxTouchPoints: env.touch ? 5 : 0 });
  stub(screen, { width: env.screen[0], height: env.screen[1] });

  function host(name, parent) {
    var el = document.createElement(name);
    el.attachShadow({ mode: 'open' });
    (parent.shadowRoot || parent).appendChild(el);
    return el;
  }

  customElements.define('hui-view', class extends HTMLElement {
    set lovelace(l) {
      this._l = l;
      if (this.firstElementChild) return;
      var inner = document.createElement('hui-sections-view');
      inner.attachShadow({ mode: 'open' }).innerHTML =
        '<div class="container" style="padding:8px"><p>view ' + this.index + '</p><ha-slider style="display:block;height:40px"></ha-slider></div>';
      this.appendChild(inner);
    }
    get lovelace() { return this._l; }
  });

  var ha = host('home-assistant', document.body);
  ha.hass = { user: { id: 'me' }, language: env.language || 'ja', kioskMode: false, panels: { lovelace: { component_name: 'lovelace' } } };
  window.addEventListener('hass-kiosk-mode', function (e) { ha.hass.kioskMode = e.detail.enable; });

  var root = host('hui-root', host('ha-panel-lovelace', host('home-assistant-main', ha)));
  root.shadowRoot.innerHTML =
    '<style>hui-view-container{display:block;position:relative;min-height:600px}hui-view{display:block}</style>' +
    '<div><div class="header"><div class="toolbar">header</div></div><hui-view-container></hui-view-container></div>';
  var box = root.shadowRoot.querySelector('hui-view-container');
  root.hass = ha.hass;
  root.route = { prefix: '/lovelace' };
  root.lovelace = { config: env.config, rawConfig: env.config, editMode: false };
  if (!env.noCache) root._viewCache = {};

  function select(idx) {
    if (root._curView === idx) return;
    root._curView = idx;
    if (box.lastChild) box.removeChild(box.lastChild);
    var view = root._viewCache && root._viewCache[idx];
    if (!view) {
      view = document.createElement('hui-view');
      view.index = idx;
      if (root._viewCache) root._viewCache[idx] = view;
    }
    view.lovelace = root.lovelace;
    view.hass = root.hass;
    box.appendChild(view);
  }
  function route() {
    var key = location.pathname.split('/')[2], views = root.lovelace.config.views;
    var idx = views.findIndex(function (v, i) { return v.path === key || String(i) === key; });
    select(Math.max(0, idx));
  }
  window.addEventListener('location-changed', route);
  route();

  window.fake = {
    root: root, box: box, hass: ha.hass,
    view: function () { return box.lastElementChild; },
    header: function () { return root.shadowRoot.querySelector('.toolbar'); },
    $: function (sel) { return root.shadowRoot.querySelector(sel); }
  };
})();
