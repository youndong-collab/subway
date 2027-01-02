// 열차 한 대를 따라가며 언제 알릴지 정한다. 시계도 통신도 모르는 순수 계산이라 그대로 검사할 수 있다.
import { ahead, isEnd, resolve, secs } from './route.js?v=13880ca5c2';

export const DWELL = 30e3;                       // 역마다 서 있는 시간
const RANK = { 3: 0, 0: 1, 1: 2, 2: 3 };         // 전역 출발 → 진입 → 도착 → 출발
const LEAD = { 0: 50e3 };                        // 도착 알림은 내릴 채비를 하도록 이만큼 먼저. 나머지 단계는 5초 먼저
const AGAIN = 75e3;                              // 미리 알린 것이 이만큼 넘게 빨랐으면 확인된 뒤 한 번 더 알린다
const ASIDE = ['김포공항', '마곡나루', '가양', '선유도', '샛강', '동작', '사평', '신논현', '삼성중앙', '삼전', '송파나루']; // 9호선에서 일반 열차가 급행을 먼저 보낼 수 있는 역(대피선)
const LOST = 90e3;                               // 이만큼 열차가 안 보이면 시간으로만 추정한다

// row : 서울시 위치정보 한 줄 { train, name, to, dir, s, at, fast }
// others : 시작할 때 보이던 열차 번호들. 종점에서 기다리는 열차만 쓴다.
export function begin({ line, seq, board, stages, row, now, others = [] }) {
  const wait = row && board >= 0 && isEnd(line, seq[0]) && (row.s === 0 || row.s === 1) ? others : null;
  return {
    line, seq, board, sec: secs(line, seq), stages: [...stages].sort((a, b) => b - a), done: [], guess: {}, from: Math.max(0, board),
    train: row?.train ?? null, dir: row?.dir ?? 0, fast: !!row?.fast, i: 0, s: row ? row.s : 2, at: row ? row.at : now, heard: row ? row.at : now,
    reach: !row ? now - DWELL : row.at + ({ 0: 20e3, 2: -55e3 }[row.s] ?? 0), seen: row ? now : 0, back: 0, start: now, end: null, wait,
  };
}

// 서울시 신호의 버릇(2026-12-29 진짜 열차로 잼)
// · '출발'은 실제로 떠난 뒤 한참 달렸을 때, 도착하고 60~90초 만에 온다. 다음 역까지 구간의 30~60%만 남은 때다.
// · '전역 출발'도 구간을 40%쯤 달렸을 때 온다.
// · 역에 서 있는 동안에는 같은 상태로 시각만 새로 고쳐 온다.
// 그래서 역에 닿은 때(reach)를 기준으로 셈하고, 마지막 소식(heard)이 여느 때보다 늦으면 오래 서 있었던 것이니 그만큼 미룬다.
const run = (t, k) => t.sec[k] * 1000 * (t.fast ? .8 : 1);

// seq[j] 에 닿을(또는 닿은) 때
export function arrive(t, j) {
  let k = t.i, x = t.reach;
  if (t.s === 3) x = Math.max(t.heard + 15e3, Math.min(t.at + (k > 0 ? run(t, k - 1) * .55 : 45e3), t.hint ?? Infinity));
  else if (j > k) { x = Math.max(t.reach + DWELL + run(t, k), t.heard + run(t, k) - Math.min(50e3, run(t, k) * .5)); k++; }
  for (; k < j; k++) x += DWELL + run(t, k);
  return x;
}

const last = (t) => t.seq.length - 1;
const reached = (t, j) => t.i > j || (t.i === j && t.s !== 3);
export const lost = (t, now) => now - t.seen > LOST;
export const waiting = (t) => !!t.wait && !t.gone && t.i === 0 && t.s !== 2;
const alarmAt = (t, n) => arrive(t, last(t) - n) - (LEAD[n] ?? 5e3);

// 새 소식을 반영한다. 뒤로 가는 소식은 한 번은 무시하고, 두 번 이어지면 믿는다.
function observe(t, row, now) {
  t.seen = now;
  const name = resolve(t.line, row.name);
  if (!name) return; // 모르는 역 이름이면 이번 소식은 없던 셈 친다
  let i = t.seq.indexOf(name, t.i);
  if (i < 0) i = t.seq.lastIndexOf(name, t.i);
  if (t.wait && t.gone && i === 0 && t.i === 0 && row.s < 2) { t.gone = false; t.s = row.s; t.at = t.heard = t.reach = row.at; return; } // 떠난 줄 알았는데 종점에 그대로 있다
  if (i < 0) { if (t.i >= last(t) - 1) t.passed = true; return; }
  const was = t.i * 4 + RANK[t.s], is = i * 4 + RANK[row.s];
  if (is === was) { t.heard = Math.max(t.heard, row.at); return; }
  if (is < was && (row.at <= t.heard || ++t.back < 2)) return;
  t.back = 0;
  const cold = waiting(t) || t.cold || is < was, prior = !cold && i > t.i ? arrive(t, i) : undefined; // 종점에서 막 떠났으면 앞선 예상은 쓸모없다
  t.cold = false;
  if (row.s === 3) t.hint = prior;
  else if (row.s === 0) t.reach = row.at + 20e3;
  else if (row.s === 1) t.reach = !cold && i === t.i && t.s === 0 ? Math.min(row.at, t.reach + 20e3) : row.at;
  else if (cold) t.reach = row.at - 55e3;
  else if (i > t.i || t.s === 3) t.reach = Math.min(row.at - DWELL, Math.max(prior ?? arrive(t, i), row.at - 90e3)); // 도착 소식을 놓치고 출발부터 봤다
  t.i = i; t.s = row.s; t.at = t.heard = row.at;
}

// n 정거장 전 알림의 때와 확실함. 
function due(t, n, now) {
  const j = last(t) - n;
  if (reached(t, j) || t.passed) return 'seen';
  if (waiting(t)) return null;                                                // 아직 종점을 떠나지 않았다
  const when = alarmAt(t, n);
  if (now < when) return null;
  if (lost(t, now)) return 'guess';
  if ((t.i === j && t.s === 3) || (t.i === j - 1 && t.s === 2)) return 'near'; // 바로 앞 역을 떠난 것은 확인됐다
  // 앞 역에 서 있는 것으로 나오면 떠났다는 소식을 기다린다. 너무 이른 '다음 역' 알림은 잘못 내리게 하므로 길게,
  // 내릴 역 알림은 놓치면 지나치므로 짧게 기다린다.
  // 2호선처럼 떠났다는 소식이 거의 없는 노선이 있어, 내릴 역은 서 있을 시간만 지나면 역 이름을 확인하라고 알린다.
  // 9호선 일반 열차는 급행을 먼저 보내느라 3~5분씩 서 있기도 한다. 떠났다는 소식이 꼬박꼬박 오는 노선이라 그런 역에서는 그것을 기다린다.
  if (n === 0 && t.line === '1009' && !t.fast && t.s < 2 && ASIDE.includes(t.seq[t.i])) return now >= t.reach + 330e3 ? 'guess' : null;
  if (t.i === j - 1) return n === 0 ? (now >= t.reach + DWELL ? 'soon' : null) : (now >= when + 240e3 ? 'guess' : null);
  return now >= when + (n === 0 ? 55e3 : 240e3) ? 'guess' : null;          // 소식이 멈춘 채 때가 지났다
}

// 여러 열차 가운데 따라가던 열차를 찾는다.
export function pick(t, rows, now) {
  const exact = rows.find((r) => r.train === t.train);
  if (waiting(t) && (!exact || resolve(t.line, exact.name) === t.seq[0])) {
    // 종점에서는 떠나면서 번호가 바뀌기도 하고, 옛 번호가 종점에 그대로 남기도 한다(우이신설선에서 봄).
    // 시작할 때 없던 번호가 다음 한두 역에 나타나 내릴 역 쪽으로 가면 그 열차로 본다.
    const out = rows.filter((r) => { const j = t.seq.indexOf(resolve(t.line, r.name)); if (t.wait.includes(r.train) || r.at <= t.at || j < 1 || j > 2) return false; const way = ahead(t.line, r) ?? []; return !way.includes(t.seq[0]) && (way.includes(t.seq.at(-1)) || j === last(t)); }).sort((a, b) => a.at - b.at);
    if (out.length) { t.train = out[0].train; t.wait = null; t.cold = true; return out[0]; }
  }
  if (exact || !t.train) return exact ?? null;
  if (t.line === '1002') { // 2호선은 돌다가 첫 자리가 바뀌기도 한다
    const same = rows.filter((r) => r.train.slice(-3) === t.train.slice(-3) && r.dir === t.dir && t.seq.indexOf(resolve(t.line, r.name)) >= t.i);
    return same.length === 1 ? same[0] : null;
  }
  if (t.line === '1006') { // 6호선은 응암에서 번호가 바뀌어 고리로 들어간다. 있을 만한 자리의 열차가 하나뿐이면 그 열차로 본다.
    const k = t.seq.indexOf('응암');
    if (k < 0 || t.i < k - 1 || t.i > k + 1) return null;
    const near = rows.filter((r) => { const j = t.seq.indexOf(resolve(t.line, r.name), k + 1); return r.dir === 1 && j > 0 && r.at > t.reach && Math.abs(arrive(t, j) - r.at) < 150e3; });
    if (near.length === 1) { t.train = near[0].train; return near[0]; }
  }
  return null;
}

// 한 걸음. row 가 null 이면 이번에는 열차가 보이지 않은 것. 보낼 알림(없으면 null)을 돌려준다.
export function step(t, row, now) {
  if (t.reach === undefined) t.reach = t.heard = t.at; // 앞 판에서 타기 시작한 여정
  if (row) observe(t, row, now);
  // 종점에서는 정보가 2~3분 사라졌다 돌아오기도 한다(판교에서 봄). 4분 넘게 안 보이면 사라진 때 떠난 것으로 본다.
  if (waiting(t) && now - t.seen > 240e3) { t.s = 2; t.at = t.heard = t.seen; t.reach = t.seen - DWELL; t.gone = true; }
  let send = null;
  for (const n of t.stages) {
    const g = t.guess[n];
    if (t.done.includes(n) && !g) continue;
    if (n > 0 && last(t) - n <= t.from) { t.done.push(n); continue; } // 타는 역이거나 그 앞이면 알릴 까닭이 없다
    const how = due(t, n, now);
    if (!how || (g && (how === 'guess' || how === g.how))) continue;
    if (g) { // 확인되기 전에 알렸던 것. 많이 빨랐을 때만 다시 알린다.
      const early = arrive(t, last(t) - n) - g.at < AGAIN || now - g.at < AGAIN;
      if (how === 'seen' || !early) delete t.guess[n];
      if (early) continue;
    }
    if (!t.done.includes(n)) t.done.push(n);
    if (how === 'guess' || how === 'soon') t.guess[n] = { at: now, how };
    send = { n, how, sure: how !== 'guess' };                             // 여럿이 겹치면 가장 가까운 것만
  }
  if (send) for (const n of t.stages) if (n > send.n) { delete t.guess[n]; if (!t.done.includes(n)) t.done.push(n); }
  const B = last(t);
  if (waiting(t)) { if (now - t.start > 45 * 60e3) t.end = now; }
  else if (t.passed || (t.i === B && t.s === 2) || now > arrive(t, B) + (!t.train ? 90e3 : lost(t, now) ? 240e3 : 900e3) || now - t.start > 4 * 3600e3) t.end = now;
  else if (reached(t, B) && now - t.reach > 75e3) t.end = now;
  return send;
}

// 다음에 살펴볼 때. 멀면 드물게, 가까우면 자주 본다(하루 한도를 아낀다).
export function nextLook(t, now) {
  const left = last(t) - t.i;
  let at = now + (left > 12 ? 60e3 : left > 5 ? 40e3 : left > 1 ? 20e3 : 15e3);
  for (const n of t.stages) if (!t.done.includes(n)) { const w = alarmAt(t, n); if (w > now && w < at) at = Math.max(w, now + 3e3); }
  return at;
}

export function view(t, now) {
  const B = last(t);
  return {
    line: t.line, train: t.train, seq: t.seq, board: t.board, i: t.i, s: t.s, at: t.heard, fast: t.fast, done: t.done, stages: t.stages,
    left: B - t.i, eta: arrive(t, B), boardAt: t.board < 0 ? null : arrive(t, t.board), lost: lost(t, now), wait: waiting(t), end: t.end,
  };
}

export function words(t, send) {
  const to = t.seq[last(t)], tail = send.sure ? '' : ' (추정)';
  const now = t.seq[Math.max(0, last(t) - send.n)];
  if (send.n === 0) return { title: `곧 ${to}, 내리세요${tail}`, body: send.sure ? (send.how === 'soon' ? '역 이름을 확인하고 내리세요.' : '문이 열리면 내리세요.') : '실시간 정보가 끊겨 시간으로 추정했습니다. 역 이름을 확인하세요.' };
  if (send.n === 1) return { title: `다음 역 ${to}${tail}`, body: `지금 ${now}. 내릴 준비를 하세요.` };
  return { title: `${to} ${send.n}정거장 전${tail}`, body: `지금 ${now}.` };
}
