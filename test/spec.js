'use strict';
const UA = {
  tablet: 'Mozilla/5.0 (Linux; Android 14; Tablet) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36',
  phone: 'Mozilla/5.0 (Linux; Android 14; Phone) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36',
  ipad: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15',
  pc: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36'
};
const DEVICE = {
  tablet: { ua: UA.tablet, touch: true, screen: [1280, 800] },
  phone: { ua: UA.phone, touch: true, screen: [390, 800] },
  ipad: { ua: UA.ipad, touch: true, screen: [1180, 820] },
  pc: { ua: UA.pc, touch: false, screen: [1280, 800] }
};
const VIEWS = [
  { title: 'ホーム', path: 'home' },
  { title: '照明', path: 'lights' },
  { title: '詳細', path: 'sub', subview: true },
  { title: '管理', path: 'admin', visible: [{ user: 'other' }] },
  { title: '空調', path: 'climate' }
];
const cases = [];
const test = (name, device, options, run, extra = {}) => cases.push({ name, device, options, run, extra });

function ok(value, message) { if (!value) throw new Error(message); }
function same(actual, expected, message) {
  ok(JSON.stringify(actual) === JSON.stringify(expected), `${message}: ${JSON.stringify(actual)}（期待 ${JSON.stringify(expected)}）`);
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(check, message) {
  for (let i = 0; i < 100; i++) { if (check()) return; await sleep(30); }
  throw new Error('時間切れ: ' + message);
}

const hidden = w => w.getComputedStyle(w.fake.header()).display === 'none';
const title = w => w.fake.view().querySelector('.sk-name');
const fullscreen = w => until(() => hidden(w) && title(w), '全画面にならない');
const attached = w => until(() => w.__swipeKiosk.sessions().length, 'ダッシュボードに取り付かない');
async function normal(w) { await sleep(400); ok(!hidden(w) && !title(w) && !w.fake.hass.kioskMode, '通常の表示のはず'); }

async function swipe(w, from, to, target) {
  const el = target || w.fake.view().querySelector('hui-sections-view').shadowRoot.querySelector('p');
  const fire = (type, x, y) => {
    const t = new w.Touch({ identifier: 1, target: el, clientX: x, clientY: y });
    const now = type === 'touchend' ? [] : [t];
    el.dispatchEvent(new w.TouchEvent(type, { bubbles: true, composed: true, cancelable: true, touches: now, targetTouches: now, changedTouches: [t] }));
  };
  fire('touchstart', ...from);
  for (let i = 1; i <= 8; i++) {
    await sleep(16);
    fire('touchmove', from[0] + (to[0] - from[0]) * i / 8, from[1] + (to[1] - from[1]) * i / 8);
  }
  fire('touchend', ...to);
  await sleep(500);
}

// ---- 全画面 ----
test('Android タブレットは全画面になる', 'tablet', true, async w => {
  await fullscreen(w);
  same(title(w).textContent, 'ホーム', 'タブ名');
  ok(w.fake.hass.kioskMode, '左メニューも隠す');
});
test('スマホは通常の表示のまま', 'phone', true, normal);
test('PC は通常の表示のまま', 'pc', true, normal);
test('iPad は、初期値では通常の表示のまま', 'ipad', true, normal);
test('iPad は、kiosk: tablet で全画面になる', 'ipad', { kiosk: 'tablet' }, fullscreen);
test('kiosk: false なら、タブレットでも通常の表示', 'tablet', { kiosk: false }, normal);
test('設定を書いていないダッシュボードには触らない', 'tablet', undefined, async w => {
  await normal(w);
  same(w.__swipeKiosk.sessions().length, 0, '取り付いた数');
});
test('?kiosk=on は端末に残り、URL から消える', 'pc', true, async w => {
  await fullscreen(w);
  same([w.localStorage.getItem('swipe-kiosk'), w.location.search], ['on', '?x=1'], '保存と URL');
}, { query: '?x=1&kiosk=on' });
test('?kiosk=off で、タブレットでも通常の表示になる', 'tablet', true, normal, { query: '?kiosk=off' });
test('?kiosk=on でも、kiosk: false のダッシュボードは通常の表示', 'tablet', { kiosk: false }, normal, { query: '?kiosk=on' });
test('?kiosk に決まった値以外が来たら、何も保存しない', 'pc', true, async w => {
  await normal(w);
  same(w.localStorage.length, 0, '保存した数');
}, { query: '?kiosk=%3Cscript%3E' });
test('編集モードではヘッダーが戻る', 'tablet', true, async w => {
  await fullscreen(w);
  w.fake.root.lovelace.editMode = true;
  w.fake.box.parentNode.className = 'edit-mode';
  await until(() => !hidden(w) && !title(w), 'ヘッダーが戻らない');
});
test('サブビューではヘッダーを隠さない', 'tablet', true, normal, { path: 'sub' });

// ---- タブの一覧 ----
test('一覧には、見てよいタブだけが並ぶ', 'tablet', true, async w => {
  await fullscreen(w);
  title(w).click();
  const names = [...w.fake.view().querySelectorAll('.sk-menu button')].map(b => b.textContent);
  same(names, ['ホーム', '照明', '空調', 'メニューとヘッダーを表示'], '一覧');
  w.fake.view().querySelectorAll('.sk-menu button')[1].click();
  await until(() => w.location.pathname === '/lovelace/lights' && title(w) && title(w).textContent === '照明', '照明に移らない');
});
test('通常の表示に戻し、もう一度全画面にできる', 'tablet', true, async w => {
  await fullscreen(w);
  title(w).click();
  w.fake.view().querySelector('.sk-exit').click();
  await until(() => !hidden(w) && w.fake.$('.sk-resume'), '通常の表示に戻らない');
  ok(!w.fake.hass.kioskMode, '左メニューも戻る');
  w.fake.$('.sk-resume').click();
  await fullscreen(w);
});
test('タブ名に HTML が書かれていても、文字として出す', 'tablet', true, async w => {
  await fullscreen(w);
  title(w).click();
  ok(title(w).textContent.includes('<img'), 'タブ名が文字で出ていない');
  ok(!w.fake.root.shadowRoot.querySelector('img') && !w.hacked, 'HTML として解釈された');
}, { views: [{ title: '<img src=x onerror="hacked=1">', icon: '"><img src=x onerror="hacked=1">' }, { title: '照明' }] });

// ---- 言語 ----
for (const [language, exit, resume, prep, avg, max] of [
  ['en', 'Show menu and header', 'Back to full screen', 'prep', 'avg', 'max'],
  ['ja', 'メニューとヘッダーを表示', '全画面に戻す', '準備', '平均', '最大'],
  ['zh-Hans', '显示侧边栏和顶栏', '返回全屏', '准备', '平均', '最大'],
  ['zh-Hant', '顯示側邊欄與頂部列', '返回全螢幕', '準備', '平均', '最大'],
  ['fr', 'Show menu and header', 'Back to full screen', 'prep', 'avg', 'max'] // 用意のない言語には英語を出す
]) {
  test(`HA の言語に合わせて文言が変わる: ${language}`, 'tablet', { debug: true }, async w => {
    const debug = () => [...w.fake.root.shadowRoot.children].map(e => e.textContent).find(t => t.startsWith('swipe-kiosk ')) || '';
    await fullscreen(w);
    await until(debug, '隣のタブの用意が終わらない');
    await swipe(w, [600, 200], [200, 205]);
    ok(new RegExp(`^swipe-kiosk dev / ${prep} \\d+ms( / ${avg} \\d+fps / ${max} \\d+ms)?$`).test(debug()), 'debug の表示: ' + debug());
    await fullscreen(w);
    title(w).click();
    const button = w.fake.view().querySelector('.sk-exit');
    same(button.textContent, exit, '一覧の下のボタン');
    button.click();
    await until(() => w.fake.$('.sk-resume'), '通常の表示に戻らない');
    same(w.fake.$('.sk-resume').textContent, resume, '右下のボタン');
  }, { language });
}

// ---- スワイプ ----
test('左へスワイプすると、次のタブへ移る', 'phone', true, async w => {
  await attached(w);
  await swipe(w, [300, 200], [60, 205]);
  same([w.location.pathname, w.fake.root._curView, w.fake.view().index], ['/lovelace/lights', 1, 1], '移った先');
  ok(!w.fake.view().style.transform && !w.fake.view().inert, '後始末');
});
test('見えないタブとサブビューは飛ばす', 'phone', true, async w => {
  await attached(w);
  await swipe(w, [300, 200], [60, 205]);
  same(w.location.pathname, '/lovelace/climate', '移った先');
}, { path: 'lights' });
test('端のタブからは、外へ移らない', 'phone', true, async w => {
  await attached(w);
  await swipe(w, [60, 200], [300, 205]);
  same(w.fake.root._curView, 0, 'タブ');
});
test('縦の動きでは、タブは変わらない', 'phone', true, async w => {
  await attached(w);
  await swipe(w, [200, 500], [140, 200]);
  same(w.fake.root._curView, 0, 'タブ');
});
test('スライダーの上では、タブは変わらない', 'phone', true, async w => {
  await attached(w);
  await swipe(w, [300, 80], [60, 80], w.fake.view().querySelector('hui-sections-view').shadowRoot.querySelector('ha-slider'));
  same(w.fake.root._curView, 0, 'タブ');
});
test('swipe: false なら、スワイプしない', 'phone', { swipe: false }, async w => {
  await attached(w);
  await swipe(w, [300, 200], [60, 205]);
  same(w.location.pathname, '/lovelace/home', 'タブ');
});
test('HA の中の作りが変わっても、アニメーションなしで移れる', 'phone', true, async w => {
  await attached(w);
  await swipe(w, [300, 200], [60, 205]);
  same(w.location.pathname, '/lovelace/lights', '移った先');
}, { noCache: true });

// ---- 実行 ----
const envs = {};
window.envs = envs; // frame.html から読む
async function runCase(c, i) {
  localStorage.clear();
  const d = DEVICE[c.device], config = { views: c.extra.views || VIEWS };
  if (c.options !== undefined) config.swipe_kiosk = c.options;
  envs['case' + i] = { ...d, config: JSON.parse(JSON.stringify(config)), noCache: c.extra.noCache, language: c.extra.language };
  const frame = document.createElement('iframe');
  frame.name = 'case' + i;
  frame.width = d.screen[0];
  frame.height = d.screen[1];
  frame.src = '/lovelace/' + (c.extra.path || 'home') + (c.extra.query || '');
  const loaded = new Promise(r => { frame.onload = r; });
  document.getElementById('stage').replaceChildren(frame);
  await loaded;
  try {
    ok(frame.contentWindow.__swipeKiosk, 'プラグインが読み込めない');
    await c.run(frame.contentWindow);
    return null;
  } catch (err) { return err.message; }
}
(async () => {
  const only = new URLSearchParams(location.search).get('only'); // 1件だけ見たいとき: /test/?only=0
  const results = [];
  for (let i = 0; i < cases.length; i++) {
    if (only !== null && Number(only) !== i) continue;
    const error = await runCase(cases[i], i);
    results.push({ name: cases[i].name, error });
    document.getElementById('log').textContent += `${error ? '✗' : '✓'} ${i} ${cases[i].name}${error ? ' — ' + error : ''}\n`;
  }
  await fetch('/result', { method: 'POST', body: JSON.stringify(results) });
})();
