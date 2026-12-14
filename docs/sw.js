// 이 경로(/sw.js)에는 예전 한번더 앱의 서비스워커가 등록돼 있었습니다.
// 새 버전에서는 루트에 서비스워커가 필요 없으므로, 예전 캐시를 지우고 스스로 등록을 해제합니다.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('ib-')) await caches.delete(k);
  await self.registration.unregister();
  for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url);
})()));
