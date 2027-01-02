import { LINES } from './lines.js?v=665ba9fa26';
import { norm, path, stations } from './route.js?v=665ba9fa26';
import { AREA, areaOf, direct, nearest, placeOf, twin } from './near.js?v=665ba9fa26';
import { allow, call, needHome, prepare, problem, sub } from './alarm.js?v=665ba9fa26';
import { W } from './words.js?v=665ba9fa26';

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
const PIN = '<circle cx="12" cy="12" r="6"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>';
const star = (on) => { const s = icon('<path d="m12 3 2.7 5.8 6.3.8-4.6 4.4 1.2 6.3L12 17.2l-5.6 3.1 1.2-6.3L3 9.6l6.3-.8z"/>'); if (on) s.setAttribute('fill', 'currentColor'); return s; };
const DOWN = '<path d="m6 9.5 6 6 6-6"/>', CHECK = '<path d="m5 12.5 4.5 4.5L19 7.5"/>';
const TRAIN = '<g stroke="#fff"><rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 11h14M8 21l1.5-3M16 21l-1.5-3"/></g>';

// 기억해 두는 것 : 지역, 탄 길, 즐겨찾는 역, 알림 단계, 두 번 울리기, 내 위치를 써 보았는지
const keep = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem('subway-' + k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem('subway-' + k, JSON.stringify(v)); } catch { /* 저장 못 해도 쓸 수는 있다 */ } },
};
const S = { line: null, from: null, to: null, stages: keep.get('stages', [2, 1, 0]), twice: keep.get('twice', false), routes: keep.get('routes', []), edit: false, ride: null, gap: 0, favs: [], near: null, home: false, touched: 0, area: keep.get('area', 'capital'), auto: keep.get('auto', true) };
S.routes = S.routes.filter((r) => LINES[r.line] && path(r.line, r.from, r.to));
S.favs = [...new Set(keep.get('favs', []).map(([l, n]) => placeOf(l, n)).filter(Boolean))];
const saveFavs = () => keep.set('favs', S.favs.map((p) => [p.lines[0], p.names[p.lines[0]]]));
if (!Object.hasOwn(AREA, S.area)) S.area = 'capital';
const routes = () => S.routes.filter((r) => areaOf(r.line) === S.area), favs = () => S.favs.filter((p) => p.area === S.area); // 이 지역 것만
function settle() { const [r] = routes(); Object.assign(S, { line: r?.line ?? null, from: r?.from ?? null, to: r?.to ?? null, edit: false }); }
function move(area) { if (area === S.area) return; S.area = area; keep.set('area', area); settle(); } // 지역을 옮기면 그 지역에서 마지막으로 탄 길을 놓는다
settle();

let screen = 0, timer = 0;                    // 화면을 옮기면 번호가 바뀌어, 늦게 온 답이 새 화면을 덮지 않는다
function show(...kids) { app.replaceChildren(...kids.flat().filter(Boolean)); }
function enter() { clearTimeout(timer); S.home = false; window.scrollTo(0, 0); return ++screen; }

const paint = (line) => {
  const c = LINES[line].color, v = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).map((x) => x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4);
  const lum = .2126 * v[0] + .7152 * v[1] + .0722 * v[2];
  return `--c:${c};--on:${1.05 / (lum + .05) >= 2.6 ? '#fff' : '#111418'}`;
};
const badge = (line) => { const n = LINES[line].name, num = /^\d호선$/.test(n); return h('span', { class: num ? 'badge num' : 'badge', style: paint(line), 'aria-label': n }, num ? n[0] : n.replace(/호?선$/, '')); };
const top = (title, back) => h('header', { class: 'top' }, back && h('button', { class: 'back', onclick: back, 'aria-label': '뒤로' }, '뒤로'), h('h1', {}, title));
const mins = (ms) => { const m = Math.round(ms / 60e3); return m <= 0 ? '곧' : `${m}분`; };
const clock = (ms) => new Date(ms + 9 * 3600e3).toISOString().slice(11, 16);
const serverNow = () => Date.now() + S.gap;
const at = (name, s) => `${name} ${['들어가는 중', '도착', '출발', '가는 중'][s]}`;
const month = (d) => `${+d.slice(0, 4)}년 ${+d.slice(5, 7)}월`;
const far = (m) => m < 995 ? `${Math.max(10, Math.round(m / 10) * 10)}m` : `${(m / 1000).toFixed(1)}km`;
const called = (p) => [...new Set(Object.values(p.names))].join('·') + (twin(p) ? `(${LINES[p.lines[0]].name})` : '');

// 탈 역과 내릴 역을 자리(갈아탈 수 있는 같은 역은 하나)로 다룬다. 노선은 둘을 한 번에 잇는 것 가운데 고른다.
const here = () => S.from ? placeOf(S.line, S.from) : null, goal = () => S.to ? placeOf(S.line, S.to) : null;
function join(a, b, want) {
  const ways = direct(a, b), line = ways.includes(want) ? want : ways[0] ?? (a.lines.includes(want) ? want : a.lines[0]);
  Object.assign(S, { line, from: a.names[line], to: ways.length ? b.names[line] : null });
}
const board = (p, want = S.line) => { const a = here(), b = goal(); join(p, b === p ? a : b, want); }; // 내릴 역에 와 있으면 돌아가는 길로 본다
const label = (n) => n === 0 ? '도착 직전' : `${n}정거장 전`;

/* ───── 처음 ───── */
const UPDATED = document.documentElement.dataset.updated; // 배포준비.py 가 올리는 날을 적는다
function home() {
  enter(); const mine = routes(), stars = favs(); S.home = true; S.edit &&= mine.length > 0;
  const a = here(), b = goal(), ways = direct(a, b), spot = S.near?.list?.find((x) => x.place === a);
  const stop = (what, name) => h('button', { class: 'stop', onclick: () => pick(what) }, h('span', {}, what === 'to' ? '내릴 역' : spot ? `탈 역 · 내 위치에서 ${far(spot.m)}` : '탈 역'), h('b', { class: name ? null : 'none' }, name ?? '역 고르기'));
  const tell = h('p', { class: 'bad small', role: 'alert' });
  show(
    h('header', { class: 'top' }, h('h1', {}, '지하철 알림'), h('button', { class: 'area', 'aria-label': `지역 ${AREA[S.area]}, 바꾸기`, onclick: regions }, AREA[S.area], icon(DOWN)), h('button', { onclick: setup }, '알림 설정')),
    notice(), nearby(a),
    h('div', { class: 'ends', style: S.line && (S.to || a?.lines.length === 1) ? paint(S.line) : null },
      stop('from', S.from), stop('to', S.to),
      S.from && S.to && h('button', { class: 'swap', 'aria-label': '탈 역과 내릴 역 바꾸기', onclick: () => { S.touched = Date.now(); [S.from, S.to] = [S.to, S.from]; home(); } }, icon(SWAP))),
    ways.length > 1 && h('div', { class: 'via', role: 'group', 'aria-label': '탈 노선' }, h('span', {}, '탈 노선'), ways.map((l) => h('button', { 'aria-pressed': String(l === S.line), onclick: () => { S.touched = Date.now(); join(a, b, l); home(); } }, badge(l)))),
    h('button', { class: 'main', disabled: !(S.from && S.to), onclick: trains }, '열차 찾기'),
    h('div', { class: 'head' }, h('h2', {}, '즐겨찾는 역으로 가기'), stars.length > 0 && h('button', { onclick: () => pick('fav') }, '고치기')),
    stars.length > 0 ? favorites(a, tell) : h('button', { class: 'plain', style: 'margin-top:8px', onclick: () => pick('fav') }, '즐겨찾는 역 넣기'), tell,
    mine.length > 0 && h('div', { class: 'head' }, h('h2', {}, '최근 탄 길'), h('button', { onclick: () => { S.edit = !S.edit; home(); } }, S.edit ? '마침' : '지우기')),
    mine.length > 0 && h('ul', { class: 'rows' }, mine.map((r) => h('li', {},
      h('button', { class: 'row', onclick: () => { Object.assign(S, { line: r.line, from: r.from, to: r.to, edit: false, touched: Date.now() }); trains(); } }, badge(r.line), h('span', {}, h('b', {}, `${r.from} → ${r.to}`))),
      S.edit && h('button', { class: 'del', 'aria-label': `${r.from}에서 ${r.to} 지우기`, onclick: () => { S.routes = S.routes.filter((x) => x !== r); keep.set('routes', S.routes); home(); } }, '지우기')))),
    h('p', { class: 'stamp' }, UPDATED ? `업데이트 ${UPDATED.split('-').map(Number).join('. ')}.` : '아직 올리지 않은 판'));
}

// 즐겨찾는 역 : 누르면 내릴 역이 되어 바로 열차를 찾는다
const favorites = (a, tell, all = true) => h('div', { class: 'pills' }, favs().filter((p) => all || p !== a).map((p) => {
  const [way] = direct(a, p);
  return h('button', { class: a && !way ? 'pill off' : 'pill', disabled: p === a, onclick: () => {
    if (!a) { S.line = p.lines[0]; S.to = p.names[S.line]; return pick('from'); }
    if (!way) { tell.textContent = `${called(a)}에서 ${called(p)}까지 갈아타지 않고 가는 노선이 없습니다. 갈아탈 역까지 먼저 고르세요.`; return; }
    S.touched = Date.now(); join(a, p, way); trains();
  } }, way && badge(way), called(p), p === a && h('small', {}, '탈 역'));
}));

/* ───── 지역 고르기 ───── */
const about = (area) => { // 다니는 노선과 정보의 바탕
  const l = Object.values(LINES).filter((x) => (x.area ?? 'capital') === area), n = l.filter((x) => /^\d/.test(x.name)).map((x) => x.name[0]), more = l.filter((x) => !/^\d/.test(x.name)).map((x) => `과 ${x.name}`).join('');
  return area === 'capital' ? '실시간 열차 위치. 인천 1·2호선은 시간표' : `${n.length > 1 ? `${n[0]}~${n.at(-1)}` : n[0]}호선${more}, ${month(l[0].table)} 시간표`;
};
function regions() {
  const me = enter(), tell = h('p', { class: 'soft small', role: 'status' }), box = h('ul', { class: 'rows' });
  const auto = h('button', { class: 'switch', role: 'switch', onclick: async () => {
    S.auto = !S.auto; keep.set('auto', S.auto); draw(); tell.textContent = '';
    if (!S.auto || !navigator.geolocation) return;
    tell.textContent = '내 위치를 찾는 중'; const g = await spot(); if (me !== screen || !S.auto) return;
    tell.textContent = g.bad ?? ''; if (g.list) { S.near = g; move(g.list[0].place.area); if (!g.rough) board(g.list[0].place); draw(); }
  } }, h('span', {}, '내 위치로 정하기', h('small', {}, '내 위치를 찾으면 그 지역으로 바꿉니다.')), h('i'));
  const draw = () => {
    auto.setAttribute('aria-checked', String(S.auto));
    box.replaceChildren(...Object.entries(AREA).map(([area, name]) => h('li', {}, h('button', { class: 'row', 'aria-pressed': String(area === S.area), onclick: () => {
      S.touched = Date.now(); if (S.near?.list?.[0].place.area !== area) { S.near = null; if (keep.get('here')) { S.auto = false; keep.set('auto', false); } } // 있는 곳과 다른 지역을 손으로 고르면 위치에 따라 되돌리지 않는다
      move(area); home();
    } }, h('span', {}, h('b', {}, name), h('small', {}, about(area))), area === S.area && h('span', { class: 'tick' }, icon(CHECK))))));
  };
  draw();
  show(top('지역', home), auto, tell, box, h('p', { class: 'soft small', style: 'margin-top:16px' }, '시간표 지역은 열차가 늦어져도 알 수 없습니다. 탄 열차가 떠날 때 출발 단추를 누르면 그 시각에 맞춥니다.'));
}

/* ───── 내 위치 ───── */
// 위치는 화면 안에서 가까운 역을 찾는 데만 쓰고 서버로 보내지 않는다.
function nearby(a) {
  if (!navigator.geolocation) return null;
  const g = S.near;
  if (g?.busy) return h('div', { class: 'near' }, h('button', { class: 'pill', disabled: true }, icon(PIN), '내 위치를 찾는 중'), h('p', { class: 'soft small' }, W.inside));
  if (g?.list && g.list[0].place.area !== S.area) { const there = AREA[g.list[0].place.area]; return h('div', { class: 'near' }, h('p', { class: 'small', style: 'margin:0 0 8px' }, `지금 있는 곳은 ${there}입니다.`), h('button', { class: 'pill', onclick: () => { S.auto = true; keep.set('auto', true); land(g); home(); } }, `${there} 지하철로 바꾸기`)); }
  if (!g?.list) return h('div', { class: 'near' }, h('button', { class: 'pill', onclick: () => locate() }, icon(PIN), '내 위치에서 가까운 역'), g?.bad && h('p', { class: 'bad small', role: 'alert' }, g.bad));
  return h('div', { class: 'near' }, h('div', { class: 'pills', role: 'group', 'aria-label': '내 위치에서 가까운 역' },
    h('button', { class: 'pill only', 'aria-label': '내 위치 다시 찾기', onclick: () => locate() }, icon(PIN)),
    g.list.map((x) => h('button', { class: 'pill', 'aria-pressed': String(x.place === a), onclick: () => { S.touched = Date.now(); if (x.place !== a) board(x.place); home(); } }, called(x.place), h('small', {}, far(x.m))))),
    g.rough && h('p', { class: 'soft small' }, '위치가 정확하지 않아 역을 정하지 않았습니다. 탈 역을 골라 주세요.'));
}
const where = (o) => new Promise((ok, no) => navigator.geolocation.getCurrentPosition(ok, no, o));
async function spot() { // 가까운 역들. 못 찾으면 까닭
  try {
    // 지하에서는 위성이 안 잡히므로 와이파이와 기지국으로 먼저 찾고, 흐릿할 때만 정밀하게 다시 찾는다
    let p = await where({ enableHighAccuracy: false, maximumAge: 20e3, timeout: 8e3 }).catch((e) => { if (e.code === 1) throw e; return null; });
    if (!p || p.coords.accuracy > 400) { const q = await where({ enableHighAccuracy: true, maximumAge: 0, timeout: 12e3 }).catch((e) => { if (p) return p; throw e; }); if (!p || q.coords.accuracy < p.coords.accuracy) p = q; }
    const list = nearest(p.coords.latitude, p.coords.longitude), [one] = list;
    if (one.m > 5000) return { bad: `가까운 역이 없습니다. 가장 가까운 ${called(one.place).replace(/역$/, '')}역까지 ${far(one.m)}입니다.` };
    keep.set('here', true);
    return { list: list.filter((x) => x.m < one.m + 1000), rough: p.coords.accuracy > 1000, when: Date.now() };
  } catch (e) { return { bad: e.code === 1 ? W.noPlace : '지금은 위치를 찾지 못했습니다. 다시 누르거나 역을 직접 고르세요.' }; }
}
function land({ list: [one], rough }) { move(one.place.area); if (!rough && one.place !== here()) board(one.place); } // 있는 곳의 지역과 역으로
async function locate(auto) { // auto : 앱을 열거나 돌아왔을 때 조용히
  if (locate.busy) return; locate.busy = true;
  if (!auto) { S.near = { busy: true }; home(); }
  const next = await spot(); locate.busy = false;
  if (auto && (next.bad || !S.home || recent())) return;
  S.near = next;
  if (!S.home) return;
  if (next.list && (S.auto || next.list[0].place.area === S.area)) land(next);
  const y = window.scrollY; home(); window.scrollTo(0, y);
}
const recent = () => Date.now() - S.touched < 30 * 60e3; // 방금 손으로 고른 역은 건드리지 않는다
async function follow() { // 한 번 써 본 뒤로는, 허락을 다시 묻지 않아도 될 때만 스스로 찾는다
  if (!navigator.geolocation || !keep.get('here') || !S.home || recent() || Date.now() - (S.near?.when ?? 0) < 180e3) return;
  try { if ((await navigator.permissions.query({ name: 'geolocation' })).state === 'granted') locate(true); } catch { /* 물어볼 수 없으면 누를 때만 */ }
}

function notice() {
  if (needHome) return h('div', { class: 'note', style: 'margin-bottom:14px' }, h('b', {}, '먼저 홈 화면에 추가하세요'), '아이폰은 홈 화면에 추가한 앱에만 알림을 보내 줍니다. 사파리의 공유 버튼에서 「홈 화면에 추가」를 고른 뒤 새 아이콘으로 여세요.');
  if (problem) return h('div', { class: 'note bad', style: 'margin-bottom:14px' }, problem);
  if (sub) return null;
  const why = h('p', { class: 'bad', role: 'alert' });
  return h('div', { class: 'note', style: 'margin-bottom:14px' }, h('b', {}, '알림이 꺼져 있습니다'), W.why, why,
    h('button', { class: 'plain', onclick: async (e) => { const b = e.currentTarget; b.disabled = true; try { await allow(); home(); } catch (x) { why.textContent = x.message; b.disabled = false; } } }, '알림 켜기'));
}

/* ───── 역 고르기 ───── */
const ALL = Object.keys(LINES).flatMap((line) => stations(line).map((name) => ({ line, name, key: norm(name) })));

function pick(what) {
  enter();
  const fav = what === 'fav', a = what === 'to' ? here() : null;   // 내릴 역은 탈 역에서 갈아타지 않고 가는 역에서만 고른다
  let line = a ? S.line : null;
  const lines = a ? a.lines : Object.keys(LINES).filter((l) => areaOf(l) === S.area), all = ALL.filter((x) => areaOf(x.line) === S.area); if (lines.length === 1) [line] = lines;
  const box = h('div'), chips = h('div', { class: 'lines' }), tell = h('p', { class: 'bad small', role: 'alert' });
  const quick = a && favs().some((p) => p !== a) ? h('div', {}, favorites(a, tell, false), tell) : null;
  const input = h('input', { class: 'search', type: 'search', placeholder: '역 이름', 'aria-label': '역 이름으로 찾기', autocomplete: 'off', autocorrect: 'off', enterkeyhint: 'search', oninput: () => list() });
  const choose = (l, name) => {
    S.touched = Date.now();
    if (what === 'from') { board(placeOf(l, name), l); return S.to ? home() : pick('to'); }
    S.line = l; S.to = name; if (!a) { S.from = null; return pick('from'); }
    S.from = a.names[l]; trains();
  };
  const row = ({ line: l, name }, withBadge) => {
    const mine = a && name === a.names[l];
    return h('li', { class: mine ? 'mark' : null }, h('button', { class: 'row', disabled: mine, onclick: () => choose(l, name) }, withBadge && badge(l), h('span', {}, h('b', {}, name)), mine && h('small', {}, '탈 역')));
  };
  const favRow = (p) => { // 별을 누르면 넣고, 다시 누르면 뺀다
    const b = h('button', { class: 'row', onclick: () => { S.favs = S.favs.includes(p) ? S.favs.filter((x) => x !== p) : [...S.favs, p]; saveFavs(); draw(); } }), draw = () => { const on = S.favs.includes(p); b.setAttribute('aria-pressed', String(on)); b.replaceChildren(h('span', {}, h('b', {}, called(p)), h('span', { class: 'bs' }, p.lines.map(badge))), h('span', { class: on ? 'star on' : 'star' }, star(on))); };
    draw(); return h('li', {}, b);
  };
  const can = (x) => !a || (a.lines.includes(x.line) && (x.name === a.names[x.line] || path(x.line, a.names[x.line], x.name)));
  const order = (q) => (x, y) => (y.key === q) - (x.key === q) || y.key.startsWith(q) - x.key.startsWith(q) || x.name.localeCompare(y.name, 'ko');
  const list = () => {
    const q = norm(input.value.trim());
    chips.hidden = lines.length < 2 || !!q; if (quick) quick.hidden = !!q;
    if (q) {
      let hit = all.filter((x) => x.key.includes(q)).sort(order(q));
      if (fav) { hit = [...new Set(hit.map((x) => placeOf(x.line, x.name)))].slice(0, 40); return box.replaceChildren(hit.length ? h('ul', { class: 'rows' }, hit.map(favRow)) : h('p', { class: 'wait' }, '찾는 역이 없습니다.')); }
      const any = hit.length; hit = hit.filter(can).slice(0, 40);
      return box.replaceChildren(hit.length ? h('ul', { class: 'rows' }, hit.map((x) => row(x, true))) : h('p', { class: 'wait' }, any ? '갈아타지 않고는 갈 수 없는 역입니다. 갈아탈 역까지 먼저 고르세요.' : '찾는 역이 없습니다.'));
    }
    if (!line && fav && favs().length) return box.replaceChildren(h('div', { class: 'head' }, h('h2', {}, '넣어 둔 역')), h('ul', { class: 'rows' }, favs().map(favRow)));
    if (!line) return box.replaceChildren(h('p', { class: 'wait' }, fav ? '자주 내리는 역을 찾아 별을 누르세요.' : '역 이름을 적거나 노선을 고르세요.'));
    const seen = new Set();
    box.replaceChildren(...LINES[line].ways.flatMap(([names], i) => {
      const mine = names.filter((n) => !seen.has(n) && can({ line, name: n })); mine.forEach((n) => seen.add(n));
      return mine.length ? [i > 0 && h('p', { class: 'way' }, `${names[0]} – ${names.at(-1)}`), h('ul', { class: 'rows' }, mine.map((name) => fav ? favRow(placeOf(line, name)) : row({ line, name })))].filter(Boolean) : [];
    }));
    if (a && !quick) box.querySelector('.mark')?.scrollIntoView({ block: 'center' });
  };
  const chip = () => chips.replaceChildren(...lines.map((l) => h('button', { 'aria-pressed': String(l === line), style: line && l !== line ? 'opacity:.35' : null, onclick: () => { line = l === line && !a ? null : l; chip(); list(); } }, badge(l))));
  show(top({ from: '어디에서 타세요?', to: '어디에서 내리세요?', fav: '즐겨찾는 역' }[what], home), quick, input, chips, a && h('p', { class: 'soft small', style: 'margin-top:10px' }, `${called(a)}에서 갈아타지 않고 가는 역만 나옵니다. 갈아탈 때는 갈아탈 역까지 고르세요.`), box);
  chip(); list();
}

/* ───── 열차 고르기 ───── */
function trains() {
  const me = enter(), { line, from, to } = S, table = LINES[line].table;
  const box = h('div', {}, h('p', { class: 'wait' }, '다니는 열차를 찾는 중입니다.')), why = h('p', { class: 'bad', role: 'alert', style: 'margin-top:12px' });
  let looks = 0, busy = false;
  const start = async (train) => {
    if (busy) return; busy = true; why.textContent = '';
    box.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    try {
      const s = await allow();
      const r = await call('/ride', { sub: s, line, from, to, train, stages: S.stages, twice: S.twice });
      S.routes = [{ line, from, to }, ...S.routes.filter((x) => !(x.line === line && x.from === from && x.to === to))].filter((x, i, l) => l.slice(0, i).filter((y) => areaOf(y.line) === areaOf(x.line)).length < 8); keep.set('routes', S.routes);
      S.gap = r.now - Date.now(); S.ride = r.ride;
      if (me === screen) riding();
    } catch (e) { busy = false; if (me !== screen) return; why.textContent = e.message; box.querySelectorAll('button').forEach((b) => { b.disabled = false; }); load(); }
  };
  const timed = (x, now) => h('li', {}, h('button', { class: 'row', onclick: () => start(x.train) }, h('span', {}, h('b', {}, `${x.to}행`), h('small', {}, `${clock(x.board)} 출발 · ${clock(x.eta)} 도착${x.final ? ' · 막차' : ''}`)), h('em', {}, x.on ? `${mins(x.eta - now)} 뒤 도착` : mins(x.board - now) === '곧' ? '곧 출발' : `${mins(x.board - now)} 뒤`)));
  const item = table ? timed : (x, now) => {
    const no = x.skips === true, more = [x.fast && (no ? '급행, 이 역에는 서지 않습니다' : x.skips === null ? '급행, 서는 역인지 확인하세요' : '급행'), x.final && '막차', x.short && `${x.short}에서 운행을 마칠 수 있습니다`].filter(Boolean).join(' · ');
    const place = x.hold ? `${x.name}에서 출발 대기` : at(x.name, x.s), far = x.on ? `${x.left}정거장 남음` : x.wait ? `${x.wait}정거장 앞` : '';
    return h('li', {}, h('button', { class: 'row', disabled: no, onclick: () => start(x.train) }, h('span', {}, h('b', {}, `${x.to}행`), h('small', {}, [place, far].filter(Boolean).join(' · ')), more && h('small', { class: no ? 'bad' : null }, more)), h('em', {}, x.on ? `${mins(x.eta - now)} 뒤 도착` : x.hold ? '출발 전' : x.wait === 0 && x.s === 1 ? '역에 있음' : x.board - now < 40e3 ? '곧 옵니다' : `${mins(x.board - now)} 뒤`)));
  };
  const manual = () => h('div', {}, h('div', { class: 'head' }, h('h2', {}, '타야 할 열차가 없나요?')), h('p', { class: 'soft small', style: 'margin-bottom:10px' }, table ? `열차가 ${from}에서 떠날 때 누르면 그 시각에 맞춰 알립니다.` : `열차가 ${from}에서 떠날 때 누르면, 역 사이 걸리는 시간으로만 추정해 알립니다.`), h('button', { class: 'plain', onclick: () => start(null) }, '방금 출발했어요'));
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
          soon.length > 0 && h('div', { class: 'head' }, h('h2', {}, table ? `${from}에서 탈 열차` : `${from}에 올 열차`)), soon.length > 0 && h('ul', { class: 'rows' }, soon.map((x) => item(x, r.now))),
          on.length > 0 && h('div', { class: 'head' }, h('h2', {}, '이미 타고 있다면')), on.length > 0 && h('ul', { class: 'rows' }, on.map((x) => item(x, r.now))),
          table && !soon.length && h('p', { class: 'note', style: 'margin-top:18px' }, h('b', {}, '곧 떠나는 열차가 없습니다'), r.first ? `다음 열차는 ${clock(r.first)}에 있습니다.` : '시간표에 남은 열차가 없습니다.'),
          !table && !r.list.length && h('p', { class: 'note', style: 'margin-top:18px' }, h('b', {}, '이 구간을 바로 가는 열차가 보이지 않습니다'), '잠시 뒤 다시 찾거나, 중간에 갈아타야 하는 길이면 갈아탈 역까지 고르세요.'),
          (soon.length > 0 || on.length > 0 || !table) && manual()].filter(Boolean));
      }
    } catch (e) { if (me !== screen) return; box.replaceChildren(h('p', { class: 'note bad', style: 'margin-top:18px' }, e.message), h('button', { class: 'plain', style: 'margin-top:12px', onclick: () => { looks = 0; load(); } }, '다시 찾기')); return; }
    if (++looks < 12) timer = setTimeout(() => { if (me === screen && !document.hidden) load(); }, 20e3); // 켜 둔 채 잊어도 조회를 다 쓰지 않는다
    else box.prepend(h('button', { class: 'plain', style: 'margin-top:18px', onclick: () => { looks = 0; load(); } }, '열차 새로 찾기'));
  };
  const when = h('div', { class: 'when', role: 'group', 'aria-label': '알림 받을 때' });
  const draw = () => when.replaceChildren(...[2, 1, 0].map((n) => h('button', { 'aria-pressed': String(S.stages.includes(n)), onclick: () => { const next = S.stages.includes(n) ? S.stages.filter((x) => x !== n) : [...S.stages, n]; if (!next.length) return; S.stages = next; keep.set('stages', next); draw(); } }, label(n))));
  draw();
  show(top('열차 고르기', home), h('p', { class: 'route' }, badge(line), `${from} → ${to}`), h('p', { class: 'soft small', style: 'margin-top:14px' }, '알림 받을 때'), when, table && h('p', { class: 'soft small', style: 'margin-top:14px' }, `${month(table)} 시간표 기준입니다. 열차가 늦어져도 알 수 없습니다.`), why, box);
  trains.again = () => { if (me === screen) { looks = 0; load(); } };
  load();
}

/* ───── 타는 중 ───── */
function riding() {
  const me = enter(), line = S.ride.line;
  const left = h('p', { class: 'left', 'aria-live': 'polite' }), live = h('p', { class: 'live' }), map = h('ul', { class: 'map', style: paint(line) }), foot = h('div', { class: 'foot' });
  show(h('div', { class: 'goal' }, h('h1', {}, S.ride.to, badge(line)), left, live), map, foot);
  let wide = false, late = '';
  const draw = () => {
    const r = S.ride, now = serverNow(), B = r.seq.length - 1, before = r.board > r.i || (r.board === r.i && r.s !== 2);
    if (r.end) {
      left.textContent = r.sent.at(-1)?.n === 0 && r.sent.at(-1).sure ? '도착했습니다' : '알림을 마쳤습니다'; live.className = 'live'; live.textContent = r.why || '따라가기를 마쳤습니다.'; map.hidden = true;
      return foot.replaceChildren(sentList(r), h('button', { class: 'main', onclick: finish }, '처음으로'));
    }
    left.textContent = r.table && before ? `${r.seq[0]}에서 ${mins(r.boardAt - now) === '곧' ? '곧 출발' : `${mins(r.boardAt - now)} 뒤 출발`}` : r.wait ? `${r.seq[0]}에서 출발 대기` : before ? `${r.seq[r.board]}에 ${boardIn(r, now)}` : r.left <= 0 ? (r.s === 1 || r.s === 2 ? '지금 내리세요' : '곧 도착합니다') : `${r.left}정거장 남음 · ${mins(r.eta - now) === '곧' ? '곧 도착' : `약 ${mins(r.eta - now)}`}`;
    const age = Math.round((now - r.at) / 1000);
    live.className = r.lost || r.why ? 'live bad' : 'live';
    live.textContent = r.table ? `${r.left > 0 && !before ? `${clock(r.eta)} 도착 예상\n` : ''}${before ? `시간표 ${clock(r.boardAt)} 출발 · ${clock(r.eta)} 도착` : r.table.set ? `${clock(r.table.set)} 출발에 맞췄습니다. 역 이름을 함께 확인하세요.` : '시간표 기준입니다. 역 이름을 함께 확인하세요.'}` : r.wait && !r.why ? '열차가 떠나면 따라가기 시작합니다.' : (before || r.wait || r.left <= 0 ? '' : `${clock(r.eta)} 도착 예상\n`) + (!r.train ? '걸리는 시간으로 추정하고 있습니다. 역 이름을 함께 확인하세요.' : r.lost ? '열차 정보가 끊겨 시간으로 추정하고 있습니다. 역 이름을 함께 확인하세요.' : r.why ? r.why : `${at(r.seq[r.i], r.s)} · ${age < 60 ? `${Math.max(0, age)}초` : `${Math.floor(age / 60)}분`} 전 소식`);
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
    if (!(r.table && before)) map.append(h('li', { class: 'train', style: `top:${y}px`, 'aria-hidden': 'true' }, icon(TRAIN)));
    // 시간표 노선 : 떠난 때를 알려 주면 거기에 맞춘다. 맞춘 뒤에는 다음 역까지만 두어 잘못 눌렀을 때 다시 누를 수 있게 한다
    const can = r.table && now > r.table.due - 25 * 60e3 && now < r.table.due + 10 * 60e3 && (!r.table.set || r.i === 0);
    foot.replaceChildren(...[can && h('button', { class: r.table.set || r.i > 0 ? 'plain' : 'main', onclick: leave }, `지금 ${r.seq[0]}에서 출발`), can && h('p', { class: late ? 'bad small' : 'soft small', role: 'status' }, late || (r.table.set ? '잘못 눌렀으면 떠날 때 다시 누르세요.' : r.i > 0 ? '열차가 늦어 아직 타는 역이라면 떠날 때 누르세요.' : '열차가 떠날 때 누르면 실제 시각에 맞춥니다.')), h('button', { class: 'plain', onclick: stop }, '알림 그만 받기')].filter(Boolean));
  };
  const leave = async (e) => { e.currentTarget.disabled = true; late = ''; try { const x = await call('/ride/depart', { sub }); if (me !== screen) return; S.gap = x.now - Date.now(); S.ride = x.ride; } catch (x) { if (me !== screen) return; late = x.message; } draw(); };
  const boardIn = (r, now) => { const w = r.boardAt - now; return w < 40e3 ? '곧 옵니다' : `${mins(w)} 뒤 옵니다`; };
  const stop = async (e) => { e.currentTarget.disabled = true; try { await call('/ride/stop', { sub }); S.ride = null; if (me === screen) home(); } catch (x) { live.className = 'live bad'; live.textContent = x.message; foot.lastChild.disabled = false; } };
  const finish = async () => { const r = S.ride; S.ride = null; keep.set('seen', r.id); home(); follow(); call('/ride/stop', { sub }).catch(() => {}); };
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
      const tick = () => { if (me !== screen) return; const next = ends.find((t) => t > Date.now()); if (next) { say(`${Math.ceil((next - Date.now()) / 1000)}초 뒤에 옵니다. ${W.lock}`); timer = setTimeout(tick, 250); } else { say(W.done); tests(); timer = setTimeout(history, 2500); } };
      tick();
    } catch (e) { say(e.message, true); tests(); }
  };
  const history = async () => { try { const r = await call('/log', { sub }); if (me !== screen) return; log.replaceChildren(...r.log.slice(-3).map((x) => h('li', {}, x.status >= 200 && x.status < 300 ? `${clock(x.sent)} 보냄 · ${x.title}` : `${clock(x.sent)} 실패 · ${x.status || '연결 안 됨'} ${x.why}`))); } catch { /* 기록은 없어도 된다 */ } };
  const on = () => { say('알림이 켜져 있습니다.'); tests(); };
  const twice = h('button', { class: 'switch', role: 'switch', 'aria-checked': String(S.twice), onclick: () => { S.twice = !S.twice; keep.set('twice', S.twice); twice.setAttribute('aria-checked', String(S.twice)); } }, h('span', {}, '두 번씩 울리기', h('small', {}, '알림마다 6초 뒤에 한 번 더 울립니다.')), h('i'));
  show(top('알림 설정', S.ride ? riding : home),
    h('section', {}, h('h2', {}, W.title), state, box, log),
    h('section', {}, twice),
    h('section', {}, h('h2', {}, W.help.title), h('p', { class: 'soft' }, W.help.lead), h('ol', { style: 'margin-top:10px' }, W.help.steps.map((s) => h('li', {}, s))), h('p', { class: 'soft small', style: 'margin-top:12px' }, W.help.tail)),
    W.home && h('section', {}, h('h2', {}, '홈 화면에 두기'), h('p', { class: 'soft' }, W.home)));
  if (needHome || problem) say(problem || '홈 화면에 추가한 아이콘으로 열어야 알림을 켤 수 있습니다.', !!problem);
  else if (sub) on();
  else { say('아직 꺼져 있습니다.'); box.replaceChildren(h('button', { class: 'main', onclick: async (e) => { const b = e.currentTarget; b.disabled = true; try { await allow(); if (me === screen) on(); } catch (x) { say(x.message, true); b.disabled = false; } } }, '알림 켜기')); }
}

/* ───── 시작 ───── */
document.addEventListener('visibilitychange', () => { if (!document.hidden) { trains.again?.(); riding.again?.(); follow(); } });
(async () => {
  await prepare();
  if (sub) try { const r = await call('/ride/state', { sub }); S.gap = r.now - Date.now(); if (r.ride && !(r.ride.end && (r.ride.id === keep.get('seen') || r.now - r.ride.end > 30 * 60e3))) { S.ride = r.ride; return riding(); } } catch { /* 서버가 안 되면 처음 화면으로 */ }
  home(); follow();
})();
