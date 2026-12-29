// 역의 자리 : 내 위치에서 가까운 역, 갈아탈 수 있는 같은 역, 두 역을 한 번에 잇는 노선. 화면에서만 쓴다.
import { PLACES } from './places.js?v=34f8863575';
import { path, total } from './route.js?v=34f8863575';

export const places = PLACES.map(([name, ...v]) => {
  const p = { name, lines: [], names: {}, spots: [] };
  for (let i = 0; i < v.length; i += 3) { const [line, other] = String(v[i]).split(' '); p.lines.push(line); p.names[line] = other ?? name; p.spots.push([v[i + 1] / 1e5, v[i + 2] / 1e5]); }
  return p;
});
const by = new Map(places.flatMap((p) => p.lines.map((l) => [l + p.names[l], p])));
export const placeOf = (line, name) => by.get(line + name);
const count = {}; for (const p of places) count[p.name] = (count[p.name] ?? 0) + 1;
export const twin = (p) => count[p.name] > 1;   // 이름만 같은 다른 역이 있다(양평, 신촌)

// 두 점 사이 거리(미터). 수도권 안에서는 평평하다고 보아도 넉넉히 맞는다.
const meters = (a, b) => Math.hypot((a[0] - b[0]) * 111200, (a[1] - b[1]) * 111320 * Math.cos(a[0] * Math.PI / 180));
export const nearest = (lat, lon, n = 3) => places.map((place) => ({ place, m: Math.round(Math.min(...place.spots.map((s) => meters([lat, lon], s)))) })).sort((a, b) => a.m - b.m).slice(0, n);

// 두 역을 갈아타지 않고 잇는 노선들. 빠른 차례로
export function direct(a, b) {
  if (!a || !b || a === b) return [];
  return a.lines.filter((l) => b.lines.includes(l)).map((l) => [l, path(l, a.names[l], b.names[l])]).filter(([, p]) => p).map(([l, p]) => [l, total(l, p)]).sort((x, y) => x[1] - y[1]).map(([l]) => l);
}
