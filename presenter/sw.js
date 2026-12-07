/* 유캔 프리젠터 — 서비스 워커
 *
 * 하는 일
 *  1) 앱 파일 + pdf.js 엔진을 브라우저에 저장해 둔다
 *     -> 두 번째 방문부터는 인터넷이 끊긴 행사장에서도 열린다
 *  2) 설치형 앱(PWA)으로 쓸 수 있게 해준다
 *
 * 하지 않는 일
 *  - 발표자가 고른 PDF 는 blob: 로만 다뤄지므로 이 캐시에 절대 들어가지 않는다
 *    (파일이 서버로 올라가지도, 브라우저 캐시에 남지도 않는다)
 *
 * 파일을 수정했으면 아래 VERSION 을 올려야 새 버전이 적용된다.
 */

const VERSION = 'ycp-2026-12-07-1';
const CACHE = `youcan-presenter-${VERSION}`;

/* 미리 받아두는 파일. 하나가 404 여도 나머지는 그대로 저장된다. */
const PRECACHE = [
  './',
  './index.html',
  './screen.html',
  './manifest.webmanifest',
  './icon.svg',
  './css/presenter.css',
  './js/bus.js',
  './js/control.js',
  './js/viewer.js',
  './js/pdf-source.js',
  '../assets/logo.png',

  './vendor/pdfjs/build/pdf.min.mjs',
  './vendor/pdfjs/build/pdf.worker.min.mjs',
  './vendor/pdfjs/wasm/openjpeg.wasm',
  './vendor/pdfjs/wasm/qcms_bg.wasm',
  './vendor/pdfjs/wasm/openjpeg_nowasm_fallback.js',
  './vendor/pdfjs/iccs/CGATS001Compat-v2-micro.icc',

  './vendor/pdfjs/standard_fonts/LiberationSans-Regular.ttf',
  './vendor/pdfjs/standard_fonts/LiberationSans-Bold.ttf',
  './vendor/pdfjs/standard_fonts/LiberationSans-Italic.ttf',
  './vendor/pdfjs/standard_fonts/LiberationSans-BoldItalic.ttf',
  './vendor/pdfjs/standard_fonts/FoxitFixed.pfb',
  './vendor/pdfjs/standard_fonts/FoxitFixedBold.pfb',
  './vendor/pdfjs/standard_fonts/FoxitFixedBoldItalic.pfb',
  './vendor/pdfjs/standard_fonts/FoxitFixedItalic.pfb',
  './vendor/pdfjs/standard_fonts/FoxitSerif.pfb',
  './vendor/pdfjs/standard_fonts/FoxitSerifBold.pfb',
  './vendor/pdfjs/standard_fonts/FoxitSerifBoldItalic.pfb',
  './vendor/pdfjs/standard_fonts/FoxitSerifItalic.pfb',
  './vendor/pdfjs/standard_fonts/FoxitSymbol.pfb',
  './vendor/pdfjs/standard_fonts/FoxitDingbats.pfb',
];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // 하나씩 넣는다. addAll 은 한 개만 실패해도 전체가 취소된다.
    await Promise.all(PRECACHE.map(async (u) => {
      try { await cache.add(new Request(u, { cache: 'reload' })); } catch (_) { /* 없으면 넘어간다 */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((k) => k.startsWith('youcan-presenter-') && k !== CACHE)
          .map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

/* 컨트롤 콘솔이 "오프라인 준비" 상태를 물어볼 때 쓴다 */
self.addEventListener('message', (e) => {
  if (!e.data || e.data.type !== 'ycp-cache-status') return;
  e.waitUntil((async () => {
    let have = 0;
    try {
      const cache = await caches.open(CACHE);
      const hits = await Promise.all(PRECACHE.map((u) => cache.match(u)));
      have = hits.filter(Boolean).length;
    } catch (_) {}
    const reply = { type: 'ycp-cache-status', have, total: PRECACHE.length, version: VERSION };
    if (e.source && e.source.postMessage) e.source.postMessage(reply);
    else for (const c of await self.clients.matchAll()) c.postMessage(reply);
  })());
});

async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req, { ignoreSearch: true });
  if (hit) return hit;
  const res = await fetch(req);
  if (res && res.ok && res.type === 'basic') cache.put(req, res.clone()).catch(() => {});
  return res;
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req, { ignoreSearch: true });
  const net = fetch(req).then((res) => {
    if (res && res.ok && res.type === 'basic') cache.put(req, res.clone()).catch(() => {});
    return res;
  });
  if (hit) { net.catch(() => {}); return hit; }
  try {
    return await net;
  } catch (err) {
    // 오프라인이고 캐시에도 없음 -> 페이지 이동이면 컨트롤 콘솔이라도 띄운다
    if (req.mode === 'navigate') {
      const fallback = await cache.match('./index.html');
      if (fallback) return fallback;
    }
    throw err;
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch (_) { return; }
  if (url.origin !== self.location.origin) return;   // 외부 요청은 건드리지 않는다
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // pdf.js 엔진 파일은 버전이 박혀 있어 변하지 않는다 -> 캐시 우선 (가장 빠름)
  if (url.pathname.includes('/vendor/')) { e.respondWith(cacheFirst(req)); return; }

  e.respondWith(staleWhileRevalidate(req));
});
