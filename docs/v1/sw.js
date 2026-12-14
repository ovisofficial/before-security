// 오프라인에서도 앱 화면이 열리도록 앱 파일만 저장합니다.
// 서버 데이터(Supabase 요청)는 저장하지 않습니다: 항상 최신 데이터와 권한 검사를 거치게 하기 위함입니다.
const VERSION = 'ib-v3';
const SHELL = ['./', 'index.html', 'app.css', 'app.js', 'risk.js', 'config.js', 'manifest.webmanifest', 'vendor/supabase.js', 'vendor/PretendardVariable.woff2', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // 서버 API는 건드리지 않음
  // 앱 파일: 네트워크 우선(최신 코드), 실패하면 저장본
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
