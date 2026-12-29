// 열차 한 대를 따라가며 언제 알릴지 정한다. 시계도 통신도 모르는 순수 계산이라 그대로 검사할 수 있다.
import { ahead, isEnd, resolve, secs } from './route.js?v=6f608a75b5';

export const DWELL = 30e3;                       // 역마다 서 있는 시간
const RANK = { 3: 0, 0: 1, 1: 2, 2: 3 };         // 전역 출발 → 진입 → 도착 → 출발
const LEAD = { 0: 50e3 };                        // 도착 알림은 내릴 채비를 하도록 이만큼 먼저. 나머지 단계는 5초 먼저
const AGAIN = 75e3;                              // 미리 알린 것이 이만큼 넘게 빨랐으면 확인된 뒤 한 번 더 알린다
const LOST = 90e3;                               // 이만큼 열차가 안 보이면 시간으로만 추정한다

// row : 서울시 위치정보 한 줄 { train, name, to, dir, s, at, fast }
// others : 시작할 때 보이던 열차 번호들. 종점에서 기다리는 열차만 쓴다.
export function begin({ line, seq, board, stages, row, now, others = [] }) {
  const wait = row && board >= 0 && isEnd(line, seq[0]) && (row.s === 0 || row.s === 1) ? others : null;
  return {
    line, seq, board, sec: secs(line, seq), stages: [...stages].sort((a, b) => b - a), done: [], guess: {}, from: Math.max(0, board),
    train: row?.train ?? null, dir: row?.dir ?? 0, fast: !!row?.fast, i: 0, s: row ? row.s : 2, at: row ? row.at : now, seen: row ? now : 0, back: 0, start: now, end: null, wait,
  };
}

// seq[j] 에 닿을(또는 닿은) 때
export function arrive(t, j) {
  const run = (k) => t.sec[k] * 1000 * (t.fast ? .8 : 1);
  if (j < t.i || (j === t.i && t.s !== 3)) return t.at;
  // '전역 출발'은 떠나는 순간이 아니라 구간을 40%쯤 달렸을 때 온다(2026-12-29 실제 열차로 잼).
  // 앞 역 소식으로 잡아 둔 예상이 더 이르면 그쪽을 믿는다.
  let x = t.s === 3 ? Math.max(t.at + 15e3, Math.min(t.at + (t.i > 0 ? run(t.i - 1) * .55 : 45e3), t.hint ?? Infinity)) : t.s === 2 ? t.at - DWELL : t.at + (t.s === 0 ? 15e3 : 0);
  for (let k = t.i; k < j; k++) x += DWELL + run(k);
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
  if (t.wait && t.gone && i === 0 && t.i === 0 && row.s < 2) { t.gone = false; t.s = row.s; t.at = row.at; return; } // 떠난 줄 알았는데 종점에 그대로 있다
  if (i < 0) { if (t.i >= last(t) - 1) t.passed = true; return; }
  const was = t.i * 4 + RANK[t.s], is = i * 4 + RANK[row.s];
  if (is < was && row.at > t.at && ++t.back < 2) return;
  if (is < was && row.at <= t.at) return;
  t.back = 0;
  if (is === was && row.at <= t.at) return;
  t.hint = row.s === 3 ? (i > t.i ? arrive(t, i) : t.hint) : undefined;
  t.i = i; t.s = row.s; t.at = row.at;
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
  if (t.i === j - 1) return n === 0 ? (now >= t.at + DWELL ? 'soon' : null) : (now >= when + 240e3 ? 'guess' : null);
  return now >= when + (n === 0 ? 90e3 : 240e3) ? 'guess' : null;          // 소식이 멈춘 채 때가 지났다
}

// 여러 열차 가운데 따라가던 열차를 찾는다.
export function pick(t, rows, now) {
  const exact = rows.find((r) => r.train === t.train);
  if (waiting(t) && (!exact || resolve(t.line, exact.name) === t.seq[0])) {
    // 종점에서는 떠나면서 번호가 바뀌기도 하고, 옛 번호가 종점에 그대로 남기도 한다(우이신설선에서 봄).
    // 시작할 때 없던 번호가 다음 한두 역에 나타나 내릴 역 쪽으로 가면 그 열차로 본다.
    const out = rows.filter((r) => { const j = t.seq.indexOf(resolve(t.line, r.name)); if (t.wait.includes(r.train) || r.at <= t.at || j < 1 || j > 2) return false; const way = ahead(t.line, r) ?? []; return !way.includes(t.seq[0]) && (way.includes(t.seq.at(-1)) || j === last(t)); }).sort((a, b) => a.at - b.at);
    if (out.length) { t.train = out[0].train; t.wait = null; return out[0]; }
  }
  if (exact || !t.train) return exact ?? null;
  if (t.line === '1002') { // 2호선은 돌다가 첫 자리가 바뀌기도 한다
    const same = rows.filter((r) => r.train.slice(-3) === t.train.slice(-3) && r.dir === t.dir && t.seq.indexOf(resolve(t.line, r.name)) >= t.i);
    return same.length === 1 ? same[0] : null;
  }
  if (t.line === '1006') { // 6호선은 응암에서 번호가 바뀌어 고리로 들어간다. 있을 만한 자리의 열차가 하나뿐이면 그 열차로 본다.
    const k = t.seq.indexOf('응암');
    if (k < 0 || t.i < k - 1 || t.i > k + 1) return null;
    const near = rows.filter((r) => { const j = t.seq.indexOf(resolve(t.line, r.name), k + 1); return r.dir === 1 && j > 0 && r.at > t.at && Math.abs(arrive(t, j) - r.at) < 150e3; });
    if (near.length === 1) { t.train = near[0].train; return near[0]; }
  }
  return null;
}

// 한 걸음. row 가 null 이면 이번에는 열차가 보이지 않은 것. 보낼 알림(없으면 null)을 돌려준다.
export function step(t, row, now) {
  if (row) observe(t, row, now);
  // 종점에서는 정보가 2~3분 사라졌다 돌아오기도 한다(판교에서 봄). 4분 넘게 안 보이면 사라진 때 떠난 것으로 본다.
  if (waiting(t) && now - t.seen > 240e3) { t.s = 2; t.at = t.seen; t.gone = true; }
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
  else if (reached(t, B) && now - t.at > 60e3) t.end = now;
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
    line: t.line, train: t.train, seq: t.seq, board: t.board, i: t.i, s: t.s, at: t.at, fast: t.fast, done: t.done, stages: t.stages,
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
