// ログイン中の管理者と、担当拠点・メンバーの情報
let admin = null;
let adminInfo = null;
let editingId = null;

// ログイン中の管理者が、それをできるか（rec_view / shift_edit / pay_view / staff など。業務委託の人だけ、しぼられる）
function can(perm) {
  return !adminInfo || !adminInfo.perms || adminInfo.perms[perm] !== false;
}
// マスタ管理の中の、どれかができるか
function canMaster() {
  return can('staff') || can('loc') || can('items');
}
// 左のメニューと、マスタ管理の項目を出すのに要る「できること」
const NAV_PERM = { records: 'rec_view', shifts: 'shift_view', payroll: 'pay_view' };
const MTAB_PERM = { loc: 'loc', staff: 'staff', device: 'loc', need: 'loc', hope: 'loc', tpl: 'shift_edit', ded: 'items', labor: 'items' };
function canMtab(key) {
  if (key === 'pin' || key === 'manual') return true;
  if (!canMaster()) return false;
  if (key === 'company') return adminInfo.kind !== 'contract';   // 会社の情報は、業務委託の人には変えられない
  return !MTAB_PERM[key] || can(MTAB_PERM[key]);
}

// できることに合わせて、左のメニューとマスタ管理の項目を出し分ける。出せる最初の画面の名前を返す
function applyPerms() {
  let first = '';
  Array.prototype.forEach.call(document.querySelectorAll('#admin-nav button'), function (b) {
    const ok = b.dataset.sec === 'manage' || can(NAV_PERM[b.dataset.sec]);   // マスタ管理は、自分の暗証番号と取扱説明があるので、いつも出す
    b.hidden = !ok;
    if (ok && !first) first = b.dataset.sec;
  });
  const master = canMaster();
  Array.prototype.forEach.call(document.querySelectorAll('#mtabs button'), function (b) {
    if (b.dataset.mtab === 'admins') { if (!master) b.hidden = true; return; }   // 管理者の項目は、登録データを読んでから出し分ける
    b.hidden = !canMtab(b.dataset.mtab);
  });
  const nav = document.querySelector('#admin-nav [data-sec=manage]');
  nav.childNodes[1].nodeValue = master ? 'マスタ管理' : '設定・説明';
  if (!can('staff')) $('nav-manage-alert').hidden = true;
  if (!canMtab(currentMtab)) currentMtab = firstMtab();
  // できないことのボタンは、CSS でかくす（body に no-〇〇 を付ける）
  Object.keys(adminInfo.perms || {}).forEach(function (k) { document.body.classList.toggle('no-' + k, !can(k)); });
  document.body.classList.toggle('is-contract', adminInfo.kind === 'contract');
  return first;
}
// 出せる最初の項目（なければ取扱説明）
function firstMtab() {
  const b = Array.prototype.filter.call(document.querySelectorAll('#mtabs button'), function (x) { return x.dataset.mtab !== 'admins' && canMtab(x.dataset.mtab); })[0];
  return b ? b.dataset.mtab : 'manual';
}

// 画面を切りかえる（指定した画面だけ表示）
function showScreen(id) {
  ['admin-login-screen', 'admin-screen'].forEach(function (s) {
    $(s).hidden = s !== id;
  });
}

// 選択肢（option）の HTML を作る
function options(list, firstLabel) {
  return (firstLabel ? '<option value="">' + firstLabel + '</option>' : '') +
    list.map(function (v) { return '<option>' + escapeHtml(v) + '</option>'; }).join('');
}

// ---------- ログインの保持（このパソコンで24時間） ----------
const ADMIN_KEEP_KEY = 'kintai-admin-login';
const ADMIN_KEEP_MS = 24 * 60 * 60 * 1000;

// 保存してあるログイン（期限切れなら消して null）
function savedAdminLogin() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(ADMIN_KEEP_KEY) || 'null'); } catch (e) { saved = null; }
  if (saved && saved.until > Date.now() && saved.name && saved.pin) return saved;
  localStorage.removeItem(ADMIN_KEEP_KEY);
  return null;
}
function saveAdminLogin(name, pin, until) {
  localStorage.setItem(ADMIN_KEEP_KEY, JSON.stringify({ name: name, pin: pin, until: until || Date.now() + ADMIN_KEEP_MS }));
}

// 管理者ログイン画面を出す
// 暗証番号がまだ決まっていない管理者の名前
let adminNeedsPin = [];

function openAdminLogin() {
  showScreen('admin-login-screen');
  call('getAdminNames').then(function (list) {
    adminNeedsPin = list.filter(function (a) { return a.needsPin; }).map(function (a) { return a.name; });
    $('admin-name').innerHTML = '<option value="">管理者名を選んでください</option>' + list.map(function (a) {
      return '<option value="' + escapeHtml(a.name) + '">' + escapeHtml(a.name) + (a.needsPin ? '（はじめて）' : '') + '</option>';
    }).join('');
    updateAdminLoginMode();
  }).catch(showError);
}

// 選んだ管理者が「はじめて」なら、暗証番号を決める表示にする
function updateAdminLoginMode() {
  const first = adminNeedsPin.indexOf($('admin-name').value) >= 0;
  $('admin-first-note').hidden = !first;
  $('admin-pin2-wrap').hidden = !first;
  $('admin-pin-label').textContent = first ? '新しい暗証番号（4桁の数字）' : '管理者の暗証番号（4桁）';
  $('admin-login-btn').textContent = first ? '暗証番号を決めてログイン' : 'ログイン';
}

// 管理者ログインボタンを押したとき
function onAdminLogin() {
  const name = $('admin-name').value;
  const pin = $('admin-pin').value;
  const first = adminNeedsPin.indexOf(name) >= 0;
  if (first) {
    if (!/^\d{4}$/.test(pin)) return toast('暗証番号は4桁の数字にしてください', true);
    if (pin !== $('admin-pin2').value) return toast('2回入れた番号がちがいます。もう一度入れてください', true);
  } else if (!name || pin.length !== 4) {
    return toast('管理者名と4桁の暗証番号を入れてください', true);
  }
  call(first ? 'adminSetFirstPin' : 'adminLogin', name, pin).then(function (info) {
    admin = { name: name, pin: pin };
    adminInfo = applyLocOrder(info);
    if ($('admin-keep').checked) saveAdminLogin(name, pin);
    else localStorage.removeItem(ADMIN_KEEP_KEY);
    $('admin-pin').value = '';
    $('admin-pin2').value = '';
    if (first) toast('暗証番号を決めました。次からはこの番号でログインしてください');
    showAdmin();
  }).catch(showError);
}

// 右上に出す「名前（担当）」
function adminLabelText() {
  return adminInfo.name + '（' + (adminInfo.kind === 'owner' ? '全拠点' : (adminInfo.kind === 'contract' ? '業務委託・' : '') + adminInfo.locations.join('・')) + '）';
}

// 管理者画面を表示する
function showAdmin() {
  showScreen('admin-screen');
  updateNavAlert(adminInfo.missingContact);
  navAlert.reports = adminInfo.openReports || 0; navAlert.autoOuts = adminInfo.autoOuts || 0;
  showNavAlert();
  $('admin-label').textContent = adminLabelText();
  $('f-month').value = adminInfo.month;
  syncMonthPick();
  $('f-location').innerHTML = options(adminInfo.locations, 'すべての担当拠点');
  fillMemberFilter();
  showSection(applyPerms());
  loadRecords();
}

// 拠点に合わせて、メンバーの選択肢を作る
function fillMemberFilter() {
  $('f-member').innerHTML = options(membersOf($('f-location').value), 'すべてのメンバー');
}

// 入力画面の「メンバー」を、その拠点で働く人だけにする（keep：いま入っている人は、所属が外れていても残す）
function fillMemberSelect(id, location, keep) {
  const names = membersOf(location);
  const want = keep || $(id).value;
  if (keep && names.indexOf(keep) < 0) names.unshift(keep);
  $(id).innerHTML = options(names);
  if (want && names.indexOf(want) >= 0) $(id).value = want;
}

// 拠点（空なら全担当拠点）で働くメンバーの名前一覧
function membersOf(location) {
  const locs = location ? [location] : adminInfo.locations;
  const names = [];
  locs.forEach(function (l) {
    (adminInfo.members[l] || []).forEach(function (n) { if (names.indexOf(n) < 0) names.push(n); });
  });
  return names;
}

// 打刻の一覧を読みこむ
function loadRecords() {
  if (!can('rec_view')) return;
  const filter = { month: $('f-month').value, location: $('f-location').value, member: $('f-member').value };
  call('adminRecords', admin.name, admin.pin, filter).then(function (res) {
    renderRecords(res.records);
    renderForgotten(res.forgotten);
    renderReports(res.reports || []);
    renderAutoOuts(res.autoOuts || []);
  }).catch(showError);
}

// 上の絞りこみを変えたとき：打刻の一覧と、今開いている画面の分を同時に読み直す
// （給料・シフトは、そのタブを開いたときに読みこむので、ここで全部は読まない）
function reloadForFilter() {
  loadRecords();
  const sec = (document.querySelector('#admin-nav button.on') || {}).dataset;
  if (sec && sec.sec === 'payroll') loadPayroll();
  if (sec && sec.sec === 'shifts') loadShifts();
}

// シフト欄で選んでいる拠点・シフト一覧・日付
let shiftLocation = null;
let adminShiftList = [];
let adminLeaveList = [];   // その月の休暇（人数には数えない）
let selectedDay = null;
let shiftRule = null;      // 今の拠点のルール（定休日など）
let hopeLogList = [];      // 出された希望の控え

// 出された希望の控えを読んで、シフト数の一覧といっしょに出す
function loadHopeLog() {
  const month = $('f-month').value, loc = shiftLocation;
  call('adminHopeLog', admin.name, admin.pin, { month: month, location: loc }).then(function (list) {
    if (month !== $('f-month').value || loc !== shiftLocation) return;
    hopeLogList = list;
    renderHopeLog();
    renderShiftCounts();
  }).catch(showError);
}
function mdwOf(date) {
  const d = new Date(date + 'T00:00:00');
  return (d.getMonth() + 1) + '/' + d.getDate() + '(' + '日月火水木金土'[d.getDay()] + ')' + (holidayName(date) ? '祝' : '');
}
function renderHopeLog() {
  const who = $('f-member').value;
  const list = hopeLogList.filter(function (h) { return !who || h.member === who; });
  $('hopelog-body').innerHTML = list.map(function (h) {
    return '<tr><td>' + mdwOf(h.date) + '</td><td>' + escapeHtml(h.member) + '</td><td>' + shiftTimeText(h) + (h.anywhere ? ' <small>全拠点OK</small>' : '') + '</td><td>' + escapeHtml(h.memo) +
      '</td><td class="hl-' + h.now + '">' + escapeHtml(h.nowText) + '</td></tr>';
  }).join('') || '<tr><td colspan="5">この月に出された希望はありません</td></tr>';
}
// スタッフごとの、この月のシフト数（この拠点）
function renderShiftCounts() {
  const month = $('f-month').value, who = $('f-member').value;
  const rows = {};
  const row = function (m) { return rows[m] = rows[m] || { hope: 0, fixed: 0, tent: 0, min: 0, leave: 0 }; };
  membersOf(shiftLocation).forEach(function (m) { if (!who || m === who) row(m); });
  adminShiftList.forEach(function (s) {
    if (s.date.slice(0, 7) !== month) return;
    const r = row(s.member), sp = shiftSpan(s);
    if (s.status === '確定') r.fixed++; else r.tent++;
    r.min += sp[1] - sp[0];
  });
  hopeLogList.forEach(function (h) { if (!who || h.member === who) row(h.member).hope++; });
  adminLeaveList.forEach(function (l) { if (l.date.slice(0, 7) === month && rows[l.member]) rows[l.member].leave++; });
  const names = Object.keys(rows).sort(function (a, b) { return (rows[b].fixed + rows[b].tent) - (rows[a].fixed + rows[a].tent) || a.localeCompare(b, 'ja'); });
  const hm = function (min) { return Math.floor(min / 60) + '時間' + (min % 60 ? (min % 60) + '分' : ''); };
  $('count-body').innerHTML = names.map(function (m) {
    const r = rows[m];
    return '<tr><td>' + escapeHtml(m) + '</td><td>' + r.hope + '</td><td>' + r.fixed + '</td><td>' + r.tent + '</td><td><b>' + (r.fixed + r.tent) + '</b></td><td>' + hm(r.min) + '</td><td>' + (r.leave || '') + '</td></tr>';
  }).join('') || '<tr><td colspan="7">この拠点のスタッフがいません</td></tr>';
}

// シフトを読みこむ（月は上の絞りこみ、拠点はシフト欄のタブ）
function loadShifts() {
  if (!can('shift_view')) return;
  if (adminInfo.locations.indexOf(shiftLocation) < 0) shiftLocation = adminInfo.locations[0];
  renderShiftTabs();
  const filter = { month: $('f-month').value, location: shiftLocation, member: $('f-member').value, edges: true, withNeeds: true };
  call('adminShifts', admin.name, admin.pin, filter).then(function (res) {
    shiftNeeds = res.needs || [];
    shiftOverrides = res.overrides || {};
    adminLeaveList = res.leaves || [];
    shiftRule = res.rule || null;
    renderAdminShifts(res.shifts);
    loadHopeLog();
  }).catch(showError);
}

// 拠点の並びを、この管理者が決めた順にする（色は並べ替えても変わらないよう、もとの順で決める）
function applyLocOrder(info) {
  info.baseLocations = info.locations.slice();
  const order = info.locationOrder || [];
  const pos = function (l) { const i = order.indexOf(l); return i < 0 ? order.length + info.baseLocations.indexOf(l) : i; };
  info.locations = info.locations.slice().sort(function (a, b) { return pos(a) - pos(b); });
  return info;
}

// 拠点のタブを並べる（押すと切りかえ、横に引っぱると並べ替え）
function renderShiftTabs() {
  const box = $('a-shift-tabs');
  box.innerHTML = adminInfo.locations.map(function (l) {
    const on = l === shiftLocation;
    const color = colorOf(l, adminInfo.baseLocations);
    return '<button class="tab' + (on ? ' active' : '') + '" data-loc="' + escapeHtml(l) + '" title="横に引っぱると並べ替えられます" style="' +
      (on ? 'background:' + color + ';' : 'border-bottom-color:' + color + ';') + '">' + escapeHtml(l) + '</button>';
  }).join('');
  Array.prototype.forEach.call(box.querySelectorAll('.tab'), function (b) {
    b.onclick = function () { if (b._dragged) { b._dragged = false; return; } shiftLocation = b.dataset.loc; loadShifts(); };
    if (adminInfo.locations.length > 1) enableTabDrag(box, b);
  });
}

// タブを横に引っぱって並べ替える（マウス・ペン・指。離したときに保存）
// 指のときは、CSS の touch-action: pan-y で「横に動かす＝並べ替え、たてに動かす＝画面を動かす」にしている
function enableTabDrag(box, tab) {
  tab.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const startX = e.clientX;
    let moving = false;
    const move = function (ev) {
      if (!moving && Math.abs(ev.clientX - startX) < 8) return;
      if (!moving) { moving = true; tab.classList.add('dragging'); }
      if (ev.cancelable) ev.preventDefault();
      // ほかのタブのまん中より左なら、その前に入れる
      const others = Array.prototype.filter.call(box.querySelectorAll('.tab'), function (t) { return t !== tab; });
      // （画面がせまくてタブが2段になっているときは、段も見る）
      const before = others.find(function (t) { const r = t.getBoundingClientRect(); return ev.clientY < r.top || (ev.clientY <= r.bottom && ev.clientX < r.left + r.width / 2); });
      if (before) { if (tab.nextElementSibling !== before) box.insertBefore(tab, before); }
      else if (box.lastElementChild !== tab) box.appendChild(tab);
    };
    const up = function () {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', up);
      if (!moving) return;
      tab.classList.remove('dragging');
      tab._dragged = true;   // このあとに来る「押した」は、切りかえにしない
      setTimeout(function () { tab._dragged = false; }, 0);
      const order = Array.prototype.map.call(box.querySelectorAll('.tab'), function (t) { return t.dataset.loc; });
      if (order.join('\n') === adminInfo.locations.join('\n')) return;
      saveLocOrder(order);
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
  });
}

// 並びを保存して、拠点を選ぶ欄もその順にそろえる
function saveLocOrder(order) {
  const old = adminInfo.locations;
  adminInfo.locations = order;
  adminInfo.locationOrder = order;
  call('adminSaveLocationOrder', admin.name, admin.pin, order).then(function () {
    toast('拠点の並びを保存しました');
    refreshLocSelects();
  }).catch(function (e) { adminInfo.locations = old; renderShiftTabs(); showError(e); });
}

// 拠点を選ぶ欄を、今の並びで作り直す（選んでいたものはそのまま）
function refreshLocSelects() {
  ['f-location', 's-location', 'd-location'].forEach(function (id) {
    const el = $(id), keep = el.value;
    el.innerHTML = id === 'f-location' ? options(adminInfo.locations, 'すべての担当拠点') : options(adminInfo.locations);
    el.value = keep;
  });
}

// カレンダーの名前の出し方：「名字だけ」にしているときは、スペースの前だけを出す
// （スペースのない名前と、同じ名字の人がいる名前は、区別できないのでフルネームのまま）
const SHORT_NAME_KEY = 'kintai-cal-short-names';
function surnameOf(name) { const p = String(name).trim().split(/[\s　]+/); return p.length > 1 ? p[0] : ''; }
function cellNameOf(shifts) {
  if (localStorage.getItem(SHORT_NAME_KEY) !== '1') return null;
  const names = {}, count = {};
  shifts.forEach(function (s) { names[s.member] = 1; });
  adminLeaveList.forEach(function (l) { names[l.member] = 1; });
  try { membersOf(shiftLocation).forEach(function (m) { names[m] = 1; }); } catch (e) {}
  Object.keys(names).forEach(function (n) { const k = surnameOf(n) || n; count[k] = (count[k] || 0) + 1; });
  return function (member) { const k = surnameOf(member); return k && count[k] === 1 ? k : member; };
}

// 月のカレンダーに、その日に入っている人の名前を出す
function renderAdminShifts(shifts) {
  adminShiftList = shifts;
  if (!selectedDay || selectedDay.slice(0, 7) !== $('f-month').value) selectedDay = defaultShiftDay($('f-month').value);
  const groups = (shiftRule && shiftRule.groups) || [];
  $('a-calendar').classList.toggle('grouped', groups.length > 0);
  $('group-set-btn').hidden = !can('loc');
  $('cal-short').checked = localStorage.getItem(SHORT_NAME_KEY) === '1';
  $('group-bulk-btn').hidden = !groups.length || !(can('shift_edit') || can('shift_confirm'));
  renderCalendar($('a-calendar'), $('f-month').value, shifts, {
    namesOnly: true,
    groups: groups,   // 区分（朝食・昼食など）があれば、区分ごとに分けて出す
    nameOf: cellNameOf(shifts),
    leaves: adminLeaveList,
    selected: selectedDay,
    dayExtra: needBadge,
    closed: function (date) { return isClosedDay(shiftRule, date); },
    color: function () { return colorOf(shiftLocation, adminInfo.baseLocations); },
    onDay: function (date) { selectedDay = date; renderAdminShifts(adminShiftList); },
  });
  bindCalendarMenu();
  renderDayTimeline();
  renderMonthTable();
  renderShiftCounts();
}

// ---------- 必要人数（曜日ごと＋日ごとの手直し）と、いる人数の比較 ----------

let shiftNeeds = [];       // 今の拠点の必要人数 [{ start, end, counts: [日,月,…,土] }]
let shiftOverrides = {};   // 日ごとに直した必要人数 { "2026-12-18|10": 3 }

// 日付と「その日の0時からの分」（24時を超えても、マイナスでもよい）を、本当の日付と0〜1439分にそろえる
function normalizeMinute(date, minute) {
  let d = date, m = minute;
  while (m >= 1440) { d = addDays(d, 1); m -= 1440; }
  while (m < 0) { d = addDays(d, -1); m += 1440; }
  return [d, m];
}

// 曜日ごとの必要人数（直していない時）。決まっていなければ null
function weekdayNeedAt(d, m) {
  let need = null;
  const wd = new Date(d + 'T00:00:00').getDay(), wdPrev = (wd + 6) % 7;
  shiftNeeds.forEach(function (n) {
    const a = toMinutes(n.start);
    let b = toMinutes(n.end);
    if (b <= a) b += 1440;
    if (m >= a && m < b) need = Math.max(need === null ? 0 : need, n.counts[wd]);
    if (b > 1440 && m + 1440 >= a && m + 1440 < b) need = Math.max(need === null ? 0 : need, n.counts[wdPrev]);   // 前の日から続く時間帯
  });
  return need;
}

// その時刻の必要人数（日ごとに直していれば、その数）
function needAt(date, minute) {
  const nm = normalizeMinute(date, minute);
  const key = nm[0] + '|' + Math.floor(nm[1] / 60);
  if (shiftOverrides[key] !== undefined) return shiftOverrides[key];
  return weekdayNeedAt(nm[0], nm[1]);
}

// その日の min 分にいる人の数（前の日・次の日のシフトもふくむ）
function headcountAt(date, minute) {
  const prev = addDays(date, -1), next = addDays(date, 1);
  return adminShiftList.filter(function (s) {
    const off = s.date === date ? 0 : s.date === prev ? -1440 : s.date === next ? 1440 : null;
    if (off === null) return false;
    const sp = shiftSpan(s);
    return sp[0] + off <= minute && minute < sp[1] + off;
  }).length;
}

// その日の結果：short（足りない）/ ok（ちょうど）/ over（多い）。必要人数がなければ null
// その日の0時〜24時を30分ごとに（真ん中の時刻で）数えて比べる
function dayNeedStatus(date) {
  let any = false, short = false, over = false;
  for (let m = 0; m < 1440; m += 30) {
    const need = needAt(date, m + 15);
    if (need === null) continue;
    any = true;
    const have = headcountAt(date, m + 15);
    if (have < need) short = true;
    if (have > need) over = true;
  }
  if (!any) return null;
  return short ? 'short' : over ? 'over' : 'ok';
}

// カレンダーのマスに付ける色と印
function needBadge(date) {
  const st = dayNeedStatus(date);
  if (!st) return null;
  const label = { short: '不足', ok: 'OK', over: '多い' }[st];
  return { cls: 'ns-' + st, html: '<b class="need need-' + st + '">' + label + '</b>' };
}

// カレンダーで最初に選んでおく日（今月なら今日、ほかの月は1日）
function defaultShiftDay(month) {
  const t = new Date();
  const today = t.getFullYear() + '-' + ('0' + (t.getMonth() + 1)).slice(-2) + '-' + ('0' + t.getDate()).slice(-2);
  return today.slice(0, 7) === month ? today : month + '-01';
}

// 時刻 "09:30" を分にする
function toMinutes(t) { return Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)); }

// シフトの開始・終了（分）。終了が開始より前なら翌日まで
function shiftSpan(s) {
  const a = toMinutes(s.start);
  let b = toMinutes(s.end);
  if (b <= a) b += 1440;
  return [a, b];
}

// 表の時間の範囲（その日のシフトがすべて入るように、前後を1時間単位でそろえる）
function timelineRange(items) {
  let from = 9 * 60, to = 18 * 60;
  // 前の日から続く夜勤は、その日の0時からの分だけを見る
  items.forEach(function (v) { const sp = shiftSpan(v.s); from = Math.min(from, Math.max(0, sp[0] + v.off)); to = Math.max(to, sp[1] + v.off); });
  // 本人のもとの希望（確定のうしろに薄く出す分）も、表に入るように広げる
  items.forEach(function (v) {
    if (!v.s.wish || v.off) return;
    const a = toMinutes(v.s.wish.start);
    let b = toMinutes(v.s.wish.end);
    if (b <= a) b += 1440;
    from = Math.min(from, a); to = Math.max(to, b);
  });
  return [Math.floor(from / 60) * 60, Math.ceil(to / 60) * 60];
}

// 日付を n 日ずらす（yyyy-MM-dd）
function addDays(day, n) {
  const d = new Date(day + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}

// 選んだ日の時間帯の表（横が時刻、1行が1人）
// 拠点に「シフト表の時間」（例：10:00〜06:00）があれば、その時間で表示し、前の日の夜勤や次の日の朝のシフトも入れる
function renderDayTimeline() {
  $('a-day').hidden = !selectedDay;
  if (!selectedDay) return;
  const d = new Date(selectedDay + 'T00:00:00');
  const view = (adminInfo.locationViews || {})[shiftLocation] || {};
  const prev = addDays(selectedDay, -1), next = addDays(selectedDay, 1);
  let range, items;
  if (view.start && view.end) {
    const a = toMinutes(view.start);
    let b = toMinutes(view.end);
    if (b <= a) b += 1440;
    range = [a, b];
    items = adminShiftList.map(function (s) {
      return { s: s, off: s.date === selectedDay ? 0 : s.date === prev ? -1440 : s.date === next ? 1440 : null };
    }).filter(function (v) {
      if (v.off === null) return false;
      const sp = shiftSpan(v.s);
      return sp[1] + v.off > range[0] && sp[0] + v.off < range[1];
    });
  } else {
    // その日のシフトと、前の日から続いている夜勤（0時をこえて働く分。「前日から」と出す）
    items = adminShiftList.filter(function (s) { return s.date === selectedDay || (s.date === prev && shiftSpan(s)[1] > 1440); })
      .map(function (s) { return { s: s, off: s.date === selectedDay ? 0 : -1440 }; });
    range = timelineRange(items);
  }
  // 行の順：その拠点のスタッフの並び順（名前を上下にドラッグして変えられる）。同じ人のシフトは時間の順
  const staffOrder = $('f-member').value ? [] : ((adminInfo.members || {})[shiftLocation] || []);
  const orderOf = function (n) { const p = staffOrder.indexOf(n); return p < 0 ? staffOrder.length : p; };
  items.sort(function (a, b) { return (orderOf(a.s.member) - orderOf(b.s.member)) || ((shiftSpan(a.s)[0] + a.off) - (shiftSpan(b.s)[0] + b.off)); });
  const sortable = canSortStaff() && staffOrder.length > 1;
  const people = items.reduce(function (list, v) { if (list.indexOf(v.s.member) < 0) list.push(v.s.member); return list; }, []);
  const windowText = view.start && view.end ? '　' + view.start + '〜' + (toMinutes(view.end) <= toMinutes(view.start) ? '翌' : '') + view.end : '';
  const st = dayNeedStatus(selectedDay);
  $('a-day').innerHTML = '<h3>' + (d.getMonth() + 1) + '/' + d.getDate() + '(' + '日月火水木金土'[d.getDay()] + ') ' +
    escapeHtml(shiftLocation) + windowText + '　' + people.length + '人' + (st ? '<b class="need need-' + st + '">' + { short: '必要人数より不足', ok: '必要人数ちょうど', over: '必要人数より多い' }[st] + '</b>' : '') + '<button id="a-day-add" class="tab">＋ この日に追加</button><button id="a-day-leave" class="tab leave-btn">🌴 休暇を入れる</button></h3>' +
    dayLeavesHtml(selectedDay) +
    '<div class="tl' + (sortable ? ' sortable' : '') + '">' + timelineScaleHtml(range) + timelineCountHtml(items, range) +
    // スタッフの並び順に、シフトのある人はその行、ない人は空の行。並びにいない人（所属を外した人など）のシフトは最後
    staffOrder.map(function (n) {
      const mine = items.map(function (v, i) { return v.s.member === n ? timelineRowHtml(v.s, i, [range[0] - v.off, range[1] - v.off], v.off) : ''; }).join('');
      return mine || emptyRowsHtml([], n);
    }).join('') +
    items.map(function (v, i) { return staffOrder.indexOf(v.s.member) < 0 ? timelineRowHtml(v.s, i, [range[0] - v.off, range[1] - v.off], v.off) : ''; }).join('') + '</div>' +
    (items.length ? '' : '<p class="note">この時間のシフトはまだありません。名前の行を横にドラッグするか、右クリック（スマホは長押し）すると追加できます。</p>') +
    (sortable ? '<p class="note">名前を上下にドラッグすると、スタッフの順番を変えられます（この拠点のみんなの画面で同じ順になります）。</p>' : '');
  $('a-day-add').onclick = function () { openShiftDialog(null, selectedDay); };
  $('a-day-leave').onclick = function () { openLeaveDialog(null, selectedDay); };
  Array.prototype.forEach.call($('a-day').querySelectorAll('.day-leave'), function (el) {
    el.onclick = function () { openLeaveDialog(adminLeaveList.find(function (l) { return l.id === el.dataset.id; })); };
  });
  Array.prototype.forEach.call($('a-day').querySelectorAll('.tl-name'), function (el) {
    if (sortable) enableStaffSort(el);
    el.onclick = function () {
      if (el._dragged) { el._dragged = false; return; }
      if (el.dataset.i !== undefined) openShiftDialog(items[el.dataset.i].s);
      else openShiftDialog(null, selectedDay, { member: el.dataset.member });
    };
  });
  bindTimeline(items, range);
  bindNeedInputs();
}

// スタッフの並び順を変えられる人か（シフトを入れられる人・スタッフや拠点の設定ができる人）
function canSortStaff() {
  return can('shift_edit') || can('shift_confirm') || can('staff') || can('loc');
}

// 名前を上下に引っぱって、スタッフの順番を変える（マウス・ペン・指。離したときに保存）
// 同じ人の行が2つ以上あるとき（1日に2回入っている人）は、まとめて動かす
function enableStaffSort(nameEl) {
  nameEl.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const box = nameEl.closest('.tl');
    const who = function (row) { return row.querySelector('.tl-name').dataset.member; };
    const member = nameEl.dataset.member;
    const startY = e.clientY;
    let moving = false;
    const rowsOf = function (n) { return Array.prototype.filter.call(box.querySelectorAll('.tl-row'), function (r) { return who(r) === n; }); };
    const move = function (ev) {
      if (!moving && Math.abs(ev.clientY - startY) < 8) return;
      if (!moving) { moving = true; rowsOf(member).forEach(function (r) { r.classList.add('sorting'); }); document.body.classList.add('staff-sorting'); }
      if (ev.cancelable) ev.preventDefault();
      const mine = rowsOf(member);
      const others = Array.prototype.filter.call(box.querySelectorAll('.tl-row'), function (r) { return who(r) !== member; });
      // 指のある所より下にまん中がある最初の行の前に入れる（同じ人の行のあいだには入れない）
      let before = others.find(function (r) { const b = r.getBoundingClientRect(); return ev.clientY < b.top + b.height / 2; });
      if (before) { const first = rowsOf(who(before))[0]; if (first) before = first; }
      mine.forEach(function (r) { if (before) box.insertBefore(r, before); else box.appendChild(r); });
    };
    const up = function () {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', up);
      if (!moving) return;
      document.body.classList.remove('staff-sorting');
      rowsOf(member).forEach(function (r) { r.classList.remove('sorting'); });
      nameEl._dragged = true;   // このあとに来る「押した」は、シフトの画面を開かない
      setTimeout(function () { nameEl._dragged = false; }, 0);
      const now = (adminInfo.members || {})[shiftLocation] || [];
      const order = [];
      Array.prototype.forEach.call(box.querySelectorAll('.tl-row'), function (r) { const n = who(r); if (now.indexOf(n) >= 0 && order.indexOf(n) < 0) order.push(n); });
      if (order.join('\n') === now.join('\n')) { renderDayTimeline(); return; }
      saveStaffOrder(shiftLocation, order);
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
  });
}

// スタッフの並び順を保存して、表とメンバーの選択肢を描き直す（失敗したら元の順にもどす）
function saveStaffOrder(location, order) {
  const before = adminInfo.members[location];
  adminInfo.members[location] = order;
  renderDayTimeline();
  call('adminSaveStaffOrder', admin.name, admin.pin, { location: location, order: order }).then(function (list) {
    adminInfo.members[location] = list;
    const keep = $('f-member').value;
    fillMemberFilter();
    $('f-member').value = keep;
    if (location === shiftLocation) renderDayTimeline();
    toast('スタッフの順番を保存しました');
  }).catch(function (e) {
    adminInfo.members[location] = before;
    renderDayTimeline();
    showError(e);
  });
}

// シフトに入っていない在籍スタッフの行（空の行。右クリックで追加できる）
function emptyRowsHtml(people, only) {
  if ($('f-member').value) return '';   // メンバーで絞りこんでいるときは出さない
  return (only ? [only] : ((adminInfo.members || {})[shiftLocation] || [])).filter(function (n) { return people.indexOf(n) < 0; }).map(function (n) {
    return '<div class="tl-row empty"><span class="tl-name" data-member="' + escapeHtml(n) + '">' + escapeHtml(n) + '</span>' +
      '<div class="tl-track" data-member="' + escapeHtml(n) + '" style="' + window._tlGrid + '"></div></div>';
  }).join('');
}

// 1時間ごとの「いる人数」と「必要」（必要は、その場で直せる）
// いる人数：その1時間ずっといる人の数（30分ごとに数えて少ないほう）。必要より少ない＝赤・同じ＝緑・多い＝青
function timelineCountHtml(items, range) {
  const total = range[1] - range[0];
  let cells = '', inputs = '';
  for (let h = range[0]; h < range[1]; h += 60) {
    const at = function (m) {
      return items.filter(function (v) { const sp = shiftSpan(v.s); return sp[0] + v.off <= m && m < sp[1] + v.off; });
    };
    // 確定のシフトだけ数える（未確定は「+◯」で小さく出す）
    const a = at(h + 15), b = at(h + 45);
    const low = a.length <= b.length ? a : b;
    const names = low.filter(function (v) { return v.s.status === '確定'; }).map(function (v) { return v.s.member; });
    const tents = low.filter(function (v) { return v.s.status !== '確定'; }).map(function (v) { return v.s.member; });
    const n1 = needAt(selectedDay, h + 15), n2 = needAt(selectedDay, h + 45);
    const need = n1 === null && n2 === null ? null : Math.max(n1 === null ? 0 : n1, n2 === null ? 0 : n2);
    const cls = need === null ? (names.length ? '' : ' zero') : names.length < need ? ' c-short' : names.length > need ? ' c-over' : ' c-ok';
    const left = (Math.min(h + 30, range[1]) - range[0]) / total * 100;
    const title = (names.length ? '確定：' + names.join('・') : '確定：なし') + (tents.length ? '　未確定：' + tents.join('・') : '');
    cells += '<span class="cnt' + cls + '" style="left:' + left + '%" title="' + escapeHtml(title) + '">' + names.length +
      (tents.length ? '<small class="cnt-tent">+' + tents.length + '</small>' : '') + '</span>';
    const nm = normalizeMinute(selectedDay, h);
    const key = nm[0] + '|' + Math.floor(nm[1] / 60);
    const ov = shiftOverrides[key] !== undefined;
    inputs += '<input class="need-in' + (ov ? ' ov' : '') + '" type="number" min="0" inputmode="numeric" data-key="' + key + '" style="left:' + left + '%" value="' + (need === null ? '' : need) + '"' +
      ' title="' + (ov ? 'この日だけ直した人数（空にすると曜日の人数に戻ります）' : '曜日の人数（マスタ管理）。直すと、この日・この時間だけ変わります') + '">';
  }
  return '<div class="tl-scale tl-count"><span title="確定したシフトの人数（+◯ は未確定）">確定人数</span><div class="ticks">' + cells + '</div></div>' +
    '<div class="tl-scale tl-need"><span>必要人数</span><div class="ticks">' + inputs + '</div></div>';
}

// 「必要」の欄を直したら、その日・その時間の必要人数として保存する
function bindNeedInputs() {
  Array.prototype.forEach.call($('a-day').querySelectorAll('.need-in'), function (inp) {
    inp.onchange = function () {
      const k = inp.dataset.key.split('|');
      const data = { location: shiftLocation, date: k[0], hour: Number(k[1]), count: inp.value };
      call('adminSaveNeedOverride', admin.name, admin.pin, data).then(function () {
        if (inp.value === '') delete shiftOverrides[inp.dataset.key];
        else shiftOverrides[inp.dataset.key] = Number(inp.value);
        toast(Number(k[0].slice(5, 7)) + '/' + Number(k[0].slice(8)) + ' ' + k[1] + '時台の必要人数を' + (inp.value === '' ? '曜日の人数に戻しました' : ' ' + inp.value + '人にしました'));
        renderAdminShifts(adminShiftList);
      }).catch(showError);
    };
  });
}

// 時間帯の表の目盛り（1時間ごと。「5時」は5:00〜6:00のマスの真ん中。下の人数もそのマスの真ん中に出る）
function timelineScaleHtml(range) {
  const hours = (range[1] - range[0]) / 60;
  let ticks = '';
  for (let m = range[0]; m < range[1]; m += 60) {
    const h = Math.floor(m / 60);
    const left = (Math.min(m + 30, range[1]) - range[0]) / (range[1] - range[0]) * 100;
    ticks += '<span class="hr" style="left:' + left + '%">' + (h >= 24 ? '翌' + (h - 24) : h) + '時</span>';
  }
  const grid = 'background-size:' + (100 / hours) + '% 100%';
  window._tlGrid = grid;
  return '<div class="tl-scale"><span></span><div class="ticks">' + ticks + '</div></div>';
}

// 時間帯の表の1行（1人分のシフトを横の棒で出す）
// off：前の日のシフトは -1440、次の日のシフトは 1440（range はそのシフトの日から見た時間）
function timelineRowHtml(s, i, range, off) {
  const sp = shiftSpan(s);
  const total = range[1] - range[0];
  const left = (sp[0] - range[0]) / total * 100;
  const width = (sp[1] - sp[0]) / total * 100;
  const color = colorOf(shiftLocation, adminInfo.baseLocations);
  const tag = off > 0 ? '<small class="tl-tag">翌日</small>' : off < 0 ? '<small class="tl-tag">前日から</small>' : '';
  const tent = s.status === '未確定';
  // 本人が「所属の全拠点でOK」で出した希望（ほかの拠点にも同じ希望が出ている。どこかで確定すると、ほかの拠点の分は消える）
  const anyTag = tent && s.anywhere ? '<small class="tl-tag any">他拠点も可</small>' : '';
  // 確定したシフトのうしろに、本人がもともと出していた希望の時間を薄い色で出す（確定のあとの時間調整に使う）
  let wish = '', wishTitle = '';
  if (s.wish) {
    const wa = toMinutes(s.wish.start);
    let wb = toMinutes(s.wish.end);
    if (wb <= wa) wb += 1440;
    wish = '<div class="tl-wish" style="left:' + ((wa - range[0]) / total * 100) + '%;width:' + ((wb - wa) / total * 100) + '%;background:' + color + '"></div>';
    wishTitle = '本人のもとの希望：' + (s.wish.allDay ? '終日OK（' : '') + shiftTimeText({ start: s.wish.start, end: s.wish.end }) + (s.wish.allDay ? '）' : '') + '　';
  }
  return '<div class="tl-row" title="' + escapeHtml(wishTitle + (tent ? '未確定' + (s.source === '希望' ? '（本人の希望' + (s.anywhere ? '・所属の全拠点でOK' : '') + '）' : '') + '　' : '') + (s.memo || '')) + '"><span class="tl-name" data-i="' + i + '" data-member="' + escapeHtml(s.member) + '">' + escapeHtml(s.member) + tag + anyTag +
    '</span><div class="tl-track" data-member="' + escapeHtml(s.member) + '" style="' + window._tlGrid + '">' + wish + '<div class="tl-bar' + (tent ? ' tentative' : '') + '" data-i="' + i +
    '" style="left:' + left + '%;width:' + width + '%;background:' + color + '"><span class="lbl"' + (left < 0 ? ' style="margin-left:' + (-left / width * 100) + '%"' : '') + '>' + shiftTimeText(s) + (s.task ? ' ' + escapeHtml(s.task) : '') +
    '</span><span class="h hl"></span><span class="h hr"></span></div></div></div>';
}

// シフトの追加・修正フォームを開く（s がなければ追加）
let editingShiftId = null;
// preset: テンプレや表から渡される初期値（start / end / member）
function openShiftDialog(s, date, preset) {
  preset = preset || {};
  editingShiftId = s ? s.id : null;
  $('s-title').textContent = s ? (s.source === '希望' ? 'シフト希望を修正（' + s.member + ' さんの希望' + (s.anywhere && s.status === '未確定' ? '・他拠点も可' : '') + '）' : 'シフトを修正') : 'シフトを追加';
  $('s-status').value = s ? s.status : newShiftStatus();
  // 「他拠点も可」の希望（未確定）だけ：この拠点だけにする
  $('s-onlyhere-wrap').hidden = !(s && s.anywhere && s.status === '未確定' && s.source === '希望');
  $('s-onlyhere').checked = false;
  $('s-location').innerHTML = options(adminInfo.locations);
  $('s-date').value = s ? s.date : date;
  $('s-location').value = s ? s.location : (shiftLocation || $('s-location').value);
  // メンバーは、その拠点のスタッフだけ（拠点を変えたら出し直す）
  $('s-member').innerHTML = '';
  fillMemberSelect('s-member', $('s-location').value, s ? s.member : '');
  if (!s) { const w = preset.member || $('f-member').value; if (w && membersOf($('s-location').value).indexOf(w) >= 0) $('s-member').value = w; }
  $('s-location').onchange = function () { fillMemberSelect('s-member', $('s-location').value, s ? s.member : ''); renderTaskPicks(); };
  $('s-start').value = s ? s.start : (preset.start || (window._lastShift ? window._lastShift.start : '09:00'));
  $('s-end').value = s ? s.end : (preset.end || (window._lastShift ? window._lastShift.end : '17:00'));
  $('s-memo').value = s ? s.memo : '';
  $('s-task').value = s ? s.task || '' : '';
  // 業務内容の候補：この月に使ったもの
  const tasks = [];
  adminShiftList.forEach(function (x) { if (x.task && tasks.indexOf(x.task) < 0) tasks.push(x.task); });
  $('s-task-list').innerHTML = tasks.map(function (t) { return '<option value="' + escapeHtml(t) + '">'; }).join('');
  renderTaskPicks();
  $('s-task').oninput = markTaskPick;
  $('s-delete').hidden = !s;
  $('s-to-leave').hidden = !!s;
  setSplit(!s && !!preset.start2, preset.start2, preset.end2);
  renderTemplateChips();
  $('shift-dialog').hidden = false;
}

// シフトを保存する。スタッフの「出られない曜日・時間」に重なるときは、確かめてから入れる
function saveShiftChecked(data) {
  return call('adminSaveShift', admin.name, admin.pin, data).catch(function (e) {
    const mark = '【出られない時間】';
    if (String(e.message).indexOf(mark) !== 0) throw e;
    if (!confirm('⚠️ ' + e.message.slice(mark.length) + '\n\nそれでもシフトを入れますか？')) {
      const err = new Error('シフトは入れませんでした（出られない時間のため）');
      throw err;
    }
    return call('adminSaveShift', admin.name, admin.pin, Object.assign({}, data, { ignoreUnavailable: true }));
  });
}

// 区分（朝食・昼食など）のボタン：拠点に区分が決めてあれば出す。押すと業務内容に入る
function renderTaskPicks() {
  const groups = $('s-location').value === shiftLocation && shiftRule ? shiftRule.groups || [] : [];
  const box = $('s-task-picks');
  box.hidden = !groups.length;
  $('s-task-cap').textContent = groups.length ? '区分・業務内容（上のボタンで選ぶか、自由に入力）' : '業務内容（任意・カレンダーの名前の右に出ます）';
  box.innerHTML = '<span class="task-picks-cap">区分を選ぶ</span>' + groups.map(function (g, i) {
    return '<button type="button" class="task-pick g' + (i % 8) + '" data-g="' + escapeHtml(g) + '">' + escapeHtml(g) + '</button>';
  }).join('') + '<button type="button" class="task-pick none" data-g="">なし</button>';
  Array.prototype.forEach.call(box.querySelectorAll('button'), function (b) {
    b.onclick = function () { $('s-task').value = b.dataset.g; markTaskPick(); };
  });
  markTaskPick();
}
function markTaskPick() {
  const v = $('s-task').value.trim();
  Array.prototype.forEach.call($('s-task-picks').querySelectorAll('button'), function (b) { b.classList.toggle('on', b.dataset.g === v); });
}

// 管理者が手で入れるシフトの、最初の状態：確定（「確定する」ができない人は未確定）
function newShiftStatus() { return can('shift_confirm') ? '確定' : '未確定'; }

// シフトを保存する
function saveShift() {
  if (window._savingShift) return;
  window._savingShift = true;
  const done = function () { window._savingShift = false; };
  const data = {
    id: editingShiftId, date: $('s-date').value, member: $('s-member').value, location: $('s-location').value,
    start: $('s-start').value, end: $('s-end').value, memo: $('s-memo').value, task: $('s-task').value, status: $('s-status').value,
    onlyHere: !$('s-onlyhere-wrap').hidden && $('s-onlyhere').checked,
  };
  // 中抜け：2つめの時間も、同じ内容でもう1つ登録する（追加のときだけ）
  const second = !editingShiftId && splitOn() ? Object.assign({}, data, { start: $('s-start2').value, end: $('s-end2').value }) : null;
  if (second && (!second.start || !second.end)) { done(); return toast('中抜けのあとの開始と終了を入れてください（使わないときは「2つめを外す」を押します）', true); }
  if (second && data.end > data.start && second.start < data.end) { done(); return toast('中抜けのあとの開始は、1つめの終了よりあとにしてください', true); }
  saveShiftChecked(data).then(function () {
    window._lastShift = { start: data.start, end: data.end };
    if (!second) return;
    return saveShiftChecked(second).catch(function (e) {
      // 1つめは入っているので、表を出し直してから、2つめだけ入らなかったことを伝える
      loadShifts();
      setSplit(false);
      $('s-start').value = second.start; $('s-end').value = second.end;
      throw new Error('1つめ（' + shiftTimeText(data) + '）は登録しました。2つめ（' + shiftTimeText(second) + '）は登録できませんでした：' + e.message);
    });
  }).then(function () {
    done();
    $('shift-dialog').hidden = true;
    toast(second ? 'シフトを2つ保存しました（' + shiftTimeText(data) + ' ／ ' + shiftTimeText(second) + '）' : 'シフトを保存しました');
    loadShifts();
  }).catch(function (e) { done(); showError(e); });
}

// シフトを削除する（確認してから）
function deleteShift() {
  if (!confirm('このシフトを削除しますか？')) return;
  call('adminDeleteShift', admin.name, admin.pin, editingShiftId).then(function () {
    $('shift-dialog').hidden = true;
    toast('シフトを削除しました');
    loadShifts();
  }).catch(showError);
}

// 金額を「12,345円」の形にする

// 給料の計算結果を表に出す（掛け持ちの人は小計も出す）
function renderPayroll(res) {
  lastPayRows = res;
  const view = payView();
  Array.prototype.forEach.call(document.querySelectorAll('#pay-view button'), function (b) { b.classList.toggle('active', b.dataset.view === view); });
  const counts = {}, sums = {};
  res.rows.forEach(function (r) { counts[r.member] = (counts[r.member] || 0) + 1; sums[r.member] = (sums[r.member] || 0) + r.total; });
  const rank = staffRankMap();
  const rk = function (m) { return rank[m] === undefined ? 1e9 : rank[m]; };
  // 人ごとの 特別手当・天引き・差引支給額（右の3列）。かけもちの人は、拠点に分けられないので、全拠点を合わせた金額を1回だけ出す
  const personOf = {};
  (res.people || []).forEach(function (p) { personOf[p.member] = p; });
  const netCells = function (member) {
    const p = personOf[member];
    if (!p || p.masked) return '<td>—</td><td>—</td><td><b>—</b></td>';
    return '<td>' + zYen(p.allowanceTotal) + '</td><td>' + zYen(p.deductionTotal) + '</td><td><b class="' + (p.net < 0 ? 'net-minus' : '') + '">' + yen(p.net) + '</b></td>';
  };
  const netBlank = '<td></td><td></td><td></td>';
  const netMulti = function (member) {
    const p = personOf[member];
    return '<td colspan="3" class="net-multi"><span class="off">かけもち：全拠点を合わせて ' + (p && !p.masked ? yen(p.net) : '—') + '</span></td>';
  };
  let html = '';
  if (view === 'person') {
    // 人ごと：スタッフの順番。かけもちの人は、拠点の行を続けて出して、すぐ下に本人の合計
    const locPos = function (l) { const p = adminInfo.locations.indexOf(l); return p < 0 ? 1e9 : p; };
    const rows = res.rows.slice().sort(function (a, b) { return rk(a.member) - rk(b.member) || (a.member < b.member ? -1 : a.member > b.member ? 1 : 0) || locPos(a.location) - locPos(b.location); });
    rows.forEach(function (r, i) {
      const first = i === 0 || rows[i - 1].member !== r.member;
      const last = !rows[i + 1] || rows[i + 1].member !== r.member;
      html += payRowHtml(r, { first: first, multi: counts[r.member] > 1, cls: (first ? 'p-first' : 'p-more'), net: counts[r.member] > 1 ? netBlank : netCells(r.member) });
      if (counts[r.member] > 1 && last) html += '<tr class="sub psub" data-member="' + escapeHtml(r.member) + '"><td colspan="10">' + escapeHtml(r.member) + ' さんの合計（' + counts[r.member] + '拠点）</td><td>' + yen(sums[r.member]) + '</td>' + netCells(r.member) + '</tr>';
    });
  } else {
    // 拠点ごと：拠点の見出し → その拠点のスタッフ（その拠点の順番）→ 拠点の小計
    const locs = adminInfo.locations.filter(function (l) { return res.rows.some(function (r) { return r.location === l; }); });
    res.rows.forEach(function (r) { if (locs.indexOf(r.location) < 0) locs.push(r.location); });
    locs.forEach(function (loc) {
      const order = (adminInfo.members || {})[loc] || [];
      const pos = function (m) { const p = order.indexOf(m); return p < 0 ? 1e9 : p; };
      const rows = res.rows.filter(function (r) { return r.location === loc; }).sort(function (a, b) { return pos(a.member) - pos(b.member); });
      const sum = rows.reduce(function (t, r) { return t + r.total; }, 0);
      html += '<tr class="loc-head"><td colspan="14">📍 ' + escapeHtml(loc) + '<small>' + rows.length + '人</small></td></tr>';
      rows.forEach(function (r) { html += payRowHtml(r, { first: true, multi: counts[r.member] > 1, allSum: sums[r.member], n: counts[r.member], net: counts[r.member] > 1 ? netMulti(r.member) : netCells(r.member) }); });
      if (locs.length > 1) html += '<tr class="sub loc-sub"><td colspan="10">' + escapeHtml(loc) + ' 小計</td><td>' + zYen(sum) + '</td>' + netBlank + '</tr>';
    });
  }
  html += '<tr class="grand"><td colspan="10">合計' + (res.maskedCount ? '<span class="off">月給の人（' + res.maskedCount + '人）の金額は、オーナーだけが見られます。合計にも入っていません</span>' : '') + '</td><td>' + yen(res.total) + '</td><td>' + zYen(res.allowanceTotal || 0) + '</td><td>' + zYen(res.deductionTotal || 0) + '</td><td>' + yen(res.netTotal || 0) + '</td></tr>';
  $('pay-table').classList.toggle('by-loc', view !== 'person');
  $('pay-body').innerHTML = res.rows.length ? html : '<tr><td colspan="14">この条件の勤務はありません</td></tr>';
  // 狭い画面ではカード形で出すので、マスごとに見出しの名前を持たせる（CSS が data-label を出す）
  const payLabels = ['', '拠点', '給与', '日数', '勤務', '残業', '深夜', '基本給', '残業代', '深夜手当', '給与の合計', '特別手当', '天引き', '差引支給額'];
  Array.prototype.forEach.call($('pay-body').querySelectorAll('tr'), function (tr) {
    if (tr.children.length >= 12) Array.prototype.forEach.call(tr.children, function (td, k) { if (payLabels[k] && !td.colSpan || td.colSpan === 1 && payLabels[k]) td.dataset.label = payLabels[k]; });
  });
  $('payslip-all-btn').disabled = !res.rows.length;
  Array.prototype.forEach.call($('pay-body').querySelectorAll('.slip'), function (b) {
    b.onclick = function () { makePayslip(b.dataset.member); };
  });
  Array.prototype.forEach.call($('pay-body').querySelectorAll('.pick'), function (c) {
    c.onchange = function () {
      Array.prototype.forEach.call($('pay-body').querySelectorAll('.pick'), function (x) { if (x.value === c.value) x.checked = c.checked; });
      updatePicked();
    };
  });
  $('pick-all').checked = false;
  renderNetTable(res);
  filterPayRows();
  updatePicked();
}

// 給料の画面のいちばん上の合計（大きい数字）
function renderPaySummary(res) {
  const people = (res.people || []).filter(function (p) { return !p.masked; });
  const worked = people.filter(function (p) { return !p.carryOnly; });
  const cash = people.filter(function (p) { return p.cash; });
  const full = cash.filter(function (p) { return p.cash.full; });
  const rest = full.reduce(function (t, p) { return t + Math.max(0, p.cash.rest); }, 0);
  const restN = full.filter(function (p) { return p.cash.rest > 0; }).length;
  const tile = function (cls, label, value, sub) { return '<div class="ps-tile ' + cls + '"><span>' + label + '</span><b>' + value + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</div>'; };
  const ded = res.deductionTotal || 0, alw = res.allowanceTotal || 0;
  $('pay-summary').hidden = !(res.people || []).length;
  $('pay-summary').innerHTML =
    tile('', '給料（基本給・残業・深夜）', yen(res.total), worked.length + '人') +
    tile('', '特別手当', (alw > 0 ? '＋' : '') + yen(alw), '') +
    tile('', '天引き', (ded > 0 ? '−' : '') + yen(ded), '') +
    tile('main', '払う金額（差引支給額）', yen(res.netTotal || 0), res.maskedCount ? '月給の人（' + res.maskedCount + '人）は入っていません' : '') +
    (full.length ? tile(rest > 0 ? 'warn' : 'done', '手渡しの未払い', rest > 0 ? yen(rest) : '✓ なし', rest > 0 ? restN + '人（前の月からの繰越も含む）' : '手渡しの人は全員支払い済み') : '');
}

// 天引きと差引支給額・支払い方法の表（人ごと）
let lastPayroll = null;
function renderNetTable(res) {
  lastPayroll = res;
  // 伝票アプリからの特別手当の自動取り込みの結果（あるときだけ）
  $('special-sync-note').hidden = !res.specialSync;
  if (res.specialSync) $('special-sync-note').textContent = '🔄 特別手当の自動取り込み（' + res.specialSync.time + '）：' + res.specialSync.status + '。' + res.specialSync.message;
  const people = res.people || [];
  const alwItems = res.allowanceItems || [];
  renderPaySummary(res);
  // かけもちかどうか・どの拠点の人かは、上の給料の表の行（拠点ごとの行）から数える
  const locsOf = {};
  (res.rows || []).forEach(function (r) { (locsOf[r.member] = locsOf[r.member] || []).indexOf(r.location) < 0 && locsOf[r.member].push(r.location); });
  people.forEach(function (p) { if (p.carryOnly) locsOf[p.member] = p.locs || []; });   // その月の勤務がなく、繰越だけで出ている人
  const rowHtml = function (p, i, showLocs) {
    const alw = (p.allowances || []).length ? '<div class="ded-lines">' + p.allowances.map(function (a) {
      if (a.toBase) return '<span class="off">' + escapeHtml(a.item) + '：' + yen(a.amount) + '（基本給から引きました）</span>';
      return '<span>' + escapeHtml(a.item) + (a.taxType ? '（' + a.taxType + '）' : '') + '：' + (a.changed && a.kind === '毎月' ? '今月 ' : '') + yen(a.amount) + '</span>';
    }).join('') + '</div><b>' + zYen(p.allowanceTotal) + '</b>' : '—';
    const warn = p.taxWarn ? '<span class="tax-warn">⚠️ ' + escapeHtml(p.taxWarn) + '</span>' : '';
    const ded = p.deductions.length ? '<div class="ded-lines">' + p.deductions.map(function (d) {
      if (d.system === 'tax') return '<span>' + escapeHtml(d.item) + '（' + escapeHtml(d.detail) + (p.tax && p.tax.partial ? '・全拠点の給与で計算' : '') + '）：' + yen(d.amount) + '</span>';
      return '<span>' + escapeHtml(d.item) + '：' + (d.kind === '1回あたり' ? yen(d.unit) + '×' + d.count + '回 = ' : d.changed ? '今月 ' : '') + yen(d.amount) + '</span>';
    }).join('') + warn + '</div><b>' + yen(p.deductionTotal) + '</b>' : (warn ? '<div class="ded-lines">' + warn + '</div>' : '—');
    const editable = p.canEditDeductions;   // 項目がまだなくても押せる（押すと作り方を案内する）
    const btn = editable ? '<button class="mini btn-edit dm-open" data-i="' + i + '">手当・天引きを入力</button>' : '';
    const locs = locsOf[p.member] || [];
    const tag = locs.length > 1 ? '<span class="multi-tag csv-skip">かけもち</span>' + (showLocs ? '<span class="off csv-skip">' + locs.map(escapeHtml).join('・') + '</span>' : '') : '';
    if (p.masked) {
      return '<tr data-member="' + escapeHtml(p.member) + '"><td>' + escapeHtml(p.member) + tag + '<span class="off csv-skip">金額は非公開</span></td><td>—</td><td>—</td><td>—</td><td>—</td><td>' +
        escapeHtml(p.payMethod) + '</td><td>' + escapeHtml(p.payDay) + '</td><td>—</td><td>' + (p.published ? '<span class="pub">公開 ' + escapeHtml(p.published) + '</span>' : '—') + '</td><td></td></tr>';
    }
    const cash = cashCellHtml(p, i);
    if (p.carryOnly) {
      return '<tr class="carry-only" data-member="' + escapeHtml(p.member) + '"><td>' + escapeHtml(p.member) + '<span class="off csv-skip">この月の勤務なし</span></td><td>—</td><td>—</td><td>—</td><td>—</td><td>' +
        escapeHtml(p.payMethod) + '</td><td>' + escapeHtml(p.payDay) + '</td><td>' + cash + '</td><td>—</td><td></td></tr>';
    }
    return '<tr data-member="' + escapeHtml(p.member) + '"><td>' + escapeHtml(p.member) + tag + '</td><td>' + zYen(p.gross) + '</td><td>' + alw + '</td><td>' + ded + '</td><td><b class="' + (p.net < 0 ? 'net-minus' : '') + '">' +
      yen(p.net) + '</b></td><td>' + escapeHtml(p.payMethod) + '</td><td>' + escapeHtml(p.payDay) + '</td><td>' + cash + '</td><td>' + (p.published ? '<span class="pub">公開 ' + escapeHtml(p.published) + '</span>' : '—') + '</td><td>' + btn + '</td></tr>';
  };
  // 手渡しの人の、支払い済み・未払いの合計（小計・合計の行に出す）
  const cashSumHtml = function (ps) {
    const list = ps.filter(function (p) { return p.cash; });
    if (!list.length) return '';
    const paid = list.reduce(function (t, p) { return t + p.cash.paid; }, 0);
    const full = list.filter(function (p) { return p.cash.full; });
    const rest = full.reduce(function (t, p) { return t + Math.max(0, p.cash.rest); }, 0);
    return '<div class="ded-lines"><span>支払い済み：' + yen(paid) + '</span></div>' + (full.length ? '<b class="' + (rest > 0 ? 'cash-rest' : 'cash-done') + '">未払い ' + yen(rest) + '</b>' : '');
  };
  const sumRow = function (cls, label, list) {
    const sum = function (k) { return list.reduce(function (t, x) { return t + (x.p[k] || 0); }, 0); };
    return '<tr class="' + cls + '"><td>' + label + '</td><td>' + zYen(sum('gross')) + '</td><td>' + zYen(sum('allowanceTotal')) + '</td><td>' + zYen(sum('deductionTotal')) + '</td><td>' + zYen(sum('net')) + '</td><td colspan="2"></td><td>' + cashSumHtml(list.map(function (x) { return x.p; })) + '</td><td colspan="2"></td></tr>';
  };
  const all = people.map(function (p, i) { return { p: p, i: i }; });
  let body = '';
  if (payView() === 'person') {
    body = all.slice().sort(byStaffOrder(function (x) { return x.p.member; })).map(function (x) { return rowHtml(x.p, x.i, true); }).join('');
  } else {
    // 拠点ごと：1つの拠点だけの人は、その拠点に。かけもちの人は、差引支給額を拠点に分けられないので、最後にまとめる
    const groups = [];
    const locs = adminInfo.locations.slice();
    all.forEach(function (x) { (locsOf[x.p.member] || []).forEach(function (l) { if (locs.indexOf(l) < 0) locs.push(l); }); });
    locs.forEach(function (loc) {
      const order = (adminInfo.members || {})[loc] || [];
      const pos = function (m) { const k = order.indexOf(m); return k < 0 ? 1e9 : k; };
      const list = all.filter(function (x) { const l = locsOf[x.p.member] || []; return l.length === 1 && l[0] === loc; }).sort(function (a, b) { return pos(a.p.member) - pos(b.p.member); });
      if (list.length) groups.push({ title: '📍 ' + escapeHtml(loc), sub: escapeHtml(loc) + ' 小計', list: list });
    });
    const multi = all.filter(function (x) { return (locsOf[x.p.member] || []).length !== 1; }).sort(byStaffOrder(function (x) { return x.p.member; }));
    if (multi.length) groups.push({ title: '👥 かけもちの人', note: '2つ以上の拠点の給料を合わせた金額です', sub: 'かけもちの人 小計', list: multi });
    groups.forEach(function (g) {
      body += '<tr class="loc-head"><td colspan="10">' + g.title + '<small>' + g.list.length + '人' + (g.note ? '　' + g.note : '') + '</small></td></tr>' +
        g.list.map(function (x) { return rowHtml(x.p, x.i, true); }).join('') + (groups.length > 1 ? sumRow('sub loc-sub', g.sub, g.list) : '');
    });
  }
  $('net-body').innerHTML = people.length ? body + '<tr class="grand"><td>合計</td><td>' + zYen(res.total) + '</td><td>' + zYen(res.allowanceTotal || 0) + '</td><td>' + zYen(res.deductionTotal || 0) + '</td><td>' + zYen(res.netTotal || 0) + '</td><td colspan="2"></td><td>' + cashSumHtml(people) + '</td><td colspan="2"></td></tr>'
    : '<tr><td colspan="10">この条件の勤務はありません</td></tr>';
  // 狭い画面ではカード形で出すので、マスごとに見出しの名前を持たせる（CSS が data-label を出す）
  const netLabels = ['', '給与', '特別手当', '天引き', '差引支給額', '支払い方法', '支払日', '手渡しの支払い', 'スマホ', ''];
  Array.prototype.forEach.call($('net-body').querySelectorAll('tr'), function (tr) {
    const tds = tr.children;
    if (tds.length === 10) Array.prototype.forEach.call(tds, function (td, k) { if (netLabels[k]) td.dataset.label = netLabels[k]; });
    else if (tds.length === 8) { [1, 2, 3, 4].forEach(function (k) { tds[k].dataset.label = netLabels[k]; }); if (tds[6].textContent) tds[6].dataset.label = '手渡しの支払い'; }
  });
  Array.prototype.forEach.call($('net-body').querySelectorAll('.cash-open'), function (b) {
    b.onclick = function () { openCashDialog(people[b.dataset.i]); };
  });
  // 支払いの画面を開いたまま表が新しくなったら、中身も新しくする
  if (cashPerson && !$('cash-dialog').hidden) {
    const again = people.find(function (p) { return p.member === cashPerson.member; });
    if (again && again.cash) openCashDialog(again, true); else $('cash-dialog').hidden = true;
  }
  Array.prototype.forEach.call($('net-body').querySelectorAll('.dm-open'), function (b) {
    b.onclick = function () { openDeductionMonth(people[b.dataset.i]); };
  });
}

// 「手渡しの支払い」の欄：繰越・支払い済み・未払いと、記録のボタン
function cashCellHtml(p, i) {
  const c = p.cash;
  if (!c) return '—';
  const btn = '<button class="mini btn-edit cash-open" data-i="' + i + '">' + (can('pay_edit') ? '支払いを記録' : '記録を見る') + '</button>';
  if (!c.full) return '<div class="ded-lines"><span>支払い済み：' + yen(c.paid) + '</span><span class="off">未払いは、この人の全拠点を担当する管理者の画面に出ます</span></div>' + btn;
  const state = c.rest > 0 ? '<b class="cash-rest">未払い ' + yen(c.rest) + '</b>' : c.rest < 0 ? '<b class="cash-over">払いすぎ ' + yen(-c.rest) + '</b>' : '<b class="cash-done">✓ 支払い済み</b>';
  return '<div class="ded-lines">' + (c.carry ? '<span>前の月からの繰越：' + yen(c.carry) + '</span>' : '') +
    (c.net !== p.net && !p.carryOnly ? '<span>全拠点の差引支給額：' + yen(c.net) + '</span>' : '') +
    '<span>支払い済み：' + yen(c.paid) + '</span></div>' + state + btn;
}

// 手渡しの支払いを記録する画面
let cashPerson = null;
function cashDay(d) { return Number(d.slice(0, 4)) + '/' + Number(d.slice(5, 7)) + '/' + Number(d.slice(8)); }
function openCashDialog(p, keep) {
  cashPerson = p;
  const c = p.cash, month = $('f-month').value;
  const ym = function (m) { return Number(m.slice(0, 4)) + '年' + Number(m.slice(5)) + '月'; };
  $('cash-title').textContent = p.member + ' さんへの手渡しの支払い（' + ym(month) + '分）';
  const line = function (label, value, cls) { return '<div class="cash-line ' + (cls || '') + '"><span>' + label + '</span><b>' + value + '</b></div>'; };
  if (c.full) {
    $('cash-sum').innerHTML =
      (c.carryList.length ? line('前の月からの繰越', yen(c.carry)) + c.carryList.map(function (x) {
        return '<div class="cash-sub">' + ym(x.month) + '分：差引支給額 ' + yen(x.net) + ' − 支払い ' + yen(x.paid) + ' = ' + (x.rest < 0 ? '払いすぎ ' + yen(-x.rest) : '残り ' + yen(x.rest)) + '</div>';
      }).join('') : '') +
      line(ym(month) + '分の差引支給額' + (c.net !== p.net && !p.carryOnly ? '（全拠点の合計）' : ''), yen(c.net)) +
      line('支払い済み（この月の記録の合計）', yen(c.paid)) +
      (c.rest > 0 ? line('未払い', yen(c.rest), 'rest') : c.rest < 0 ? line('払いすぎ', yen(-c.rest), 'over') : line('未払い', '0円（✓ 支払い済み）', 'done'));
  } else {
    $('cash-sum').innerHTML = line('支払い済み（この月の記録の合計）', yen(c.paid)) +
      '<p class="note">' + escapeHtml(p.member) + ' さんはほかの拠点でも働いているので、未払いの金額は、全拠点を担当する管理者の画面に出ます。</p>';
  }
  const canEdit = can('pay_edit');
  $('cash-list').innerHTML = c.payments.length ? c.payments.map(function (x) {
    return '<div class="cash-item"><span class="cash-date">' + cashDay(x.date) + '</span><b>' + yen(x.amount) + '</b><span class="cash-memo">' + escapeHtml(x.memo) +
      '<small>記録：' + escapeHtml(x.by) + '</small></span>' + (canEdit ? '<button class="mini btn-del cash-del" data-id="' + escapeHtml(x.id) + '">消す</button>' : '') + '</div>';
  }).join('') : '<p class="note">まだ記録がありません。</p>';
  Array.prototype.forEach.call($('cash-list').querySelectorAll('.cash-del'), function (b) {
    b.onclick = function () {
      const x = c.payments.find(function (y) { return y.id === b.dataset.id; });
      askConfirm({ title: '支払いの記録を消しますか？', lead: p.member + ' さんへの支払いの記録を消します。', lines: ['取消：' + cashDay(x.date) + '　' + yen(x.amount) + (x.memo ? '（' + x.memo + '）' : '')],
        note: '消すと、その分が未払いにもどります。', ok: '消す' }).then(function (yes) {
        if (!yes) return;
        call('adminDeletePayment', admin.name, admin.pin, { id: x.id, filter: cashFilter() }).then(function (res) { toast('支払いの記録を消しました'); renderPayroll(res); }).catch(showError);
      });
    };
  });
  $('cash-form').hidden = !canEdit;
  if (!keep) $('cash-date').value = todayText();
  $('cash-amount').value = c.full && c.rest > 0 ? c.rest : '';
  $('cash-memo').value = '';
  $('cash-dialog').hidden = false;
}
function cashFilter() { return { month: $('f-month').value, location: $('f-location').value, member: $('f-member').value }; }
$('cash-close').onclick = function () { $('cash-dialog').hidden = true; };
$('cash-add').onclick = function () {
  const p = cashPerson, c = p.cash;
  const date = $('cash-date').value, amount = Number($('cash-amount').value), memo = $('cash-memo').value.trim();
  if (!date) return showError(new Error('支払った日を入れてください。'));
  if (!(amount > 0) || Math.floor(amount) !== amount) return showError(new Error('金額は、1円以上の数字で入れてください。'));
  askConfirm({ title: '支払いを記録しますか？', lead: p.member + ' さんに払った、と記録します。', lines: ['追加：' + cashDay(date) + '　' + yen(amount) + (memo ? '（' + memo + '）' : '')],
    note: c.full && amount > Math.max(0, c.rest) ? '⚠️ 未払い（' + yen(Math.max(0, c.rest)) + '）より多い金額です。多い分は「払いすぎ」として、次の月から引かれます。' : '', ok: '記録する' }).then(function (yes) {
    if (!yes) return;
    call('adminSavePayment', admin.name, admin.pin, { month: $('f-month').value, member: p.member, date: date, amount: amount, memo: memo, filter: cashFilter() }).then(function (res) {
      toast(p.member + ' さんへの支払い ' + yen(amount) + ' を記録しました');
      renderPayroll(res);
    }).catch(showError);
  });
};

// その月の天引き（回数・今月だけの金額）を入れる
let dmPerson = null;
function openDeductionMonth(p) {
  dmPerson = p;
  const month = $('f-month').value;
  $('dm-title').textContent = p.member + ' さんの手当・天引き（' + month.replace('-', '年') + '月）';
  // 毎月の手当（この月だけ金額を変えられる）
  const monthlyRows = (p.allowances || []).filter(function (a) { return a.kind === '毎月'; }).map(function (a) {
    return '<div class="dm-row dm-alw" data-item="' + escapeHtml(a.item) + '"><div><b>' + escapeHtml(a.item) + '</b>（毎月の手当）<br><span class="note">いつもは ' + yen(a.usual) + '</span></div>' +
      '<label>この月だけの金額（空欄＝' + yen(a.usual) + '）<input type="number" min="0" inputmode="numeric" class="dm-in" value="' + (a.changed ? a.amount : '') + '"></label></div>';
  });
  $('dm-alw-rows').innerHTML = '<datalist id="dm-alw-names">' + ((lastPayroll && lastPayroll.allowanceNames) || []).map(function (n) { return '<option value="' + escapeHtml(n) + '">'; }).join('') + '</datalist>' +
    monthlyRows.join('') +
    '<div class="pc-cap">この月だけの手当（ボーナス・寸志など）</div><div id="dm-once"></div>' +
    '<button type="button" id="dm-once-add" class="tab">＋ 手当を追加</button>' +
    '<div class="pc-cap">天引き（寮費・賄いなど）</div>' +
    (p.deductions.some(function (d) { return !d.system; }) ? '' : '<p class="note">' + escapeHtml(p.member) + ' さんには、毎月の天引きの項目が付いていません。この月だけ引くときは、下の「＋ 天引きを追加」で項目を選びます（毎月引くときは、マスタ管理のスタッフの編集画面で付けます）。</p>');
  (p.allowances || []).filter(function (a) { return a.kind === 'その月だけ'; }).forEach(function (a) { addOnceLine(a.item, a.amount); });
  $('dm-once-add').onclick = function () { addOnceLine('', '').querySelector('.alw-name').focus(); };
  $('dm-hist').innerHTML = historyHtml(p.history || []);
  const dedRow = function (d) {
    const once = d.kind === '1回あたり';
    return '<div class="dm-row' + (d.once ? ' dm-ded-once' : '') + '" data-item="' + escapeHtml(d.item) + '" data-kind="' + d.kind + '"><div><b>' + escapeHtml(d.item) + '</b>' + (d.once ? '（この月だけ）' : '') + '<br><span class="note">' +
      (once ? '1回 ' + yen(d.unit) : '月額 ' + yen(d.unit)) + '</span></div>' +
      (once ? '<label>この月の回数' + (d.once ? '（空欄・0＝引かない）' : '') + '<input type="number" min="0" inputmode="numeric" class="dm-in" value="' + (d.count || '') + '" placeholder="0"></label>'
        : d.once ? '<label>この月の金額（空欄・0＝引かない）<input type="number" min="0" inputmode="numeric" class="dm-in" value="' + (d.amount || '') + '"></label>'
        : '<label>この月だけの金額（空欄＝' + yen(d.unit) + '）<input type="number" min="0" inputmode="numeric" class="dm-in" value="' + (d.changed ? d.amount : '') + '"></label>') +
      '</div>';
  };
  // この月だけの天引きを足す：まだ出ていない項目から選ぶ
  const allItems = (lastPayroll && lastPayroll.deductionItems) || [];
  const addBox = '<div id="dm-ded-add" class="dm-ded-add"></div>';
  $('dm-rows').innerHTML = '<div id="dm-ded-list">' + p.deductions.filter(function (d) { return !d.system; }).map(dedRow).join('') + '</div>' + addBox + taxMonthRows(p);
  const drawAdd = function () {
    const shown = Array.prototype.map.call($('dm-ded-list').querySelectorAll('.dm-row'), function (r) { return r.dataset.item; });
    const rest = allItems.filter(function (it) { return shown.indexOf(it.name) < 0; });
    $('dm-ded-add').innerHTML = !allItems.length ? '<p class="note">天引きの項目がまだありません。マスタ管理の「天引きの項目」で作ると、ここで選べます。</p>'
      : rest.length ? '<select id="dm-ded-pick"><option value="">＋ 天引きを追加（この月だけ）</option>' + rest.map(function (it) {
          return '<option value="' + escapeHtml(it.name) + '">' + escapeHtml(it.name) + '（' + (it.kind === '1回あたり' ? '1回 ' : '月額 ') + yen(it.amount) + '）</option>';
        }).join('') + '</select>' : '';
    if ($('dm-ded-pick')) $('dm-ded-pick').onchange = function () {
      const it = rest.find(function (x) { return x.name === $('dm-ded-pick').value; });
      if (!it) return;
      const once = it.kind === '1回あたり';
      $('dm-ded-list').insertAdjacentHTML('beforeend', dedRow({ item: it.name, kind: it.kind, unit: it.amount, count: once ? 1 : null, amount: once ? 0 : it.amount, once: true }));
      drawAdd();
      const ins = $('dm-ded-list').querySelectorAll('.dm-in');
      ins[ins.length - 1].focus();
    };
  };
  drawAdd();
  $('ded-dialog').hidden = false;
}
$('dm-close').onclick = function () { $('ded-dialog').hidden = true; };
$('dm-save').onclick = function () {
  const values = Array.prototype.map.call($('dm-rows').querySelectorAll('.dm-row'), function (row) {
    const v = row.querySelector('.dm-in').value;
    return row.dataset.kind === '1回あたり' ? { item: row.dataset.item, count: v } : { item: row.dataset.item, amount: v };
  });
  const alwValues = Array.prototype.map.call($('dm-alw-rows').querySelectorAll('.dm-alw'), function (row) {
    return { item: row.dataset.item, amount: row.querySelector('.dm-in').value };
  }).concat(Array.prototype.map.call($('dm-once').querySelectorAll('.alw-line'), function (l) {
    return { item: l.querySelector('.alw-name').value.trim(), amount: l.querySelector('.alw-amt').value };
  }));
  const filter = { month: $('f-month').value, location: $('f-location').value, member: $('f-member').value };
  const base = { month: filter.month, member: dmPerson.member, filter: filter };
  const saveDed = values.length ? call('adminSaveDeductionMonth', admin.name, admin.pin, Object.assign({ values: values }, base)) : Promise.resolve(null);
  saveDed.then(function (res) {
    return call('adminSaveAllowanceMonth', admin.name, admin.pin, Object.assign({ values: alwValues }, base));
  }).then(function (res) {
    $('ded-dialog').hidden = true;
    toast(dmPerson.member + ' さんの手当・天引きを保存しました');
    if (res) renderPayroll(res);
  }).catch(showError);
};

// 「手当・天引きを入力」の中の、社会保険料と源泉所得税（この月だけ手で入れられる）
function taxMonthRows(p) {
  const t = p.tax || {}, s = p.social || { usual: 0, amount: 0, changed: false };
  if (t.status === 'before') return '<p class="note">源泉所得税・社会保険料は、' + escapeHtml(String(p.taxStart || '').replace('-', '年')) + '月の勤務分から引きます（マスタ管理の「会社の情報」で変えられます）。</p>';
  const kind = (t.table === 'day' ? '日額表・' : t.table === 'week' ? '日額表（週ごと）・' : '') + (t.kind === '甲' ? '甲欄・扶養親族等' + t.dep + '人' : t.kind === '乙' ? '乙欄' : t.kind === '丙' ? '丙欄' : t.kind === 'なし' ? '引かない設定' : '区分が未設定');
  const auto = t.status === 'ok' ? '自動計算 ' + yen(t.manual ? 0 : t.amount) : t.status === 'manual' ? '手入力中' : '自動計算なし';
  return '<div class="pc-cap">社会保険料・源泉所得税</div>' +
    '<div class="dm-row" data-item="【自動】社会保険料" data-kind="月額"><div><b>社会保険料</b><br><span class="note">毎月 ' + yen(s.usual) + '</span></div>' +
    '<label>この月だけの金額（空欄＝' + yen(s.usual) + '）<input type="number" min="0" inputmode="numeric" class="dm-in" value="' + (s.changed ? s.amount : '') + '"></label></div>' +
    '<div class="dm-row" data-item="【自動】源泉所得税" data-kind="月額"><div><b>源泉所得税</b><br><span class="note">' + kind + '<br>' + (t.base === null ? '全拠点の給与の合計で計算' : '課税対象額 ' + yen(t.base || 0)) + (t.bonus ? '　賞与 ' + yen(t.bonus) : '') + '</span></div>' +
    '<label>この月だけ手で入れる（空欄＝' + auto + '）<input type="number" min="0" inputmode="numeric" class="dm-in" value="' + (t.manual ? t.amount : '') + '"></label></div>' +
    (p.taxWarn ? '<p class="note">⚠️ ' + escapeHtml(p.taxWarn) + '</p>' : '');
}

// 給料の表の1行
// 0 の数字を目立たなくする（見た目だけ「—」にする。文字は残すので、CSV には 0 のまま出る）
function zYen(n) { return Number(n) ? yen(n) : '<span class="zero">' + yen(n) + '</span>'; }
function zText(t) { return /^0(時間|日|分)?$/.test(String(t)) ? '<span class="zero">' + t + '</span>' : t; }
function payRowHtml(r, o) {
  o = o || { first: true };
  const md = function (d) { return Number(d.slice(5, 7)) + '/' + Number(d.slice(8)); };
  const pay = r.periods && r.periods.length > 1 ? r.periods.map(function (p, i) {
    return '<span class="pay-period">' + p.payType + ' ' + yen(p.amount) + '（' + (i === 0 ? '〜' + md(p.to) : i === r.periods.length - 1 ? md(p.from) + '〜' : md(p.from) + '〜' + md(p.to)) + '）</span>';
  }).join('') : r.payType === '月給' ? '月給 ' + yen(r.amount) + '<span class="off">時間単価 ' + yen(r.rate) + '</span>' : r.payType + ' ' + yen(r.amount);
  const off = function (on) { return on ? '' : '<span class="off">割増なし</span>'; };
  const m = escapeHtml(r.member);
  // 月給（固定給）の人の金額は、オーナーだけが見られる：日数と時間だけ出す
  if (r.masked) {
    const nm = o.first ? '<span class="pay-name"><b>' + m + '</b></span>' + (o.multi ? '<span class="multi-tag csv-skip">かけもち</span>' : '') : '<span class="pay-more csv-skip">└ 同じ人</span><span hidden>' + m + '</span>';
    return '<tr class="' + (o.cls || '') + '" data-member="' + m + '"><td>' + nm + '</td><td>' + escapeHtml(r.location) + '</td><td>' + r.payType + '<span class="off">金額は非公開</span></td><td>' +
      zText(r.days + '日') + '</td><td>' + zText(r.work) + '</td><td>' + zText(r.overtimeTime) + '</td><td>' + zText(r.nightTime) + '</td><td>—</td><td>—</td><td>—</td><td><b>—</b></td>' + (o.net || '<td></td><td></td><td></td>') + '</tr>';
  }
  // 名前の欄：チェックと「明細」は、その人の最初の行に。かけもちの人には印を付ける
  let name;
  if (o.first) {
    name = '<label class="pay-name"><input type="checkbox" class="pick" value="' + m + '"><b>' + m + '</b></label><button class="mini slip" data-member="' + m + '">明細</button>' +
      (o.multi ? '<span class="multi-tag csv-skip">かけもち</span>' : '') +
      (o.multi && o.allSum !== undefined ? '<span class="off csv-skip">' + o.n + '拠点の合計 ' + yen(o.allSum) + '</span>' : '');
  } else {
    name = '<span class="pay-more csv-skip">└ 同じ人</span><span hidden>' + m + '</span>';
  }
  return '<tr class="' + (o.cls || '') + '" data-member="' + m + '"><td>' + name + '</td><td>' + escapeHtml(r.location) + '</td><td>' + pay + '</td><td>' +
    zText(r.days + '日') + '</td><td>' + zText(r.work) + '</td><td>' + zText(r.overtimeTime) + off(r.overtimeOn) + '</td><td>' + zText(r.nightTime) + off(r.nightOn) +
    '</td><td>' + zYen(r.base) + (r.minus ? '<span class="off">特別手当のマイナス ' + yen(r.minus) + ' を引いた額</span>' : '') + '</td><td>' + zYen(r.overtimePay) + '</td><td>' + zYen(r.nightPay) + '</td><td><b>' + zYen(r.total) + '</b></td>' + (o.net || '<td></td><td></td><td></td>') + '</tr>';
}

// 給料の表の出し方（拠点ごと／人ごと）。選んだものは、その端末が覚える
const PAY_VIEW_KEY = 'kintai-pay-view';
let lastPayRows = null;
function payView() { return localStorage.getItem(PAY_VIEW_KEY) === 'person' ? 'person' : 'loc'; }
Array.prototype.forEach.call(document.querySelectorAll('#pay-view button'), function (b) {
  b.onclick = function () {
    try { localStorage.setItem(PAY_VIEW_KEY, b.dataset.view); } catch (e) {}
    if (lastPayRows) { renderPayroll(lastPayRows); filterPayRows(); }
  };
});

// 打刻の一覧を表に出す
function renderRecords(list) {
  window._records = list;
  $('record-body').innerHTML = list.length ? list.map(function (r, i) {
    const edited = r.method !== '打刻' ? '<span class="edited">' + escapeHtml(r.method + '（' + r.by + '）') + '</span>' : '';
    return '<tr><td>' + r.date + '</td><td>' + r.time + edited + '</td><td>' + escapeHtml(r.member) + '</td><td>' +
      escapeHtml(r.location) + '</td><td>' + r.type + '</td><td>' +
      '<button class="mini btn-edit" data-i="' + i + '">修正</button>' +
      '<button class="mini btn-del" data-i="' + i + '">取消</button></td></tr>';
  }).join('') : '<tr><td colspan="6">この条件の打刻はありません</td></tr>';
  bindRowButtons();
}

// 表の「修正」「取消」ボタンに処理をつなぐ
function bindRowButtons() {
  Array.prototype.forEach.call($('record-body').querySelectorAll('.btn-edit'), function (b) {
    b.onclick = function () { openDialog(window._records[b.dataset.i]); };
  });
  Array.prototype.forEach.call($('record-body').querySelectorAll('.btn-del'), function (b) {
    b.onclick = function () { cancelRecord(window._records[b.dataset.i]); };
  });
}

// 「打刻」のボタンに出す数（打刻忘れの報告 ＋ まだ確認していない自動退勤）
const navAlert = { reports: 0, autoOuts: 0 };
function showNavAlert() {
  const n = navAlert.reports + navAlert.autoOuts;
  $('nav-records-alert').hidden = !n;
  $('nav-records-alert').textContent = n || '';
  $('nav-records-alert').title = n ? [navAlert.reports ? 'スタッフから打刻忘れの報告が ' + navAlert.reports + ' 件' : '', navAlert.autoOuts ? '退勤忘れの自動退勤が ' + navAlert.autoOuts + ' 件' : ''].filter(Boolean).join('、') + 'あります' : '';
}

// 退勤忘れで、締め時間に自動退勤になった打刻（管理者の確認待ち）
function renderAutoOuts(list) {
  const nav = document.querySelector('#admin-nav button.on');
  $('autoouts-card').dataset.empty = list.length ? '0' : '1';
  $('autoouts-card').hidden = !list.length || (nav && nav.dataset.sec !== 'records');
  navAlert.autoOuts = list.length;
  showNavAlert();
  $('autoouts-card').innerHTML = '<h2>⏰ 退勤忘れで、自動退勤になった人がいます</h2><ul class="report-list">' + list.map(function (r, i) {
    return '<li><b>' + escapeHtml(r.member) + '</b>（' + escapeHtml(r.location) + '）出勤 ' + escapeHtml(r.inText || '？') + ' → 自動退勤 ' + escapeHtml(r.outText) +
      '<button class="mini btn-edit ao-edit" data-i="' + i + '">退勤の時間を直す</button><button class="mini ao-ok" data-i="' + i + '">このままでよい</button></li>';
  }).join('') + '</ul><p>退勤の打刻がないまま、拠点の「勤怠の締め時間」をこえたので、締め時間で退勤にしてあります。このままだと締め時間まで働いたことになるので、本人に聞いて、実際の退勤時間に直してください。</p>';
  Array.prototype.forEach.call($('autoouts-card').querySelectorAll('.ao-edit'), function (b) {
    b.onclick = function () { openDialog(list[b.dataset.i]); };
  });
  Array.prototype.forEach.call($('autoouts-card').querySelectorAll('.ao-ok'), function (b) {
    b.onclick = function () {
      const r = list[b.dataset.i];
      if (!confirm(r.member + ' さんの退勤を ' + r.outText + ' のままにします。よろしいですか？')) return;
      call('adminConfirmAutoOut', admin.name, admin.pin, r.id).then(function (rest) {
        toast(r.member + ' さんの自動退勤を確認済みにしました');
        renderAutoOuts(rest);
      }).catch(showError);
    };
  });
}

// スタッフからの打刻忘れの報告
function renderReports(list) {
  const nav = document.querySelector('#admin-nav button.on');
  $('reports-card').dataset.empty = list.length ? '0' : '1';
  $('reports-card').hidden = !list.length || (nav && nav.dataset.sec !== 'records');
  navAlert.reports = list.length;
  showNavAlert();
  $('reports-card').innerHTML = '<h2>📨 スタッフから打刻忘れの報告があります</h2><ul class="report-list">' + list.map(function (r, i) {
    return '<li><b>' + escapeHtml(r.member) + '</b>（' + escapeHtml(r.location) + '）' + escapeHtml(r.text) +
      (r.note ? '<br><span class="note">本人のメモ：' + escapeHtml(r.note) + '</span>' : '') + '<span class="note">　報告 ' + escapeHtml(r.time) + '</span>' +
      '<button class="mini btn-edit rp-done" data-i="' + i + '">直したので対応済みにする</button></li>';
  }).join('') + '</ul><p>下の打刻の一覧で「修正」「＋ 打刻を追加」で直してから、「対応済みにする」を押してください（本人にお知らせが届きます）。</p>';
  Array.prototype.forEach.call($('reports-card').querySelectorAll('.rp-done'), function (b) {
    b.onclick = function () {
      const r = list[b.dataset.i];
      call('adminResolveReport', admin.name, admin.pin, r.id).then(function (rest) {
        toast(r.member + ' さんの報告を対応済みにしました');
        renderReports(rest);
      }).catch(showError);
    };
  });
}

// 退勤の押し忘れがあれば、上に知らせる
function renderForgotten(list) {
  const nav = document.querySelector('#admin-nav button.on');
  $('forgotten').dataset.empty = list.length ? '0' : '1';
  $('forgotten').hidden = !list.length || (nav && nav.dataset.sec !== 'records');
  $('forgotten').innerHTML = '<h2>⚠️ 確認が必要な打刻があります</h2><ul>' + list.map(function (f) {
    return '<li>' + f.start + '　' + escapeHtml(f.member) + '（' + escapeHtml(f.location) + '）：' + escapeHtml(f.message) + '</li>';
  }).join('') + '</ul><p>このままだと勤務時間が正しく計算されません。「修正」「取消」「＋ 打刻を追加」で直してください。</p>';
}

// 追加・修正のフォームを開く（r がなければ追加）
function openDialog(r) {
  editingId = r ? r.id : null;
  $('dialog-title').textContent = r ? '打刻を修正' : '打刻を追加';
  $('d-location').innerHTML = options(adminInfo.locations);
  $('d-location').value = r ? r.location : ($('f-location').value || $('d-location').value);
  // メンバーは、その拠点のスタッフだけ（拠点を変えたら出し直す）
  $('d-member').innerHTML = '';
  fillMemberSelect('d-member', $('d-location').value, r ? r.member : '');
  if (!r) { const w = $('f-member').value; if (w && membersOf($('d-location').value).indexOf(w) >= 0) $('d-member').value = w; }
  editOrig = r ? { member: r.member, location: r.location } : null;   // 直す前の人・拠点（変えたかどうかを見る）
  $('d-location').onchange = function () { fillMemberSelect('d-member', $('d-location').value, r ? r.member : ''); if (r) updateEditPreview(); };
  $('d-member').onchange = function () { if (r) updateEditPreview(); };
  $('d-time').value = r ? r.input : nowInput();
  $('d-type').value = r ? r.type : '退勤';
  // 追加のときは、1日分（出勤・休憩・退勤）をまとめて入れる形にする
  // 修正のときは、その勤務（出勤〜退勤）の打刻をまとめて直す形にする
  $('d-one').hidden = true;
  $('d-day').hidden = !!r;
  $('d-multi').hidden = !r;
  if (r) {
    $('d-rows').innerHTML = '';
    addEditRow(r, true);   // まず押した1件を出しておき、同じ勤務の打刻が読めたら入れかえる
    updateEditPreview();
    const id = r.id;
    call('adminRecordDay', admin.name, admin.pin, id).then(function (day) {
      if (editingId !== id || $('record-dialog').hidden) return;
      $('d-rows').innerHTML = '';
      day.records.forEach(function (x) { addEditRow(x, String(x.id) === String(id)); });
      updateEditPreview();
    }).catch(showError);
  }
  if (!r) {
    $('d-date').value = nowInput().slice(0, 10);
    $('d-in').value = '';
    $('d-out').value = '';
    $('d-breaks').innerHTML = '';
    addBreakRow();
    updateDayPreview();
  }
  $('d-memo').value = r ? (r.memo || '') : '';
  $('record-dialog').hidden = false;
}

let editOrig = null;
// まとめて直す画面の1行（x があれば今ある打刻、なければ足す行）
function addEditRow(x, focus) {
  const div = document.createElement('div');
  div.className = 'd-row' + (focus ? ' d-row-on' : '') + (x ? '' : ' d-row-new');
  if (x) { div.dataset.id = x.id; div.dataset.type = x.type; div.dataset.input = x.input; }
  const last = $('d-rows').lastElementChild;
  const input = x ? x.input : (last ? last.querySelector('.d-rt').value : nowInput());
  div.innerHTML = '<select class="d-ry">' + ['出勤', '休憩開始', '休憩終了', '退勤'].map(function (t) { return '<option>' + t + '</option>'; }).join('') + '</select>' +
    '<input class="d-rt" type="datetime-local">' +
    (x ? '<label class="check"><input class="d-rc" type="checkbox"> 取消</label>' : '<button type="button" class="mini d-rx">やめる</button>');
  div.querySelector('.d-ry').value = x ? x.type : '退勤';
  div.querySelector('.d-rt').value = input;
  if (!x) div.querySelector('.d-rx').onclick = function () { div.remove(); updateEditPreview(); };
  $('d-rows').appendChild(div);
  return div;
}

// まとめて直す画面の中身 → { rows: 送る形, changes: 変わるところの説明, error }
function readEditRows() {
  const rows = [], changes = [];
  let error = '';
  Array.prototype.forEach.call($('d-rows').querySelectorAll('.d-row'), function (div) {
    const id = div.dataset.id || '', type = div.querySelector('.d-ry').value, input = div.querySelector('.d-rt').value;
    const cancel = !!(div.querySelector('.d-rc') && div.querySelector('.d-rc').checked);
    const hm = function (v) { return v.slice(5, 10).replace('-', '/') + ' ' + v.slice(11); };
    div.classList.toggle('d-row-cancel', cancel);
    if (!cancel && !input) error = '日時が空の行があります。';
    if (cancel) changes.push('取消：' + div.dataset.type + ' ' + hm(div.dataset.input));
    else if (!id) changes.push('追加：' + type + ' ' + hm(input || ''));
    else if (type !== div.dataset.type || input !== div.dataset.input) changes.push('修正：' + div.dataset.type + ' ' + hm(div.dataset.input) + ' → ' + type + ' ' + hm(input || ''));
    rows.push({ id: id, type: type, input: input, cancel: cancel });
  });
  // 拠点・メンバーを変えたとき（この勤務の打刻が、まとめて移る）
  if (editOrig && rows.some(function (x) { return x.id && !x.cancel; })) {
    const loc = $('d-location').value, mem = $('d-member').value;
    if (!mem) error = 'メンバーを選んでください。';
    if (loc !== editOrig.location) changes.unshift('修正：拠点 ' + editOrig.location + ' → ' + loc + '（この勤務の打刻をまとめて移します）');
    if (mem && mem !== editOrig.member) changes.unshift('修正：メンバー ' + editOrig.member + ' さん → ' + mem + ' さん（この勤務の打刻をまとめて移します）');
  }
  return { rows: rows, changes: changes, error: error };
}

function updateEditPreview() {
  const r = readEditRows();
  $('d-multi-preview').textContent = r.changes.length ? '変わるところ：' + r.changes.join('、') : '（まだ何も変えていません）';
}

// 休憩の入力欄を1組足す
function addBreakRow() {
  const n = $('d-breaks').children.length + 1;
  const div = document.createElement('div');
  div.className = 'd-break';
  div.innerHTML = '<label>休憩' + (n > 1 ? n : '') + ' 開始<input type="time" class="d-bs"></label><label>休憩' + (n > 1 ? n : '') + ' 終了<input type="time" class="d-be"></label>';
  $('d-breaks').appendChild(div);
}

// 1日分の入力を、送る形にする → { items: [{ type, input }], error, nextDay: [種類] }
// 前の時刻より早い時刻は、翌日として扱う（夜勤）
function dayPunchItems(date, inTime, breaks, outTime) {
  const seq = [];
  if (inTime) seq.push({ type: '出勤', t: inTime });
  for (let i = 0; i < breaks.length; i++) {
    const b = breaks[i];
    // 片方だけでもよい（休憩終了だけ押し忘れた、など）
    if (b.start) seq.push({ type: '休憩開始', t: b.start });
    if (b.end) seq.push({ type: '休憩終了', t: b.end });
  }
  if (outTime) seq.push({ type: '退勤', t: outTime });
  if (!seq.length) return { error: '時刻を1つ以上入れてください。' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return { error: '日付を入れてください。' };
  const p = function (n) { return String(n).padStart(2, '0'); };
  let day = new Date(date + 'T00:00:00'), prev = '';
  const nextDay = [];
  const items = [];
  for (let i = 0; i < seq.length; i++) {
    const s = seq[i];
    if (prev && s.t === prev) return { error: s.type + ' の時刻が、前の打刻と同じです。' };
    if (prev && s.t < prev) day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
    const d = day.getFullYear() + '-' + p(day.getMonth() + 1) + '-' + p(day.getDate());
    if (d !== date) nextDay.push(s.type + ' ' + (day.getMonth() + 1) + '/' + day.getDate() + ' ' + s.t);
    items.push({ type: s.type, input: d + 'T' + s.t });
    prev = s.t;
  }
  return { items: items, nextDay: nextDay };
}

function readDayPunch() {
  const breaks = Array.prototype.map.call($('d-breaks').querySelectorAll('.d-break'), function (b) {
    return { start: b.querySelector('.d-bs').value, end: b.querySelector('.d-be').value };
  });
  return dayPunchItems($('d-date').value, $('d-in').value, breaks, $('d-out').value);
}

// 入れた内容を、保存の前に言葉で見せる（翌日になる打刻があれば知らせる）
function updateDayPreview() {
  const r = readDayPunch();
  $('d-preview').textContent = r.error ? '' : '追加する打刻：' + r.items.map(function (i) { return i.type + ' ' + i.input.slice(11); }).join(' → ') +
    (r.nextDay.length ? '　⚠️ 前の時刻より早いので、翌日の打刻にします：' + r.nextDay.join('、') : '');
}

// 今の日時を、日時入力欄の形（2026-12-16T21:00）にする
function nowInput() {
  const d = new Date();
  const p = function (n) { return String(n).padStart(2, '0'); };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
}

// フォームの内容を保存する
function saveRecord() {
  if (window._saving) return;
  window._saving = true;
  $('d-save').disabled = true;
  const done = function () { window._saving = false; $('d-save').disabled = false; };
  if (!editingId) {   // 追加：1日分をまとめて
    const day = readDayPunch();
    if (!$('d-member').value) { done(); return toast('メンバーを選んでください', true); }
    if (day.error) { done(); return toast(day.error, true); }
    // 保存の前に、追加する打刻を見せて確かめる
    const hm = function (v) { return Number(v.slice(5, 7)) + '/' + Number(v.slice(8, 10)) + ' ' + v.slice(11); };
    askConfirm({
      title: '本当に追加しますか？',
      lead: $('d-member').value + ' さん（' + $('d-location').value + '）に、次の打刻を追加します。',
      lines: day.items.map(function (i) { return '追加：' + i.type + ' ' + hm(i.input); }),
      note: (day.nextDay.length ? '前の時刻より早い打刻は、翌日の打刻として入ります。' : '') + '給料の計算にも入ります。',
      ok: '追加する',
    }).then(function (yes) {
      if (!yes) { done(); return; }
      call('adminSaveRecords', admin.name, admin.pin, { member: $('d-member').value, location: $('d-location').value, memo: $('d-memo').value, items: day.items }).then(function (res) {
        done();
        $('record-dialog').hidden = true;
        toast(res.added ? res.added + '件の打刻を追加しました' + (res.skipped ? '（' + res.skipped + '件は、同じ打刻がもうありました）' : '') : '同じ打刻がもう入っています（追加しませんでした）');
        loadRecords();
      }).catch(function (e) { done(); showError(e); });
    });
    return;
  }
  // 修正：その勤務の打刻をまとめて
  const ed = readEditRows();
  if (ed.error) { done(); return toast(ed.error, true); }
  if (!ed.changes.length) { done(); $('record-dialog').hidden = true; return toast('変えたところはありませんでした'); }
  const cancels = ed.rows.filter(function (x) { return x.cancel; }).length;
  // 保存の前に、変わるところを見せて確かめる
  askConfirm({
    title: cancels ? '本当に修正・取消しますか？' : '本当に修正しますか？',
    lead: (editOrig ? editOrig.member + ' さん（' + editOrig.location + '）' : $('d-member').value + ' さん（' + $('d-location').value + '）') + 'の打刻を、次のように変えます。',
    lines: ed.changes,
    note: '給料の計算も、この内容に合わせて変わります。',
    ok: cancels ? '修正・取消する' : '修正する',
  }).then(function (yes) {
    if (!yes) { done(); return; }
    sendEditRecords(ed, done);
  });
}
function sendEditRecords(ed, done) {
  call('adminEditRecords', admin.name, admin.pin, { member: $('d-member').value, location: $('d-location').value, memo: $('d-memo').value, rows: ed.rows }).then(function (c) {
    done();
    $('record-dialog').hidden = true;
    const parts = [];
    if (c.edited) parts.push('修正 ' + c.edited + '件');
    if (c.added) parts.push('追加 ' + c.added + '件');
    if (c.cancelled) parts.push('取消 ' + c.cancelled + '件');
    toast(parts.length ? '保存しました（' + parts.join('・') + '）' : '変えたところはありませんでした');
    loadRecords();
  }).catch(function (e) { done(); showError(e); });
}

// 打刻を取り消す（確認してから）
function cancelRecord(r) {
  askConfirm({
    title: '本当に取り消しますか？',
    lead: r.member + ' さん（' + r.location + '）の打刻を取り消します。',
    lines: ['取消：' + r.type + ' ' + r.date + ' ' + r.time],
    note: '取り消した打刻は、給料の計算から外れます。',
    ok: '取り消す',
  }).then(function (yes) {
    if (!yes) return;
    call('adminCancelRecord', admin.name, admin.pin, r.id).then(function () {
      toast('取り消しました');
      loadRecords();
    }).catch(showError);
  });
}

// 確認の画面（「やめる」か、赤いボタンで進むかを選ぶ）。進むなら true
function askConfirm(o) {
  return new Promise(function (resolve) {
    $('aq-title').textContent = o.title;
    $('aq-lead').textContent = o.lead || '';
    $('aq-lines').innerHTML = (o.lines || []).map(function (l) {
      const kind = l.indexOf('取消') === 0 ? 'del' : l.indexOf('追加') === 0 || l.indexOf('残す') === 0 ? 'add' : 'fix';
      return '<li class="aq-' + kind + '">' + escapeHtml(l) + '</li>';
    }).join('');
    $('aq-note').textContent = o.note || '';
    $('aq-ok').textContent = o.ok || 'はい';
    const close = function (yes) { $('ask-dialog').hidden = true; $('aq-ok').onclick = $('aq-no').onclick = null; resolve(yes); };
    $('aq-ok').onclick = function () { close(true); };
    $('aq-no').onclick = function () { close(false); };
    $('ask-dialog').hidden = false;
    $('aq-no').focus();   // まちがって Enter を押しても、進まないように
  });
}

// 管理者のログアウト
function adminLogout() {
  localStorage.removeItem(ADMIN_KEEP_KEY);
  admin = null;
  adminInfo = null;
  masterData = null;   // 前の管理者の登録データを残さない
  sideGuideOn = false; updateSideGuide();   // 横の説明もしまう
  ['record-dialog', 'shift-dialog', 'staff-dialog', 'adm-dialog', 'pdf-dialog', 'slip-dialog'].forEach(function (id) { $(id).hidden = true; });
  openAdminLogin();
}

// 管理者まわりのボタンに処理をつなぐ
$('admin-login-btn').onclick = onAdminLogin;
$('admin-pin').onkeydown = function (e) { if (e.key === 'Enter') onAdminLogin(); };
$('admin-pin2').onkeydown = function (e) { if (e.key === 'Enter') onAdminLogin(); };
$('admin-name').onchange = updateAdminLoginMode;
$('admin-logout-btn').onclick = adminLogout;
$('f-month').onchange = reloadForFilter;
$('cal-short').onchange = function () {
  localStorage.setItem(SHORT_NAME_KEY, $('cal-short').checked ? '1' : '0');
  renderAdminShifts(adminShiftList);
};

// 月を選ぶ欄（年と月を別べつに選ぶ。◀ ▶ で前後の月へ。来年より先も選べる）
function syncMonthPick() {
  const v = $('f-month').value, y = Number(v.slice(0, 4)), m = Number(v.slice(5, 7));
  const now = new Date().getFullYear();
  let html = '';
  for (let i = Math.min(y, now - 5); i <= Math.max(y, now + 5); i++) html += '<option value="' + i + '"' + (i === y ? ' selected' : '') + '>' + i + '年</option>';
  $('fm-year').innerHTML = html;
  html = '';
  for (let i = 1; i <= 12; i++) html += '<option value="' + i + '"' + (i === m ? ' selected' : '') + '>' + i + '月</option>';
  $('fm-mon').innerHTML = html;
}
function setMonth(v) {
  if (!/^\d{4}-\d{2}$/.test(v) || v === $('f-month').value) return;
  $('f-month').value = v;
  syncMonthPick();
  reloadForFilter();
}
$('fm-prev').onclick = function () { setMonth(shiftMonth($('f-month').value, -1)); };
$('fm-next').onclick = function () { setMonth(shiftMonth($('f-month').value, 1)); };
$('fm-year').onchange = $('fm-mon').onchange = function () { setMonth($('fm-year').value + '-' + ('0' + $('fm-mon').value).slice(-2)); };
$('f-location').onchange = function () { fillMemberFilter(); reloadForFilter(); };
$('f-member').onchange = reloadForFilter;
$('add-record-btn').onclick = function () { openDialog(null); };
$('d-cancel').onclick = function () { $('record-dialog').hidden = true; };
$('d-save').onclick = saveRecord;
$('d-break-add').onclick = function () { addBreakRow(); };
$('d-row-add').onclick = function () { addEditRow(null); updateEditPreview(); };
$('d-multi').addEventListener('input', updateEditPreview);
$('d-multi').addEventListener('change', updateEditPreview);
$('d-day').addEventListener('input', updateDayPreview);
$('s-save').onclick = saveShift;
$('s-delete').onclick = deleteShift;
$('s-close').onclick = function () { $('shift-dialog').hidden = true; };
$('s-to-leave').onclick = function () {
  $('shift-dialog').hidden = true;
  openLeaveDialog(null, $('s-date').value, $('s-member').value);
};

// ---------- 休暇（人ごと・日ごと。備考は自由記入。シフトの人数には数えない） ----------

let editingLeave = null;

// 時間帯の表の上に出す、その日の休暇の人
function dayLeavesHtml(date) {
  const list = adminLeaveList.filter(function (l) { return l.date === date; });
  if (!list.length) return '';
  return '<div class="day-leaves">🌴 休暇：' + list.map(function (l) {
    return '<button class="day-leave" data-id="' + escapeHtml(l.id) + '" title="押すと直せます">' + escapeHtml(l.member) + (l.memo ? '<small>（' + escapeHtml(l.memo) + '）</small>' : '') + '</button>';
  }).join('') + '</div>';
}

// 休暇の入力画面を開く（l があれば直す。なければ追加）
function openLeaveDialog(l, date, member) {
  editingLeave = l || null;
  $('lv-title').textContent = l ? '休暇を直す' : '休暇を入れる';
  // メンバーは、いま見ている拠点のスタッフだけ
  $('lv-member').innerHTML = '';
  fillMemberSelect('lv-member', shiftLocation, l ? l.member : '');
  if (!l) { const w = member || $('f-member').value; if (w && membersOf(shiftLocation).indexOf(w) >= 0) $('lv-member').value = w; }
  $('lv-from').value = l ? l.date : (date || selectedDay || '');
  $('lv-to').value = l ? l.date : (date || selectedDay || '');
  $('lv-to-wrap').hidden = !!l;
  $('lv-memo').value = l ? l.memo : '';
  $('lv-delete').hidden = !l;
  $('leave-dialog').hidden = false;
}

// 休暇を保存する。その日にシフトがあれば、確かめてから入れる
function saveLeave() {
  const data = { member: $('lv-member').value, from: $('lv-from').value, to: editingLeave ? $('lv-from').value : $('lv-to').value, memo: $('lv-memo').value };
  if (editingLeave) data.id = editingLeave.id;
  if (!data.member) return toast('メンバーを選んでください', true);
  if (!data.from) return toast('日付を入れてください', true);
  const send = function (d) { return call('adminSaveLeave', admin.name, admin.pin, d); };
  send(data).catch(function (e) {
    const mark = '【シフトあり】';
    if (String(e.message).indexOf(mark) !== 0) throw e;
    if (!confirm('⚠️ ' + e.message.slice(mark.length) + '\n\nシフトはそのまま残ります。それでも休暇を入れますか？')) throw new Error('休暇は入れませんでした');
    return send(Object.assign({}, data, { force: true }));
  }).then(function (r) {
    $('leave-dialog').hidden = true;
    toast(editingLeave ? '休暇を直しました' : (r.added ? data.member + ' さんの休暇を ' + r.added + '日入れました' : '休暇の備考を直しました'));
    loadShifts();
  }).catch(showError);
}
$('lv-save').onclick = saveLeave;
$('lv-close').onclick = function () { $('leave-dialog').hidden = true; };
$('lv-delete').onclick = function () {
  if (!editingLeave || !confirm(editingLeave.member + ' さんの ' + editingLeave.date.slice(5).replace('-', '/') + ' の休暇を消しますか？')) return;
  call('adminDeleteLeave', admin.name, admin.pin, editingLeave.id).then(function () {
    $('leave-dialog').hidden = true;
    toast('休暇を消しました');
    loadShifts();
  }).catch(showError);
};
$('lv-from').addEventListener('change', function () { if (!$('lv-to').value || $('lv-to').value < $('lv-from').value) $('lv-to').value = $('lv-from').value; });

// パソコン用の管理画面を開いたら、24時間以内にログインしていればそのまま入る。なければログイン画面
(function startAdmin() {
  const saved = savedAdminLogin();
  if (!saved) return openAdminLogin();
  call('adminLogin', saved.name, saved.pin).then(function (info) {
    admin = { name: saved.name, pin: saved.pin };
    adminInfo = applyLocOrder(info);
    showAdmin();
  }).catch(function (e) {   // 暗証番号がリセットされた・管理者から外れたなど
    if (e && e.network) showError(e);   // つながらなかっただけのときは、ログインの記録は消さない（開き直せばそのまま入れる）
    else localStorage.removeItem(ADMIN_KEEP_KEY);
    openAdminLogin();
  });
})();

// ---------- 給料：名前で探す・チェックした人の明細 ----------

// 検索に合わない人の行を隠す（給料の表と、天引きの表の両方）
function filterPayRows() {
  const q = $('pay-search').value.trim().replace(/[\s　]/g, '').toLowerCase();
  ['pay-body', 'net-body'].forEach(function (id) {
    Array.prototype.forEach.call($(id).querySelectorAll('tr[data-member]'), function (tr) {
      tr.hidden = !!q && tr.dataset.member.replace(/[\s　]/g, '').toLowerCase().indexOf(q) < 0;
    });
  });
  // 名前で探しているあいだは、拠点の見出しと小計はしまう（1人だけの拠点の小計が並ぶと見づらいため）
  Array.prototype.forEach.call(document.querySelectorAll('#pay-body .loc-sub, #net-body .loc-sub'), function (tr) { tr.hidden = !!q; });
  Array.prototype.forEach.call(document.querySelectorAll('#pay-body .loc-head, #net-body .loc-head'), function (tr) {
    let n = tr.nextElementSibling, any = false;
    while (n && n.dataset.member !== undefined && !n.classList.contains('loc-head')) { if (!n.hidden) any = true; n = n.nextElementSibling; }
    tr.hidden = !!q && !any;
  });
}
function pickedMembers() {
  return Array.prototype.filter.call($('pay-body').querySelectorAll('.pick'), function (c) { return c.checked; })
    .map(function (c) { return c.value; }).filter(function (m, i, a) { return a.indexOf(m) === i; });
}
function updatePicked() {
  const n = pickedMembers().length;
  $('payslip-picked-btn').disabled = !n;
  $('payslip-picked-btn').textContent = 'チェックした人の明細PDF' + (n ? '（' + n + '人）' : '');
}
$('pay-search').oninput = filterPayRows;
$('pick-all').onchange = function () {
  const on = this.checked;
  Array.prototype.forEach.call($('pay-body').querySelectorAll('.pick'), function (c) {
    if (!c.closest('tr').hidden) c.checked = on;   // 検索で隠れている人は選ばない
  });
  updatePicked();
};
$('payslip-picked-btn').onclick = function () { makePayslip('', pickedMembers()); };

// ---------- 給料：拠点ごとの人件費（月別） ----------

let laborData = null;
function yearOptions(sel, selected) {
  const y = new Date().getFullYear();
  const list = [];
  for (let i = y - 3; i <= y + 1; i++) list.push(String(i));
  sel.innerHTML = list.map(function (v) { return '<option' + (v === String(selected) ? ' selected' : '') + '>' + v + '</option>'; }).join('');
}
function loadLaborCost() {
  if (!can('pay_view')) return;
  if (!$('lc-year').options.length) yearOptions($('lc-year'), $('f-month').value.slice(0, 4));
  const keep = $('lc-loc').value;
  $('lc-loc').innerHTML = '<option value="">担当拠点の合計</option>' + adminInfo.locations.map(function (l) {
    return '<option' + (l === keep ? ' selected' : '') + '>' + escapeHtml(l) + '</option>';
  }).join('');
  $('lc-body').innerHTML = '<tr><td colspan="6">計算しています…</td></tr>';
  call('adminLaborCost', admin.name, admin.pin, $('lc-year').value).then(function (res) {
    laborData = res;
    renderLaborCost();
  }).catch(showError);
}
function renderLaborCost() {
  if (!laborData) return;
  $('lc-fixed-note').hidden = !laborData.fixedHidden;
  const loc = $('lc-loc').value;
  const list = laborData.locations.filter(function (l) { return !loc || l.location === loc; });
  const add = function (a, b) { return a === null ? b : b === null ? a : a + b; };
  const rows = [];
  for (let i = 0; i < 12; i++) {
    let cost = null, last = null, target = null, auto = false;
    list.forEach(function (l) { const m = l.months[i]; cost = add(cost, m.cost); last = add(last, m.lastYear); target = add(target, m.target); if (m.lastYearAuto) auto = true; });
    rows.push({ label: (i + 1) + '月', cost: cost, last: last, target: target, auto: auto });
  }
  const sum = rows.reduce(function (s, r) { return { cost: add(s.cost, r.cost), last: add(s.last, r.last), target: add(s.target, r.target) }; }, { cost: null, last: null, target: null });
  const money = function (v) { return v === null ? '—' : yen(v); };
  const ratio = function (a, b) {
    if (a === null || !b) return '<td>—</td>';
    const p = Math.round(a / b * 1000) / 10;
    return '<td class="' + (p > 100 ? 'over' : '') + '">' + p + '%</td>';
  };
  const line = function (r, cls) {
    return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td>' + r.label + '</td><td>' + money(r.cost) + '</td><td>' + money(r.last) + (r.auto ? '<small class="auto-tag">自動</small>' : '') + '</td>' +
      ratio(r.costVsLast === undefined ? r.cost : r.costVsLast, r.lastBase === undefined ? r.last : r.lastBase) + '<td>' + money(r.target) + '</td>' +
      ratio(r.costVsTarget === undefined ? r.cost : r.costVsTarget, r.targetBase === undefined ? r.target : r.targetBase) + '</tr>';
  };
  // 年間の比率は、人件費と前年実績（目標）の両方がある月だけで比べる
  const both = function (key) {
    return rows.filter(function (r) { return r.cost !== null && r[key] !== null; })
      .reduce(function (s, r) { return { cost: s.cost + r.cost, base: s.base + r[key] }; }, { cost: 0, base: 0 });
  };
  const bl = both('last'), bt = both('target');
  $('lc-body').innerHTML = rows.map(function (r) { return line(r); }).join('') + line({
    label: '年間', cost: sum.cost, last: sum.last, target: sum.target,
    costVsLast: bl.base ? bl.cost : null, costVsTarget: bt.base ? bt.cost : null, lastBase: bl.base, targetBase: bt.base,
  }, 'sum') + '<tr><td colspan="6" class="note">「自動」は、このアプリで計算した前の年の人件費です（マスタ管理で手で入れた金額があれば、そちらを使います）。年間の昨対比・目標比は、前年実績（目標）がある月だけで比べています。</td></tr>';
}
$('lc-year').onchange = loadLaborCost;
$('lc-loc').onchange = renderLaborCost;

// 特別手当・天引きの金額の変更履歴
function historyHtml(list) {
  if (!list.length) return '<div class="note">金額の変更履歴：まだありません</div>';
  return '<div><b>金額の変更履歴</b>（新しい順）</div>' + list.map(function (h) {
    return '<div>' + escapeHtml(h.time) + '　' + escapeHtml(h.kind) + '「' + escapeHtml(h.item) + '」' +
      (h.month === '基本' ? '基本の金額（全員）' : h.month === '毎月' ? '毎月の設定' : escapeHtml(h.month)) + '：' +
      escapeHtml(h.before) + ' → <b>' + escapeHtml(h.after) + '</b>　（' + escapeHtml(h.admin) + '）</div>';
  }).join('');
}

// 給料の「手当・天引きを入力」：この月だけの手当の1行（名前・金額・消す）
function addOnceLine(item, amount) {
  const div = document.createElement('div');
  div.className = 'alw-line';
  div.innerHTML = '<input type="text" class="alw-name" list="dm-alw-names" placeholder="例：冬のボーナス" value="' + escapeHtml(item || '') + '">' +
    '<input type="number" class="alw-amt" placeholder="金額（天引きは −）" value="' + (amount === '' || amount === undefined ? '' : amount) + '"> 円' +
    '<button type="button" class="mini btn-del alw-x">消す</button>';
  div.querySelector('.alw-x').onclick = function () { div.remove(); };
  $('dm-once').appendChild(div);
  return div;
}


// ---------- 月の表（左に名前、上に日にち。その日の表の下に出す） ----------
// 名前の右のカッコは、その月・その拠点のシフトの回数（未確定もふくむ。休暇はふくまない）
function renderMonthTable() {
  const box = $('a-month'), month = $('f-month').value;
  box.hidden = !shiftLocation || !month;
  if (box.hidden) return;
  const y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7));
  const last = new Date(y, m, 0).getDate();
  const days = [];
  for (let d = 1; d <= last; d++) days.push(month + '-' + String(d).padStart(2, '0'));
  const shifts = adminShiftList.filter(function (s) { return s.date.slice(0, 7) === month; });
  const leaves = adminLeaveList.filter(function (l) { return l.date.slice(0, 7) === month; });
  // 行の順：その拠点のスタッフの並び順（その日の表と同じ）。絞りこみ中や、並びにいない人は後ろに足す
  const names = ($('f-member').value ? [] : ((adminInfo.members || {})[shiftLocation] || [])).slice();
  shifts.concat(leaves).forEach(function (x) { if (names.indexOf(x.member) < 0) names.push(x.member); });
  const groups = (shiftRule && shiftRule.groups) || [];
  const t = function (v) { return v.replace(/^0/, '').replace(/:00$/, ''); };
  const dayClass = function (date) {
    const wd = new Date(date + 'T00:00:00').getDay();
    return (wd === 0 || holidayName(date) ? ' sun' : wd === 6 ? ' sat' : '') + (isClosedDay(shiftRule, date) ? ' closed' : '') + (date === selectedDay ? ' sel' : '');
  };
  const head = '<tr><th class="mt-name">名前（回数）</th>' + days.map(function (date) {
    const d = new Date(date + 'T00:00:00');
    return '<th class="mt-day' + dayClass(date) + '" data-date="' + date + '" title="' + escapeHtml(holidayName(date) || '') + '">' + d.getDate() + '<small>' + '日月火水木金土'[d.getDay()] + '</small></th>';
  }).join('') + '</tr>';
  const body = names.map(function (name) {
    const mine = shifts.filter(function (s) { return s.member === name; });
    const tent = mine.filter(function (s) { return s.status !== '確定'; }).length;
    const cells = days.map(function (date) {
      const list = mine.filter(function (s) { return s.date === date; }).sort(function (a, b) { return a.start < b.start ? -1 : 1; });
      const off = leaves.filter(function (l) { return l.member === name && l.date === date; });
      return '<td class="' + dayClass(date).trim() + '" data-date="' + date + '" data-member="' + escapeHtml(name) + '">' + list.map(function (s) {
        const g = groups.length ? groups.indexOf(s.task) : -2;
        // 本人のもとの希望（時間を変えて確定したとき）：確定の下に、薄い色で出す
        const wishText = s.wish ? '本人のもとの希望：' + (s.wish.allDay ? '終日OK（' : '') + shiftTimeText({ start: s.wish.start, end: s.wish.end }) + (s.wish.allDay ? '）' : '') : '';
        const wish = s.wish ? '<span class="mt-wish csv-skip" title="' + escapeHtml(wishText) + '">' + t(s.wish.start) + '<br>' + (s.wish.end <= s.wish.start ? '翌' : '') + t(s.wish.end) + '</span>' : '';
        return '<button type="button" class="mt-chip' + (s.status !== '確定' ? ' tentative' : '') + (g >= 0 ? ' g' + (g % 8) : g === -1 ? ' gx' : '') + '" data-id="' + s.id + '" title="' +
          escapeHtml(shiftTimeText(s) + '　' + s.status + (s.task ? '　' + s.task : '') + (s.memo ? '　' + s.memo : '') + (wishText ? '　' + wishText : '')) + '">' + t(s.start) + '<br>' + (s.end <= s.start ? '翌' : '') + t(s.end) + '</button>' + wish;
      }).join('') + off.map(function (l) {
        return '<span class="mt-leave" title="' + escapeHtml('休暇' + (l.memo ? '（' + l.memo + '）' : '')) + '">休</span>';
      }).join('') + '</td>';
    }).join('');
    return '<tr><th class="mt-name" title="' + escapeHtml(name + '　' + mine.length + '回' + (tent ? '（うち未確定 ' + tent + '）' : '')) + '">' + escapeHtml(name) +
      '<span class="mt-count">（' + mine.length + (tent ? '<small>・未' + tent + '</small>' : '') + '）</span></th>' + cells + '</tr>';
  }).join('');
  const foot = '<tr class="mt-total"><th class="mt-name">人数</th>' + days.map(function (date) {
    const n = shifts.filter(function (s) { return s.date === date; }).reduce(function (o, s) { o[s.member] = 1; return o; }, {});
    const c = Object.keys(n).length;
    return '<td class="' + dayClass(date).trim() + '" data-date="' + date + '">' + (c || '') + '</td>';
  }).join('') + '</tr>';
  box.innerHTML = '<h3>' + y + '年' + m + '月　' + escapeHtml(shiftLocation) + '　月の表</h3>' +
    '<div class="mt-scroll"><table class="mt">' + head + body + foot + '</table></div>' +
    '<p class="note">名前の右のカッコは、この月のシフトの回数です（未確定もふくみます。「未3」は、そのうち未確定が3回。休暇はふくみません）。しま模様は未確定、「休」は休暇です。確定の下の、うすい色の点線のマスは、本人のもとの希望の時間です（時間を変えて確定したとき）。日にちを押すと、上の表がその日に切りかわります。シフトを押すと、直せます。空いているマスを右クリック（スマホは長押し）すると、その人・その日にシフトや休暇を入れられます。</p>';
  const canEdit = can('shift_edit') || can('shift_confirm');
  box.querySelectorAll('[data-date]').forEach(function (el) {
    el.onclick = function (e) {
      const chip = e.target.closest('.mt-chip');
      if (chip && canEdit) {
        const s = adminShiftList.find(function (x) { return x.id === chip.dataset.id; });
        if (s) return openShiftDialog(s);
      }
      if (el.dataset.date === selectedDay) return;
      const left = box.querySelector('.mt-scroll').scrollLeft;
      selectedDay = el.dataset.date;
      renderAdminShifts(adminShiftList);
      $('a-month').querySelector('.mt-scroll').scrollLeft = left;   // 横の位置はそのまま
    };
  });
  // 右クリック（スマホは長押し）：空いているマスは、その人・その日のシフトや休暇を入れる。シフトの上は、いつものメニュー
  if (canEdit) box.querySelectorAll('td[data-member]').forEach(function (td) {
    onMenuGesture(td, function (x, y, e) {
      const chip = e.target.closest ? e.target.closest('.mt-chip') : null;
      const s = chip && adminShiftList.find(function (v) { return v.id === chip.dataset.id; });
      showMenu(x, y, s ? barMenuItems(s) : monthCellMenuItems(td.dataset.member, td.dataset.date));
    });
  });
}

// 月の表のマスのメニュー（その人・その日に、シフトを追加・テンプレで追加・休暇を入れる）
function monthCellMenuItems(member, date) {
  const d = new Date(date + 'T00:00:00');
  const label = (d.getMonth() + 1) + '/' + d.getDate() + '(' + '日月火水木金土'[d.getDay()] + ')';
  const items = [{ title: member + '　' + label }, { label: '＋ シフトを追加', action: function () { openShiftDialog(null, date, { member: member }); } }];
  usableTemplates(shiftLocation).forEach(function (t) {
    items.push({ label: '　' + t.name + '（' + tplTimeText(t) + '）で追加', action: function () { openShiftDialog(null, date, Object.assign({}, t, { member: member })); } });
  });
  items.push('-', { label: '🌴 休暇を入れる', action: function () { openLeaveDialog(null, date, member); } });
  return items;
}
