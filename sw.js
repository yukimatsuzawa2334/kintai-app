// アプリの画面ファイルを端末にとっておく仕組み（サービスワーカー）
// - 画面のファイルは「まずネットから最新を取り、だめなら保存してある分」を使う
// - データ（打刻など）はとっておかない。必ずサーバーに送る
const CACHE = 'kintai-v43';
const FILES = ['./', 'index.html', 'css/app.css', 'css/guide.css', 'js/guide.js', 'js/common.js', 'js/calendar.js', 'js/staff.js', 'js/qrcode.js', 'payslip.html', 'manifest.webmanifest', 'icons/icon-192.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;   // サーバーとのやりとりはそのまま
  // ブラウザが覚えている古いファイルを使わないよう、毎回サーバーに「新しくなった？」と確かめる
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(function (res) {
    const copy = res.clone();
    caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
    return res;
  }).catch(function () { return caches.match(e.request, { ignoreSearch: true }); }));
});
