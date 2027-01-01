/*
 * swipe-kiosk - Home Assistant のダッシュボードをタブレットで使いやすくするプラグイン
 *
 *   スワイプ: 指に追従する横スワイプでタブを切り替える
 *   全画面:   対象の端末だけ左メニューとヘッダーを隠し、タブ名をレイアウトの中に出す
 *
 * ダッシュボードの設定の最上位に書く。書いていないダッシュボードでは何もしない。
 *   swipe_kiosk:
 *     swipe: true             # スワイプ（省略時 true）
 *     kiosk: android_tablet   # 全画面にする端末（省略時 android_tablet）
 *                             #   android_tablet / tablet（iPad も含む）/ all / false
 *     debug: true             # 画面下に描画時間と fps を出す（任意）
 *
 * 1台だけ変えたいときは、その端末で URL の末尾に ?kiosk=on（off / auto）を付けて一度開く。
 *
 * HA の非公開の作り（hui-root の _viewCache / _curView など）を使う。見つからないときは、
 * スワイプはアニメーションなしの切り替えに、全画面は通常の表示に落とす。
 */
(function () {
  'use strict';
  var VERSION = 'dev'; // Release を作るときに、CI が番号を入れる
  if (window.__swipeKiosk) return;

  // ---- 共通 ----
  // 画面に出す文言。キーは HA の言語コードで、ここにない言語には英語を出す
  var TEXT = {
    en: {
      exit: 'Show menu and header', resume: 'Back to full screen',
      prep: 'prep', avg: 'avg', max: 'max', plain: 'no animation'
    },
    ja: {
      exit: 'メニューとヘッダーを表示', resume: '全画面に戻す',
      prep: '準備', avg: '平均', max: '最大', plain: '簡易モード'
    },
    'zh-Hans': {
      exit: '显示侧边栏和顶栏', resume: '返回全屏',
      prep: '准备', avg: '平均', max: '最大', plain: '无动画'
    },
    'zh-Hant': {
      exit: '顯示側邊欄與頂部列', resume: '返回全螢幕',
      prep: '準備', avg: '平均', max: '最大', plain: '無動畫'
    }
  };
  function words(root) { return TEXT[root.hass.language] || TEXT.en; }

  function findRoot() {
    var ha = document.querySelector('home-assistant');
    var main = ha && ha.shadowRoot && ha.shadowRoot.querySelector('home-assistant-main');
    var panel = main && main.shadowRoot && main.shadowRoot.querySelector('ha-panel-lovelace');
    return panel && panel.shadowRoot && panel.shadowRoot.querySelector('hui-root');
  }
  function panelPath() { return location.pathname.split('/')[1]; }
  // 移動の直後はまだ前の画面が残っているので、URL と合うかを見る
  function matches(root) { return !!root.route && root.route.prefix === '/' + panelPath(); }
  function isView(el) { return !!el && el.localName === 'hui-view'; }
  function canSee(view, user) {
    if (view.visible === undefined || view.visible === true) return true;
    return Array.isArray(view.visible) && view.visible.some(function (e) { return user && e.user === user.id; });
  }
  // 設定を読む。書いていなければ null
  function options(root) {
    var l = root.lovelace;
    var o = l && ((l.rawConfig && l.rawConfig.swipe_kiosk) || (l.config && l.config.swipe_kiosk));
    if (!o || isOff(o)) return null;
    return { swipe: !isOff(o.swipe), kiosk: isOff(o.kiosk) ? false : o.kiosk || 'android_tablet', debug: !!o.debug };
  }
  // HA の設定画面では、off は真偽値でなく文字列として届く
  function isOff(v) { return v === false || v === 'off'; }
  function navigate(root, idx) {
    var v = root.lovelace.config.views[idx];
    var base = (root.route && root.route.prefix) || '/' + panelPath();
    var url = base + '/' + (v.path || idx) + location.search;
    if (location.pathname + location.search === url) return;
    history.pushState(null, '', url);
    window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false } }));
  }

  // ==== スワイプ ====
  var LOCK_PX = 8;          // 縦横を判定する距離。HA は 10px までの動きをタップとして扱う
  var AXIS_RATIO = 1.3;     // 横の動きが縦のこの倍以上なら横スワイプ
  var EDGE_PX = 24;         // 画面の左右端は OS やアプリのジェスチャーに譲る
  var COMMIT_RATIO = 0.3;   // 幅のこの割合を超えて離したら切り替え
  var FLICK_SPEED = 0.3;    // これより速くはじいたら切り替え（px/ms）
  var FLICK_MIN_PX = 30;    // ただし最低この距離は動かす
  var SETTLE_MS = 240;      // 指を離してから収まるまで
  var CHART_HOLD_MS = 250;  // グラフ上でこれ以上止めてから動かしたら、値の確認とみなす
  var PRELOAD_MS = 1200;    // 表示が落ち着いてから隣を描画するまでの待ち

  // 横の動きを自分で使う部品。HA 本体の一覧（ボトムシート用）に揃えてある
  var OWN_GESTURE = /^(input|select|textarea|iframe|video|ha-control-switch|ha-state-control-cover|ha-camera-player|hui-picture-elements-card|ha-chart-zoom-slider)$|slider|scrubber|picker|(^|-)map(-|$)/;
  var CHART = /chart/;

  var PROPS = ['position', 'top', 'left', 'right', 'height', 'overflow', 'visibility', 'transform',
    'transition', 'will-change', 'contain', 'pointer-events'];
  // clip が使えれば、隣のタブを表示したまま画面外に置ける（動かし始めが軽い）。
  // 使えない古い iOS では visibility で隠し、動かす間だけ hidden で切り取る
  var CLIP = !!(window.CSS && CSS.supports && CSS.supports('overflow-x', 'clip'));

  function set(el, props) {
    Object.keys(props).forEach(function (k) { el.style.setProperty(k, props[k]); });
  }
  function clear(el) {
    if (!el) return;
    PROPS.forEach(function (k) { el.style.removeProperty(k); });
    el.inert = false;
    el.removeAttribute('aria-hidden');
  }
  function now() { return performance.now(); }

  function Pager(root, box) {
    this.root = root;
    this.box = box;
    this.parked = {};       // index -> 画面外に置いた hui-view
    this.mode = 'idle';     // idle / pending / drag / settle / skip
    this.lastInput = 0;
    this.stats = { prep: '', gaps: [] };
    // 動いている間のタップを受け止める透明な板（下の部品を無効にするより軽い）
    this.shield = document.createElement('div');
    this.shield.style.cssText = 'display:none;position:absolute;top:0;left:0;right:0;bottom:0;z-index:3';
    box.insertBefore(this.shield, box.firstChild);

    var self = this;
    this.events = new AbortController(); // 離れるときに、まとめて外す
    function on(target, type, name, passive) {
      target.addEventListener(type, function (e) { self.guard(name, e); },
        { passive: passive, capture: target === box, signal: self.events.signal });
    }
    on(box, 'touchstart', 'onStart', true);
    on(box, 'touchmove', 'onMove', false);
    on(box, 'touchend', 'onEnd', false);
    on(box, 'touchcancel', 'onCancel', true);
    on(window, 'scroll', 'onScroll', true);
    on(window, 'resize', 'onResize', true);
    if (window.visualViewport) on(window.visualViewport, 'resize', 'touchAction', true);
    this.observer = new MutationObserver(function () { self.guard('sync'); });
    this.observer.observe(box, { childList: true });
  }
  var P = Pager.prototype;

  P.destroy = function () {
    this.dead = true;
    this.reset();
    this.dropAll();
    clearTimeout(this.timer);
    this.observer.disconnect();
    this.events.abort();
    [this.label, this.shield].forEach(function (el) { if (el) el.remove(); });
  };

  // 例外が出ても家の操作画面を壊さない: 後始末して、アニメーションなしに落とす
  P.guard = function (name, arg) {
    if (this.dead) return;
    try { this[name](arg); } catch (err) {
      console.warn('[swipe-kiosk]', name, err);
      this.plain = true;
      try { this.reset(); this.dropAll(); } catch (e) { /* 後始末の失敗は無視 */ }
    }
  };

  // ---- 状態の読み取り ----
  P.enabled = function () {
    var o = options(this.root);
    return !!(o && o.swipe && !this.root.lovelace.editMode && this.box.isConnected);
  };
  P.canAnimate = function () {
    var r = this.root;
    return !this.plain && !!r._viewCache && typeof r._curView === 'number' &&
      isView(this.current()) && r._viewCache[r._curView] === this.current();
  };
  P.current = function () { return this.box.lastElementChild; };
  P.zoomed = function () { return !!window.visualViewport && window.visualViewport.scale > 1.01; };
  // 横の動きはこちらで扱い、縦スクロールと拡大はブラウザに任せる
  P.touchAction = function () {
    var on = this.enabled(), st = this.box.style;
    if (on && !this.zoomed()) st.setProperty('touch-action', 'pan-y pinch-zoom');
    else st.removeProperty('touch-action');
    if (CLIP) {
      if (on) st.setProperty('overflow-x', 'clip');
      else st.removeProperty('overflow-x');
    }
  };
  P.neighbor = function (dir) {
    var views = this.root.lovelace.config.views, cur = this.root._curView, user = this.root.hass.user;
    if (typeof cur !== 'number' || !views[cur] || views[cur].subview) return -1;
    for (var i = cur + dir; i >= 0 && i < views.length; i += dir) {
      if (!views[i].subview && canSee(views[i], user)) return i;
    }
    return -1;
  };

  // ---- 隣のタブを画面外に用意する ----
  P.park = function (el) {
    var cs = getComputedStyle(this.box);
    set(el, {
      position: 'absolute', top: cs.paddingTop, left: cs.paddingLeft, right: cs.paddingRight,
      height: 'calc(100vh - ' + cs.paddingTop + ')', overflow: 'hidden',
      visibility: CLIP ? 'visible' : 'hidden',
      transform: CLIP ? 'translate3d(' + (el.index > this.root._curView ? 110 : -110) + '%,0,0)' : 'none',
      'pointer-events': 'none', contain: 'layout paint', 'will-change': 'transform'
    });
    el.inert = true;
    el.setAttribute('aria-hidden', 'true');
  };
  P.prepare = function (idx) {
    var r = this.root, el = this.parked[idx];
    if (el && r._viewCache[idx] === el && el.parentNode === this.box) return el;
    if (el) this.drop(idx);
    el = r._viewCache[idx];
    if (!el) {
      el = document.createElement('hui-view');
      el.index = idx;
    }
    el.lovelace = r.lovelace;
    el.hass = r.hass;
    el.narrow = r.narrow;
    this.park(el);
    this.parked[idx] = el;
    r._viewCache[idx] = el;
    // HA は「最後の子」を今のタブとして扱うので、必ずその手前に入れる
    this.box.insertBefore(el, this.current());
    return el;
  };
  P.drop = function (idx) {
    var el = this.parked[idx];
    delete this.parked[idx];
    if (!el) return;
    if (el.parentNode === this.box && el !== this.current()) this.box.removeChild(el);
    clear(el);
  };
  P.dropAll = function () { Object.keys(this.parked).forEach(this.drop, this); };

  P.schedule = function (ms) {
    var self = this;
    clearTimeout(this.timer);
    this.timer = setTimeout(function () { self.guard('preload'); }, ms);
  };
  P.preload = function () {
    if (!this.enabled() || !this.canAnimate()) return;
    // 操作中に描画が重なって引っかからないよう、手が止まるのを待つ
    if (this.mode !== 'idle' || document.hidden || now() - this.lastInput < 700) return this.schedule(500);
    var self = this;
    var todo = [this.neighbor(1), this.neighbor(-1)].filter(function (i) { return i >= 0 && !self.parked[i]; });
    if (!todo.length) return;
    var t0 = now(), idx = todo[0];
    this.prepare(idx);
    requestAnimationFrame(function () {
      setTimeout(function () {
        self.stats.prep = Math.round(now() - t0) + 'ms';
        self.report();
        if (todo.length > 1) self.schedule(600);
      }, 0);
    });
  };

  // HA 側の切り替え（タブのタップ、戻る、設定の保存）に追いつく
  P.sync = function () {
    var cur = this.current(), on = this.enabled(), self = this;
    this.touchAction();
    if (this.shown !== cur) {
      if (this.mode !== 'idle') this.reset();
      clear(this.shown);
      clear(cur);
      this.shown = cur;
    }
    if (!on || !this.canAnimate()) return this.dropAll();
    var keep = [this.neighbor(1), this.neighbor(-1)];
    Object.keys(this.parked).forEach(function (i) {
      var el = self.parked[i];
      if (el === cur) delete self.parked[i];
      else if (keep.indexOf(Number(i)) < 0 || self.root._viewCache[i] !== el || el.parentNode !== self.box) self.drop(i);
    });
    this.schedule(PRELOAD_MS);
  };
  // 画面外の隣のタブにも、最新の状態を渡す
  P.refresh = function () {
    if (this.mode !== 'idle' || document.hidden) return;
    Object.keys(this.parked).forEach(this.feed, this);
    this.schedule(0);
  };
  P.feed = function (i) {
    var r = this.root, el = this.parked[i];
    if (!el) return;
    if (r._viewCache[i] !== el) return this.drop(i); // 設定が保存されて古くなった
    if (el.hass !== r.hass) el.hass = r.hass;
    if (el.narrow !== r.narrow) el.narrow = r.narrow;
    if (el.lovelace !== r.lovelace) el.lovelace = r.lovelace;
  };

  // ---- 指の動き ----
  P.onScroll = function () { this.lastInput = now(); };
  P.onStart = function (e) {
    this.lastInput = now();
    if (this.mode === 'drag') { this.swallow = true; return this.settle(0); }
    this.swallow = this.mode === 'settle';
    if (this.swallow) this.finish(this.goal); // 続けてはじいたら、残りの動きは省いて次へ
    this.mode = 'skip';
    if (e.touches.length !== 1 || !this.enabled() || this.zoomed()) return;
    var t = e.touches[0];
    if (t.clientX < EDGE_PX || t.clientX > window.innerWidth - EDGE_PX) return;
    var path = e.composedPath(), chart = false;
    this.scrollers = [];
    for (var i = 0; i < path.length && path[i] !== this.box; i++) {
      var el = path[i], name = el.localName;
      if (!name) continue;
      if (OWN_GESTURE.test(name)) return;
      if (CHART.test(name)) chart = true;
      this.scrollers.push(el);
    }
    this.chart = chart;
    this.x0 = t.clientX;
    this.y0 = t.clientY;
    this.t0 = e.timeStamp; // 速さは入力の時刻で測る（描画で詰まっても狂わない）
    this.trail = [];
    this.mode = 'pending';
  };

  P.onMove = function (e) {
    this.lastInput = now();
    if (this.mode === 'settle') { if (e.cancelable) e.preventDefault(); return; }
    if (this.mode !== 'pending' && this.mode !== 'drag') return;
    if (e.touches.length !== 1) return this.onCancel();
    var t = e.touches[0], dx = t.clientX - this.x0, dy = t.clientY - this.y0;
    if (this.mode === 'pending') {
      if (Math.abs(dx) < LOCK_PX && Math.abs(dy) < LOCK_PX) return;
      if (Math.abs(dx) < Math.abs(dy) * AXIS_RATIO ||
          (this.chart && e.timeStamp - this.t0 > CHART_HOLD_MS) || this.innerScroll(dx)) {
        this.mode = 'skip';
        return;
      }
      this.begin(t.clientX);
    }
    if (e.cancelable) e.preventDefault();
    this.dx = t.clientX - this.xBase;
    this.trail.push([e.timeStamp, t.clientX]);
    if (this.trail.length > 12) this.trail.shift();
    if (!this.raf) {
      var self = this;
      this.raf = requestAnimationFrame(function (ts) { self.raf = 0; self.frame(ts); self.guard('paint'); });
    }
  };

  // 中で横にスクロールできる部品（天気の予報、バッジの列など）を優先する
  P.innerScroll = function (dx) {
    return this.scrollers.some(function (el) {
      var max = el.scrollWidth - el.clientWidth;
      if (max <= 1) return false;
      var ox = getComputedStyle(el).overflowX;
      if (ox !== 'auto' && ox !== 'scroll') return false;
      return dx < 0 ? el.scrollLeft < max - 1 : el.scrollLeft > 1;
    });
  };

  P.begin = function (x) {
    this.mode = 'drag';
    this.xBase = x;
    this.dx = 0;
    this.stats.gaps = [];
    this.lastFrame = 0;
    this.next = this.neighbor(1);
    this.prev = this.neighbor(-1);
    this.animate = this.canAnimate();
    if (!this.animate) return;
    var rect = this.box.getBoundingClientRect();
    this.width = rect.width;
    this.offset = Math.max(0, -rect.top); // 縦にスクロールしている分
    this.view = this.current();
    this.side = null;
    this.shield.style.display = 'block';
    if (!CLIP) this.box.style.setProperty('overflow-x', 'hidden');
    this.view.style.setProperty('will-change', 'transform');
  };

  P.paint = function () {
    if (this.mode !== 'drag' || !this.animate) return;
    var dx = this.dx, dir = dx < 0 ? 1 : -1, idx = dir > 0 ? this.next : this.prev;
    if (idx < 0) dx = dx * 0.25; // 端のタブ: 少しだけ引っ張れる
    this.x = dx;
    this.place(idx, dir, dx);
  };
  P.place = function (idx, dir, dx) {
    this.view.style.setProperty('transform', 'translate3d(' + dx + 'px,0,0)');
    var el = idx >= 0 ? this.prepare(idx) : null;
    if (this.side !== el) {
      if (this.side) this.park(this.side);
      this.side = el;
      if (el) set(el, { top: parseFloat(getComputedStyle(this.box).paddingTop) + this.offset + 'px', visibility: 'visible' });
    }
    if (!el) return;
    el.style.setProperty('transform', 'translate3d(' + (dx + dir * this.width) + 'px,0,0)');
  };

  P.onEnd = function (e) {
    this.lastInput = now();
    // 動いている最中に始まったタップは、切り替わった先のボタンに届かないように捨てる
    if (this.swallow && e.cancelable) e.preventDefault();
    if (this.mode === 'pending' || this.mode === 'skip') { if (!e.touches.length) this.mode = 'idle'; return; }
    if (this.mode !== 'drag') return;
    var dx = this.dx, dir = dx < 0 ? 1 : -1, idx = dir > 0 ? this.next : this.prev;
    var width = this.width || this.box.clientWidth, speed = this.speed(e.timeStamp);
    var far = Math.abs(dx) > width * COMMIT_RATIO, flick = Math.abs(speed) > FLICK_SPEED;
    var same = speed * dx > 0;
    var go = idx >= 0 && (flick ? same && Math.abs(dx) > FLICK_MIN_PX : far);
    if (!this.animate) {
      this.mode = 'idle';
      if (go) navigate(this.root, idx);
      return;
    }
    this.settle(go ? dir : 0);
  };
  P.onCancel = function () {
    if (this.mode === 'drag') this.settle(0);
    else if (this.mode !== 'settle') this.mode = 'idle';
  };
  P.speed = function (end) {
    var pts = this.trail.filter(function (p) { return end - p[0] < 120; });
    if (pts.length < 2) return 0;
    var a = pts[0], b = pts[pts.length - 1];
    return b[0] > a[0] ? (b[1] - a[1]) / (b[0] - a[0]) : 0;
  };

  // ---- 指を離したあと ----
  P.settle = function (dir) {
    if (this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; }
    if (!this.animate) { this.mode = 'idle'; return; }
    this.mode = 'settle';
    this.goal = dir;
    var self = this, x = this.x || 0, side = this.side;
    var sideDir = x < 0 ? 1 : -1, goal = dir ? -dir * this.width : 0;
    var ms = Math.max(120, Math.min(SETTLE_MS, Math.abs(goal - x) / this.width * SETTLE_MS * 1.6));
    var ease = 'transform ' + Math.round(ms) + 'ms cubic-bezier(.22,.8,.3,1)';
    this.view.style.setProperty('transition', ease);
    this.view.style.setProperty('transform', 'translate3d(' + goal + 'px,0,0)');
    if (side) {
      side.style.setProperty('transition', ease);
      side.style.setProperty('transform', 'translate3d(' + (goal + sideDir * this.width) + 'px,0,0)');
    }
    this.watch();
    clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(function () { self.guard('finish', dir); }, ms + 20);
  };
  P.finish = function (dir) {
    if (this.mode !== 'settle') return;
    var idx = dir > 0 ? this.next : dir < 0 ? this.prev : -1;
    var next = idx >= 0 ? this.parked[idx] : null;
    this.mode = 'idle';
    if (idx < 0 || !next) { this.reset(); if (idx >= 0) navigate(this.root, idx); this.report(); return; }
    // 隣のタブをそのまま「今のタブ」にする。DOM を付け替えないので描き直しが起きない
    var r = this.root, old = this.view;
    if (r._viewScrollPositions) r._viewScrollPositions[r._curView] = window.scrollY;
    delete this.parked[idx];
    this.dropAll();
    this.box.removeChild(old);
    this.shown = next;
    this.reset();
    clear(old);
    clear(next);
    window.scrollTo(0, 0);
    r._curView = idx;
    next.hass = r.hass; // 動かしている間に変わった状態を反映
    navigate(r, idx);
    this.report();
  };
  P.reset = function () {
    if (this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; }
    clearTimeout(this.settleTimer);
    if (!CLIP) this.box.style.removeProperty('overflow-x');
    this.shield.style.display = 'none';
    if (this.view) clear(this.view);
    Object.keys(this.parked).forEach(function (i) {
      this.parked[i].style.removeProperty('transition');
      this.park(this.parked[i]);
    }, this);
    this.view = this.side = null;
    this.x = 0;
    this.mode = 'idle';
  };
  P.onResize = function () {
    if (this.mode === 'drag' || this.mode === 'settle') this.reset();
    Object.keys(this.parked).forEach(function (i) { this.park(this.parked[i]); }, this);
  };

  // ---- 計測の表示（debug: true のときだけ）----
  P.frame = function (ts) {
    if (this.lastFrame) this.stats.gaps.push(ts - this.lastFrame);
    this.lastFrame = ts;
  };
  P.watch = function () {
    var self = this;
    requestAnimationFrame(function step(ts) {
      if (self.mode !== 'settle') return;
      self.frame(ts);
      requestAnimationFrame(step);
    });
  };
  P.report = function () {
    var o = options(this.root);
    if (!o || !o.debug) return;
    var label = this.label, g = this.stats.gaps, w = words(this.root), text = 'swipe-kiosk ' + VERSION;
    if (this.stats.prep) text += ' / ' + w.prep + ' ' + this.stats.prep;
    if (g.length > 3) {
      var sum = g.reduce(function (a, b) { return a + b; }, 0);
      text += ' / ' + w.avg + ' ' + Math.round(1000 * g.length / sum) + 'fps / ' + w.max + ' ' + Math.round(Math.max.apply(null, g)) + 'ms';
    }
    if (this.plain) text += ' / ' + w.plain;
    if (!label) {
      label = this.label = document.createElement('div');
      label.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);white-space:nowrap;bottom:calc(8px + env(safe-area-inset-bottom, 0px));z-index:9;padding:4px 8px;border-radius:6px;' +
        'font:12px/1.4 sans-serif;color:#fff;background:rgba(0,0,0,.65);pointer-events:none';
    }
    if (label.parentNode !== this.root.shadowRoot) this.root.shadowRoot.appendChild(label);
    label.textContent = text;
  };

  // ==== 全画面 ====
  var STORE = 'swipe-kiosk';   // この端末だけの上書き（on / off）
  var TABLET_PX = 600;         // 画面の短い辺がこれ以上ならタブレット（Android の基準と同じ）
  var TITLE_PX = 36;           // タブ名の行の高さ。HA のバッジと同じ
  var GAP_PX = 12;
  var TITLE_WAIT_MS = 3000;    // タブ名を出せないとき、通常の表示に戻すまで

  var CSS_TEXT = [
    // .header 自体は残す。アプリが時計などの裏まで画面を広げるとき、その帯の背景になる（普段は高さ 0）
    ':host([swipe-kiosk]){--header-height:0px}',
    ':host([swipe-kiosk]) .header{box-shadow:none!important}',
    ':host([swipe-kiosk]) .header>*{display:none!important}',
    '.sk-title{position:relative;z-index:2;flex:none;box-sizing:border-box;width:max-content;height:' + TITLE_PX + 'px}',
    '.sk-title.sk-open{z-index:6}',
    '.sk-title button,.sk-resume{margin:0;border:0;font-family:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}',
    '.sk-name{position:relative;display:flex;align-items:center;gap:4px;height:100%;padding:0;background:none;color:var(--primary-text-color);font-size:24px;font-weight:500;line-height:' + TITLE_PX + 'px;white-space:nowrap}',
    '.sk-name::after{content:"";position:absolute;inset:-8px -12px}', // 押せる範囲を広げる
    '.sk-name ha-icon{display:flex}',
    '.sk-name svg{width:20px;height:20px;fill:var(--secondary-text-color)}',
    '.sk-menu{position:absolute;top:' + (TITLE_PX + 8) + 'px;left:0;box-sizing:border-box;min-width:240px;max-height:calc(100vh - 96px);overflow-y:auto;padding:8px 0;border-radius:12px;background:var(--card-background-color,#fff);color:var(--primary-text-color);box-shadow:0 4px 20px rgba(0,0,0,.28)}',
    '.sk-menu button{display:flex;align-items:center;gap:12px;width:100%;min-height:48px;padding:0 20px;background:none;color:inherit;font-size:16px;white-space:nowrap;text-align:start}',
    '.sk-menu button:focus-visible,.sk-menu button:active{background:var(--secondary-background-color)}',
    '.sk-menu [aria-checked=true]{color:var(--primary-color);font-weight:500}',
    '.sk-menu .sk-exit{margin-top:8px;padding-top:8px;border-top:1px solid var(--divider-color)}',
    '.sk-resume{position:fixed;right:calc(24px + var(--safe-area-inset-right,0px));bottom:calc(24px + var(--safe-area-inset-bottom,0px));z-index:6;height:48px;padding:0 24px;border-radius:24px;background:var(--primary-color);color:var(--text-primary-color,#fff);font-size:16px;box-shadow:0 2px 10px rgba(0,0,0,.3)}'
  ].join('\n');
  var CHEVRON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.41,8.58L12,13.17L16.59,8.58L18,10L12,16L6,10L7.41,8.58Z"/></svg>';

  var paused = false;          // 「メニューとヘッダーを表示」のあと。ダッシュボードを離れるか、開き直すと戻る
  var ownsHaKiosk = false;     // HA 本体の全画面（左メニューを隠す）を、ここから有効にしたか
  var forced = '';             // 保存できないブラウザー用の控え

  function device() {
    var ua = navigator.userAgent, touch = navigator.maxTouchPoints > 0;
    var large = Math.min(screen.width, screen.height) >= TABLET_PX;
    if (!touch) return '';
    if (/iPad|Macintosh/.test(ua)) return 'ipad'; // iPad は Mac を名乗る。Mac にタッチはない
    if (/Android/.test(ua)) return large || !/Mobile/.test(ua) ? 'android_tablet' : '';
    // 大きめの Android タブレットの Chrome は、初期設定で PC 版サイトを要求して Linux の PC を名乗る
    if (/X11; Linux/.test(ua) && large && matchMedia('(hover: none) and (pointer: coarse)').matches) return 'android_tablet';
    return '';
  }
  function override() {
    try { return localStorage.getItem(STORE) || forced; } catch (e) { return forced; }
  }
  function isTarget(kiosk) {
    if (!kiosk) return false;
    var own = override();
    if (own) return own === 'on';
    if (kiosk === 'all') return true;
    var d = device();
    return d === 'android_tablet' || (d === 'ipad' && kiosk === 'tablet');
  }
  // ?kiosk=on / off / auto をこの端末に覚えさせ、URL からは消す
  function readUrl() {
    var q = new URLSearchParams(location.search), v = q.get('kiosk');
    if (v !== 'on' && v !== 'off' && v !== 'auto') return;
    forced = v === 'auto' ? '' : v;
    try {
      if (forced) localStorage.setItem(STORE, forced);
      else localStorage.removeItem(STORE);
    } catch (e) { /* 保存できなければ、開いている間だけ効く */ }
    q.delete('kiosk');
    var rest = q.toString();
    history.replaceState(history.state, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
  }
  // HA 本体の全画面を使う。アプリの設定などで先に有効になっていたら、触らない
  function setHaKiosk(on) {
    var ha = document.querySelector('home-assistant');
    if (!ha || !ha.hass || (on ? ha.hass.kioskMode : !ownsHaKiosk)) return;
    ownsHaKiosk = on;
    window.dispatchEvent(new CustomEvent('hass-kiosk-mode', { detail: { enable: on } }));
  }
  function viewName(root, idx) {
    var views = root.lovelace.config.views, v = views[idx], panel = root.hass.panels[panelPath()];
    return v.title || (views.length === 1 && panel && panel.title) || (v.icon ? '' : v.path || String(idx + 1));
  }
  function titleOf(view) {
    var el = view.firstElementChild;
    return el && el.classList.contains('sk-title') ? el : null;
  }

  function Kiosk(session) {
    this.session = session;
    this.root = session.root;
    this.box = session.box;
    this.on = false;
    this.style = document.createElement('style');
    this.style.textContent = CSS_TEXT;
    this.root.shadowRoot.appendChild(this.style);

    var self = this;
    // タブの切り替えと作り直し、編集モードの出入りに追いつく
    this.observer = new MutationObserver(function () { self.guard('sync'); });
    this.observer.observe(this.box, { childList: true, subtree: true });
    this.observer.observe(this.box.parentNode, { attributes: true, attributeFilter: ['class'] });
    // 画面の幅やバッジの出入りに合わせて、タブ名を置き直す
    this.sized = new WeakSet();
    this.sizes = new ResizeObserver(function () { self.guard('arrange'); });
    this.events = new AbortController();
    var opt = { capture: true, signal: this.events.signal };
    document.addEventListener('pointerdown', function (e) {
      if (self.menu && e.composedPath().indexOf(self.menu.parentNode) < 0) self.closeMenu();
    }, opt);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') self.closeMenu(); }, opt);
  }
  var K = Kiosk.prototype;

  K.destroy = function () {
    this.dead = true;
    this.pending = false;
    clearTimeout(this.timer);
    this.observer.disconnect();
    this.sizes.disconnect();
    this.events.abort();
    this.toggle(false);
    this.offerResume(false);
    this.style.remove();
  };
  // 例外が出たら、操作できなくならないように通常の表示へ戻す
  K.guard = function (name, arg) {
    if (this.dead) return;
    try { this[name](arg); } catch (err) {
      console.warn('[swipe-kiosk]', name, err);
      this.broken = true;
      this.pending = false;
      try { this.toggle(false); } catch (e) { /* 後始末の失敗は無視 */ }
    }
  };
  K.views = function () { return Array.prototype.filter.call(this.box.children, isView); };

  K.sync = function () {
    var r = this.root, o = options(r), view = this.box.lastElementChild;
    var conf = isView(view) ? r.lovelace.config.views[view.index] : null;
    // 編集中と、戻るボタンが要るサブビューでは、通常の表示にする
    var here = !!o && isTarget(o.kiosk) && !this.broken && this.box.isConnected && matches(r) && !r.lovelace.editMode;
    var want = here && !paused && !!conf && !conf.subview, self = this;
    clearTimeout(this.timer);
    this.pending = want && !view.firstElementChild; // 中身ができるまで、タブ名を出せない
    if (!this.pending) this.toggle(want);
    else this.timer = setTimeout(function () { self.pending = false; self.toggle(false); reconcile(); }, TITLE_WAIT_MS);
    this.offerResume(here && paused);
    if (this.menu && !this.menu.isConnected) this.menu = null;
    this.views().forEach(this.mount, this);
  };
  K.toggle = function (on) {
    if (this.on === on) return;
    this.on = on;
    this.root.toggleAttribute('swipe-kiosk', on);
    if (!on) { this.closeMenu(); this.views().forEach(this.unmount, this); }
    // 別の画面へ移ったときは、移った先が全画面かどうか分かってから決める（左メニューのちらつき防止）
    if (on || matches(this.root)) reconcile();
    var pager = this.session.pager;
    if (pager) pager.guard('onResize'); // 上の余白が変わるので、隣のタブも置き直す
  };
  K.offerResume = function (show) {
    var self = this;
    if (show === !!this.button) return;
    if (!show) { this.button.remove(); this.button = null; return; }
    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'sk-resume';
    this.button.textContent = words(this.root).resume;
    this.button.addEventListener('click', function () { paused = false; self.guard('sync'); });
    this.root.shadowRoot.appendChild(this.button);
  };

  // ---- タブ名 ----
  K.mount = function (view) {
    var r = this.root, conf = r.lovelace.config.views[view.index], el = titleOf(view);
    if (!this.on || !conf || conf.subview) return this.unmount(view);
    if (!el) {
      if (!view.firstElementChild) return; // HA が中身を入れるときに消されるので、できてから入れる
      el = this.build(view);
      view.insertBefore(el, view.firstChild);
    }
    var name = viewName(r, view.index), key = (conf.icon || '') + '|' + name;
    if (el.dataset.key !== key) {
      el.dataset.key = key;
      this.label(el.firstElementChild, conf.icon, name);
      el.firstElementChild.insertAdjacentHTML('beforeend', CHEVRON);
    }
    this.place(view);
  };
  K.unmount = function (view) {
    var el = titleOf(view), head = this.badgeRow(view);
    if (el) el.remove();
    if (head) head.style.removeProperty('padding-inline');
  };
  K.build = function (view) {
    var self = this, el = document.createElement('div'), name = document.createElement('button');
    el.className = 'sk-title';
    name.type = 'button';
    name.className = 'sk-name';
    name.setAttribute('aria-haspopup', 'menu');
    name.setAttribute('aria-expanded', 'false');
    name.addEventListener('click', function () { self.guard(self.menu ? 'closeMenu' : 'openMenu', view); });
    el.appendChild(name);
    return el;
  };
  K.label = function (button, icon, name) {
    button.textContent = '';
    if (icon) {
      var i = document.createElement('ha-icon');
      i.setAttribute('icon', icon);
      button.appendChild(i);
    }
    button.appendChild(document.createTextNode(name));
  };
  K.badgeRow = function (view) {
    var inner = view.lastElementChild;
    return inner && inner.shadowRoot && inner.shadowRoot.querySelector('hui-view-header,hui-view-badges');
  };
  K.arrange = function () {
    if (this.on) this.views().filter(titleOf).forEach(this.place, this);
  };
  // バッジの行があれば、その左端に重ねる。なければ、タブ名だけの行を作る
  K.place = function (view) {
    var el = titleOf(view), inner = view.lastElementChild, head = this.badgeRow(view);
    if (inner === el || !inner.shadowRoot) return;
    [el, inner, head].forEach(function (x) {
      if (x && !this.sized.has(x)) { this.sized.add(x); this.sizes.observe(x); }
    }, this);
    var row = !!head && head.offsetHeight > 0; // 出すバッジがなければ 0
    var body = row ? head : inner.shadowRoot.querySelector('.container,#columns') || inner;
    var from = inner.getBoundingClientRect(), at = body.getBoundingClientRect();
    var top = at.top - from.top + (parseFloat(getComputedStyle(body).paddingTop) || 0);
    var left = Math.max(8, at.left - from.left);
    set(el, {
      'margin-left': left + 'px',
      'margin-top': (row ? top : GAP_PX) + 'px',
      'margin-bottom': (row ? -top - TITLE_PX : GAP_PX - top) + 'px'
    });
    // 左右を同じだけ空けて、バッジを中央に置いたまま重なりを防ぐ
    if (head) head.style.setProperty('padding-inline', el.offsetWidth + GAP_PX + 'px');
  };

  // ---- タブ名を押したときの一覧 ----
  K.openMenu = function (view) {
    var self = this, r = this.root, el = titleOf(view), menu = document.createElement('div');
    menu.className = 'sk-menu';
    menu.setAttribute('role', 'menu');
    function item(role, run) {
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', role);
      b.addEventListener('click', function () { self.closeMenu(); run(); });
      return menu.appendChild(b);
    }
    r.lovelace.config.views.forEach(function (v, i) {
      if (v.subview || !canSee(v, r.hass.user)) return;
      var b = item('menuitemradio', function () { navigate(r, i); });
      b.setAttribute('aria-checked', String(i === view.index));
      self.label(b, v.icon, viewName(r, i));
    });
    var exit = item('menuitem', function () { paused = true; self.guard('sync'); });
    exit.className = 'sk-exit';
    exit.textContent = words(r).exit;
    el.appendChild(menu);
    el.classList.add('sk-open');
    el.firstElementChild.setAttribute('aria-expanded', 'true');
    this.menu = menu;
  };
  K.closeMenu = function () {
    if (!this.menu) return;
    var el = this.menu.parentNode;
    this.menu.remove();
    this.menu = null;
    if (!el) return;
    el.classList.remove('sk-open');
    el.firstElementChild.setAttribute('aria-expanded', 'false');
  };

  // ==== ダッシュボードへの取り付け ====
  var PATROL_MS = 5000;
  var sessions = [], waiting = 0;

  function Session(root, box) {
    this.root = root;
    this.box = box;
  }
  Session.prototype.sync = function () {
    var o = options(this.root);
    if (!this.kiosk && o && isTarget(o.kiosk)) this.kiosk = new Kiosk(this);
    if (this.kiosk) this.kiosk.guard('sync');
    if (!this.pager && o && o.swipe) this.pager = new Pager(this.root, this.box);
    if (this.pager) this.pager.guard('sync');
  };
  Session.prototype.destroy = function () {
    if (this.pager) this.pager.destroy();
    if (this.kiosk) this.kiosk.destroy();
  };

  // 左メニューを、いま見ているダッシュボードに合わせて隠す・戻す。表示の準備中なら決まるまで待つ
  function reconcile() {
    var kiosks = sessions.map(function (s) { return s.kiosk; }).filter(Boolean);
    if (kiosks.some(function (k) { return k.pending; })) return;
    setHaKiosk(kiosks.some(function (k) { return k.on; }));
  }
  function attach(tries) {
    clearTimeout(waiting);
    waiting = 0;
    var root = findRoot();
    var box = root && root.shadowRoot && root.shadowRoot.querySelector('hui-view-container');
    if (box && matches(root) && root.lovelace && root.lovelace.config && root.hass && isView(box.lastElementChild)) {
      var session = sessions.filter(function (s) { return s.box === box; })[0];
      if (!session && options(root)) sessions.push(session = new Session(root, box));
      if (session) session.sync();
      reconcile();
    } else if (tries > 0) {
      // 開いた直後に一瞬ヘッダーが見えるのを短くするため、はじめの2秒は細かく見に行く
      waiting = setTimeout(function () { attach(tries - 1); }, tries > 40 ? 50 : 300);
    } else {
      reconcile();
    }
  }
  function kick() {
    readUrl();
    sessions.forEach(function (s) { if (s.kiosk) s.kiosk.guard('sync'); });
    if (!sessions.some(function (s) { return matches(s.root); })) paused = false;
    var ha = document.querySelector('home-assistant');
    var panel = ha && ha.hass && ha.hass.panels && ha.hass.panels[panelPath()];
    if (panel && panel.component_name !== 'lovelace') reconcile();
    attach(80);
  }
  // 離れた画面を片づけ、あとから書き足した設定や作り直された画面を拾う
  function patrol() {
    sessions = sessions.filter(function (s) {
      if (s.box.isConnected) return true;
      s.destroy();
      return false;
    });
    if (document.hidden || waiting) return;
    attach(0);
    sessions.forEach(function (s) { if (s.pager) s.pager.guard('refresh'); });
  }
  window.addEventListener('location-changed', kick);
  window.addEventListener('popstate', kick);
  setInterval(patrol, PATROL_MS);
  window.__swipeKiosk = { version: VERSION, sessions: function () { return sessions; }, device: device };
  kick();
})();
