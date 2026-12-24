// ---------------------------------------------
// シフトの画面の「シフトをまとめて登録」：表を貼りつけて、何人分・何日分ものシフトを一度に入れる
//   表の読みとり（parseTable・readImportFile・csvCell）は、スタッフのまとめて登録と同じものを使う
// ---------------------------------------------
const SHIFT_COLS = [
  { key: 'name', label: '名前', need: true },
  { key: 'location', label: '拠点名' },
  { key: 'date', label: '日付', need: true },
  { key: 'start', label: '開始', need: true },
  { key: 'end', label: '終了', need: true },
  { key: 'status', label: '状態' },
  { key: 'task', label: '業務内容' },
  { key: 'memo', label: 'メモ' },
];
let shiftImportReady = null;   // 確かめ終わった内容 { rows, force }

// 行と列を、登録用の形にする。拠点名が空の行は defaultLoc（今開いている拠点）にする
function shiftImportRows(table, defaultLoc) {
  if (!table.length) return [];
  const head = table[0].map(function (v) { return v.replace(/[\s　]/g, ''); });
  const hasHead = head.indexOf('名前') >= 0;
  const index = {};
  SHIFT_COLS.forEach(function (c, i) { index[c.key] = hasHead ? head.indexOf(c.label) : i; });
  if (hasHead) {
    const missing = SHIFT_COLS.filter(function (c) { return c.need && index[c.key] < 0; }).map(function (c) { return c.label; });
    if (missing.length) throw new Error('見出しに「' + missing.join('」「') + '」の列がありません。ひな形と同じ見出しにしてください。');
  }
  return table.slice(hasHead ? 1 : 0).map(function (r, i) {
    const row = { line: r.line || i + 1 };
    SHIFT_COLS.forEach(function (c) { row[c.key] = index[c.key] >= 0 && r[index[c.key]] !== undefined ? r[index[c.key]] : ''; });
    if (!row.location) row.location = defaultLoc || '';
    return row;
  }).filter(function (row) { return row.name.indexOf('例：') !== 0; });
}

function downloadShiftTemplate() {
  const y = new Date().getFullYear();
  const rows = [
    SHIFT_COLS.map(function (c) { return c.label; }),
    ['例：山田 太郎', shiftLocation || '', y + '/1/5', '9:00', '17:00', '確定', 'フロント', ''],
    ['例：佐藤 花子', shiftLocation || '', y + '/1/5', '13:00', '22:00', '未確定', '', '研修あり'],
  ];
  const text = '\uFEFF' + rows.map(function (row) { return row.map(csvCell).join(','); }).join('\r\n') + '\r\n';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  a.download = 'シフトまとめて登録_ひな形.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  toast('ひな形を保存しました。「例：」の行は登録されないので、そのままでも消してもかまいません');
}

function resetShiftImport() {
  shiftImportReady = null;
  $('si-result').hidden = true;
}

function openShiftImport() {
  $('si-text').value = '';
  $('si-file').value = '';
  $('si-force').checked = false;
  $('si-loc').textContent = shiftLocation || '';
  resetShiftImport();
  $('shift-import-dialog').hidden = false;
}

const SHIFT_MARK = { new: ['ok', '◎ 入れる'], skip: ['skip', '－ 登録済み'], warn: ['upd', '⚠️ 出られない'], error: ['ng', '✕ 登録できません'] };

function renderShiftImport(res) {
  const c = res.counts;
  $('si-summary').innerHTML = (res.done ? '<b>登録しました。</b>　' : '') +
    '<b>' + c.people + '</b>人・<b>' + c.added + '</b>件のシフト' + (res.done ? 'を入れました' : 'を入れます') + '（確定 ' + c.fixed + '・未確定 ' + c.tentative + '）' +
    '　／　登録済み <b>' + c.skip + '</b>行' +
    (c.warn ? '　／　<span class="im-upd">出られない時間・休暇 <b>' + c.warn + '</b>行</span>' : '') +
    (c.error ? '　／　<span class="im-ng">登録できない行 <b>' + c.error + '</b>行</span>' : '');
  $('si-rows').innerHTML = res.rows.map(function (r) {
    const m = SHIFT_MARK[r.status];
    return '<tr class="im-' + m[0] + '"><td>' + r.line + '</td><td>' + escapeHtml(r.name) + '</td><td>' + escapeHtml(r.when ? r.when + '　' + r.location : r.location) + '</td><td>' + m[1] + '</td><td>' + escapeHtml(r.message) + '</td></tr>';
  }).join('');
  $('si-result').hidden = false;
  $('si-run').hidden = res.done || !c.added;
  $('si-run').textContent = c.added + '件のシフトを登録する' + (c.error || c.warn ? '（✕と⚠️の行は飛ばします）' : '');
  $('si-note').textContent = res.done ? '入れたシフトは、カレンダーに出ます。未確定で入れたシフトは、「未確定のシフトを確定する」でまとめて確定できます。'
    : (c.error || c.warn ? '✕や⚠️の行は、表を直す（またはチェックを入れる）と登録できます。このまま登録して、その行だけあとで入れ直してもかまいません。' : (c.added ? '' : '登録するシフトがありません。'));
}

function checkShiftImport() {
  let rows;
  try { rows = shiftImportRows(parseTable($('si-text').value), shiftLocation); } catch (e) { return toast(e.message, true); }
  if (!rows.length) return toast('表を貼りつけてください（見出しの行だけでは登録できません）', true);
  const force = $('si-force').checked;
  call('adminImportShifts', admin.name, admin.pin, rows, false, force).then(function (res) {
    shiftImportReady = { rows: rows, force: force };
    renderShiftImport(res);
  }).catch(showError);
}

function runShiftImport() {
  if (!shiftImportReady) return;
  if (!confirm($('si-run').textContent.replace(/（.*$/, '').replace(/する$/, '') + 'します。よろしいですか？')) return;
  call('adminImportShifts', admin.name, admin.pin, shiftImportReady.rows, true, shiftImportReady.force).then(function (res) {
    shiftImportReady = null;
    renderShiftImport(res);
    toast('シフトをまとめて登録しました');
    loadShifts();
  }).catch(showError);
}

if (typeof document !== 'undefined' && document.getElementById('shift-import-btn')) {
  $('shift-import-btn').onclick = openShiftImport;
  $('si-close').onclick = function () { $('shift-import-dialog').hidden = true; };
  $('si-template').onclick = downloadShiftTemplate;
  $('si-check').onclick = checkShiftImport;
  $('si-run').onclick = runShiftImport;
  $('si-text').addEventListener('input', resetShiftImport);
  $('si-force').onchange = resetShiftImport;
  $('si-file').onchange = function () {
    const f = $('si-file').files[0];
    if (!f) return;
    readImportFile(f).then(function (text) { $('si-text').value = text; resetShiftImport(); }).catch(showError);
  };
}
