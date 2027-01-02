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
let homeShiftMonth = '';   // ホームを出したときに出したシフトの月（本人がほかの月にめくったかを見分ける）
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
  return call('getMemberNames', deviceId()).then(function (list) {   // 打刻用タブレットでは、その拠点のスタッフだけ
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
  shiftMonthValue = '';   // ログインしたときは、今月のシフトから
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
  // ほかの月を見ているとき（次の月にめくったあと）は、今月にもどさない
  if (!shiftMonthValue || shiftMonthValue === homeShiftMonth) { homeShiftMonth = v.shiftMonth; renderShifts(v.shiftMonth, v.shifts, v.leaves || []); }
  renderBell(v.notices);
  renderProblems(v.problems || []);
  $('slip-box').hidden = !!v.payHidden;   // 固定給（月給）の人：金額は出さず、勤務の日数と時間だけ
  renderSlips(v.payslips || []);
  renderCash(v.cash || null);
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

function renderShifts(month, shifts, leaves) {
  const monthChanged = shiftMonthValue !== month;
  shiftMonthValue = month;
  if (shiftView === 'month' && monthChanged) loadMonthTable();
  leaves = leaves || [];
  const locs = view.locations.map(function (l) { return l.name; });
  $('m-shift-title').textContent = month.replace('-', '年') + '月';
  renderCalendar($('m-calendar'), month, shifts, {
    label: function (s) { return shiftTimeText(s) + (s.task ? ' ' + s.task : ''); },
    color: function (s) { return groupColor(s) || colorOf(s.location, locs); },   // 区分のある拠点は、区分ごとの色
    leaves: leaves,
    onShift: function (s) { if (s.status === '未確定' && s.source === '希望') openHope(s); else openDay(s.date); },
    onDay: function (date) { openDay(date); },
  });
  // 一覧：シフトと休暇を日付順に並べる
  const rows = shifts.map(function (s) { return { date: s.date, s: s }; }).concat(leaves.map(function (l) { return { date: l.date, l: l }; }))
    .sort(function (a, b) { return a.date.localeCompare(b.date); });
  $('m-shift-list').innerHTML = rows.length ? rows.map(function (row) {
    if (row.l) {
      const ld = new Date(row.date + 'T00:00:00');
      return '<li class="leave-li' + (row.date < todayText() ? ' past' : '') + '"><b>' + (ld.getMonth() + 1) + '/' + ld.getDate() + '(' + '日月火水木金土'[ld.getDay()] + ')</b>🌴 休暇' +
        (row.l.memo ? '<span class="muted">' + escapeHtml(row.l.memo) + '</span>' : '') + '</li>';
    }
    const s = row.s;
    const d = new Date(s.date + 'T00:00:00');
    const past = s.date < todayText() ? ' class="past"' : '';
    return '<li' + past + '><b>' + (d.getMonth() + 1) + '/' + d.getDate() + '(' + '日月火水木金土'[d.getDay()] + ')</b>' +
      shiftTimeText(s) + (s.task ? (groupColor(s) ? ' <b class="task-chip" style="background:' + groupColor(s) + '">' : ' <b>') + escapeHtml(s.task) + '</b>' : '') + (s.status === '未確定' ? ' <span class="tent-legend">未確定' + (s.source === '希望' ? '（希望）' : '') + '</span>' : '') +
      '<span class="muted">' + escapeHtml(s.location) + (s.memo ? '・' + escapeHtml(s.memo) : '') + '</span></li>';
  }).join('') : '<li class="muted">この月のシフトはまだありません</li>';
}

// その月のシフトと休暇（休暇が読めなくてもシフトは出す）
function loadMonthShifts(month) {
  return Promise.all([
    call('memberShifts', me.name, me.pin, month),
    call('memberLeaves', me.name, me.pin, month).catch(function () { return []; }),
  ]);
}
function moveShiftMonth(diff) {
  const month = shiftMonth(shiftMonthValue, diff);
  loadMonthShifts(month).then(function (r) { renderShifts(month, r[0], r[1]); }).catch(showError);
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
  $('m-table').hidden = v !== 'month';
  $('hope-open').hidden = v === 'month';
  if (v === 'month') loadMonthTable();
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
  $('d-title').textContent = (d.getMonth() + 1) + '月' + d.getDate() + '日（' + '日月火水木金土'[d.getDay()] + '）' + (holidayName(date) ? '・' + holidayName(date) : '') + (date === todayText() ? ' 今日' : '');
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
// タイムテーブルの名前の出し方：「名字だけ」にしているときは、スペースの前だけを出す
// （スペースのない名前と、その日に同じ名字の人がいる名前は、フルネームのまま）
const TT_SHORT_KEY = 'kintai-tt-short-names';
let lastDay = null;
function ttNameOf(shifts) {
  if (localStorage.getItem(TT_SHORT_KEY) !== '1') return function (m) { return m; };
  const sur = function (n) { const p = String(n).trim().split(/[\s　]+/); return p.length > 1 ? p[0] : ''; };
  const names = {}, count = {};
  shifts.forEach(function (s) { names[s.member] = 1; });
  Object.keys(names).forEach(function (n) { const k = sur(n) || n; count[k] = (count[k] || 0) + 1; });
  return function (m) { const k = sur(m); return k && count[k] === 1 ? k : m; };
}
function renderDay(r) {
  lastDay = r;
  $('tt-short').checked = localStorage.getItem(TT_SHORT_KEY) === '1';
  const nameOf = ttNameOf(r.shifts);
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
    const groups = (r.groups && r.groups[loc]) || [];
    const rowHtml = function (s) {
      const g = dayRange_(s, r.date);
      const label = (s.date !== r.date ? '前日〜' + s.end.replace(/^0/, '') : shiftTimeText(s)) + (s.task && !groups.length ? ' ' + escapeHtml(s.task) : '') + (s.hope ? ' <span class="tt-hope">希望</span>' : s.status === '未確定' ? ' <span class="tt-hope">未確定</span>' : '');
      return '<div class="tt-row' + (s.mine ? ' mine' : '') + '"><div class="tt-name" title="' + escapeHtml(s.member) + '">' + escapeHtml(nameOf(s.member)) + '<small>' + label + '</small></div>' +
        '<div class="tt-track"><div class="tt-bar' + (s.status === '未確定' ? ' tentative' : '') + '" style="left:' + pct(g[0]) + ';width:calc(' + pct(g[1]) + ' - ' + pct(g[0]) + ')"></div></div></div>';
    };
    let rows = '<div class="tt-empty">この日のシフトはありません</div>';
    if (list.length && !groups.length) rows = list.map(rowHtml).join('');
    else if (list.length) {
      // 区分（朝食・昼食など）ごとに分ける。並び：決めてある区分の順 → 区分にない業務内容 → 区分なし
      const keys = groups.slice(), by = {};
      list.forEach(function (s) {
        const k = String(s.task || '').trim();
        if (k && keys.indexOf(k) < 0) keys.push(k);
        (by[k] = by[k] || []).push(s);
      });
      if (by['']) keys.push('');
      rows = keys.map(function (k) {
        if (!by[k]) return '';
        const i = groups.indexOf(k);
        return '<div class="tt-grp ' + (i >= 0 ? 'g' + (i % 8) : 'gx') + (by[k].some(function (s) { return s.mine; }) ? ' mine' : '') + '"><b>' + escapeHtml(k || '区分なし') + '</b><span>' + by[k].length + '人</span></div>' + by[k].map(rowHtml).join('');
      }).join('');
    }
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
let hopeInfo = null;      // 締め切りの一覧（memberHopeInfo）
let hopeFocus = '';       // 開いたときに見たい日
let hopeList = [];        // 期間の選択肢
let hopeAllDay = false;   // ①で「終日（いつでもOK）」を選んでいるか
let hopeWhereTouched = false;   // 「この拠点だけ／全拠点でOK」を、本人が押しかえたか（押していなければ、前に出した日の出し方は変えない）
let hopeEverywhere = false;   // 「所属の全拠点でOK」で出すか（拠点が2つ以上の人だけ）
const HOPE_ALLDAY = '終日OK';
function tomorrowText() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function addDaysText(date, n) {
  const d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function mdText(d) { return Number(d.slice(5, 7)) + '/' + Number(d.slice(8)); }
function mdwText(d) { return mdText(d) + '(' + '日月火水木金土'[new Date(d + 'T12:00:00Z').getUTCDay()] + ')'; }

// s：カレンダーでタップした自分の希望（その日が入る期間を開く）
function openHope(s) {
  $('h-loc').innerHTML = view.locations.map(function (l) { return '<option>' + escapeHtml(l.name) + '</option>'; }).join('');
  $('h-loc').value = s ? s.location : (selectedLocation || (view.locations[0] || {}).name || '');
  hopeFocus = s ? s.date : (dayValue && dayValue > todayText() ? dayValue : '');
  $('h-period').innerHTML = '<option>読みこみ中…</option>';
  $('h-days').innerHTML = '';
  $('h-deadline').textContent = '';
  $('h-memo').value = '';
  $('h-save').disabled = true;
  setHopeMode(false);
  $('h-where').hidden = view.locations.length < 2;
  setHopeWhere(!!(s && s.anywhere));
  $('hope-overlay').hidden = false;
  call('memberHopeInfo', me.name, me.pin).then(function (info) { hopeInfo = info; fillHopePeriods(); }).catch(showError);
}
// 拠点の、今出せる期間
function hopePeriodsFor(loc) {
  if (hopeInfo.noRule.indexOf(loc) >= 0) {
    const t = tomorrowText();
    const d = new Date(), ny = d.getMonth() === 11 ? d.getFullYear() + 1 : d.getFullYear(), nm = (d.getMonth() + 1) % 12 + 1;
    const first = ny + '-' + String(nm).padStart(2, '0') + '-01';
    const last = addDaysText((nm === 12 ? ny + 1 : ny) + '-' + String(nm % 12 + 1).padStart(2, '0') + '-01', -1);
    return [{ from: t, to: addDaysText(t, 6), label: '明日から1週間' }, { from: t, to: addDaysText(t, 13), label: '明日から2週間' },
      { from: first, to: last, label: nm + '月（1か月）' }];
  }
  return hopeInfo.periods.filter(function (p) { return p.location === loc; }).sort(function (a, b) { return a.from.localeCompare(b.from); });
}
function fillHopePeriods() {
  hopeList = hopePeriodsFor($('h-loc').value);
  if (!hopeList.length) {
    $('h-period').innerHTML = '<option>今は出せる期間がありません</option>';
    $('h-days').innerHTML = '<p class="h-none">締め切り前の期間がありません。管理者に相談してください。</p>';
    $('h-deadline').textContent = '';
    $('h-save').disabled = true;
    return;
  }
  $('h-period').innerHTML = hopeList.map(function (p, i) {
    return '<option value="' + i + '">' + mdwText(p.from) + '〜' + mdwText(p.to) + (p.label ? '（' + p.label + '）' : '') + '</option>';
  }).join('');
  const hit = hopeList.findIndex(function (p) { return hopeFocus && hopeFocus >= p.from && hopeFocus <= p.to; });
  $('h-period').value = String(hit >= 0 ? hit : 0);
  loadHopeDays();
}
function currentHopePeriod() { return hopeList[Number($('h-period').value)]; }
function loadHopeDays() {
  const p = currentHopePeriod();
  if (!p) return;
  $('h-deadline').textContent = p.close ? '締め切り：' + mdwText(p.close) + ' まで' : '前の日まで出せます';
  $('h-days').innerHTML = '<p class="h-none">読みこみ中…</p>';
  $('h-save').disabled = true;
  call('memberHopeDays', me.name, me.pin, { location: $('h-loc').value, from: p.from, to: p.to }).then(renderHopeDays).catch(showError);
}
function renderHopeDays(res) {
  const loc = res.location;
  hopeWhereTouched = false;
  // この期間に「全拠点OK」で出した希望があれば、そちらを選んでおく
  if (res.days.some(function (d) { return d.shift && d.shift.location === loc && d.shift.anywhere && d.shift.status !== '確定'; })) setHopeWhere(true);
  $('h-days').innerHTML = res.days.map(function (d) {
    const dow = new Date(d.date + 'T12:00:00Z').getUTCDay();
    const cls = 'h-day' + (dow === 0 || d.holiday ? ' sun' : dow === 6 ? ' sat' : '');
    const label = '<span class="h-date">' + mdText(d.date) + '<small>(' + '日月火水木金土'[dow] + ')</small>' + (d.holiday ? '<small class="h-hol">' + escapeHtml(d.holiday) + '</small>' : '') + '</span>';
    const s = d.shift;
    let lock = '';
    if (s && s.location !== loc) lock = escapeHtml(s.location) + ' ' + s.start + '〜' + s.end;
    else if (s && (s.status === '確定' || s.source !== '希望')) lock = (s.status === '確定' ? '確定 ' : '決まったシフト ') + s.start + '〜' + s.end;
    else if (d.closed && !s) lock = d.closed;
    else if (!d.open) lock = s ? '締め切り（希望 ' + s.start + '〜' + s.end + '）・入りたいときは管理者に相談' : '締め切り・入りたいときは管理者に相談';
    if (lock) return '<div class="' + cls + ' locked"><span class="h-chk">' + label + '</span><span class="h-lock">' + lock + '</span></div>';
    const all = !!(s && String(s.memo).indexOf(HOPE_ALLDAY) === 0);
    const memo = s ? (all ? String(s.memo).slice(HOPE_ALLDAY.length).replace(/^・/, '') : s.memo) : '';
    return '<div class="' + cls + (s ? ' on' : '') + (all ? ' allday' : '') + '" data-date="' + d.date + '" data-dow="' + dow + '"' + (s ? ' data-had="1" data-memo="' + escapeHtml(memo) + '"' : '') + '>' +
      '<label class="h-chk"><input type="checkbox"' + (s ? ' checked' : '') + '>' + label + '</label>' +
      '<span class="h-tm"><input type="time" step="300" class="h-s" value="' + (s && !all ? s.start : $('h-start').value) + '"><span>〜</span>' +
      '<input type="time" step="300" class="h-e" value="' + (s && !all ? s.end : $('h-end').value) + '"></span>' +
      '<button type="button" class="h-allbtn">終日OK<small>（時間にする）</small></button></div>';
  }).join('') + (res.days.some(function (d) { return !d.open; }) ? '<p class="h-ask">締め切った日にシフトに入りたいときは、管理者に相談してください。</p>' : '');
  Array.prototype.forEach.call($('h-days').querySelectorAll('.h-day[data-date]'), function (row) {
    const box = row.querySelector('input[type=checkbox]');
    box.onchange = function () {
      row.classList.toggle('on', box.checked);
      if (box.checked && !row.dataset.had) row.classList.toggle('allday', hopeAllDay);   // ①の選び方で入れる
    };
    // 終日の日を押したら、時間で出す形にもどす
    row.querySelector('.h-allbtn').onclick = function () { row.classList.remove('allday'); };
    // 時間を触ったら、その日にチェックを入れる
    Array.prototype.forEach.call(row.querySelectorAll('input[type=time]'), function (t) {
      t.onfocus = function () { box.checked = true; row.classList.add('on'); };
    });
  });
  $('h-save').disabled = false;
}
function hopeRows() { return Array.prototype.slice.call($('h-days').querySelectorAll('.h-day[data-date]')); }
// ①：時間を決めて出す / 終日（いつでもOK）
function setHopeMode(all) {
  hopeAllDay = all;
  $('h-mode-time').classList.toggle('on', !all);
  $('h-mode-all').classList.toggle('on', all);
  $('h-times').hidden = all;
  $('h-all-note').hidden = !all;
}
// 出す拠点：この拠点だけ / 所属の全拠点でOK
function setHopeWhere(all) {
  hopeEverywhere = all;
  $('h-where-one').classList.toggle('on', !all);
  $('h-where-all').classList.toggle('on', all);
  $('h-where-note').hidden = !all;
}
// まとめて選ぶ（選んだ日は①の時間にそろえる）
function quickHope(q) {
  hopeRows().forEach(function (row) {
    const dow = Number(row.dataset.dow), we = dow === 0 || dow === 6;
    const on = q === 'all' || (q === 'wd' && !we) || (q === 'we' && we);
    row.querySelector('input[type=checkbox]').checked = on;
    row.classList.toggle('on', on);
    if (on) { row.querySelector('.h-s').value = $('h-start').value; row.querySelector('.h-e').value = $('h-end').value; row.classList.toggle('allday', hopeAllDay); }
  });
}
// ①の時間を変えたら、チェックしていない日の時間もそろえる
function syncHopeTimes() {
  hopeRows().forEach(function (row) {
    if (row.classList.contains('on')) return;
    row.querySelector('.h-s').value = $('h-start').value;
    row.querySelector('.h-e').value = $('h-end').value;
  });
}
function saveHopes() {
  const p = currentHopePeriod();
  if (!p) return;
  const memo = $('h-memo').value.trim();
  const rows = hopeRows();
  const items = rows.filter(function (r) { return r.classList.contains('on'); }).map(function (r) {
    if (r.classList.contains('allday')) return { date: r.dataset.date, allDay: true, memo: memo || r.dataset.memo || '' };
    return { date: r.dataset.date, start: r.querySelector('.h-s').value, end: r.querySelector('.h-e').value, memo: memo || r.dataset.memo || '' };
  });
  const removing = rows.filter(function (r) { return r.dataset.had && !r.classList.contains('on'); }).length;
  if (!items.length && !removing) { toast('希望を出す日にチェックを入れてください'); return; }
  if (removing && !confirm('チェックを外した ' + removing + '日分の希望を取り消します。よろしいですか？')) return;
  call('memberSaveHopes', me.name, me.pin, { location: $('h-loc').value, from: p.from, to: p.to, everywhere: hopeEverywhere && !$('h-where').hidden, keepWhere: !hopeWhereTouched, items: items }).then(function (r) {
    $('hope-overlay').hidden = true;
    const parts = [];
    if (r.added) parts.push('新しく ' + r.added + '日');
    if (r.changed) parts.push('直した ' + r.changed + '日');
    if (r.removed) parts.push('取り消し ' + r.removed + '日');
    toast(parts.length ? '希望を出しました（' + parts.join('・') + (r.everywhere ? '・所属の全拠点' : '') + '）' : '変更はありませんでした');
    reloadShifts(p.from.slice(0, 7));
  }).catch(showError);
}
function reloadShifts(month) {
  loadMonthShifts(month).then(function (r) {
    setShiftView('cal');
    renderShifts(month, r[0], r[1]);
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
// 手渡しの給料：まだ受け取っていない金額（未払い）と、月ごとの受け取りの記録
function renderCash(c) {
  $('cash-box').hidden = !c;
  if (!c) return;
  const ym = function (m) { return Number(m.slice(0, 4)) + '年' + Number(m.slice(5)) + '月分'; };
  const md = function (d) { return Number(d.slice(5, 7)) + '/' + Number(d.slice(8)); };
  $('cash-top').className = 'cash-top ' + (c.rest > 0 ? 'cash-rest' : c.rest < 0 ? 'cash-over' : 'cash-paid')   // 「done」は打刻完了の全画面表示の名前なので使わない;
  $('cash-top').innerHTML = c.rest > 0 ? '<span>未払い（まだ受け取っていない金額）</span><b>' + yen(c.rest) + '</b>'
    : c.rest < 0 ? '<span>多く受け取っている金額（次の給料から引かれます）</span><b>' + yen(-c.rest) + '</b>'
    : '<span>未払い</span><b>0円（✓ 全部受け取り済み）</b>';
  $('cash-months').innerHTML = c.months.length ? c.months.map(function (m) {
    if (!m.published) {   // 明細の公開前：受け取った記録だけ（未払いには数えない）
      return '<li><div class="cm-head"><b>' + ym(m.month) + '</b><span class="cm-wait">明細の公開前</span></div>' +
        '<div class="cm-line">受け取った金額 ' + yen(m.paid) + '（未払いには、明細が公開されてから入ります）</div>' +
        '<div class="cm-pays">' + m.payments.map(function (p) { return '<span>' + md(p.date) + ' ' + yen(p.amount) + '</span>'; }).join('') + '</div></li>';
    }
    return '<li><div class="cm-head"><b>' + ym(m.month) + '</b><span class="' + (m.rest > 0 ? 'cm-rest' : 'cm-done') + '">' +
      (m.rest > 0 ? '残り ' + yen(m.rest) : m.rest < 0 ? '多く受け取り ' + yen(-m.rest) : '✓ 受け取り済み') + '</span></div>' +
      '<div class="cm-line">差引支給額 ' + yen(m.net) + '　受け取った金額 ' + yen(m.paid) + '</div>' +
      (m.payments.length ? '<div class="cm-pays">' + m.payments.map(function (p) { return '<span>' + md(p.date) + ' ' + yen(p.amount) + '</span>'; }).join('') + '</div>' : '') + '</li>';
  }).join('') : '<li class="muted">明細が公開されると、ここに出ます</li>';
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
    loadNames();   // その拠点のスタッフだけの一覧にする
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
    loadNames();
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
  // 使い方ガイド：項目ごとに開いて読む（一度読みこんだら、ログアウトするまで覚えておく）
  $('guide-open').onclick = function () {
    const show = function (g) { window._guide = g; renderGuide($('guide-box'), g); $('guide-screen').hidden = false; };
    if (window._guide) return show(window._guide);
    call('memberGuide', me.name, me.pin).then(show).catch(showError);
  };
  $('guide-close').onclick = function () { $('guide-screen').hidden = true; };
  $('qr-close').onclick = closeQr;
  $('bell').onclick = openNotices;
  $('notice-close').onclick = function () { $('notice-overlay').hidden = true; };
  $('hope-open').onclick = function () { openHope(null); };
  $('h-save').onclick = saveHopes;
  $('h-close').onclick = function () { $('hope-overlay').hidden = true; };
  $('h-loc').onchange = function () { hopeFocus = ''; setHopeWhere(false); fillHopePeriods(); };
  $('h-where-one').onclick = function () { hopeWhereTouched = true; setHopeWhere(false); };
  $('h-where-all').onclick = function () { hopeWhereTouched = true; setHopeWhere(true); };
  $('h-period').onchange = loadHopeDays;
  $('h-mode-time').onclick = function () { setHopeMode(false); };
  $('h-mode-all').onclick = function () { setHopeMode(true); };
  $('h-start').onchange = syncHopeTimes;
  $('h-end').onchange = syncHopeTimes;
  Array.prototype.forEach.call(document.querySelectorAll('.h-quick button'), function (b) { b.onclick = function () { quickHope(b.dataset.q); }; });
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
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(LOGIN_KEY) || 'null'); } catch (e) { localStorage.removeItem(LOGIN_KEY); }
  if (saved && !isShared()) {
    // 前に開いたときの画面をすぐ出して、うしろで最新に入れかえる
    let cached = null;
    try {
      cached = JSON.parse(localStorage.getItem(VIEW_KEY) || 'null');
      if (cached && cached.name === saved.name) {
        cached.v.stale = true;
        enter(saved.name, saved.pin, true, cached.v);
      }
    } catch (e) {
      // とっておいた画面が古い形などで出せなかった：捨てて、サーバーから取り直す（画面が止まったままにならないように）
      cached = null; me = null; view = null;
      localStorage.removeItem(VIEW_KEY);
      showScreen('names-screen');
    }
    call('memberLogin', saved.name, saved.pin, deviceId()).then(function (v) {
      if (cached && cached.name === saved.name && me && me.name === saved.name) showHome(v);
      else enter(saved.name, saved.pin, true, v);
    }).catch(function (e) {
      if (e && e.network) return;   // 電波が悪いだけのときは、ログインしたままにする（前の画面のまま）
      localStorage.removeItem(LOGIN_KEY); localStorage.removeItem(VIEW_KEY); if (me && view && view.stale) logout();
    });
  }

  // アプリとして動かすための準備（電波が弱いときも画面だけはすぐ出る）
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
}

start();

$('tt-short').onchange = function () {
  localStorage.setItem(TT_SHORT_KEY, $('tt-short').checked ? '1' : '0');
  if (lastDay) renderDay(lastDay);
};

// ---------- 月の表（左に名前、上に日にち。名前の右のカッコは、その月のシフトの回数） ----------
function loadMonthTable() {
  const month = shiftMonthValue;
  if (!month || !me) return;
  $('m-table').innerHTML = '<div class="tt tt-empty">読みこみ中…</div>';
  call('memberMonthTable', me.name, me.pin, month).then(function (r) {
    if (r.month === shiftMonthValue && shiftView === 'month') renderMonthTable(r);
  }).catch(showError);
}
let lastMonthTable = null;
function renderMonthTable(r) {
  lastMonthTable = r;
  const short = localStorage.getItem(TT_SHORT_KEY) === '1';
  const month = r.month, y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7));
  const last = new Date(y, m, 0).getDate(), days = [];
  for (let d = 1; d <= last; d++) days.push(month + '-' + String(d).padStart(2, '0'));
  const t = function (v) { return v.replace(/^0/, '').replace(/:00$/, ''); };
  const dayClass = function (date) {
    const wd = new Date(date + 'T00:00:00').getDay();
    return (wd === 0 || holidayName(date) ? ' sun' : wd === 6 ? ' sat' : '') + (date === todayText() ? ' today' : '');
  };
  $('m-table').innerHTML = '<label class="tt-short"><input type="checkbox" id="mt-short"' + (short ? ' checked' : '') + '> 名前を、名字だけで出す</label>' + r.locations.map(function (loc) {
    const shifts = r.shifts.filter(function (s) { return s.location === loc; });
    // 名字だけ：この表に同じ名字の人がいるとき・スペースのない名前は、フルネームのまま
    const nameOf = ttNameOf((r.members[loc] || []).map(function (n) { return { member: n }; }));
    const groups = r.groups[loc] || [];
    const head = '<tr><th class="mt-name">名前（回数）</th>' + days.map(function (date) {
      const d = new Date(date + 'T00:00:00');
      return '<th class="mt-day' + dayClass(date) + '" data-date="' + date + '">' + d.getDate() + '<small>' + '日月火水木金土'[d.getDay()] + '</small></th>';
    }).join('') + '</tr>';
    const body = (r.members[loc] || []).map(function (name) {
      const mine = shifts.filter(function (s) { return s.member === name; });
      const tent = mine.filter(function (s) { return s.status !== '確定'; }).length;
      return '<tr' + (name === me.name ? ' class="me"' : '') + '><th class="mt-name" title="' + escapeHtml(name) + '">' + escapeHtml(nameOf(name)) + '<span class="mt-count">（' + mine.length + (tent ? '<small>・未' + tent + '</small>' : '') + '）</span></th>' +
        days.map(function (date) {
          return '<td class="' + dayClass(date).trim() + '" data-date="' + date + '">' + mine.filter(function (s) { return s.date === date; }).sort(function (a, b) { return a.start < b.start ? -1 : 1; }).map(function (s) {
            const g = groups.length ? groups.indexOf(s.task) : -2;
            return '<span class="mt-chip' + (s.status !== '確定' ? ' tentative' : '') + (g >= 0 ? ' g' + (g % 8) : g === -1 ? ' gx' : '') + '">' + t(s.start) + '<br>' + (s.end <= s.start ? '翌' : '') + t(s.end) + (s.task ? '<small class="mt-task">' + escapeHtml(s.task) + '</small>' : '') + '</span>';
          }).join('') + '</td>';
        }).join('') + '</tr>';
    }).join('');
    const foot = '<tr class="mt-total"><th class="mt-name">人数</th>' + days.map(function (date) {
      const n = {};
      shifts.forEach(function (s) { if (s.date === date) n[s.member] = 1; });
      return '<td class="' + dayClass(date).trim() + '" data-date="' + date + '">' + (Object.keys(n).length || '') + '</td>';
    }).join('') + '</tr>';
    // 区分の色の見方（区分を決めている拠点だけ）
    const legend = groups.length ? '<p class="mt-legend">区分：' + groups.map(function (g, i) { return '<span class="task-chip" style="background:' + GROUP_COLORS[i % GROUP_COLORS.length] + '">' + escapeHtml(g) + '</span>'; }).join('') +
      (shifts.some(function (s) { return groups.indexOf(s.task) < 0; }) ? '<span class="task-chip" style="background:#90a4ae">区分なし</span>' : '') + '</p>' : '';
    return '<div class="panel mt-panel"><h3>' + escapeHtml(loc) + '</h3>' + legend + '<div class="mt-scroll"><table class="mt">' + head + body + foot + '</table></div></div>';
  }).join('') + '<p class="hint">横にスクロールできます。名前の右のカッコは、この月のシフトの回数です（「未2」は、そのうち未確定が2回）。<span class="tent-legend">しま模様＝未確定</span>。日にちをタップすると、その日のタイムテーブルが見られます。</p>';
  Array.prototype.forEach.call($('m-table').querySelectorAll('[data-date]'), function (el) {
    el.onclick = function () { openDay(el.dataset.date); };
  });
  // タイムテーブルの「名字だけ」と同じ設定（このスマホに覚える）
  $('mt-short').onchange = function () {
    localStorage.setItem(TT_SHORT_KEY, $('mt-short').checked ? '1' : '0');
    renderMonthTable(lastMonthTable);
  };
  // 今月なら、今日のあたりまで横に送っておく
  Array.prototype.forEach.call($('m-table').querySelectorAll('.mt-scroll'), function (box) {
    const th = box.querySelector('th.today');
    if (th) box.scrollLeft = Math.max(0, th.offsetLeft - box.querySelector('.mt-name').offsetWidth - 8);
  });
}
