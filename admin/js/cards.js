// ---------------------------------------------
// 狭い画面では、表を「カード形」に切りかえる（横スクロールをなくす）
//   table に data-cards="幅" を付けておくと、表の入る場所がその幅より狭いとき、
//   または表が場所からはみ出すときに、class="as-cards" を付ける（見た目は admin.css）
//   マスには、見出しの名前を data-label として持たせる（CSS が小さく出す）
// ---------------------------------------------
(function () {
  const tables = Array.prototype.slice.call(document.querySelectorAll('table[data-cards]'));
  if (!tables.length) return;
  const headTexts = function (table) {
    return Array.prototype.map.call(table.querySelectorAll('thead th'), function (th) { return th.textContent.replace(/[▲▼]/g, '').trim(); });
  };
  // マスに見出しの名前を付ける（見出しと同じ数のマスがある行だけ。小計・「ありません」の行は付けない）
  const label = function (table) {
    const heads = headTexts(table);
    Array.prototype.forEach.call(table.querySelectorAll('tbody tr'), function (tr) {
      if (tr.children.length !== heads.length) return;
      Array.prototype.forEach.call(tr.children, function (td, k) {
        if (heads[k]) { if (td.dataset.label !== heads[k]) td.dataset.label = heads[k]; } else if (td.dataset.label) delete td.dataset.label;
      });
    });
  };
  // 表のままで入るかどうかを確かめて、切りかえる
  const check = function (table) {
    const box = table.parentElement;
    const w = box.clientWidth;
    if (!w) return;   // かくれている画面
    const limit = Number(table.dataset.cards) || 0;
    let cards = w < limit;
    if (!cards) {
      const was = table.classList.contains('as-cards');
      if (was) table.classList.remove('as-cards');
      cards = table.offsetWidth > w + 1;
      if (was && cards) table.classList.add('as-cards');
    }
    table.classList.toggle('as-cards', cards);
  };
  tables.forEach(function (table) {
    let busy = false;
    const run = function () {
      if (busy) return;
      busy = true;
      setTimeout(function () { busy = false; label(table); check(table); }, 30);
    };
    new MutationObserver(run).observe(table.tBodies[0] || table, { childList: true, subtree: true });
    if (window.ResizeObserver) new ResizeObserver(run).observe(table.parentElement);
    window.addEventListener('resize', run);
    document.addEventListener('click', function () { setTimeout(run, 60); });   // 画面やタブを切りかえたあとにも確かめる
    run();
  });
})();
