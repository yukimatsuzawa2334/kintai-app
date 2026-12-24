// 使い方ガイド：項目ごとに開いて読む画面（スタッフのアプリ・管理者用の画面で共通）
// guide：{ title, updated, sections: [{ title, html, subs: [{ title, html }] }] }（サーバーが作った文章。worker/manual.mjs）

// box の中に、探す欄と項目の一覧を作る
function renderGuide(box, guide) {
  const text = function (html) { const d = document.createElement('div'); d.innerHTML = html; return d.textContent || ''; };
  box.innerHTML = '<div class="g-tools"><input type="search" class="g-search" placeholder="🔍 ことばで探す（例：暗証番号、休暇）">' +
    '<button type="button" class="g-all">すべて開く</button><button type="button" class="g-none">すべて閉じる</button></div>' +
    '<p class="g-empty" hidden>そのことばは見つかりませんでした。</p>' +
    guide.sections.map(function (s, i) {
      return '<details class="g-sec" data-i="' + i + '"><summary><span class="g-no">' + (i + 1) + '</span>' + escapeHtml(s.title) + '</summary><div class="g-body">' + s.html +
        s.subs.map(function (u, j) {
          return '<details class="g-sub" data-j="' + j + '"><summary>' + escapeHtml(u.title) + '</summary><div class="g-body">' + u.html + '</div></details>';
        }).join('') + '</div></details>';
    }).join('') + '<p class="g-date">' + escapeHtml(guide.title) + '　' + escapeHtml(String(guide.updated).replace(/-/g, '/')) + ' 版</p>';
  const secs = box.querySelectorAll('.g-sec');
  const setAll = function (open) { Array.prototype.forEach.call(box.querySelectorAll('details'), function (d) { d.hidden = false; d.open = open; }); box.querySelector('.g-empty').hidden = true; };
  box.querySelector('.g-all').onclick = function () { box.querySelector('.g-search').value = ''; setAll(true); };
  box.querySelector('.g-none').onclick = function () { box.querySelector('.g-search').value = ''; setAll(false); };
  // 探す：ことばが入っている項目だけを出して、開く
  box.querySelector('.g-search').oninput = function () {
    const q = this.value.trim().toLowerCase();
    if (!q) return setAll(false);
    let found = 0;
    Array.prototype.forEach.call(secs, function (el) {
      const s = guide.sections[el.dataset.i];
      const inTitle = s.title.toLowerCase().indexOf(q) >= 0;
      const inBody = text(s.html).toLowerCase().indexOf(q) >= 0;
      let inSub = false;
      Array.prototype.forEach.call(el.querySelectorAll('.g-sub'), function (sub) {
        const u = s.subs[sub.dataset.j];
        const hit = (u.title + text(u.html)).toLowerCase().indexOf(q) >= 0;
        sub.hidden = !(hit || inTitle);
        sub.open = hit;
        if (hit) inSub = true;
      });
      const hit = inTitle || inBody || inSub;
      el.hidden = !hit;
      el.open = hit;
      if (hit) found++;
    });
    box.querySelector('.g-empty').hidden = found > 0;
  };
}

// 決まった項目を開いて、そこまで動かす（ほかの項目は閉じる）。secPart・subPart は見出しの一部
function guideJump(box, guide, secPart, subPart) {
  const search = box.querySelector('.g-search');
  if (!search) return;
  search.value = '';
  let target = null;
  Array.prototype.forEach.call(box.querySelectorAll('.g-sec'), function (el) {
    const s = guide.sections[el.dataset.i];
    const hit = !!secPart && s.title.indexOf(secPart) >= 0;
    el.hidden = false;
    el.open = hit;
    if (hit) target = el;
    Array.prototype.forEach.call(el.querySelectorAll('.g-sub'), function (sub) {
      const on = hit && !!subPart && s.subs[sub.dataset.j].title.indexOf(subPart) >= 0;
      sub.hidden = false;
      sub.open = on;
      if (on) target = sub;
    });
  });
  box.querySelector('.g-empty').hidden = true;
  if (target && target.scrollIntoView) target.scrollIntoView({ block: 'start' });
}
