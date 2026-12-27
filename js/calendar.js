// 拠点ごとの色（拠点の並び順で決める）
const LOCATION_COLORS = ['#1f77b4', '#2e7d32', '#c2185b', '#ef6c00', '#6a1b9a', '#00838f', '#5d4037', '#455a64'];

// シフトの区分（朝食・昼食など）の色（区分の並び順で決める。admin.css / app.css の .g0〜.g7 と同じ色）
const GROUP_COLORS = ['#ef6c00', '#2e7d32', '#6a1b9a', '#1565c0', '#c2185b', '#00838f', '#5d4037', '#455a64'];
// 区分のある拠点のシフトの色（group：区分の何番目か。どの区分でもなければ灰色）。区分のない拠点（group が null）は null を返す
function groupColor(s) {
  if (s.group === null || s.group === undefined) return null;
  return s.group >= 0 ? GROUP_COLORS[s.group % GROUP_COLORS.length] : '#90a4ae';
}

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

// 祝日（法律のルールから計算。振替休日・国民の休日もふくむ）。サーバー側（src/ShiftRule.js）にも同じ計算がある
function holidaysOfYear(y) {
  const out = {};
  const p = function (n) { return ('0' + n).slice(-2); };
  const add = function (m, d, name) { out[y + '-' + p(m) + '-' + p(d)] = name; };
  const nthMon = function (m, n) { const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); return 1 + (8 - first) % 7 + 7 * (n - 1); };
  add(1, 1, '元日'); add(1, nthMon(1, 2), '成人の日'); add(2, 11, '建国記念の日'); add(2, 23, '天皇誕生日');
  add(3, Math.floor(20.8431 + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4)), '春分の日');
  add(4, 29, '昭和の日'); add(5, 3, '憲法記念日'); add(5, 4, 'みどりの日'); add(5, 5, 'こどもの日');
  add(7, nthMon(7, 3), '海の日'); add(8, 11, '山の日'); add(9, nthMon(9, 3), '敬老の日');
  add(9, Math.floor(23.2488 + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4)), '秋分の日');
  add(10, nthMon(10, 2), 'スポーツの日'); add(11, 3, '文化の日'); add(11, 23, '勤労感謝の日');
  const next = function (d, n) { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const base = Object.keys(out).sort();
  base.forEach(function (d) {
    if (new Date(d + 'T12:00:00Z').getUTCDay() !== 0) return;
    let t = next(d, 1);
    while (out[t]) t = next(t, 1);
    out[t] = '振替休日';
  });
  base.forEach(function (d) {
    const mid = next(d, 1);
    if (!out[mid] && base.indexOf(next(d, 2)) >= 0) out[mid] = '国民の休日';
  });
  return out;
}
const HOLIDAY_CACHE = {};
function holidayName(date) {
  const y = Number(String(date).slice(0, 4));
  return (HOLIDAY_CACHE[y] = HOLIDAY_CACHE[y] || holidaysOfYear(y))[date] || '';
}
// その日が拠点の休みか → '' 営業日 / '定休日' / '臨時休業'（rule：{ closedDays: ['月'], closedDates: ['2027-01-15'], openDates: ['2027-01-18'], holidayOpen }）
function isClosedDay(rule, date) {
  if (!rule) return '';
  if ((rule.closedDates || []).indexOf(date) >= 0) return '臨時休業';
  if ((rule.openDates || []).indexOf(date) >= 0) return '';
  if ((rule.closedDays || []).indexOf('日月火水木金土'[new Date(date + 'T12:00:00Z').getUTCDay()]) < 0) return '';
  return rule.holidayOpen && holidayName(date) ? '' : '定休日';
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
  const hol = holidayName(date);
  const closed = opts.closed ? opts.closed(date) : '';   // 定休日・臨時休業
  return '<div class="cal-day w' + weekday + today + selected + (hol ? ' hol' : '') + (closed ? ' closed' : '') + (extra ? ' ' + extra.cls : '') + '" data-date="' + date + '"' + (hol ? ' title="' + hol + '"' : '') + '><span class="num">' + d +
    (hol ? '<small class="hol-name">' + hol + '</small>' : '') + (closed ? '<small class="closed-mark">' + closed + '</small>' : '') +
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
  if (opts.groups && opts.groups.length) return groupedNamesHtml(list, opts.groups);
  const shown = list.length > MAX_NAMES_IN_CELL + 1 ? list.slice(0, MAX_NAMES_IN_CELL) : list;
  const rest = list.length - shown.length;
  return '<div class="names" style="border-color:' + (opts.color ? opts.color() : '#1f4e79') + '">' +
    shown.map(function (s) {
      return '<span' + (s.status === '未確定' ? ' class="tentative"' : '') + ' title="' + escapeHtml(s.member + (s.task ? '　' + s.task : '')) + '">' + escapeHtml(s.member) + (s.task ? '<small class="task">' + escapeHtml(s.task) + '</small>' : '') + '</span>';
    }).join('') +
    (rest ? '<span class="more">他' + rest + '人</span>' : '') + '</div>';
}
// 区分（朝食・昼食など）ごとに、入っている人を分けて並べる（全員出す）
// 並び：決めてある区分の順 → 区分にない業務内容 → 区分なし
function groupedNamesHtml(list, groups) {
  const keys = groups.slice(), by = {};
  list.forEach(function (s) {
    const k = String(s.task || '').trim();
    if (k && keys.indexOf(k) < 0) keys.push(k);
    (by[k] = by[k] || []).push(s);
  });
  if (by['']) keys.push('');
  return '<div class="grps">' + keys.map(function (k) {
    if (!by[k]) return '';
    const i = groups.indexOf(k);
    return '<div class="grp ' + (i >= 0 ? 'g' + (i % 8) : 'gx') + '"><b>' + escapeHtml(k || '区分なし') + '</b><div class="grp-names">' + by[k].map(function (s) {
      return '<span' + (s.status === '未確定' ? ' class="tentative"' : '') + ' title="' + escapeHtml(s.member + '　' + shiftTimeText(s)) + '">' + escapeHtml(s.member) + '</span>';
    }).join('') + '</div></div>';
  }).join('') + '</div>';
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
