// =============================================
// 一覧の並び替え
//   ・見出しを押すと、その列で並び替える（押すたびに 昇順 → 降順 → 元の順）
//   ・「名前」の列は、シフトの画面で決めたスタッフの順番で並ぶ（あいうえお順ではない）
//   ・名前の列がある一覧は、はじめからスタッフの順番で出す
// 表の中身は、ほかの処理が描き直すので、描き直されるたびに並べ直す
// =============================================

const SORT_KEY = 'kintai-table-sort';
// 並び替えできる一覧（tbody の id）。def：はじめの並び（名前の列でスタッフの順）
const SORT_TABLES = {
  'record-body': { def: '名前' }, 'count-body': { def: '名前' }, 'hopelog-body': {}, 'net-body': {},
  'staff-body': { def: '名前' }, 'dev-body': {}, 'tpl-body': {}, 'adm-body': {},
};
let sortState = {};
try { sortState = JSON.parse(localStorage.getItem(SORT_KEY) || '{}') || {}; } catch (e) { sortState = {}; }

// スタッフの順番（担当拠点の並び順に、その拠点のスタッフの順。かけもちの人は、最初に出てくる拠点の位置）
function staffRankMap() {
  const rank = {};
  let n = 0;
  if (!adminInfo) return rank;
  (adminInfo.locations || []).forEach(function (l) {
    ((adminInfo.members || {})[l] || []).forEach(function (m) { if (rank[m] === undefined) rank[m] = n++; });
  });
  return rank;
}
// 名前の一覧を、スタッフの順番に並べるための比較（順番にいない人はうしろ。同じなら元の順）
function byStaffOrder(nameOf) {
  const rank = staffRankMap();
  const r = function (x) { const v = rank[nameOf(x)]; return v === undefined ? 1e9 : v; };
  return function (a, b) { return r(a) - r(b); };
}

// セルの文字から、並べるための値を作る（日付・時刻・金額・数は数で、ほかは文字で比べる）
function sortKey(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  let m = /^(\d{1,2})\/(\d{1,2})/.exec(t);
  if (m) return Number(m[1]) * 100 + Number(m[2]);
  m = /^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/.exec(t);
  if (m) return Number(m[1]) * 10000 + Number(m[2]) * 100 + Number(m[3]);
  m = /^(\d{1,3}):(\d{2})/.exec(t);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  const yens = t.match(/-?[\d,]+(?=円)/g);
  if (yens) return Number(yens[yens.length - 1].replace(/,/g, ''));
  m = /^(\d+)時間(?:(\d+)分)?/.exec(t);
  if (m) return Number(m[1]) * 60 + Number(m[2] || 0);
  m = /^(\d+)歳$/.exec(t);
  if (m) return Number(m[1]);
  if (/^-?[\d,]+(\.\d+)?$/.test(t)) return Number(t.replace(/,/g, ''));
  return t === '—' ? '' : t;
}
function compareKeys(a, b) {
  const na = typeof a === 'number', nb = typeof b === 'number';
  if (na && nb) return a - b;
  if (na !== nb) return na ? -1 : 1;   // 数を先に、文字（空など）をあとに
  return a.localeCompare(b, 'ja');
}

// 見出しの文字（チェックや記号をのぞく）
function headText(th) { return th.textContent.replace(/[▲▼]/g, '').trim(); }

// 一覧を、今の並び替えの設定で並べ直す
function applyTableSort(tbody) {
  const conf = SORT_TABLES[tbody.id];
  const heads = Array.prototype.slice.call(tbody.parentNode.querySelectorAll('thead th'));
  let st = sortState[tbody.id];
  if (st && !heads.some(function (h) { return headText(h) === st.col; })) st = null;
  if (!st && conf.def && heads.some(function (h) { return headText(h) === conf.def; })) st = { col: conf.def, dir: 1, auto: true };
  heads.forEach(function (h) { h.dataset.sort = st && !st.auto && headText(h) === st.col ? (st.dir > 0 ? 'asc' : 'desc') : ''; });
  // 並べるのは、ふつうの行だけ。「合計」や「ありません」の行（列をまとめた行）は、うしろにそのまま置く
  const all = Array.prototype.slice.call(tbody.rows);
  // 見出しや小計の行（動かさない行）で区切られたまとまりごとに、その中だけを並べる
  const fixed = function (r) { return r.cells.length !== heads.length || r.classList.contains('grand') || r.classList.contains('sub') || r.classList.contains('loc-head'); };
  if (!st) return;
  const runs = [];
  let run = null;
  all.forEach(function (r) {
    if (fixed(r)) { run = null; return; }
    if (!run) { run = { rows: [], before: null }; runs.push(run); }
    run.rows.push(r);
  });
  runs.forEach(function (g) { g.before = g.rows[g.rows.length - 1].nextElementSibling; });
  const idx = heads.findIndex(function (h) { return headText(h) === st.col; });
  const rank = st.col === '名前' ? staffRankMap() : null;
  runs.forEach(function (g) {
    const rows = g.rows;
    if (rows.length < 2) return;
    const keyed = rows.map(function (r, i) {
      const text = r.cells[idx].textContent;
      let key = sortKey(text);
      if (rank) {
        // 名前の列：セルの文字の先頭が、スタッフの名前と合う人の順番（「自分」「未設定」などの印が付いていてもよい）
        const t = text.replace(/\s+/g, ' ').trim();
        let best = null;
        Object.keys(rank).forEach(function (n) { if (t.indexOf(n) === 0 && (best === null || n.length > best.length)) best = n; });
        key = best === null ? 1e9 : rank[best];
      }
      return { r: r, i: i, key: key };
    });
    // 空（—）の行は、昇順でも降順でも、いちばんうしろ
    keyed.sort(function (a, b) {
      const ea = a.key === '', eb = b.key === '';
      if (ea !== eb) return ea ? 1 : -1;
      return compareKeys(a.key, b.key) * st.dir || a.i - b.i;
    });
    if (keyed.every(function (k, i) { return k.r === rows[i]; })) return;
    keyed.forEach(function (k) { tbody.insertBefore(k.r, g.before); });
  });
}

// 見出しを押したとき：昇順 → 降順 → 元の順
function onSortHead(tbody, th) {
  const col = headText(th);
  const now = sortState[tbody.id];
  if (!now || now.col !== col) sortState[tbody.id] = { col: col, dir: 1 };
  else if (now.dir > 0) sortState[tbody.id] = { col: col, dir: -1 };
  else delete sortState[tbody.id];
  try { localStorage.setItem(SORT_KEY, JSON.stringify(sortState)); } catch (e) {}
  // 元の順にもどすときは、描き直してもらう（サーバーから来た順は、表の中には残っていないため）
  if (!sortState[tbody.id] && typeof SORT_REDRAW[tbody.id] === 'function') SORT_REDRAW[tbody.id]();
  else applyTableSort(tbody);
}
// 元の順にもどすときの描き直し
const SORT_REDRAW = {
  'record-body': function () { loadRecords(); }, 'count-body': function () { renderShiftCounts(); }, 'hopelog-body': function () { loadHopeLog(); },
  'net-body': function () { loadPayroll(); }, 'staff-body': function () { renderStaffTable(masterData); }, 'dev-body': function () { renderDevices(masterData); },
  'tpl-body': function () { renderTemplateTable(); }, 'adm-body': function () { renderAdminTable(masterData); },
};

Object.keys(SORT_TABLES).forEach(function (id) {
  const tbody = document.getElementById(id);
  if (!tbody) return;
  Array.prototype.forEach.call(tbody.parentNode.querySelectorAll('thead th'), function (th) {
    if (!headText(th)) return;   // ボタンの列
    th.classList.add('sort-th');
    th.title = '押すと、この列で並び替えます（もう一度で逆順、3回目で元の順）';
    th.addEventListener('click', function (e) {
      if (e.target.closest('input, button, select, a')) return;
      onSortHead(tbody, th);
    });
  });
  // 中身が描き直されたら、並べ直す（自分で並べ直したときは、何もしない）
  let busy = false;
  new MutationObserver(function () {
    if (busy) return;
    busy = true;
    try { applyTableSort(tbody); } catch (e) {}
    setTimeout(function () { busy = false; }, 0);
  }).observe(tbody, { childList: true });
});
