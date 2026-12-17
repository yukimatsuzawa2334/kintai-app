// =============================================
// スタッフ用アプリ（スマホ・勤務地のタブレット）
// =============================================
// 流れ：名前をタップ → 暗証番号（数字ボタン） → 打刻・シフト・勤務
// - 勤務地のタブレット（打刻用の端末）では、打刻したら自動で名前の画面に戻る
// - 自分のスマホでは「ログインしたままにする」ができる

const LOGIN_KEY = 'kintai-login';    // ログインしたままにする人の名前と暗証番号
const DEVICE_KEY = 'kintai-device';  // 打刻用に登録した端末の情報（ID・名前・拠点）
const NAMES_KEY = 'kintai-names';    // 名前の一覧（次に開いたときすぐ出すため）

let names = [];            // [{ name, needsPin }]
let me = null;             // { name, pin, remember }
let view = null;           // サーバーから届いたメンバー画面の情報
let selectedLocation = null;
let pinTarget = null;      // 暗証番号を入れている人の名前
let pinBuffer = '';
let firstPin = null;       // はじめての人：1回目に入れた番号
let idleTimer = null;
let shiftMonthValue = null;
let shiftView = 'cal';     // シフトの見せ方：cal（カレンダー）/ list（一覧）/ day（タイムテーブル）
let dayValue = null;       // タイムテーブルで見ている日

// ---------- 端末 ----------

function thisDevice() {
  try { return JSON.parse(localStorage.getItem(DEVICE_KEY) || 'null'); } catch (e) { return null; }
}
function deviceId() { const d = thisDevice(); return d ? d.id : ''; }

// 勤務地のタブレットとして登録されているか（共用の端末）
function isShared() { return !!thisDevice(); }

function renderDeviceBadge() {
  const d = thisDevice();
  $('device-badge').hidden = !d;
  $('device-badge').textContent = d ? '🏢 ' + d.location + ' の打刻用端末' : '';
  $('remember-wrap').hidden = !!d;
}

// 保存している端末の登録が、まだ有効か確かめる（管理者が外していたら消す）
function checkDevice() {
  const d = thisDevice();
  if (!d) return;
  call('getDeviceInfo', d.id).then(function (info) {
    if (info) localStorage.setItem(DEVICE_KEY, JSON.stringify({ id: d.id, name: info.name, location: info.location }));
    else localStorage.removeItem(DEVICE_KEY);
    renderDeviceBadge();
  }).catch(function () {});
}

// ---------- 画面の切りかえ ----------

function showScreen(id) {
  ['names-screen', 'pin-screen', 'home-screen', 'setup-screen'].forEach(function (s) { $(s).hidden = s !== id; });
  window.scrollTo(0, 0);
}

// ---------- 時計 ----------

function tick() {
  const d = new Date();
  const hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  const date = (d.getMonth() + 1) + '月' + d.getDate() + '日（' + '日月火水木金土'[d.getDay()] + '）';
  $('big-time').textContent = hm; $('big-date').textContent = date;
  $('now-time').textContent = hm; $('now-date').textContent = date;
}

// ---------- ① 名前 ----------

function loadNames() {
  try { names = JSON.parse(localStorage.getItem(NAMES_KEY) || '[]'); } catch (e) { names = []; }
  if (names.length) renderNames();
  return call('getMemberNames').then(function (list) {
    names = list;
    localStorage.setItem(NAMES_KEY, JSON.stringify(list));
    renderNames();
  }).catch(function (e) { if (!names.length) $('name-grid').innerHTML = '<p class="muted">' + escapeHtml(e.message) + '</p>'; });
}

function renderNames() {
  $('name-grid').innerHTML = names.map(function (n, i) {
    return '<button class="name-btn" data-i="' + i + '">' + escapeHtml(n.name) + (n.needsPin ? '<small>はじめて</small>' : '') + '</button>';
  }).join('') || '<p class="muted">スタッフがまだ登録されていません。管理者に連絡してください。</p>';
  Array.prototype.forEach.call($('name-grid').querySelectorAll('.name-btn'), function (b) {
    b.onclick = function () { openPin(names[b.dataset.i]); };
  });
}

// ---------- ② 暗証番号 ----------

function openPin(n) {
  pinTarget = n;
  pinBuffer = '';
  firstPin = null;
  $('pin-who').textContent = n.name + ' さん';
  $('pin-guide').textContent = n.needsPin ? 'はじめてのログインです。\n自分で決めた4桁の番号を入れてください' : '暗証番号を入れてください';
  renderDots();
  showScreen('pin-screen');
}

function renderDots(error) {
  Array.prototype.forEach.call($('pin-dots').children, function (dot, i) { dot.className = i < pinBuffer.length ? 'on' : ''; });
  $('pin-dots').classList.toggle('shake', !!error);
}

function pressKey(k) {
  if (k === 'del') pinBuffer = pinBuffer.slice(0, -1);
  else if (pinBuffer.length < 4) pinBuffer += k;
  renderDots();
  if (pinBuffer.length === 4) setTimeout(submitPin, 120);
}

function pinError(message) {
  pinBuffer = '';
  renderDots(true);
  setTimeout(function () { $('pin-dots').classList.remove('shake'); }, 500);
  if (message) toast(message, true);
}

function submitPin() {
  const pin = pinBuffer;
  const remember = !isShared() && $('remember').checked;
  if (pinTarget.needsPin) {
    if (!firstPin) {   // 1回目：確認のため、もう一度入れてもらう
      firstPin = pin;
      pinBuffer = '';
      renderDots();
      $('pin-guide').textContent = '確認のため、もう一度同じ番号を入れてください';
      return;
    }
    if (firstPin !== pin) {
      firstPin = null;
      $('pin-guide').textContent = 'はじめてのログインです。\n自分で決めた4桁の番号を入れてください';
      return pinError('2回の番号がちがいました。もう一度決めてください');
    }
    return call('memberSetPin', pinTarget.name, pin, deviceId()).then(function (v) {
      pinTarget.needsPin = false;
      localStorage.setItem(NAMES_KEY, JSON.stringify(names));
      renderNames();
      toast('暗証番号を決めました。次からはこの番号でログインします');
      enter(pinTarget.name, pin, remember, v);
    }).catch(function (e) { pinError(); showError(e); });
  }
  call('memberLogin', pinTarget.name, pin, deviceId()).then(function (v) {
    enter(pinTarget.name, pin, remember, v);
  }).catch(function (e) { pinError(e.message); });
}

// ログインできたら、打刻の画面へ
const VIEW_KEY = 'kintai-view';   // 前に開いたときの画面（次に開いたとき、すぐ出すため。自分のスマホだけ）
function saveView(v) {
  if (me && me.remember && !isShared()) localStorage.setItem(VIEW_KEY, JSON.stringify({ name: me.name, v: v }));
}
function enter(name, pin, remember, v) {
  me = { name: name, pin: pin, remember: remember };
  if (remember) localStorage.setItem(LOGIN_KEY, JSON.stringify({ name: name, pin: pin }));
  if (!v.stale) saveView(v);
  selectedLocation = null;
  showHome(v);
  switchTab(!isShared() && !v.mobileOk && !(v.problems || []).length ? 'shift' : 'punch');
  if (v.notices && v.notices.unread) toast('🔔 お知らせが ' + v.notices.unread + ' 件あります（左上のベル）');
  showScreen('home-screen');
  resetIdle();
}

function logout() {
  clearTimeout(idleTimer);
  me = null;
  view = null;
  localStorage.removeItem(LOGIN_KEY);
  localStorage.removeItem(VIEW_KEY);
  closeQr();
  if (keyFromUrl()) history.replaceState(null, '', appUrl());
  showScreen('names-screen');
}

// 共用の端末では、1分さわらなければ自動でログアウトする
function resetIdle() {
  clearTimeout(idleTimer);
  if (me && isShared()) idleTimer = setTimeout(logout, 60000);
}

// ---------- ③ 打刻・シフト・勤務 ----------

function showHome(v) {
  view = v;
  if (!v.stale) saveView(v);
  $('me-name').textContent = v.name;
  pickLocation();
  renderSeg();
  renderActions();
  renderToday(v.today);
  renderMonth(v.month);
  renderShifts(v.shiftMonth, v.shifts);
  renderBell(v.notices);
  renderProblems(v.problems || []);
  renderSlips(v.payslips || []);
}

// 最初に選ぶ拠点（勤務中の拠点 → この端末の拠点 → 前に選んだ拠点 → 先頭）
function pickLocation() {
  const list = view.locations.map(function (l) { return l.name; });
  const working = view.locations.find(function (l) { return l.state !== '未出勤'; });
  if (working) selectedLocation = working.name;
  else if (view.deviceLocation && list.indexOf(view.deviceLocation) >= 0) selectedLocation = view.deviceLocation;
  else if (list.indexOf(selectedLocation) < 0) selectedLocation = list[0] || null;
}

function renderSeg() {
  $('loc-seg').innerHTML = view.locations.length > 1 ? view.locations.map(function (l) {
    return '<button class="' + (l.name === selectedLocation ? 'on' : '') + '" data-loc="' + escapeHtml(l.name) + '">' +
      escapeHtml(l.name) + '<small>' + l.state + '</small></button>';
  }).join('') : '';
  Array.prototype.forEach.call($('loc-seg').querySelectorAll('button'), function (b) {
    b.onclick = function () { selectedLocation = b.dataset.loc; renderSeg(); renderActions(); resetIdle(); };
  });
}

function renderActions() {
  const loc = view.locations.find(function (l) { return l.name === selectedLocation; });
  if (!loc) {
    $('state-text').textContent = '';
    $('action-buttons').innerHTML = '<p class="notice">所属する拠点が登録されていません。管理者に連絡してください。</p>';
    return;
  }
  $('state-text').innerHTML = escapeHtml(loc.name) + '　<b class="st st-' + loc.state + '">' + loc.state + '</b>';
  if (!loc.canPunch) {
    $('action-buttons').innerHTML = '<p class="notice">この端末では ' + escapeHtml(loc.name) + ' の打刻はできません。<br>' +
      escapeHtml(loc.name) + ' の打刻用タブレットで打刻してください。</p>';
    return;
  }
  $('action-buttons').innerHTML = loc.actions.map(function (a) {
    return '<button class="act act-' + a + '" data-type="' + a + '"' + (view.stale ? ' disabled' : '') + '>' + a + '</button>';   // 最新の状態が届くまでは押せない
  }).join('');
  Array.prototype.forEach.call($('action-buttons').querySelectorAll('.act'), function (b) {
    b.onclick = function () { doPunch(loc.name, b.dataset.type); };
  });
}

function doPunch(location, type) {
  Array.prototype.forEach.call($('action-buttons').querySelectorAll('.act'), function (b) { b.disabled = true; });
  call('punch', me.name, me.pin, location, type, deviceId()).then(function (v) {
    showDone(type, location);
    showHome(v);
    if (isShared()) setTimeout(logout, 2500);   // 共用の端末は、次の人のために名前の画面へ戻る
  }).catch(function (e) { showError(e); renderActions(); });
}

// 打刻できたことを大きく表示する
function showDone(type, location) {
  const d = new Date();
  $('done-type').textContent = type === '出勤' ? 'おはようございます' : type === '退勤' ? 'おつかれさまでした' : type + 'しました';
  $('done-time').textContent = type + '　' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  $('done-loc').textContent = location;
  $('done').className = 'done done-' + type;
  $('done').hidden = false;
  setTimeout(function () { $('done').hidden = true; }, 2300);
}

function renderToday(list) {
  $('today-list').innerHTML = list.length ? list.map(function (r) {
    return '<li><b>' + r.time + '</b>' + r.type + '<span class="muted">' + escapeHtml(r.location) + '</span></li>';
  }).join('') : '<li class="muted">まだ打刻はありません</li>';
}

function renderMonth(month) {
  $('month-title').textContent = month.label + 'の勤務';
  $('month-body').innerHTML = month.rows.map(function (r) {
    return '<tr><td>' + escapeHtml(r.location) + '</td><td>' + r.days + '日</td><td>' + r.time + '</td></tr>';
  }).join('') + '<tr class="total"><td>合計</td><td></td><td>' + month.total + '</td></tr>';
}

function renderShifts(month, shifts) {
  shiftMonthValue = month;
  const locs = view.locations.map(function (l) { return l.name; });
  $('m-shift-title').textContent = month.replace('-', '年') + '月';
  renderCalendar($('m-calendar'), month, shifts, {
    label: function (s) { return shiftTimeText(s); },
    color: function (s) { return colorOf(s.location, locs); },
    onShift: function (s) { if (s.status === '未確定' && s.source === '希望') openHope(s); else openDay(s.date); },
    onDay: function (date) { openDay(date); },
  });
  $('m-shift-list').innerHTML = shifts.length ? shifts.map(function (s) {
    const d = new Date(s.date + 'T00:00:00');
    const past = s.date < todayText() ? ' class="past"' : '';
    return '<li' + past + '><b>' + (d.getMonth() + 1) + '/' + d.getDate() + '(' + '日月火水木金土'[d.getDay()] + ')</b>' +
      shiftTimeText(s) + (s.status === '未確定' ? ' <span class="tent-legend">未確定' + (s.source === '希望' ? '（希望）' : '') + '</span>' : '') +
      '<span class="muted">' + escapeHtml(s.location) + (s.memo ? '・' + escapeHtml(s.memo) : '') + '</span></li>';
  }).join('') : '<li class="muted">この月のシフトはまだありません</li>';
}

function moveShiftMonth(diff) {
  const month = shiftMonth(shiftMonthValue, diff);
  call('memberShifts', me.name, me.pin, month).then(function (shifts) { renderShifts(month, shifts); }).catch(showError);
}

// ---------------------------------------------
// シフト：カレンダー / 一覧 / タイムテーブル
// ---------------------------------------------
function setShiftView(v) {
  shiftView = v;
  Array.prototype.forEach.call($('view-seg').querySelectorAll('button'), function (b) { b.classList.toggle('on', b.dataset.view === v); });
  $('month-views').hidden = v === 'day';
  $('m-calendar').hidden = v !== 'cal';
  $('cal-hint').hidden = v !== 'cal';
  $('m-shift-list').hidden = v !== 'list';
  $('day-view').hidden = v !== 'day';
  if (v === 'day') loadDay(dayValue || todayText());
}
function openDay(date) {
  dayValue = date;
  setShiftView('day');
}
function moveDay(diff) {
  const d = new Date(dayValue + 'T00:00:00');
  d.setDate(d.getDate() + diff);
  loadDay(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'));
}
function loadDay(date) {
  dayValue = date;
  const d = new Date(date + 'T00:00:00');
  $('d-title').textContent = (d.getMonth() + 1) + '月' + d.getDate() + '日（' + '日月火水木金土'[d.getDay()] + '）' + (date === todayText() ? ' 今日' : '');
  $('d-body').innerHTML = '<div class="tt tt-empty">読みこみ中…</div>';
  call('memberDayShifts', me.name, me.pin, date).then(function (r) {
    if (r.date === dayValue) renderDay(r);
  }).catch(showError);
}
// 時刻（"09:30"）を、その日の0時からの分に。前の日から続くシフトは0時から
function dayRange_(s, date) {
  const m = function (t) { return Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)); };
  const overnight = s.end <= s.start;
  if (s.date !== date) return [0, m(s.end)];                 // 前の日の夜から
  return [m(s.start), overnight ? 24 * 60 : m(s.end)];      // 夜をまたぐなら24時まで
}
function renderDay(r) {
  if (!r.locations.length) { $('d-body').innerHTML = '<div class="tt tt-empty">所属している拠点がありません</div>'; return; }
  // 見る範囲：その日のシフトに合わせる（少し広めに・最低8時間）
  let from = 24 * 60, to = 0;
  r.shifts.forEach(function (s) { const g = dayRange_(s, r.date); from = Math.min(from, g[0]); to = Math.max(to, g[1]); });
  if (!r.shifts.length) { from = 9 * 60; to = 18 * 60; }
  let h0 = Math.floor(from / 60), h1 = Math.ceil(to / 60);
  if (h1 - h0 < 8) { h1 = Math.min(24, h0 + 8); h0 = Math.max(0, h1 - 8); }
  const span = (h1 - h0) * 60;
  const pct = function (min) { return ((min - h0 * 60) / span * 100).toFixed(2) + '%'; };
  const step = h1 - h0 > 16 ? 4 : h1 - h0 > 10 ? 3 : 2;
  let axis = '';
  for (let h = h0; h < h1; h += step) axis += '<span style="left:' + pct(h * 60) + '">' + h + '時</span>';

  $('d-body').innerHTML = r.locations.map(function (loc) {
    const list = r.shifts.filter(function (s) { return s.location === loc; });
    const rows = list.length ? list.map(function (s) {
      const g = dayRange_(s, r.date);
      const label = s.date !== r.date ? '前日〜' + s.end.replace(/^0/, '') : shiftTimeText(s);
      return '<div class="tt-row' + (s.mine ? ' mine' : '') + '"><div class="tt-name">' + escapeHtml(s.member) + '<small>' + label + '</small></div>' +
        '<div class="tt-track"><div class="tt-bar' + (s.status === '未確定' ? ' tentative' : '') + '" style="left:' + pct(g[0]) + ';width:calc(' + pct(g[1]) + ' - ' + pct(g[0]) + ')"></div></div></div>';
    }).join('') : '<div class="tt-empty">この日のシフトはありません</div>';
    return '<div class="tt"><h4>' + escapeHtml(loc) + '　' + list.length + '人</h4>' + (list.length ? '<div class="tt-axis">' + axis + '</div>' : '') + rows + '</div>';
  }).join('');
}

// ---------------------------------------------
// 専用QR：読み取ると、そのスマホで暗証番号なしでアプリが開く
// ---------------------------------------------
function appUrl() { return location.origin + location.pathname.replace(/index\.html$/, ''); }
function openQr(renew) {
  call('memberIssueKey', me.name, me.pin, !!renew).then(function (key) {
    if (me.pin.indexOf('k:') === 0) {   // 自分のキーでログインしている人がQRを作り直したら、新しいキーに入れかえる
      me.pin = 'k:' + key;
      if (localStorage.getItem(LOGIN_KEY)) localStorage.setItem(LOGIN_KEY, JSON.stringify({ name: me.name, pin: me.pin }));
    }
    const qr = qrcode(0, 'M');
    qr.addData(appUrl() + '?k=' + key);
    qr.make();
    $('qr-box').innerHTML = qr.createSvgTag({ cellSize: 6, margin: 3, scalable: true });
    $('qr-who').textContent = me.name;
    $('qr-overlay').hidden = false;
    if (renew) toast('QRを作り直しました。前のQRはもう使えません');
  }).catch(showError);
}
function closeQr() {
  $('qr-overlay').hidden = true;
  $('qr-box').innerHTML = '';
}
// QRから開いたとき（URLに ?k= がついている）
function keyFromUrl() {
  const m = /[?&]k=([0-9a-f]{20,})/.exec(location.search);
  return m ? m[1] : null;
}

// ---------------------------------------------
// お知らせ（シフトの変更・確定、明細の公開など）
// ---------------------------------------------
function renderBell(n) {
  const count = n ? n.unread : 0;
  $('bell-count').hidden = !count;
  $('bell-count').textContent = count;
}
function renderNoticeList(n) {
  $('notice-list').innerHTML = n.list.length ? n.list.map(function (x) {
    return '<li' + (x.unread ? ' class="unread"' : '') + '><small>' + escapeHtml(x.time) + (x.unread ? '　● 新着' : '') + '</small>' + escapeHtml(x.text) + '</li>';
  }).join('') : '<li class="muted">お知らせはありません</li>';
}
function openNotices() {
  renderNoticeList(view.notices || { list: [] });
  $('notice-overlay').hidden = false;
  call('memberReadNotices', me.name, me.pin).then(function (n) { view.notices = n; renderBell(n); }).catch(function () {});
}

// ---------------------------------------------
// 打刻忘れ：見つかったら知らせて、管理者へ報告してもらう
// ---------------------------------------------
function renderProblems(list) {
  $('problems').hidden = !list.length;
  $('problems').innerHTML = '<h4>⚠️ 打刻忘れがあります。管理者に報告してください</h4>' + list.map(function (p, i) {
    return '<div class="pb"><div><b>' + escapeHtml(p.when) + '</b>　' + escapeHtml(p.location) + '<br>' + escapeHtml(p.message) + '</div>' +
      (p.reported ? '<span class="done-tag">✓ 報告済み</span>' : '<button data-i="' + i + '">管理者に報告</button>') + '</div>';
  }).join('');
  Array.prototype.forEach.call($('problems').querySelectorAll('button'), function (b) {
    b.onclick = function () {
      const p = list[b.dataset.i];
      const note = prompt('管理者へのメモ（任意）\n例：退勤は18:00でした', '');
      if (note === null) return;
      call('memberReportMissed', me.name, me.pin, { key: p.key, note: note }, deviceId()).then(function (v) {
        toast('管理者に報告しました');
        showHome(v);
      }).catch(showError);
    };
  });
}

// ---------------------------------------------
// シフト希望（未確定のシフトとしてカレンダーに入る）
// ---------------------------------------------
let editingHope = null;
function tomorrowText() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function openHope(s) {
  editingHope = s || null;
  $('hope-title').textContent = s ? 'シフト希望を直す' : 'シフト希望を出す';
  $('h-loc').innerHTML = view.locations.map(function (l) { return '<option>' + escapeHtml(l.name) + '</option>'; }).join('');
  $('h-loc').value = s ? s.location : (selectedLocation || (view.locations[0] || {}).name || '');
  $('h-date').min = tomorrowText();
  $('h-date').value = s ? s.date : (dayValue && dayValue > todayText() ? dayValue : tomorrowText());
  if (s) { $('h-start').value = s.start; $('h-end').value = s.end; $('h-memo').value = s.memo || ''; }
  else $('h-memo').value = '';
  $('h-save').textContent = s ? '直す' : '希望を出す';
  $('h-delete').hidden = !s;
  $('h-deadline').textContent = '';
  $('h-periods').innerHTML = '';
  $('hope-overlay').hidden = false;
  call('memberHopeInfo', me.name, me.pin).then(renderHopePeriods).catch(function () {});
}
function mdText(d) { return Number(d.slice(5, 7)) + '/' + Number(d.slice(8)); }
function renderHopePeriods(info) {
  window._hopeInfo = info;
  const lines = info.periods.map(function (p) {
    return '<div>' + escapeHtml(p.location) + '：<b>' + mdText(p.from) + '〜' + mdText(p.to) + '</b> の希望は <b>' + mdText(p.close) + '</b> まで</div>';
  });
  info.noRule.forEach(function (l) { lines.push('<div>' + escapeHtml(l) + '：前の日まで出せます</div>'); });
  $('h-periods').innerHTML = '<div><b>締め切り</b></div>' + lines.join('');
  // 新しく出すとき、選んでいる日がもう締め切られていたら、出せるいちばん早い日にする
  const loc = $('h-loc').value;
  if (!editingHope && info.noRule.indexOf(loc) < 0) {
    const open = info.periods.filter(function (p) { return p.location === loc; }).sort(function (a, b) { return a.from.localeCompare(b.from); })[0];
    const date = $('h-date').value;
    if (open && !info.periods.some(function (p) { return p.location === loc && date >= p.from && date <= p.to; })) {
      $('h-date').value = open.from > tomorrowText() ? open.from : tomorrowText();
    }
  }
  updateHopeDeadline();
}
function updateHopeDeadline() {
  const info = window._hopeInfo;
  if (!info) return;
  const date = $('h-date').value, loc = $('h-loc').value;
  const p = info.periods.find(function (x) { return x.location === loc && date >= x.from && date <= x.to; });
  const noRule = info.noRule.indexOf(loc) >= 0;
  $('h-deadline').textContent = !date ? '' : p ? 'この日の希望の締め切り：' + mdText(p.close) : noRule ? '' : '⚠️ この日の希望は締め切られています（管理者に相談してください）';
}
function saveHope() {
  const data = { id: editingHope ? editingHope.id : '', date: $('h-date').value, location: $('h-loc').value, start: $('h-start').value, end: $('h-end').value, memo: $('h-memo').value };
  call('memberSaveHope', me.name, me.pin, data).then(function () {
    $('hope-overlay').hidden = true;
    toast(editingHope ? '希望を直しました' : '希望を出しました（未確定）');
    reloadShifts(data.date.slice(0, 7));
  }).catch(showError);
}
function deleteHope() {
  if (!confirm('この希望を取り消しますか？')) return;
  call('memberDeleteHope', me.name, me.pin, editingHope.id).then(function () {
    $('hope-overlay').hidden = true;
    toast('希望を取り消しました');
    reloadShifts(editingHope.date.slice(0, 7));
  }).catch(showError);
}
function reloadShifts(month) {
  call('memberShifts', me.name, me.pin, month).then(function (shifts) {
    setShiftView('cal');
    renderShifts(month, shifts);
  }).catch(showError);
}

// ---------------------------------------------
// 給与明細（管理者が公開した分）
// ---------------------------------------------
function renderSlips(list) {
  $('slip-list').innerHTML = list.length ? list.map(function (p, i) {
    return '<li data-i="' + i + '"><b>' + p.month.replace('-', '年') + '月分</b>' + yen(p.total) +
      '<span class="muted">' + escapeHtml(p.payDay) + '　›</span></li>';
  }).join('') : '<li class="muted">まだ公開された明細はありません</li>';
  Array.prototype.forEach.call($('slip-list').querySelectorAll('li[data-i]'), function (li) {
    li.onclick = function () { openSlip(list[li.dataset.i].month); };
  });
}
function openSlip(month) {
  call('memberPayslip', me.name, me.pin, month).then(function (r) {
    sessionStorage.setItem('kintai-slip', JSON.stringify(r));
    location.href = 'payslip.html';
  }).catch(showError);
}

function switchTab(tab) {
  ['punch', 'shift', 'work'].forEach(function (t) { $('tab-' + t).hidden = t !== tab; });
  Array.prototype.forEach.call(document.querySelectorAll('.tabbar button'), function (b) { b.classList.toggle('on', b.dataset.tab === tab); });
  resetIdle();
}

// ---------- ④ 端末の設定 ----------

let setupAdmin = null;
let setupAdminList = [];   // [{ name, needsPin }]
// 選んだ管理者が「はじめて」なら、暗証番号を決める欄にする
function updateSetupPinMode() {
  const a = setupAdminList.find(function (x) { return x.name === $('su-admin').value; });
  const first = !!(a && a.needsPin);
  $('su-first-note').hidden = !first;
  $('su-pin2-wrap').hidden = !first;
  $('su-pin-label').textContent = first ? '新しい暗証番号（4桁）' : '管理者の暗証番号';
  $('su-login').textContent = first ? '番号を決めて進む' : '確認する';
}

function openSetup() {
  setupAdmin = null;
  const d = thisDevice();
  $('setup-status').textContent = d ? '✅ この端末は「' + d.location + '」の打刻用です（' + d.name + '）' : 'この端末は、打刻用には登録されていません';
  $('setup-login').hidden = false;
  $('setup-form').hidden = true;
  $('su-pin').value = '';
  $('su-pin2').value = '';
  $('su-admin').innerHTML = '<option value="">読みこみ中…</option>';
  setupAdminList = [];
  updateSetupPinMode();
  showScreen('setup-screen');
  call('getAdminNames').then(function (list) {
    setupAdminList = list;
    $('su-admin').innerHTML = '<option value="">選んでください</option>' + list.map(function (a) {
      return '<option value="' + escapeHtml(a.name) + '">' + escapeHtml(a.name) + (a.needsPin ? '（はじめて）' : '') + '</option>';
    }).join('');
    updateSetupPinMode();
  }).catch(showError);
}

$('su-admin').onchange = updateSetupPinMode;
$('su-login').onclick = function () {
  const name = $('su-admin').value, pin = $('su-pin').value;
  if (!name || !/^\d{4}$/.test(pin)) return toast('管理者名と4桁の暗証番号を入れてください', true);
  const a = setupAdminList.find(function (x) { return x.name === name; });
  const first = !!(a && a.needsPin);
  if (first && $('su-pin2').value !== pin) return toast('2回の番号がちがいます。もう一度入れてください', true);
  call(first ? 'adminSetFirstPin' : 'adminLogin', name, pin).then(function (info) {
    if (first) { a.needsPin = false; toast('暗証番号を決めました。次からはこの番号を使います'); }
    setupAdmin = { name: name, pin: pin };
    const d = thisDevice();
    $('su-loc').innerHTML = info.locations.map(function (l) { return '<option>' + escapeHtml(l) + '</option>'; }).join('');
    if (d && info.locations.indexOf(d.location) >= 0) $('su-loc').value = d.location;
    $('su-name').value = d ? d.name : '';
    $('su-register').textContent = d ? '登録をやり直す' : 'この端末を打刻用に登録';
    $('su-remove').hidden = !d;
    $('setup-login').hidden = true;
    $('setup-form').hidden = false;
  }).catch(showError);
};

$('su-register').onclick = function () {
  const old = thisDevice();
  const data = { location: $('su-loc').value, name: $('su-name').value.trim() };
  if (!data.location) return toast('拠点を選んでください', true);
  call('adminRegisterDevice', setupAdmin.name, setupAdmin.pin, data).then(function (res) {
    localStorage.setItem(DEVICE_KEY, JSON.stringify({ id: res.id, name: res.name, location: res.location }));
    localStorage.removeItem(LOGIN_KEY);
    if (old && old.id !== res.id) call('adminDeleteDevice', setupAdmin.name, setupAdmin.pin, old.id).catch(function () {});
    toast(res.location + ' の打刻用に登録しました');
    renderDeviceBadge();
    showScreen('names-screen');
  }).catch(showError);
};

$('su-remove').onclick = function () {
  const d = thisDevice();
  if (!d || !confirm('この端末の登録を外しますか？\nスタッフはこの端末から打刻できなくなります。')) return;
  call('adminDeleteDevice', setupAdmin.name, setupAdmin.pin, d.id).catch(function () {}).then(function () {
    localStorage.removeItem(DEVICE_KEY);
    toast('登録を外しました');
    renderDeviceBadge();
    showScreen('names-screen');
  });
};

// ---------- はじめに ----------

function start() {
  tick();
  setInterval(tick, 5000);
  Array.prototype.forEach.call($('keypad').querySelectorAll('button'), function (b) {
    b.onclick = function () { pressKey(b.dataset.k); };
  });
  document.addEventListener('keydown', function (e) {   // パソコンのキーボードでも入れられるように
    if ($('pin-screen').hidden) return;
    if (/^\d$/.test(e.key)) pressKey(e.key);
    if (e.key === 'Backspace') pressKey('del');
  });
  $('pin-back').onclick = function () { showScreen('names-screen'); };
  $('logout-btn').onclick = logout;
  $('to-setup').onclick = openSetup;
  $('setup-back').onclick = function () { showScreen('names-screen'); };
  $('m-prev').onclick = function () { moveShiftMonth(-1); };
  $('m-next').onclick = function () { moveShiftMonth(1); };
  $('d-prev').onclick = function () { moveDay(-1); };
  $('d-next').onclick = function () { moveDay(1); };
  Array.prototype.forEach.call($('view-seg').querySelectorAll('button'), function (b) {
    b.onclick = function () { setShiftView(b.dataset.view); };
  });
  $('qr-open').onclick = function () { openQr(false); };
  $('qr-open-2').onclick = function () { openQr(false); };
  $('qr-close').onclick = closeQr;
  $('bell').onclick = openNotices;
  $('notice-close').onclick = function () { $('notice-overlay').hidden = true; };
  $('hope-open').onclick = function () { openHope(null); };
  $('h-save').onclick = saveHope;
  $('h-delete').onclick = deleteHope;
  $('h-close').onclick = function () { $('hope-overlay').hidden = true; };
  $('h-date').onchange = updateHopeDeadline;
  $('h-loc').onchange = updateHopeDeadline;
  $('qr-renew').onclick = function () {
    if (confirm('QRを作り直しますか？\n前のQRで入れていたスマホは、もう一度読み取りが必要になります。')) openQr(true);
  };
  Array.prototype.forEach.call(document.querySelectorAll('.tabbar button'), function (b) {
    b.onclick = function () { switchTab(b.dataset.tab); };
  });
  document.addEventListener('pointerdown', resetIdle);
  renderDeviceBadge();
  checkDevice();
  loadNames();

  // QRから開いた人：キーでログインして、このスマホではログインしたままにする
  const key = keyFromUrl();
  if (key && !isShared()) {
    call('memberKeyLogin', key, deviceId()).then(function (r) {
      enter(r.name, 'k:' + key, true, r.view);
      toast('ようこそ。ホーム画面に追加すると、次からすぐ開けます');
    }).catch(function (e) {
      history.replaceState(null, '', appUrl());   // 使えないキーはURLから消す
      showError(e);
    });
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
    return;
  }

  // ログインしたままの人は、そのまま打刻の画面へ
  const saved = JSON.parse(localStorage.getItem(LOGIN_KEY) || 'null');
  if (saved && !isShared()) {
    // 前に開いたときの画面をすぐ出して、うしろで最新に入れかえる
    const cached = JSON.parse(localStorage.getItem(VIEW_KEY) || 'null');
    if (cached && cached.name === saved.name) {
      cached.v.stale = true;
      enter(saved.name, saved.pin, true, cached.v);
    }
    call('memberLogin', saved.name, saved.pin, deviceId()).then(function (v) {
      if (cached && cached.name === saved.name && me && me.name === saved.name) showHome(v);
      else enter(saved.name, saved.pin, true, v);
    }).catch(function () { localStorage.removeItem(LOGIN_KEY); localStorage.removeItem(VIEW_KEY); if (me && view && view.stale) logout(); });
  }

  // アプリとして動かすための準備（電波が弱いときも画面だけはすぐ出る）
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
}

start();
