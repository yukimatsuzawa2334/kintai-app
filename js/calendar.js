// 拠点ごとの色（拠点の並び順で決める）
const LOCATION_COLORS = ['#1f77b4', '#2e7d32', '#c2185b', '#ef6c00', '#6a1b9a', '#00838f', '#5d4037', '#455a64'];

// 拠点名から色を返す（locations は拠点名の一覧）
function colorOf(location, locations) {
  const i = locations.indexOf(location);
  return LOCATION_COLORS[(i < 0 ? 0 : i) % LOCATION_COLORS.length];
}

// シフトの時間を「9:00〜17:00」「22:00〜翌7:00」の形にする
function shiftTimeText(s) {
  const t = function (v) { return v.replace(/^0/, ''); };
  return t(s.start) + '〜' + (s.end <= s.start ? '翌' : '') + t(s.end);
}

// 月（"2026-12"）を前後にずらす
function shiftMonth(month, diff) {
  const y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7)) - 1 + diff;
  const d = new Date(y, m, 1);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}

// 月のカレンダーを描く
// opts: label(シフトの表示文字) / color(シフトの色) / onDay(日付を押した) / onShift(シフトを押した)
function renderCalendar(el, month, shifts, opts) {
  const y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7));
  const firstWeekday = new Date(y, m - 1, 1).getDay();
  const lastDay = new Date(y, m, 0).getDate();
  let html = '<div class="cal">' + '日月火水木金土'.split('').map(function (w, i) {
    return '<div class="cal-head w' + i + '">' + w + '</div>';
  }).join('');
  for (let i = 0; i < firstWeekday; i++) html += '<div class="cal-day empty"></div>';
  for (let d = 1; d <= lastDay; d++) html += dayCellHtml(month + '-' + String(d).padStart(2, '0'), d, shifts, opts);
  el.innerHTML = html + '</div>';
  bindCalendar(el, shifts, opts);
}

// カレンダーの1日分のマス
// opts.countOnly のときは、拠点ごとの人数だけを出す（人が多くてもマスが大きくならない）
function dayCellHtml(date, d, shifts, opts) {
  const weekday = new Date(date + 'T00:00:00').getDay();
  const today = date === todayText() ? ' today' : '';
  const selected = date === opts.selected ? ' selected' : '';
  const inner = opts.namesOnly ? namesHtml(date, shifts, opts) + leavesHtml(date, opts) : opts.countOnly ? countBadgesHtml(date, shifts, opts) : chipsHtml(date, shifts, opts);
  const extra = opts.dayExtra ? opts.dayExtra(date) : null;   // { cls, html }：必要人数の色など
  return '<div class="cal-day w' + weekday + today + selected + (extra ? ' ' + extra.cls : '') + '" data-date="' + date + '"><span class="num">' + d +
    (extra ? extra.html : '') + '</span>' + inner + '</div>';
}

// その日のシフトを1件ずつ表示する（メンバー画面用）
function chipsHtml(date, shifts, opts) {
  const leaves = (opts.leaves || []).filter(function (l) { return l.date === date; }).map(function (l) {
    return '<div class="chip leave-chip" title="' + escapeHtml(l.memo || '') + '">🌴休暇</div>';
  }).join('');
  return leaves + shifts.map(function (s, i) {
    if (s.date !== date) return '';
    const tent = s.status === '未確定';   // 未確定（希望など）は、しま模様と「未」の印
    return '<div class="chip' + (tent ? ' tentative' : '') + '" data-i="' + i + '" style="background:' + opts.color(s) + '">' + (tent ? '<b class="tent-mark">未</b>' : '') + escapeHtml(opts.label(s)) + '</div>';
  }).join('');
}

// その日に入っている人の名前を並べる（多いときは「他N人」にまとめる）
const MAX_NAMES_IN_CELL = 3;
function namesHtml(date, shifts, opts) {
  const list = shifts.filter(function (s) { return s.date === date; });
  if (!list.length) return '';
  const shown = list.length > MAX_NAMES_IN_CELL + 1 ? list.slice(0, MAX_NAMES_IN_CELL) : list;
  const rest = list.length - shown.length;
  return '<div class="names" style="border-color:' + (opts.color ? opts.color() : '#1f4e79') + '">' +
    shown.map(function (s) {
      return '<span' + (s.status === '未確定' ? ' class="tentative"' : '') + ' title="' + escapeHtml(s.member + (s.task ? '　' + s.task : '')) + '">' + escapeHtml(s.member) + (s.task ? '<small class="task">' + escapeHtml(s.task) + '</small>' : '') + '</span>';
    }).join('') +
    (rest ? '<span class="more">他' + rest + '人</span>' : '') + '</div>';
}
// その日の休暇（管理者のカレンダー用。人数には数えない）
function leavesHtml(date, opts) {
  const list = (opts.leaves || []).filter(function (l) { return l.date === date; });
  if (!list.length) return '';
  const shown = list.length > 2 ? list.slice(0, 1) : list;
  return '<div class="leaves">' + shown.map(function (l) {
    return '<span title="' + escapeHtml(l.member + ' 休暇' + (l.memo ? '（' + l.memo + '）' : '')) + '">🌴' + escapeHtml(l.member) + '</span>';
  }).join('') + (list.length > shown.length ? '<span class="more">休暇 他' + (list.length - shown.length) + '人</span>' : '') + '</div>';
}

// その日の人数を、拠点の色ごとに数字で表示する（管理者画面用）
function countBadgesHtml(date, shifts, opts) {
  const counts = {};
  const order = [];
  shifts.forEach(function (s) {
    if (s.date !== date) return;
    if (!counts[s.location]) { counts[s.location] = { n: 0, color: opts.color(s) }; order.push(s.location); }
    counts[s.location].n++;
  });
  if (!order.length) return '';
  return '<div class="cnts">' + order.map(function (loc) {
    return '<span class="cnt" title="' + escapeHtml(loc) + '" style="background:' + counts[loc].color + '">' + counts[loc].n + '</span>';
  }).join('') + '</div>';
}

// 今日の日付（"2026-12-16"）
function todayText() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

// カレンダーのマスとシフトを押したときの処理をつなぐ
function bindCalendar(el, shifts, opts) {
  Array.prototype.forEach.call(el.querySelectorAll('.chip[data-i]'), function (c) {
    c.onclick = function (e) { e.stopPropagation(); if (opts.onShift) opts.onShift(shifts[c.dataset.i]); };
  });
  Array.prototype.forEach.call(el.querySelectorAll('.cal-day[data-date]'), function (c) {
    c.onclick = function () { if (opts.onDay) opts.onDay(c.dataset.date); };
  });
}
