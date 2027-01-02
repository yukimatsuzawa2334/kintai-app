// ---------------------------------------------
// 給料の画面の「まとめて入力」：その月の手当・天引きを、全員分ひとつの表で入れる
//   手当の列＝みんなの手当の名前（毎月の手当は「この月だけの金額」、それ以外は「その月だけの手当」になる）
//   天引きの列＝みんなに付いている天引きの項目（付いていない人のマスは入れられない）
//   空欄＝いつもどおり。変えた人の分だけ保存する。
// ---------------------------------------------
let mbState = null;   // { people, alwCols: [名前], dedCols: [{ item, kind }], first: { 名前: 行の中身 } }

// 表に出す人と列を決める（画面に関係ない部分。テストしやすいように分けてある）
function monthBulkModel(res, extraCols) {
  const people = ((res && res.people) || []).filter(function (p) { return p.canEditDeductions; });
  const alwCols = [], dedCols = [];
  people.forEach(function (p) {
    (p.allowances || []).forEach(function (a) { if (alwCols.indexOf(a.item) < 0) alwCols.push(a.item); });
    (p.deductions || []).forEach(function (d) {
      if (!d.system && !d.once && !dedCols.some(function (c) { return c.item === d.item; })) dedCols.push({ item: d.item, kind: d.kind });
    });
  });
  (extraCols || []).forEach(function (n) { if (n && alwCols.indexOf(n) < 0) alwCols.push(n); });
  return { people: people, alwCols: alwCols, dedCols: dedCols };
}

// その人の、今の値（マスに最初に入れる文字）と、うすく出す「いつもの値」
function monthBulkCell(p, kind, col) {
  if (kind === 'alw') {
    const a = (p.allowances || []).find(function (x) { return x.item === col; });
    if (!a) return { value: '', hint: '' };
    if (a.kind === '毎月') return { value: a.changed ? String(a.amount) : '', hint: String(a.usual) };
    return { value: String(a.amount), hint: '' };
  }
  const d = (p.deductions || []).find(function (x) { return !x.system && !x.once && x.item === col.item; });
  if (!d) return null;   // この人には付いていない
  if (d.kind === '1回あたり') return { value: d.count ? String(d.count) : '', hint: '0' };
  return { value: d.changed ? String(d.amount) : '', hint: String(d.unit) };
}

// 表の中身から、変えた人の分だけ送る形を作る
//   rows: [{ member, alw: { 名前: 文字 }, ded: { 項目: 文字 } }]、first: 開いたときの同じ形
function monthBulkChanges(rows, first, dedCols) {
  const out = [];
  rows.forEach(function (r) {
    const f = first[r.member] || { alw: {}, ded: {} };
    const diff = function (now, was) {
      return Object.keys(now).some(function (k) { return String(now[k]).trim() !== String(was[k] === undefined ? '' : was[k]).trim(); });
    };
    const one = { member: r.member };
    if (diff(r.ded, f.ded)) {
      one.deductions = dedCols.filter(function (c) { return r.ded[c.item] !== undefined; }).map(function (c) {
        const v = String(r.ded[c.item]).trim();
        return c.kind === '1回あたり' ? { item: c.item, count: v } : { item: c.item, amount: v };
      });
    }
    if (diff(r.alw, f.alw)) {
      one.allowances = Object.keys(r.alw).map(function (k) { return { item: k, amount: String(r.alw[k]).trim() }; });
    }
    if (one.deductions || one.allowances) out.push(one);
  });
  return out;
}

function readMonthBulkRows() {
  return Array.prototype.map.call($('mb-body').querySelectorAll('tr'), function (tr) {
    const r = { member: tr.dataset.member, alw: {}, ded: {} };
    Array.prototype.forEach.call(tr.querySelectorAll('input'), function (i) { r[i.dataset.kind][i.dataset.col] = i.value; });
    return r;
  });
}

function renderMonthBulk(extraCols, keep) {
  const m = monthBulkModel(lastPayroll, extraCols);
  const month = $('f-month').value;
  $('mb-title').textContent = month.replace('-', '年') + '月の手当・天引きをまとめて入力';
  const th = function (cls, text, sub) { return '<th class="' + cls + '">' + escapeHtml(text) + (sub ? '<small>' + sub + '</small>' : '') + '</th>'; };
  $('mb-head').innerHTML = '<tr><th class="mb-name">スタッフ</th>' +
    m.alwCols.map(function (c) { return th('mb-alw', c, '手当（円）'); }).join('') +
    m.dedCols.map(function (c) { return th('mb-ded', c.item, c.kind === '1回あたり' ? '天引き（回数）' : '天引き（円）'); }).join('') + '</tr>';
  const cell = function (kind, col, c, old) {
    if (!c) return '<td class="mb-none" title="この人には付いていない項目です">—</td>';
    const v = old !== undefined ? old : c.value;
    return '<td><input type="number"' + (kind === 'alw' ? '' : ' min="0" inputmode="numeric"') + ' data-kind="' + kind + '" data-col="' + escapeHtml(col) + '" value="' + escapeHtml(v) + '" placeholder="' + escapeHtml(c.hint) + '"></td>';
  };
  $('mb-body').innerHTML = m.people.map(function (p) {
    const k = keep && keep[p.member];
    return '<tr data-member="' + escapeHtml(p.member) + '"><th class="mb-name">' + escapeHtml(p.member) + '</th>' +
      m.alwCols.map(function (c) { return cell('alw', c, monthBulkCell(p, 'alw', c), k ? k.alw[c] : undefined); }).join('') +
      m.dedCols.map(function (c) { return cell('ded', c.item, monthBulkCell(p, 'ded', c), k ? k.ded[c.item] : undefined); }).join('') + '</tr>';
  }).join('');
  $('mb-empty').hidden = !!(m.people.length && (m.alwCols.length || m.dedCols.length));
  $('mb-empty').textContent = !m.people.length ? 'この条件で入力できるスタッフがいません。' : 'まだ列がありません。下の「＋ 手当の列を足す」で、手当の名前を入れて列を作ってください。';
  $('mb-names').innerHTML = ((lastPayroll && lastPayroll.allowanceNames) || []).map(function (n) { return '<option value="' + escapeHtml(n) + '">'; }).join('');
  return m;
}

function openMonthBulk() {
  if (!lastPayroll) return toast('先に月を選んで、給料を表示してください', true);
  const m = renderMonthBulk([], null);
  const first = {};
  readMonthBulkRows().forEach(function (r) { first[r.member] = r; });
  mbState = { extra: [], dedCols: m.dedCols, first: first };
  $('mb-dialog').hidden = false;
}

// 手当の列を足す（今入れてある数字は残す）
function addMonthBulkCol() {
  const name = $('mb-new').value.replace(/\s+/g, ' ').trim();
  if (!name) return toast('手当の名前を入れてください', true);
  if (/[,、，=＝]/.test(name)) return toast('手当の名前に「、」や「=」は使えません', true);
  const keep = {};
  readMonthBulkRows().forEach(function (r) { keep[r.member] = r; });
  if (mbState.extra.indexOf(name) < 0) mbState.extra.push(name);
  renderMonthBulk(mbState.extra, keep);
  // 足した列は、開いたときは空だったことにする
  Object.keys(mbState.first).forEach(function (k) { if (mbState.first[k].alw[name] === undefined) mbState.first[k].alw[name] = ''; });
  $('mb-new').value = '';
}

// Excel からの貼りつけ：選んだマスを左上にして、表のまま入れる
function pasteMonthBulk(e) {
  const t = e.target;
  if (!t || t.tagName !== 'INPUT' || !t.dataset.kind) return;
  const text = (e.clipboardData || window.clipboardData).getData('text');
  if (!/[\t\n]/.test(text.replace(/\r?\n$/, ''))) return;   // 1マス分なら、ふつうの貼りつけ
  e.preventDefault();
  const lines = text.replace(/\r/g, '').replace(/\n$/, '').split('\n').map(function (l) { return l.split('\t'); });
  const trs = Array.prototype.slice.call($('mb-body').querySelectorAll('tr'));
  const tr0 = trs.indexOf(t.closest('tr'));
  const td0 = Array.prototype.indexOf.call(t.closest('tr').children, t.closest('td'));
  let filled = 0;
  lines.forEach(function (cells, i) {
    const tr = trs[tr0 + i];
    if (!tr) return;
    cells.forEach(function (c, j) {
      const td = tr.children[td0 + j];
      const input = td && td.querySelector('input');
      if (!input) return;
      const v = String(c).replace(/[,，円回\s¥￥]/g, '').replace(/[０-９]/g, function (d) { return String.fromCharCode(d.charCodeAt(0) - 65248); });
      if (v !== '' && !/^\d+$/.test(v)) return;
      input.value = v;
      filled++;
    });
  });
  toast(filled + ' マスに貼りつけました');
}

// Enter で下のマスへ
function keyMonthBulk(e) {
  const t = e.target;
  if (e.key !== 'Enter' || !t || t.tagName !== 'INPUT' || !t.dataset.kind) return;
  e.preventDefault();
  const idx = Array.prototype.indexOf.call(t.closest('tr').children, t.closest('td'));
  let tr = t.closest('tr').nextElementSibling;
  while (tr && !tr.children[idx].querySelector('input')) tr = tr.nextElementSibling;
  if (tr) { const n = tr.children[idx].querySelector('input'); n.focus(); n.select(); }
}

function saveMonthBulk() {
  const people = monthBulkChanges(readMonthBulkRows(), mbState.first, mbState.dedCols);
  if (!people.length) return toast('変えたところがありません', true);
  const filter = { month: $('f-month').value, location: $('f-location').value, member: $('f-member').value };
  $('mb-save').disabled = true;
  call('adminSaveMonthBulk', admin.name, admin.pin, { month: filter.month, filter: filter, people: people }).then(function (res) {
    $('mb-dialog').hidden = true;
    toast(people.length + ' 人分の手当・天引きを保存しました');
    renderPayroll(res);
  }).catch(showError).then(function () { $('mb-save').disabled = false; });
}

if (typeof document !== 'undefined' && document.getElementById('mb-open')) {
  $('mb-open').onclick = openMonthBulk;
  $('mb-close').onclick = function () { $('mb-dialog').hidden = true; };
  $('mb-add').onclick = addMonthBulkCol;
  $('mb-save').onclick = saveMonthBulk;
  $('mb-body').addEventListener('paste', pasteMonthBulk);
  $('mb-body').addEventListener('keydown', keyMonthBulk);
}
