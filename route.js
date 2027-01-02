// 노선 위의 길 찾기와 열차가 앞으로 지날 역. 화면과 서버가 함께 쓴다.
import { LINES } from './lines.js?v=edb8992ba6';

// 서울시 실시간 정보와 역 목록은 이름 적는 법이 조금씩 다르다. 견줄 때는 괄호와 점을 떼고 본다.
export function norm(n) {
  const t = n.replace(/\(.*?\)/g, '').replace(/[\s.·ㆍ]/g, '');
  return t === '서울역' || t === '신내역' ? t.slice(0, -1) : t;
}
const ALIAS = { 당고개: '불암산', 뚝섬유원지: '자양', 응암순환: '응암', 지제: '평택지제', 화전: '한국항공대', 총신대입구: '이수', 이수: '총신대입구' };

const G = {};
for (const [id, l] of Object.entries(LINES)) {
  const next = new Map(), byNorm = new Map(), order = [];
  const put = (a, b, t) => next.get(a).push([b, t]);
  l.ways.forEach(([names, sec], w) => {
    for (const n of names) if (!next.has(n)) { next.set(n, []); byNorm.set(norm(n), n); order.push(n); }
    const oneWay = id === '1006' && w === 0; // 6호선 응암 고리는 한 방향으로만 돈다
    sec.forEach((t, i) => { put(names[i], names[i + 1], t); if (!oneWay) put(names[i + 1], names[i], t); });
  });
  G[id] = { next, byNorm, order };
}
const RING = LINES[1002].ways[0][0].slice(0, -1);
const LOOP6 = LINES[1006].ways[0][0].slice(1, -1); // 역촌 ~ 구산

export const stations = (line) => G[line].order;
// 2호선은 역과 행선지에 '성수종착', '성수지선', '신도림지선'처럼 꼬리가 붙어 오기도 한다. '춘의역'처럼 오는 역도 있다
// 그래도 모르는 이름은 한두 글자 빠지거나 더해진 역이 하나뿐이면 그 역으로 본다(서울시는 세종대왕릉을 '세종왕릉'으로 보낸다)
const within = (a, b) => { let i = 0; for (const c of b) if (c === a[i]) i++; return i === a.length; };
const near = (m, n) => {
  if (n.length < 3) return undefined;
  const hit = [...m].filter(([k]) => k.length >= 3 && Math.abs(k.length - n.length) <= 2 && (k.length < n.length ? within(k, n) : within(n, k)));
  return hit.length === 1 ? hit[0][1] : undefined;
};
export const resolve = (line, name) => { const m = G[line]?.byNorm, n = norm(name ?? ''); return m && (m.get(n) ?? m.get(ALIAS[n]) ?? m.get(n.replace(/(종착|지선|행|역)$/, '')) ?? near(m, n)); };
export const secs = (line, names) => names.slice(1).map((n, i) => G[line].next.get(names[i]).find(([b]) => b === n)[1]);
const sum = (a) => a.reduce((x, y) => x + y, 0);

// 노선의 끝 역인가. 여기 서 있는 열차는 언제 떠날지 알 수 없다.
export const isEnd = (line, name) => new Set([...G[line].next].flatMap(([a, to]) => a === name ? to.map(([b]) => b) : to.some(([b]) => b === name) ? [a] : [])).size === 1;

// 가장 빠른 길
export function path(line, a, b) {
  const { next } = G[line];
  if (!next.has(a) || !next.has(b)) return null;
  const cost = new Map([[a, 0]]), from = new Map(), done = new Set();
  for (;;) {
    let cur = null;
    for (const [n, c] of cost) if (!done.has(n) && (cur === null || c < cost.get(cur))) cur = n;
    if (cur === null) return null;
    if (cur === b) break;
    done.add(cur);
    for (const [n, t] of next.get(cur)) if (cost.get(cur) + t < (cost.get(n) ?? Infinity)) { cost.set(n, cost.get(cur) + t); from.set(n, cur); }
  }
  const out = [b];
  while (out[0] !== a) out.unshift(from.get(out[0]));
  return out;
}

// 2호선 고리에서 a 부터 한 바퀴. dir 0 은 내선(시청 → 을지로입구), 1 은 외선
function around(a, dir) {
  const i = RING.indexOf(a), n = RING.length;
  return RING.map((_, k) => RING[(i + (dir ? n - k : k)) % n]);
}
const inRing = (line, ...names) => line === '1002' && names.every((n) => RING.includes(n));

// 열차가 지금 역부터 앞으로 지날 역들. row : { name, to, dir }
export function ahead(line, row) {
  const cur = resolve(line, row.name), end = resolve(line, row.to);
  if (!cur) return null;
  if (inRing(line, cur) && (!end || RING.includes(end)) && !/지선/.test(row.to)) return around(cur, row.dir);
  if (!end) return null;
  if (line === '1006' && end === '응암') { // 응암에 닿은 뒤 고리를 돌아 신내로 되돌아간다
    const loop = LINES[1006].ways[0][0], back = LINES[1006].ways[1][0];
    const k = loop.indexOf(cur);
    return k > 0 ? [...loop.slice(k), ...back.slice(1)] : [...path(line, cur, '응암'), ...loop.slice(1), ...back.slice(1)];
  }
  return path(line, cur, end);
}

// 탈 역 a, 내릴 역 b 에 맞는 열차인가. 맞으면 { seq : 지금 역부터 b 까지, board : 그 안에서 a 의 자리(-1 이면 이미 지남), short : 그 전에 운행을 마칠지 모르는 역 }
export function fits(line, row, a, b) {
  const way = ahead(line, row);
  if (!way || a === b) return null;
  const cur = way[0];
  if (inRing(line, a, b, cur) && way.length === RING.length) {
    const go = around(a, row.dir), need = go.indexOf(b), other = RING.length - need;
    if (need > other * 1.25) return null; // 반대로 도는 편이 훨씬 가깝다
    const ia = way.indexOf(a), ib = way.indexOf(b);
    if (ib === 0) return null;
    const seq = way.slice(0, ib + 1), end = resolve(line, row.to), stop = end ? seq.slice(0, -1).indexOf(end) : -1;
    if (stop >= 0 && end !== '성수') return null;                    // 신도림행처럼 도중에 끝나는 열차
    return { seq, board: ib > ia ? ia : -1, ...(stop >= 0 && { short: end }) }; // 성수행은 이어 도는지 알 수 없다
  }
  const direct = path(line, a, b);
  const ia = way.indexOf(a);
  if (line === '1006' && resolve(line, row.to) === '응암' && !LOOP6.includes(cur) && ia > way.indexOf('응암') && !LOOP6.includes(a)) return null; // 고리를 돌아 한참 뒤에야 오는 열차
  if (ia >= 0) {
    const ib = way.indexOf(b, ia + 1);
    if (ib > 0 && ib - ia === direct.length - 1) return { seq: way.slice(0, ib + 1), board: ia };
    return null;
  }
  const ib = way.indexOf(b), k = direct.indexOf(cur);
  if (ib > 0 && k > 0 && ib === direct.length - 1 - k) return { seq: way.slice(0, ib + 1), board: -1 };
  return null;
}

// 급행이 서는 역을 아는 노선. 모르는 노선은 undefined 를 돌려주고 화면에서 알린다.
const STOPS = {
  1009: '김포공항 마곡나루 가양 염창 당산 여의도 노량진 동작 고속터미널 신논현 선정릉 봉은사 종합운동장 석촌 올림픽공원 중앙보훈병원'.split(' '),
  1065: ['서울역', '인천공항1터미널', '인천공항2터미널'],
};
export const stopsAt = (line, name) => STOPS[line]?.includes(name);
export const total = (line, names) => sum(secs(line, names)) + 30 * Math.max(0, names.length - 2);
