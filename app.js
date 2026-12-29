import { LINES } from './lines.js?v=eba96def32';
import { norm, path, stations } from './route.js?v=eba96def32';
import { allow, call, needHome, prepare, problem, sub } from './alarm.js?v=eba96def32';

const app = document.getElementById('app');
const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e[k] = v; else if (k === 'style') e.style.cssText = v; else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return e;
};
const icon = (d) => { const s = document.createElement('span'); s.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`; return s.firstChild; };
const SWAP = '<path d="M7 4v16M7 4 3.5 7.5M7 4l3.5 3.5M17 20V4M17 20l-3.5-3.5M17 20l3.5-3.5"/>';
const TRAIN = '<g stroke="#fff"><rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 11h14M8 21l1.5-3M16 21l-1.5-3"/></g>';

// 기억해 두는 것 : 탄 길, 알림 단계, 두 번 울리기
const keep = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem('subway-' + k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem('subway-' + k, JSON.stringify(v)); } catch { /* 저장 못 해도 쓸 수는 있다 */ } },
};
const S = { line: null, from: null, to: null, stages: keep.get('stages', [2, 1, 0]), twice: keep.get('twice', false), routes: keep.get('routes', []), edit: false, ride: null, gap: 0 };
S.routes = S.routes.filter((r) => LINES[r.line] && path(r.line, r.from, r.to));
if (S.routes[0]) ({ line: S.line, from: S.from, to: S.to } = S.routes[0]);

let screen = 0, timer = 0;                    // 화면을 옮기면 번호가 바뀌어, 늦게 온 답이 새 화면을 덮지 않는다
function show(...kids) { app.replaceChildren(...kids.flat().filter(Boolean)); }
function enter() { clearTimeout(timer); window.scrollTo(0, 0); return ++screen; }

const paint = (line) => {
  const c = LINES[line].color, v = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).map((x) => x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4);
  const lum = .2126 * v[0] + .7152 * v[1] + .0722 * v[2];
  return `--c:${c};--on:${1.05 / (lum + .05) >= 2.6 ? '#fff' : '#111418'}`;
};
const badge = (line) => { const n = LINES[line].name, num = /^\d호선$/.test(n); return h('span', { class: num ? 'badge num' : 'badge', style: paint(line), 'aria-label': n }, num ? n[0] : n.replace(/선$/, '')); };
const top = (title, back) => h('header', { class: 'top' }, back && h('button', { class: 'back', onclick: back, 'aria-label': '뒤로' }, '뒤로'), h('h1', {}, title));
const mins = (ms) => { const m = Math.round(ms / 60e3); return m <= 0 ? '곧' : `${m}분`; };
const clock = (ms) => new Date(ms + 9 * 3600e3).toISOString().slice(11, 16);
const serverNow = () => Date.now() + S.gap;
const at = (name, s) => `${name} ${['들어가는 중', '도착', '출발', '가는 중'][s]}`;
const label = (n) => n === 0 ? '도착 직전' : `${n}정거장 전`;

/* ───── 처음 ───── */
function home() {
  enter(); S.edit &&= S.routes.length > 0;
  const stop = (what, name) => h('button', { class: 'stop', onclick: () => pick(what) }, h('span', {}, what === 'from' ? '탈 역' : '내릴 역'), h('b', { class: name ? null : 'none' }, name ?? '역 고르기'));
  show(
    h('header', { class: 'top' }, h('h1', {}, '지하철 알림'), h('button', { onclick: setup }, '알림 설정')),
    notice(),
    h('div', { class: 'ends', style: S.line ? paint(S.line) : null },
      stop('from', S.from), stop('to', S.to),
      S.from && S.to && h('button', { class: 'swap', 'aria-label': '탈 역과 내릴 역 바꾸기', onclick: () => { [S.from, S.to] = [S.to, S.from]; home(); } }, icon(SWAP))),
    h('button', { class: 'main', disabled: !(S.from && S.to), onclick: trains }, '열차 찾기'),
    S.routes.length > 0 && h('div', { class: 'head' }, h('h2', {}, '최근 탄 길'), h('button', { onclick: () => { S.edit = !S.edit; home(); } }, S.edit ? '마침' : '지우기')),
    S.routes.length > 0 && h('ul', { class: 'rows' }, S.routes.map((r, i) => h('li', {},
      h('button', { class: 'row', onclick: () => { Object.assign(S, { line: r.line, from: r.from, to: r.to, edit: false }); trains(); } }, badge(r.line), h('span', {}, h('b', {}, `${r.from} → ${r.to}`))),
      S.edit && h('button', { class: 'del', 'aria-label': `${r.from}에서 ${r.to} 지우기`, onclick: () => { S.routes.splice(i, 1); keep.set('routes', S.routes); home(); } }, '지우기')))));
}

function notice() {
  if (needHome) return h('div', { class: 'note', style: 'margin-bottom:14px' }, h('b', {}, '먼저 홈 화면에 추가하세요'), '아이폰은 홈 화면에 추가한 앱에만 알림을 보내 줍니다. 사파리의 공유 버튼에서 「홈 화면에 추가」를 고른 뒤 새 아이콘으로 여세요.');
  if (problem) return h('div', { class: 'note bad', style: 'margin-bottom:14px' }, problem);
  if (sub) return null;
  const why = h('p', { class: 'bad', role: 'alert' });
  return h('div', { class: 'note', style: 'margin-bottom:14px' }, h('b', {}, '알림이 꺼져 있습니다'), '내릴 역을 워치로 알리려면 켜야 합니다.', why,
    h('button', { class: 'plain', onclick: async (e) => { const b = e.currentTarget; b.disabled = true; try { await allow(); home(); } catch (x) { why.textContent = x.message; b.disabled = false; } } }, '알림 켜기'));
}

/* ───── 역 고르기 ───── */
const ALL = Object.keys(LINES).flatMap((line) => stations(line).map((name) => ({ line, name, key: norm(name) })));

function pick(what) {
  enter();
  const from = what === 'to' ? S.from : null;   // 내릴 역은 탈 역과 같은 노선에서만 고른다
  let line = from ? S.line : null;
  const box = h('div'), chips = h('div', { class: 'lines' });
  const input = h('input', { class: 'search', type: 'search', placeholder: '역 이름', 'aria-label': '역 이름으로 찾기', autocomplete: 'off', autocorrect: 'off', enterkeyhint: 'search', oninput: () => list() });
  const choose = (l, name) => {
    if (what === 'from') { if (S.line !== l || S.to === name || (S.to && !path(l, name, S.to))) S.to = null; S.line = l; S.from = name; return S.to ? home() : pick('to'); }
    S.to = name; S.line = l; S.from ? trains() : pick('from');
  };
  const row = ({ line: l, name }, withBadge) => {
    const here = name === from;
    return h('li', { class: here ? 'mark' : null }, h('button', { class: 'row', disabled: here, onclick: () => choose(l, name) }, withBadge && badge(l), h('span', {}, h('b', {}, name)), here && h('small', {}, '탈 역')));
  };
  const list = () => {
    const q = norm(input.value.trim()), can = (x) => (!line || x.line === line) && (!from || x.name === from || path(line, from, x.name));
    chips.hidden = !!from || !!q;
    if (q) {
      const hit = ALL.filter((x) => can(x) && x.key.includes(q)).sort((a, b) => (b.key === q) - (a.key === q) || b.key.startsWith(q) - a.key.startsWith(q) || a.name.localeCompare(b.name, 'ko')).slice(0, 40);
      const other = from && !hit.length && ALL.some((x) => x.key.includes(q));
      return box.replaceChildren(hit.length ? h('ul', { class: 'rows' }, hit.map((x) => row(x, true))) : h('p', { class: 'wait' }, other ? `${LINES[line].name}으로 바로 갈 수 없는 역입니다. 갈아탈 역까지 먼저 고르세요.` : '찾는 역이 없습니다.'));
    }
    if (!line) return box.replaceChildren(h('p', { class: 'wait' }, '역 이름을 적거나 노선을 고르세요.'));
    const seen = new Set();
    box.replaceChildren(...LINES[line].ways.flatMap(([names], i) => {
      const mine = names.filter((n) => !seen.has(n) && can({ line, name: n })); mine.forEach((n) => seen.add(n));
      return mine.length ? [i > 0 && h('p', { class: 'way' }, `${names[0]} – ${names.at(-1)}`), h('ul', { class: 'rows' }, mine.map((name) => row({ line, name })))].filter(Boolean) : [];
    }));
    if (from) box.querySelector('.mark')?.scrollIntoView({ block: 'center' });
  };
  const chip = () => chips.replaceChildren(...Object.keys(LINES).map((l) => h('button', { 'aria-pressed': String(l === line), style: line && l !== line ? 'opacity:.35' : null, onclick: () => { line = l === line ? null : l; chip(); list(); } }, badge(l))));
  show(top(what === 'from' ? '어디에서 타세요?' : '어디에서 내리세요?', home), input, chips, from && h('p', { class: 'soft small', style: 'margin-top:10px' }, `${LINES[line].name}에서 바로 가는 역만 나옵니다. 갈아탈 때는 갈아탈 역까지 고르세요.`), box);
  chip(); list();
}

/* ───── 열차 고르기 ───── */
function trains() {
  const me = enter(), { line, from, to } = S;
  const box = h('div', {}, h('p', { class: 'wait' }, '다니는 열차를 찾는 중입니다.')), why = h('p', { class: 'bad', role: 'alert', style: 'margin-top:12px' });
  let looks = 0, busy = false;
  const start = async (train) => {
    if (busy) return; busy = true; why.textContent = '';
    box.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    try {
      const s = await allow();
      const r = await call('/ride', { sub: s, line, from, to, train, stages: S.stages, twice: S.twice });
      S.routes = [{ line, from, to }, ...S.routes.filter((x) => !(x.line === line && x.from === from && x.to === to))].slice(0, 8); keep.set('routes', S.routes);
      S.gap = r.now - Date.now(); S.ride = r.ride;
      if (me === screen) riding();
    } catch (e) { busy = false; if (me !== screen) return; why.textContent = e.message; box.querySelectorAll('button').forEach((b) => { b.disabled = false; }); load(); }
  };
  const item = (x, now) => {
    const no = x.skips === true, more = [x.fast && (no ? '급행, 이 역에는 서지 않습니다' : x.skips === null ? '급행, 서는 역인지 확인하세요' : '급행'), x.final && '막차', x.short && `${x.short}에서 운행을 마칠 수 있습니다`].filter(Boolean).join(' · ');
    const place = x.hold ? `${x.name}에서 출발 대기` : at(x.name, x.s), far = x.on ? `${x.left}정거장 남음` : x.wait ? `${x.wait}정거장 앞` : '';
    return h('li', {}, h('button', { class: 'row', disabled: no, onclick: () => start(x.train) }, h('span', {}, h('b', {}, `${x.to}행`), h('small', {}, [place, far].filter(Boolean).join(' · ')), more && h('small', { class: no ? 'bad' : null }, more)), h('em', {}, x.on ? `${mins(x.eta - now)} 뒤 도착` : x.hold ? '출발 전' : x.wait === 0 && x.s === 1 ? '역에 있음' : x.board - now < 40e3 ? '곧 옵니다' : `${mins(x.board - now)} 뒤`)));
  };
  const manual = () => h('div', {}, h('div', { class: 'head' }, h('h2', {}, '타야 할 열차가 없나요?')), h('p', { class: 'soft small', style: 'margin-bottom:10px' }, `열차가 ${from}에서 떠날 때 누르면, 역 사이 걸리는 시간으로만 추정해 알립니다.`), h('button', { class: 'plain', onclick: () => start(null) }, '방금 출발했어요'));
  const load = async () => {
    clearTimeout(timer);
    try {
      const r = await call(`/trains?line=${line}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
      if (me !== screen || busy) return;
      if (!r.ok) box.replaceChildren(h('p', { class: 'note' }, h('b', {}, '지금은 열차 위치를 볼 수 없습니다'), r.why), manual());
      else {
        const soon = r.list.filter((x) => !x.on), on = r.list.filter((x) => x.on);
        box.replaceChildren(...[
          r.sample && h('p', { class: 'note', style: 'margin-top:18px' }, h('b', {}, '일부 열차만 보입니다'), '서울시 인증키를 넣기 전이라 노선마다 5대만 나옵니다.'),
          soon.length > 0 && h('div', { class: 'head' }, h('h2', {}, `${from}에 올 열차`)), soon.length > 0 && h('ul', { class: 'rows' }, soon.map((x) => item(x, r.now))),
          on.length > 0 && h('div', { class: 'head' }, h('h2', {}, '이미 타고 있다면')), on.length > 0 && h('ul', { class: 'rows' }, on.map((x) => item(x, r.now))),
          !r.list.length && h('p', { class: 'note', style: 'margin-top:18px' }, h('b', {}, '이 구간을 바로 가는 열차가 보이지 않습니다'), '잠시 뒤 다시 찾거나, 중간에 갈아타야 하는 길이면 갈아탈 역까지 고르세요.'),
          manual()].filter(Boolean));
      }
    } catch (e) { if (me !== screen) return; box.replaceChildren(h('p', { class: 'note bad', style: 'margin-top:18px' }, e.message), h('button', { class: 'plain', style: 'margin-top:12px', onclick: () => { looks = 0; load(); } }, '다시 찾기')); return; }
    if (++looks < 12) timer = setTimeout(() => { if (me === screen && !document.hidden) load(); }, 20e3); // 켜 둔 채 잊어도 조회를 다 쓰지 않는다
    else box.prepend(h('button', { class: 'plain', style: 'margin-top:18px', onclick: () => { looks = 0; load(); } }, '열차 새로 찾기'));
  };
  const when = h('div', { class: 'when', role: 'group', 'aria-label': '알림 받을 때' });
  const draw = () => when.replaceChildren(...[2, 1, 0].map((n) => h('button', { 'aria-pressed': String(S.stages.includes(n)), onclick: () => { const next = S.stages.includes(n) ? S.stages.filter((x) => x !== n) : [...S.stages, n]; if (!next.length) return; S.stages = next; keep.set('stages', next); draw(); } }, label(n))));
  draw();
  show(top('열차 고르기', home), h('p', { class: 'route' }, badge(line), `${from} → ${to}`), h('p', { class: 'soft small', style: 'margin-top:14px' }, '알림 받을 때'), when, why, box);
  trains.again = () => { if (me === screen) { looks = 0; load(); } };
  load();
}

/* ───── 타는 중 ───── */
function riding() {
  const me = enter(), line = S.ride.line;
  const left = h('p', { class: 'left', 'aria-live': 'polite' }), live = h('p', { class: 'live' }), map = h('ul', { class: 'map', style: paint(line) }), foot = h('div', { class: 'foot' });
  show(h('div', { class: 'goal' }, h('h1', {}, S.ride.to, badge(line)), left, live), map, foot);
  let wide = false;
  const draw = () => {
    const r = S.ride, now = serverNow(), B = r.seq.length - 1, before = r.board > r.i || (r.board === r.i && r.s !== 2);
    if (r.end) {
      left.textContent = r.sent.at(-1)?.n === 0 && r.sent.at(-1).sure ? '도착했습니다' : '알림을 마쳤습니다'; live.className = 'live'; live.textContent = r.why || '따라가기를 마쳤습니다.'; map.hidden = true;
      return foot.replaceChildren(sentList(r), h('button', { class: 'main', onclick: finish }, '처음으로'));
    }
    left.textContent = r.wait ? `${r.seq[0]}에서 출발 대기` : before ? `${r.seq[r.board]}에 ${boardIn(r, now)}` : r.left <= 0 ? (r.s === 1 || r.s === 2 ? '지금 내리세요' : '곧 도착합니다') : `${r.left}정거장 남음 · ${mins(r.eta - now) === '곧' ? '곧 도착' : `약 ${mins(r.eta - now)}`}`;
    const age = Math.round((now - r.at) / 1000);
    live.className = r.lost || r.why ? 'live bad' : 'live';
    live.textContent = r.wait && !r.why ? '열차가 떠나면 따라가기 시작합니다.' : (before || r.wait || r.left <= 0 ? '' : `${clock(r.eta)} 도착 예상\n`) + (!r.train ? '걸리는 시간으로 추정하고 있습니다. 역 이름을 함께 확인하세요.' : r.lost ? '열차 정보가 끊겨 시간으로 추정하고 있습니다. 역 이름을 함께 확인하세요.' : r.why ? r.why : `${at(r.seq[r.i], r.s)} · ${age < 60 ? `${Math.max(0, age)}초` : `${Math.floor(age / 60)}분`} 전 소식`);
    const first = Math.max(0, r.i - 1), sent = Object.fromEntries(r.sent.map((x) => [x.n, x]));
    // 먼 길은 가운데 역을 접어 두어 내릴 역까지 한눈에 보이게 한다
    const lo = Math.max(r.i + 3, r.board + 2), hi = B - 3, fold = !wide && hi - lo >= 4, box = [];
    map.replaceChildren(...r.seq.flatMap((n, i) => {
      if (i < first) return [];
      if (fold && i > lo && i < hi) return [];
      if (fold && i === lo) return h('li', { class: 'fold' }, h('button', { onclick: () => { wide = true; draw(); } }, `역 ${hi - lo}개 펼치기`));
      const stage = B - i, on = i > Math.max(0, r.board) && r.stages.includes(stage), done = sent[stage];
      const note = done ? h('small', { class: 'sent' }, done.ok ? `알림 ${clock(done.at)}${done.sure ? '' : ' 추정'}` : '알림 실패') : on && !r.done.includes(stage) ? h('small', {}, '알림 예정') : i === r.board ? h('small', {}, '타는 역') : null;
      return box[i] = h('li', { class: [i === B || i === r.board ? 'big' : '', i === B ? 'last' : '', i < r.i ? 'gone' : ''].join(' ').trim() || null }, h('span', {}, n), note);
    }));
    const mid = (e) => e.offsetTop + e.offsetHeight / 2, a = box[r.i], z = r.s === 3 ? box[r.i - 1] : r.s === 2 ? box[r.i + 1] : null;
    let y = mid(a); if (z) y = (y + mid(z)) / 2;
    map.append(h('li', { class: 'train', style: `top:${y}px`, 'aria-hidden': 'true' }, icon(TRAIN)));
    foot.replaceChildren(h('button', { class: 'plain', onclick: stop }, '알림 그만 받기'));
  };
  const boardIn = (r, now) => { const w = r.boardAt - now; return w < 40e3 ? '곧 옵니다' : `${mins(w)} 뒤 옵니다`; };
  const stop = async (e) => { e.currentTarget.disabled = true; try { await call('/ride/stop', { sub }); S.ride = null; if (me === screen) home(); } catch (x) { live.className = 'live bad'; live.textContent = x.message; foot.firstChild.disabled = false; } };
  const finish = async () => { const r = S.ride; S.ride = null; keep.set('seen', r.id); home(); call('/ride/stop', { sub }).catch(() => {}); };
  const load = async () => {
    clearTimeout(timer);
    try { const r = await call('/ride/state', { sub }); if (me !== screen) return; S.gap = r.now - Date.now(); if (!r.ride) { S.ride = null; return home(); } S.ride = r.ride; draw(); }
    catch (x) { if (me !== screen) return; live.className = 'live bad'; live.textContent = x.message + ' 알림은 서버가 계속 보냅니다.'; }
    if (!S.ride?.end) timer = setTimeout(() => { if (me === screen && !document.hidden) load(); }, 8e3);
  };
  riding.again = () => { if (me === screen) load(); };
  draw(); timer = setTimeout(load, S.ride.end ? 1e9 : 4e3);
}
const sentList = (r) => h('ul', { class: 'log', style: 'margin-bottom:18px' }, r.sent.map((x) => h('li', {}, `${clock(x.at)} ${x.title}${x.ok ? '' : ' (보내지 못함)'}`)));

/* ───── 알림 설정 ───── */
function setup() {
  const me = enter();
  const state = h('p', { class: 'soft', role: 'status' }), box = h('div'), log = h('ul', { class: 'log' });
  const say = (t, bad) => { state.textContent = t; state.className = bad ? 'bad' : 'soft'; };
  const tests = () => box.replaceChildren(h('button', { class: 'plain', onclick: () => test('one') }, '20초 뒤 시험 알림'), h('button', { class: 'plain', onclick: () => test('three') }, '15초 간격으로 세 번'));
  const test = async (plan) => {
    box.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    try {
      const r = await call('/start', { sub, plan }); if (me !== screen) return;
      const ends = r.at.map((t) => t - r.now + Date.now()); log.replaceChildren(); box.replaceChildren();
      const tick = () => { if (me !== screen) return; const next = ends.find((t) => t > Date.now()); if (next) { say(`${Math.ceil((next - Date.now()) / 1000)}초 뒤에 옵니다. 지금 아이폰을 잠그세요.`); timer = setTimeout(tick, 250); } else { say('모두 보냈습니다. 워치가 울렸나요?'); tests(); timer = setTimeout(history, 2500); } };
      tick();
    } catch (e) { say(e.message, true); tests(); }
  };
  const history = async () => { try { const r = await call('/log', { sub }); if (me !== screen) return; log.replaceChildren(...r.log.slice(-3).map((x) => h('li', {}, x.status >= 200 && x.status < 300 ? `${clock(x.sent)} 보냄 · ${x.title}` : `${clock(x.sent)} 실패 · ${x.status || '연결 안 됨'} ${x.why}`))); } catch { /* 기록은 없어도 된다 */ } };
  const on = () => { say('알림이 켜져 있습니다.'); tests(); };
  const twice = h('button', { class: 'switch', role: 'switch', 'aria-checked': String(S.twice), onclick: () => { S.twice = !S.twice; keep.set('twice', S.twice); twice.setAttribute('aria-checked', String(S.twice)); } }, h('span', {}, '두 번씩 울리기', h('small', {}, '알림마다 6초 뒤에 한 번 더 울립니다.')), h('i'));
  show(top('알림 설정', S.ride ? riding : home),
    h('section', {}, h('h2', {}, '워치 알림'), state, box, log),
    h('section', {}, twice),
    h('section', {}, h('h2', {}, '워치가 울리지 않는다면'), h('p', { class: 'soft' }, '집중 모드(방해금지, 수면, 업무)가 켜져 있으면 소리와 진동 없이 알림 센터에만 쌓입니다.'), h('ol', { style: 'margin-top:10px' }, h('li', {}, '아이폰 설정에서 「집중 모드」를 엽니다.'), h('li', {}, '쓰는 모드를 고르고 「앱」을 누릅니다.'), h('li', {}, '허용할 앱에 「지하철 알림」을 추가합니다.')), h('p', { class: 'soft small', style: 'margin-top:12px' }, '아이폰이 잠겨 있고 워치를 차고 있을 때 워치로 옵니다. 아이폰을 쓰는 중이면 아이폰에 뜹니다.')));
  if (needHome || problem) say(problem || '홈 화면에 추가한 아이콘으로 열어야 알림을 켤 수 있습니다.', !!problem);
  else if (sub) on();
  else { say('아직 꺼져 있습니다.'); box.replaceChildren(h('button', { class: 'main', onclick: async (e) => { const b = e.currentTarget; b.disabled = true; try { await allow(); if (me === screen) on(); } catch (x) { say(x.message, true); b.disabled = false; } } }, '알림 켜기')); }
}

/* ───── 시작 ───── */
document.addEventListener('visibilitychange', () => { if (!document.hidden) { trains.again?.(); riding.again?.(); } });
(async () => {
  await prepare();
  if (sub) try { const r = await call('/ride/state', { sub }); S.gap = r.now - Date.now(); if (r.ride && !(r.ride.end && (r.ride.id === keep.get('seen') || r.now - r.ride.end > 30 * 60e3))) { S.ride = r.ride; return riding(); } } catch { /* 서버가 안 되면 처음 화면으로 */ }
  home();
})();
