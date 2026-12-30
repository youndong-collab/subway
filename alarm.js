// 서버와 말하기, 알림 허용 받기
import { SERVER } from './config.js?v=2dbe3c3520';
import { apple, installed, W } from './words.js?v=2dbe3c3520';

export let sub = null;
export let problem = ''; // 알림을 받을 수 없는 까닭
export const needHome = apple && !installed;

export async function call(path, body) {
  const r = await fetch(SERVER + path, { ...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), signal: AbortSignal.timeout(20000) })
    .catch(() => { throw new Error('알림 서버에 연결하지 못했습니다. 인터넷을 확인해 주세요.'); });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.why || `서버 오류 ${r.status}`);
  return j;
}

export async function prepare() {
  if (needHome) return;
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) { problem = W.old; return; }
  try {
    const reg = await navigator.serviceWorker.register('sw.js');
    if (Notification.permission === 'granted') sub = await reg.pushManager.getSubscription();
  } catch (e) { problem = '알림을 준비하지 못했습니다. ' + e.message; }
}

const same = (buf, key) => !!buf && btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') === key;

// 버튼을 누른 바로 그때 불러야 아이폰이 허용 창을 띄운다. 되면 구독을, 안 되면 오류를 던진다.
export async function allow() {
  if (needHome) throw new Error('먼저 홈 화면에 추가한 뒤 그 아이콘으로 열어 주세요.');
  if (problem) throw new Error(problem);
  if (sub) return sub;
  const ok = await Notification.requestPermission();
  if (ok !== 'granted') throw new Error(W.off);
  const { key } = await call('/key'), reg = await navigator.serviceWorker.ready;
  let cur = await reg.pushManager.getSubscription();
  if (cur && !same(cur.options.applicationServerKey, key)) { await cur.unsubscribe(); cur = null; }
  return sub = cur ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}
