// ---------------------------------------------
// シフトの画面の「休暇をまとめて登録」：表を貼りつけて、何人分もの休暇を一度に入れる
//   表の読みとり（parseTable・readImportFile・csvCell）は、スタッフのまとめて登録と同じものを使う
// ---------------------------------------------
const LEAVE_COLS = [
  { key: 'name', label: '名前', need: true },
  { key: 'from', label: '開始日', need: true },
  { key: 'to', label: '終了日' },
  { key: 'memo', label: '備考' },
];
let leaveImportReady = null;   // 確かめ終わった内容 { rows, force }

// 行と列を、登録用の形にする。line は、貼りつけた表の何行目か（見出しも数える）
function leaveImportRows(table) {
  if (!table.length) return [];
  const head = table[0].map(function (v) { return v.replace(/[\s　]/g, ''); });
  const hasHead = head.indexOf('名前') >= 0;
  const index = {};
  LEAVE_COLS.forEach(function (c, i) { index[c.key] = hasHead ? head.indexOf(c.label) : i; });
  if (hasHead) {
    const missing = LEAVE_COLS.filter(function (c) { return c.need && index[c.key] < 0; }).map(function (c) { return c.label; });
    if (missing.length) throw new Error('見出しに「' + missing.join('」「') + '」の列がありません。ひな形と同じ見出しにしてください。');
  }
  return table.slice(hasHead ? 1 : 0).map(function (r, i) {
    const row = { line: r.line || i + 1 };
    LEAVE_COLS.forEach(function (c) { row[c.key] = index[c.key] >= 0 && r[index[c.key]] !== undefined ? r[index[c.key]] : ''; });
    return row;
  }).filter(function (row) { return row.name.indexOf('例：') !== 0; });
}

function downloadLeaveTemplate() {
  const y = new Date().getFullYear();
  const rows = [
    LEAVE_COLS.map(function (c) { return c.label; }),
    ['例：山田 太郎', y + '/1/5', y + '/1/7', '有給'],
    ['例：佐藤 花子', y + '/1/12', '', '通院'],
  ];
  const text = '\uFEFF' + rows.map(function (row) { return row.map(csvCell).join(','); }).join('\r\n') + '\r\n';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  a.download = '休暇まとめて登録_ひな形.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  toast('ひな形を保存しました。「例：」の行は登録されないので、そのままでも消してもかまいません');
}

function resetLeaveImport() {
  leaveImportReady = null;
  $('li-result').hidden = true;
}

function openLeaveImport() {
  $('li-text').value = '';
  $('li-file').value = '';
  $('li-force').checked = false;
  resetLeaveImport();
  $('leave-import-dialog').hidden = false;
}

const LEAVE_MARK = { new: ['ok', '◎ 入れる'], skip: ['skip', '－ 登録済み'], shift: ['upd', '⚠️ シフトあり'], error: ['ng', '✕ 登録できません'] };

function renderLeaveImport(res) {
  const c = res.counts, will = c.added + c.changed;
  $('li-summary').innerHTML = (res.done ? '<b>登録しました。</b>　' : '') +
    '<b>' + c.people + '</b>人・<b>' + c.added + '</b>日分の休暇' + (res.done ? 'を入れました' : 'を入れます') +
    (c.changed ? '　／　備考を直す <b>' + c.changed + '</b>日' : '') + '　／　登録済み <b>' + c.skip + '</b>行' +
    (c.shift ? '　／　<span class="im-upd">シフトと重なる <b>' + c.shift + '</b>行</span>' : '') +
    (c.error ? '　／　<span class="im-ng">登録できない行 <b>' + c.error + '</b>行</span>' : '');
  $('li-rows').innerHTML = res.rows.map(function (r) {
    const m = LEAVE_MARK[r.status];
    return '<tr class="im-' + m[0] + '"><td>' + r.line + '</td><td>' + escapeHtml(r.name) + '</td><td>' + escapeHtml(r.dates) + '</td><td>' + m[1] + '</td><td>' + escapeHtml(r.message) + '</td></tr>';
  }).join('');
  $('li-result').hidden = false;
  $('li-run').hidden = res.done || !will;
  $('li-run').textContent = c.added + '日分の休暇を登録する' + (c.error || c.shift ? '（✕と⚠️の行は飛ばします）' : '');
  $('li-note').textContent = res.done ? '入れた休暇は、シフトのカレンダーに出ます。本人のアプリにもお知らせが届きます。'
    : (c.error || c.shift ? '✕や⚠️の行は、表を直す（またはチェックを入れる）と登録できます。このまま登録して、その行だけあとで入れ直してもかまいません。' : (will ? '' : '登録する休暇がありません。'));
}

function checkLeaveImport() {
  let rows;
  try { rows = leaveImportRows(parseTable($('li-text').value)); } catch (e) { return toast(e.message, true); }
  if (!rows.length) return toast('表を貼りつけてください（見出しの行だけでは登録できません）', true);
  const force = $('li-force').checked;
  call('adminImportLeaves', admin.name, admin.pin, rows, false, force).then(function (res) {
    leaveImportReady = { rows: rows, force: force };
    renderLeaveImport(res);
  }).catch(showError);
}

function runLeaveImport() {
  if (!leaveImportReady) return;
  if (!confirm($('li-run').textContent.replace(/（.*$/, '').replace(/する$/, '') + 'します。よろしいですか？')) return;
  call('adminImportLeaves', admin.name, admin.pin, leaveImportReady.rows, true, leaveImportReady.force).then(function (res) {
    leaveImportReady = null;
    renderLeaveImport(res);
    toast('休暇をまとめて登録しました');
    loadShifts();
  }).catch(showError);
}

if (typeof document !== 'undefined' && document.getElementById('leave-import-btn')) {
  $('leave-import-btn').onclick = openLeaveImport;
  $('li-close').onclick = function () { $('leave-import-dialog').hidden = true; };
  $('li-template').onclick = downloadLeaveTemplate;
  $('li-check').onclick = checkLeaveImport;
  $('li-run').onclick = runLeaveImport;
  $('li-text').addEventListener('input', resetLeaveImport);
  $('li-force').onchange = resetLeaveImport;
  $('li-file').onchange = function () {
    const f = $('li-file').files[0];
    if (!f) return;
    readImportFile(f).then(function (text) { $('li-text').value = text; resetLeaveImport(); }).catch(showError);
  };
}
