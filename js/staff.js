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
function enter(name, pin, remember, v) {
  me = { name: name, pin: pin, remember: remember };
  if (remember) localStorage.setItem(LOGIN_KEY, JSON.stringify({ name: name, pin: pin }));
  selectedLocation = null;
  showHome(v);
  switchTab('punch');
  showScreen('home-screen');
  resetIdle();
}

function logout() {
  clearTimeout(idleTimer);
  me = null;
  view = null;
  localStorage.removeItem(LOGIN_KEY);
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
  $('me-name').textContent = v.name;
  pickLocation();
  renderSeg();
  renderActions();
  renderToday(v.today);
  renderMonth(v.month);
  renderShifts(v.shiftMonth, v.shifts);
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
    return '<button class="act act-' + a + '" data-type="' + a + '">' + a + '</button>';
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
    onShift: function (s) { toast(s.date + ' ' + s.location + ' ' + shiftTimeText(s) + (s.memo ? '（' + s.memo + '）' : '')); },
  });
  $('m-shift-list').innerHTML = shifts.length ? shifts.map(function (s) {
    const d = new Date(s.date + 'T00:00:00');
    const past = s.date < todayText() ? ' class="past"' : '';
    return '<li' + past + '><b>' + (d.getMonth() + 1) + '/' + d.getDate() + '(' + '日月火水木金土'[d.getDay()] + ')</b>' +
      shiftTimeText(s) + '<span class="muted">' + escapeHtml(s.location) + (s.memo ? '・' + escapeHtml(s.memo) : '') + '</span></li>';
  }).join('') : '<li class="muted">この月のシフトはまだありません</li>';
}

function moveShiftMonth(diff) {
  const month = shiftMonth(shiftMonthValue, diff);
  call('memberShifts', me.name, me.pin, month).then(function (shifts) { renderShifts(month, shifts); }).catch(showError);
}

function switchTab(tab) {
  ['punch', 'shift', 'work'].forEach(function (t) { $('tab-' + t).hidden = t !== tab; });
  Array.prototype.forEach.call(document.querySelectorAll('.tabbar button'), function (b) { b.classList.toggle('on', b.dataset.tab === tab); });
  resetIdle();
}

// ---------- ④ 端末の設定 ----------

let setupAdmin = null;

function openSetup() {
  setupAdmin = null;
  const d = thisDevice();
  $('setup-status').textContent = d ? '✅ この端末は「' + d.location + '」の打刻用です（' + d.name + '）' : 'この端末は、打刻用には登録されていません';
  $('setup-login').hidden = false;
  $('setup-form').hidden = true;
  $('su-pin').value = '';
  $('su-admin').innerHTML = '<option value="">読みこみ中…</option>';
  showScreen('setup-screen');
  call('getAdminNames').then(function (list) {
    $('su-admin').innerHTML = '<option value="">選んでください</option>' + list.filter(function (a) { return !a.needsPin; }).map(function (a) {
      return '<option>' + escapeHtml(a.name) + '</option>';
    }).join('');
  }).catch(showError);
}

$('su-login').onclick = function () {
  const name = $('su-admin').value, pin = $('su-pin').value;
  if (!name || pin.length !== 4) return toast('管理者名と4桁の暗証番号を入れてください', true);
  call('adminLogin', name, pin).then(function (info) {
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
  Array.prototype.forEach.call(document.querySelectorAll('.tabbar button'), function (b) {
    b.onclick = function () { switchTab(b.dataset.tab); };
  });
  document.addEventListener('pointerdown', resetIdle);
  renderDeviceBadge();
  checkDevice();
  loadNames();

  // ログインしたままの人は、そのまま打刻の画面へ
  const saved = JSON.parse(localStorage.getItem(LOGIN_KEY) || 'null');
  if (saved && !isShared()) {
    call('memberLogin', saved.name, saved.pin, deviceId()).then(function (v) {
      enter(saved.name, saved.pin, true, v);
    }).catch(function () { localStorage.removeItem(LOGIN_KEY); });
  }

  // アプリとして動かすための準備（電波が弱いときも画面だけはすぐ出る）
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
}

start();
