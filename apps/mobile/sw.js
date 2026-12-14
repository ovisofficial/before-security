// BEFORE Mobile 서비스워커 (scope ./ → 배포 시 /m/)
// - 앱 셸과 필요한 ../shared/ 파일만 미리 저장해 오프라인에서도 화면이 열리게 해요.
// - 화면(navigation)·JS·CSS는 네트워크 우선: 새 버전이 바로 도착하고, 실패할 때만 저장본을 써요.
// - 서버 데이터(Supabase 등 다른 출처 요청)는 절대 저장하지 않아요: 항상 최신 데이터와 권한 검사를 거치게.
const VERSION = 'before-m-v1';
const SHELL = [
  './', 'index.html', 'app.css', 'app.js', 'boot-guard.js', 'manifest.webmanifest',
  '../shared/tokens.css', '../shared/base.css', '../shared/components.css',
  '../shared/ui.js', '../shared/engine.js', '../shared/transitions.js', '../shared/data.js', '../shared/errors.js', '../shared/mask.js',
  '../shared/mock.js', '../shared/config.js', '../shared/outbox.js', '../shared/sources.js',
  '../shared/vendor/supabase.js', '../shared/vendor/PretendardVariable.woff2',
  '../shared/brand/symbol.svg', '../shared/brand/favicon.svg', '../shared/brand/apple-touch-icon.png',
  '../shared/brand/icon-192.png', '../shared/brand/icon-512.png', '../shared/brand/icon-maskable-512.png',
];

self.addEventListener('install', e => {
  // 파일 하나가 없어도 설치가 멈추지 않게 하나씩 저장
  e.waitUntil(caches.open(VERSION)
    .then(c => Promise.all(SHELL.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => null))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('before-m-') && k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;           // Supabase API·Realtime은 건드리지 않음
  if (url.pathname.includes('/rest/') || url.pathname.includes('/auth/')) return;

  const isNav = req.mode === 'navigate';
  const isCode = /\.(m?js|css|webmanifest)$/.test(url.pathname);
  if (isNav || isCode) {
    // 네트워크 우선 → 성공하면 저장본 갱신, 실패하면 저장본(화면은 index.html)
    e.respondWith(fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(isNav ? 'index.html' : req, copy)); }
      return res;
    }).catch(() => caches.match(isNav ? 'index.html' : req, { ignoreSearch: true })
      .then(r => r || caches.match(req, { ignoreSearch: true }))
      .then(r => r || new Response('', { status: 504, statusText: 'offline' }))));
    return;
  }
  // 글꼴·아이콘: 저장본 우선(잘 바뀌지 않음)
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(r => r || fetch(req).then(res => {
    if (res.ok && (url.pathname.includes('/shared/') || url.pathname.includes('/m/'))) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
    return res;
  })));
});
