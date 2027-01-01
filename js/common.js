// =============================================
// スタッフ用アプリ・管理者画面で共通の部品
// =============================================

// サーバー（Cloudflare）のURL。データは Cloudflare のデータベースに保存される
// （スプレッドシートには毎朝4時にコピーされる。見る用・バックアップ）
const API_URL = 'https://kintai-api.sumayado-reth.workers.dev/';

// id から画面の部品を取り出す
function $(id) { return document.getElementById(id); }

// サーバーの処理を呼び出す（少し時間がかかるときは「読みこみ中…」を出す）
let loadingCount = 0;
function call(fn) {
  const args = Array.prototype.slice.call(arguments, 1);
  loadingCount++;
  const timer = setTimeout(function () { if ($('loading')) $('loading').hidden = false; }, 250);
  const done = function () {
    clearTimeout(timer);
    if (--loadingCount <= 0) { loadingCount = 0; if ($('loading')) $('loading').hidden = true; }
  };
  // Content-Type を付けない（text/plain）ことで、ブラウザの事前確認なしで送れる
  return fetch(API_URL, { method: 'POST', body: JSON.stringify({ fn: fn, args: args }) })
    .then(function (res) { return res.json(); })
    .catch(function () { const e = new Error('サーバーにつながりませんでした。電波やWi-Fiを確かめて、もう一度お試しください。'); e.network = true; throw e; })   // network：つながらなかっただけ（暗証番号のまちがいなどではない）
    .then(function (res) {
      done();
      if (!res.ok) throw new Error(res.error);
      return res.data;
    }, function (e) { done(); throw e; });
}

// 画面の下にメッセージを数秒出す
function toast(message, isError) {
  const el = $('toast');
  el.textContent = message;
  el.className = 'toast' + (isError ? ' error' : '');
  el.hidden = false;
  clearTimeout(el._t);
  el._t = setTimeout(function () { el.hidden = true; }, isError ? 5000 : 3000);
}

// エラーをわかりやすく表示する
function showError(e) {
  toast((e && e.message ? e.message : String(e)).replace(/^Error: /, ''), true);
}

// 文字を画面に安全に出すための変換
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

// 金額を「1,234円」の形にする
function yen(n) { return Number(n).toLocaleString('ja-JP') + '円'; }

// 曜日つきの日付と時刻（時計用）
function clockText(d) {
  return (d.getMonth() + 1) + '/' + d.getDate() + '(' + '日月火水木金土'[d.getDay()] + ') ' +
    String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}
