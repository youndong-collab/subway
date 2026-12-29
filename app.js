import { SERVER } from './config.js?v=a76799c82e';

const $ = (id) => document.getElementById(id);
const KEY = 'subway-end';
let sub = null, ends = [], timer = 0;

async function call(path, body) {
  if (!SERVER) throw new Error('알림 서버가 아직 연결되지 않았습니다.');
  const r = await fetch(SERVER + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {})
    .catch(() => { throw new Error('알림 서버에 연결하지 못했습니다.'); });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.why || `서버 오류 ${r.status}`);
  return j;
}

function say(el, text, bad = false) { el.textContent = text; el.classList.toggle('bad', bad); }

function row(list, head, tail) {
  const li = document.createElement('li'), b = document.createElement('b'), s = document.createElement('span');
  b.textContent = head; s.textContent = tail; li.append(b, s); list.append(li);
}

function show() {
  const on = !!sub, busy = ends.length > 0;
  $('allow').hidden = on;
  $('tests').hidden = !on || busy;
  $('count').hidden = !busy;
}

function same(buf, key) {
  if (!buf) return false;
  return btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') === key;
}

async function allow() {
  $('allow').disabled = true;
  try {
    // 아이폰은 버튼을 누른 바로 그 순간에만 허용 창을 띄워 준다. 다른 일보다 먼저 묻는다.
    const ok = await Notification.requestPermission();
    if (ok !== 'granted') return say($('state'), '알림이 꺼져 있습니다. 아이폰 설정 > 알림 > 지하철 알림에서 켜 주세요.', true);
    const { key } = await call('/key');
    const reg = await navigator.serviceWorker.ready;
    let cur = await reg.pushManager.getSubscription();
    if (cur && !same(cur.options.applicationServerKey, key)) { await cur.unsubscribe(); cur = null; }
    sub = cur ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    say($('state'), '알림이 켜졌습니다. 버튼을 누르고 바로 아이폰을 잠그세요.');
  } catch (e) { say($('state'), e.message, true); }
  finally { $('allow').disabled = false; show(); }
}

function tick() {
  const now = Date.now();
  ends = ends.filter((t) => t > now);
  if (!ends.length) {
    clearInterval(timer); timer = 0; localStorage.removeItem(KEY); show();
    say($('state'), '보낼 알림을 모두 보냈습니다. 워치에 왔는지 확인하세요.');
    setTimeout(history, 2500);
    return;
  }
  $('left').textContent = `${Math.ceil((ends[0] - now) / 1000)}초 뒤`;
}

function run() { clearInterval(timer); timer = setInterval(tick, 250); tick(); show(); }

async function start(plan) {
  const all = document.querySelectorAll('[data-plan]');
  all.forEach((b) => { b.disabled = true; });
  try {
    const r = await call('/start', { sub, plan });
    ends = r.at.map((t) => t - r.now + Date.now());
    localStorage.setItem(KEY, JSON.stringify(ends));
    $('log').replaceChildren();
    say($('state'), '서버가 알림을 준비했습니다.');
    run();
  } catch (e) { say($('state'), e.message, true); }
  finally { all.forEach((b) => { b.disabled = false; }); }
}

async function stop() {
  try { await call('/stop', { sub }); ends = []; tick(); say($('state'), '멈췄습니다.'); }
  catch (e) { say($('state'), e.message, true); }
}

async function history() {
  if (!sub) return;
  try {
    const { log } = await call('/log', { sub });
    $('log').replaceChildren();
    for (const x of log) {
      const good = x.status >= 200 && x.status < 300;
      const at = new Date(x.sent + 9 * 3600e3).toISOString().slice(11, 19);
      const late = ((x.sent - x.at) / 1000).toFixed(1);
      row($('log'), x.title, good ? `${at}에 보냄 · 예정보다 ${late}초 늦음` : `${at} 실패 · ${x.status || '연결 안 됨'} ${x.why}`);
    }
  } catch (e) { say($('state'), e.message, true); }
}

async function ask() {
  $('ask').disabled = true;
  $('trains').replaceChildren();
  say($('answer'), '받아 오는 중입니다.');
  try {
    const r = await call('/train');
    if (!r.ok) return say($('answer'), `받지 못했습니다. ${r.why}${r.where ? ` (서버 위치 ${r.where})` : ''}`, true);
    say($('answer'), `성공. ${(r.ms / 1000).toFixed(1)}초 걸렸습니다.${r.where ? ` (서버 위치 ${r.where})` : ''}`);
    for (const t of r.list) row($('trains'), `${t.line} ${t.to}행`, `${t.say} · 열차 ${t.train} · ${t.age}초 전 정보`);
  } catch (e) { say($('answer'), e.message, true); }
  finally { $('ask').disabled = false; }
}

$('allow').onclick = allow;
$('stop').onclick = stop;
$('ask').onclick = ask;
document.querySelectorAll('[data-plan]').forEach((b) => { b.onclick = () => start(b.dataset.plan); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && sub) { if (ends.length) tick(); else history(); } });

(async () => {
  const phone = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (phone && !navigator.standalone) { $('install').hidden = false; $('watch').hidden = true; return; }
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return say($('state'), '이 기기나 브라우저는 웹앱 알림을 지원하지 않습니다. 아이폰은 iOS 16.4부터 됩니다.', true);
  try {
    const reg = await navigator.serviceWorker.register('sw.js');
    if (Notification.permission === 'granted') sub = await reg.pushManager.getSubscription();
  } catch (e) { return say($('state'), '준비하지 못했습니다. ' + e.message, true); }
  say($('state'), sub ? '알림이 켜져 있습니다. 버튼을 누르고 바로 아이폰을 잠그세요.' : '버튼을 눌러 알림을 허용해 주세요.');
  show();
  if (sub) {
    try { ends = JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { ends = []; }
    if (ends.length) run(); else history();
  }
})();
