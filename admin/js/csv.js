// =============================================
// 画面の表を CSV（Excel・スプレッドシートで開ける）で書き出す
// 画面に出ている内容（自分の担当拠点・絞りこみの結果）をそのまま書き出す。暗証番号は入らない
// =============================================

// CSV の1つのマスの文字（カンマ・改行・" があれば " で囲む）
function csvCell(v) {
  const s = String(v === null || v === undefined ? '' : v);
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

// 表のマスの文字を取り出す（ボタンやチェックは外し、入力欄は入っている値、「1,100円」は数字にする）
function csvCellText(td) {
  const c = td.cloneNode(true);
  Array.prototype.forEach.call(c.querySelectorAll('button, input[type=checkbox], .csv-skip'), function (el) { el.remove(); });
  const src = td.querySelectorAll('input:not([type=checkbox]), select, textarea');
  Array.prototype.forEach.call(c.querySelectorAll('input:not([type=checkbox]), select, textarea'), function (el, i) {
    const o = src[i];
    const v = o.tagName === 'SELECT' ? (o.options[o.selectedIndex] ? o.options[o.selectedIndex].text : '') : (o.value || o.placeholder || '');
    el.replaceWith(document.createTextNode(' ' + v + ' '));
  });
  // 行の区切り（ブロックの要素）は「／」でつなぐ
  Array.prototype.forEach.call(c.querySelectorAll('div, li, br, .assign-line, .contact-line, .contact-missing, .mobile-ok, .note, .off, .edited'), function (el) {
    el.insertAdjacentText('beforebegin', '／');
  });
  // 拠点の札などは、うしろに空白を入れる
  Array.prototype.forEach.call(c.querySelectorAll('.al-loc, .st-badge, b, small'), function (el) { el.insertAdjacentText('afterend', ' '); });
  let t = c.textContent.replace(/\s+/g, ' ').replace(/^[\s／]+|[\s／]+$/g, '').replace(/\s*／\s*/g, '／').replace(/／+/g, '／');
  if (/^-?[\d,]+円$/.test(t)) t = t.replace(/[,円]/g, '');
  else if (/^¥-?[\d,]+$/.test(t)) t = t.replace(/[¥,]/g, '');
  return t;
}

// 表（tbody の id）を、見出しといっしょに行の配列にする。中身のない「操作」の列と、隠れている行は入れない
function tableRows(bodyId) {
  const table = $(bodyId).closest('table');
  const heads = Array.prototype.map.call(table.querySelectorAll('thead th'), function (th) { return csvCellText(th); });
  const keep = heads.map(function (h) { return h !== ''; });
  const rows = [heads.filter(function (h, i) { return keep[i]; })];
  Array.prototype.forEach.call($(bodyId).querySelectorAll('tr'), function (tr) {
    if (tr.hidden || tr.style.display === 'none') return;
    const tds = tr.querySelectorAll('td');
    if (tds.length === 1 && tds[0].colSpan > 1) return;   // 「まだありません」などの行
    const cells = [];
    // 横につないだマス（「合計」など）は、つないだ数だけ列をあける
    let col = 0;
    Array.prototype.forEach.call(tds, function (td) {
      const span = td.colSpan || 1;
      for (let k = 0; k < span; k++, col++) {
        if (col < keep.length && !keep[col]) continue;
        cells.push(k === 0 ? csvCellText(td) : '');
      }
    });
    rows.push(cells);
  });
  return rows;
}

// シフト（その月・選んでいる拠点）の行。休暇もいっしょに日付順で
function shiftRows() {
  const month = $('f-month').value;
  const w = '日月火水木金土';
  const list = adminShiftList.filter(function (s) { return s.date.slice(0, 7) === month; }).map(function (s) {
    return [s.date, w[new Date(s.date + 'T00:00:00').getDay()], s.member, s.location, 'シフト', s.start, s.end + (s.end <= s.start ? '（翌日）' : ''), s.status, s.task || '', s.memo || ''];
  }).concat(adminLeaveList.filter(function (l) { return l.date.slice(0, 7) === month; }).map(function (l) {
    return [l.date, w[new Date(l.date + 'T00:00:00').getDay()], l.member, '', '休暇', '', '', '', '', l.memo || ''];
  }));
  list.sort(function (a, b) { return (a[0] + a[5] + a[2]).localeCompare(b[0] + b[5] + b[2]); });
  return [['日付', '曜日', '名前', '拠点', '種類', '開始', '終了', '状態', '業務内容', 'メモ・備考']].concat(list);
}

// ファイル名に入れる絞りこみ（月・拠点・メンバー）
function csvFilterName() {
  return [$('f-month').value, $('f-location').value || '全担当拠点', $('f-member').value].filter(Boolean).join('_');
}

const CSV_KINDS = {
  records: function () {
    // 日付「12/2(水)」を「2026-12-02」にする（Excel で並べかえやすいように）
    const y = $('f-month').value.slice(0, 4);
    const rows = tableRows('record-body').map(function (row, i) {
      if (i === 0) return row;
      const m = /^(\d{1,2})\/(\d{1,2})/.exec(row[0]);
      if (m) row[0] = y + '-' + ('0' + m[1]).slice(-2) + '-' + ('0' + m[2]).slice(-2);
      return row;
    });
    return { name: '打刻_' + csvFilterName(), rows: rows };
  },
  shiftCount: function () { return { name: 'シフト数_' + $('f-month').value + '_' + shiftLocation, rows: tableRows('count-body') }; },
  hopeLog: function () { return { name: '希望の控え_' + $('f-month').value + '_' + shiftLocation, rows: tableRows('hopelog-body') }; },
  shifts: function () { return { name: 'シフト_' + $('f-month').value + '_' + shiftLocation, rows: shiftRows() }; },
  pay: function () { return { name: '給料の計算_' + csvFilterName(), rows: tableRows('pay-body') }; },
  net: function () { return { name: '差引支給額_' + csvFilterName(), rows: tableRows('net-body') }; },
  labor: function () { return { name: '人件費_' + $('lc-year').value + '年_' + $('lc-loc').value, rows: tableRows('lc-body') }; },
  staff: function () { return { name: 'スタッフ一覧_' + ($('staff-loc').value || '全拠点'), rows: tableRows('staff-body') }; },
};

// CSV を作って保存する（Excel で文字化けしないように、先頭に印（BOM）を付ける）
function downloadCsv(kind) {
  const r = CSV_KINDS[kind]();
  if (r.rows.length <= 1) return toast('書き出すデータがありません', true);
  const text = '﻿' + r.rows.map(function (row) { return row.map(csvCell).join(','); }).join('\r\n') + '\r\n';
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = r.name.replace(/[\\/:*?"<>|\s]+/g, '_') + '.csv';
  document.body.appendChild(a);
  a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  toast((r.rows.length - 1) + '行を書き出しました');
}

Array.prototype.forEach.call(document.querySelectorAll('.csv-btn'), function (b) {
  b.onclick = function () { downloadCsv(b.dataset.csv); };
});
