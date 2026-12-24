// スタッフをまとめて登録する（Excel の表を貼りつける・CSVファイルを選ぶ → 確かめる → 登録）

// 列の順番（ひな形と同じ）。見出しの行があれば、見出しの名前で列を探す
const IMPORT_COLS = [
  { key: 'name', label: '名前', need: true },
  { key: 'location', label: '拠点名', need: true },
  { key: 'payType', label: '給与形態', need: true },
  { key: 'amount', label: '金額', need: true },
  { key: 'monthlyHours', label: '月の所定労働時間' },
  { key: 'phone', label: '電話番号' },
  { key: 'address', label: '住所' },
  { key: 'payMethod', label: '支払い方法' },
  { key: 'payDay', label: '支払日' },
  { key: 'mobile', label: 'スマホ打刻' },
  { key: 'taxKind', label: '源泉徴収' },
  { key: 'dependents', label: '扶養親族等の数' },
  { key: 'socialIns', label: '社会保険料' },
  { key: 'deductions', label: '天引きの項目' },
  { key: 'allowances', label: '特別手当' },
  { key: 'unavailable', label: '出られない曜日' },
];

// 貼りつけた文字・CSV の文字を、行と列に分ける（タブ区切り・カンマ区切りのどちらでも。"…" で囲んだ中の改行やカンマもそのまま）
function parseTable(text) {
  text = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const sep = text.indexOf('\t') >= 0 ? '\t' : ',';
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  row.push(cell);
  rows.push(row);
  // 空の行は捨てる。もとの表の何行目かは line に覚えておく
  return rows.map(function (r, i) { const out = r.map(function (v) { return v.trim(); }); out.line = i + 1; return out; })
    .filter(function (r) { return r.some(function (v) { return v !== ''; }); });
}

// 行と列を、登録用の形にする。line は、貼りつけた表の何行目か（見出しも数える）
function importRows(table) {
  if (!table.length) return [];
  const head = table[0].map(function (v) { return v.replace(/[\s　]/g, ''); });
  const hasHead = head.indexOf('名前') >= 0;
  const index = {};
  IMPORT_COLS.forEach(function (c, i) { index[c.key] = hasHead ? head.indexOf(c.label) : i; });
  if (hasHead) {
    const missing = IMPORT_COLS.filter(function (c) { return c.need && index[c.key] < 0; }).map(function (c) { return c.label; });
    if (missing.length) throw new Error('見出しに「' + missing.join('」「') + '」の列がありません。ひな形と同じ見出しにしてください。');
  }
  return table.slice(hasHead ? 1 : 0).map(function (r, i) {
    const row = { line: r.line || i + 1 + (hasHead ? 1 : 0) };
    IMPORT_COLS.forEach(function (c) { row[c.key] = index[c.key] >= 0 ? (r[index[c.key]] || '') : ''; });
    return row;
  }).filter(function (r) { return !/^例[:：）)]/.test(r.name); });   // ひな形の「例：」の行は読まない
}

// ひな形（CSV）を保存する。拠点名は、今の担当拠点の名前を例に入れる
function downloadImportTemplate() {
  const loc = (adminInfo.locations || [])[0] || '拠点名';
  const deds = ((masterData && masterData.deductionItems) || []).slice(0, 2).map(function (d) { return d.name; }).join('、');   // 登録してある天引きの項目を例に入れる
  const rows = [
    IMPORT_COLS.map(function (c) { return c.label; }),
    ['例：山田 太郎', loc, '時給', '1200', '', '090-1234-5678', '〒000-0000 〇〇県〇〇市1-2-3', '振込', '月末締め翌月25日払い', '許可', '甲', '0', '', deds, '役職手当=10000、交通費=5000', '月（通学）、火 18:00〜22:00'],
    ['例：佐藤 花子', loc, '月給', '250000', '160', '', '', '', '', '', '甲', '1', '28500', '', '', ''],
  ];
  const text = '\uFEFF' + rows.map(function (row) { return row.map(csvCell).join(','); }).join('\r\n') + '\r\n';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  a.download = 'スタッフまとめて登録_ひな形.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

// CSVファイルを読む（Excel の「CSV UTF-8」と、ふつうの「CSV」（Shift_JIS）のどちらでも）
function readImportFile(file) {
  return file.arrayBuffer().then(function (buf) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
    catch (e) { return new TextDecoder('shift_jis').decode(buf); }
  });
}

let importReady = null;   // 確かめ終わった行（登録ボタンで送るもの）

function openImportDialog() {
  $('im-text').value = '';
  $('im-file').value = '';
  $('im-locs').textContent = (adminInfo.locations || []).join('、');
  $('im-deds').textContent = ((masterData && masterData.deductionItems) || []).map(function (d) { return d.name; }).join('、') || '（まだ登録がありません）';
  resetImportResult();
  $('import-dialog').hidden = false;
}

function resetImportResult() {
  importReady = null;
  $('im-result').hidden = true;
  $('im-run').hidden = true;
}

// 確かめる：何も登録しないで、行ごとに「登録できる・できない」を出す
function checkImport() {
  let rows;
  try { rows = importRows(parseTable($('im-text').value)); } catch (e) { return showError(e); }
  if (!rows.length) return toast('表を貼りつけるか、ファイルを選んでください', true);
  call('adminImportStaff', admin.name, admin.pin, rows, false).then(function (res) {
    importReady = rows;
    renderImportResult(res);
  }).catch(showError);
}

const IMPORT_MARK = { new: ['ok', '◎ 新しく登録'], add: ['ok', '○ 所属を足す'], skip: ['skip', '－ 登録済み'], error: ['ng', '✕ 登録できません'] };

function renderImportResult(res) {
  const c = res.counts, will = c.newRows + c.add;
  $('im-summary').innerHTML = (res.done ? '<b>登録しました。</b>　' : '') +
    '新しい人 <b>' + c.newPeople + '</b>人　／　今いる人に所属を足す <b>' + c.add + '</b>件　／　登録済み（何もしない） <b>' + c.skip + '</b>件　／　<span class="' + (c.error ? 'im-ng' : '') + '">登録できない行 <b>' + c.error + '</b>件</span>';
  $('im-rows').innerHTML = res.rows.map(function (r) {
    const m = IMPORT_MARK[r.status];
    return '<tr class="im-' + m[0] + '"><td>' + r.line + '</td><td>' + escapeHtml(r.name) + '</td><td>' + escapeHtml(r.location) + '</td><td>' + m[1] + '</td><td>' + escapeHtml(r.message) + '</td></tr>';
  }).join('');
  $('im-result').hidden = false;
  $('im-run').hidden = res.done || !will;
  $('im-run').textContent = will + '件を登録する' + (c.error ? '（✕の行は飛ばします）' : '');
  $('im-note').textContent = res.done ? '暗証番号は、本人がはじめて打刻用タブレットを使うときに自分で決めます。'
    : (c.error ? '✕の行は、表を直してからもう一度「内容を確かめる」を押すと登録できます。このまま登録して、✕の行だけあとで入れ直してもかまいません。' : '');
}

function runImport() {
  if (!importReady) return;
  if (!confirm($('im-run').textContent.replace(/（.*$/, '') + 'します。よろしいですか？')) return;
  call('adminImportStaff', admin.name, admin.pin, importReady, true).then(function (res) {
    importReady = null;
    renderImportResult(res);
    renderMaster(res.master);
    toast('スタッフをまとめて登録しました');
  }).catch(showError);
}

$('staff-import-btn').onclick = openImportDialog;
$('im-close').onclick = function () { $('import-dialog').hidden = true; };
$('im-template').onclick = downloadImportTemplate;
$('im-check').onclick = checkImport;
$('im-run').onclick = runImport;
$('im-text').addEventListener('input', resetImportResult);
$('im-file').onchange = function () {
  const f = this.files[0];
  if (!f) return;
  readImportFile(f).then(function (text) { $('im-text').value = text; resetImportResult(); checkImport(); }).catch(showError);
};
