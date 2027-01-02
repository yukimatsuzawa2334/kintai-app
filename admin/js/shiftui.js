// =============================================
// シフト画面の操作：右クリックメニュー・テンプレ・ドラッグ&ドロップ
// =============================================

const SNAP_MIN = 15;        // ドラッグで動かすときの刻み（分）
const LONG_PRESS_MS = 550;  // スマホで長押しとみなす時間
let lastMenuAt = 0;

// ---------- 右クリックメニュー ----------

// メニューを出す（items: [{label, action, danger}] / '-' は区切り線）
function showMenu(x, y, items) {
  hideMenu();
  lastMenuAt = Date.now();
  const menu = document.createElement('div');
  menu.className = 'ctx-menu';
  menu.id = 'ctx-menu';
  items.forEach(function (it) {
    if (it === '-') { menu.appendChild(document.createElement('hr')); return; }
    if (it.title) { const t = document.createElement('div'); t.className = 'ctx-title'; t.textContent = it.title; menu.appendChild(t); return; }
    const b = document.createElement('button');
    b.textContent = it.label;
    if (it.danger) b.className = 'danger';
    b.onclick = function () { hideMenu(); it.action(); };
    menu.appendChild(b);
  });
  document.body.appendChild(menu);
  placeMenu(menu, x, y);
}

// メニューが画面からはみ出さないように置く
function placeMenu(menu, x, y) {
  const w = menu.offsetWidth, h = menu.offsetHeight;
  menu.style.left = Math.max(4, Math.min(x, window.innerWidth - w - 4)) + 'px';
  menu.style.top = Math.max(4, Math.min(y, window.innerHeight - h - 4)) + 'px';
}

// メニューを閉じる
function hideMenu() {
  const m = $('ctx-menu');
  if (m) m.remove();
}

// 右クリック（パソコン）と長押し（スマホ）の両方で handler を呼ぶ
function onMenuGesture(el, handler) {
  el.addEventListener('contextmenu', function (e) {
    e.preventDefault();
    if (Date.now() - lastMenuAt < 700) return;
    handler(e.clientX, e.clientY, e);
  });
  let timer = null, sx = 0, sy = 0;
  el.addEventListener('touchstart', function (e) {
    const t = e.touches[0];
    sx = t.clientX; sy = t.clientY;
    timer = setTimeout(function () { timer = null; handler(sx, sy, e); }, LONG_PRESS_MS);
  }, { passive: true });
  el.addEventListener('touchmove', function (e) {
    const t = e.touches[0];
    if (timer && Math.hypot(t.clientX - sx, t.clientY - sy) > 8) { clearTimeout(timer); timer = null; }
  }, { passive: true });
  el.addEventListener('touchend', function () { if (timer) { clearTimeout(timer); timer = null; } });
}

document.addEventListener('click', function (e) {
  if (Date.now() - lastMenuAt < 700) return; // 長押しの直後の「クリック」では閉じない
  if (!e.target.closest('#ctx-menu')) hideMenu();
});
document.addEventListener('keydown', function (e) { if (e.key === 'Escape') hideMenu(); });
window.addEventListener('scroll', hideMenu, true);

// ---------- カレンダーの右クリック ----------

// カレンダーの日付マスに右クリックメニューを付ける
function bindCalendarMenu() {
  Array.prototype.forEach.call($('a-calendar').querySelectorAll('.cal-day[data-date]'), function (cell) {
    onMenuGesture(cell, function (x, y) { showMenu(x, y, dayMenuItems(cell.dataset.date)); });
  });
}

// 日付マスのメニューの中身（追加・テンプレで追加・その日のシフトの編集・その日の未確定をまとめて確定）
function dayMenuItems(date) {
  const d = new Date(date + 'T00:00:00');
  const label = (d.getMonth() + 1) + '/' + d.getDate();
  const items = [{ label: '＋ ' + label + ' にシフトを追加', action: function () { openShiftDialog(null, date); } }];
  usableTemplates(shiftLocation).forEach(function (t) {
    items.push({ label: '　' + t.name + '（' + tplTimeText(t) + '）で追加', action: function () { openShiftDialog(null, date, t); } });
  });
  const list = adminShiftList.filter(function (s) { return s.date === date; });
  if (list.length) items.push('-');
  list.forEach(function (s) {
    items.push({ label: '✎ ' + s.member + '　' + shiftTimeText(s), action: function () { openShiftDialog(s); } });
  });
  // その日の未確定のシフトを、まとめて確定する
  const tent = list.filter(function (s) { return s.status === '未確定'; });
  if (tent.length) {
    items.push({ label: '✅ ' + label + ' の未確定のシフトを確定する（' + tent.length + '件）', action: function () {
      // 区分を決めている拠点：区分も選べる画面で確定する
      if (((shiftRule && shiftRule.groups) || []).length && shiftLocation) { openConfirmDay(date, tent.length); return; }
      if (!confirm(label + ' の未確定のシフト ' + tent.length + '件を確定します。\n\n' + tent.map(function (s) { return '・' + s.member + '　' + shiftTimeText(s); }).join('\n') + '\n\nよろしいですか？')) return;
      call('adminConfirmShifts', admin.name, admin.pin, { location: shiftLocation, from: date, to: date }).then(function (r) {
        toast(r.count ? label + ' のシフト ' + r.count + '件を確定しました（' + (r.noticed ? r.noticed + '人にお知らせ' : 'お知らせなし') + '）' + skipNote(r) : r.skipped ? skipNote(r).trim() : '未確定のシフトはありませんでした', false);
        loadShifts();
      }).catch(showError);
    } });
  }
  items.push('-', { label: '🌴 ' + label + ' に休暇を入れる', action: function () { openLeaveDialog(null, date); } });
  adminLeaveList.filter(function (l) { return l.date === date; }).forEach(function (l) {
    items.push({ label: '✎ 休暇：' + l.member + (l.memo ? '（' + l.memo + '）' : ''), action: function () { openLeaveDialog(l); } });
  });
  items.push('-', { label: '🕒 この日の時間帯の表を見る', action: function () { selectedDay = date; renderAdminShifts(adminShiftList); } });
  return items;
}

// ---------- テンプレ ----------

// その拠点で使えるテンプレ（全拠点用＋その拠点用）
function usableTemplates(location) {
  return (adminInfo.templates || []).filter(function (t) { return !t.location || t.location === location; });
}

// テンプレの時間の書き方（中抜けがあれば「6:00〜10:00 ／ 16:00〜21:00」）
function tplTimeText(t) {
  return shiftTimeText(t) + (t.start2 && t.end2 ? ' ／ ' + shiftTimeText({ start: t.start2, end: t.end2 }) : '');
}

// 追加フォームの「中抜けのあと（2つめの時間）」を出す・かくす。修正のときは使わない
function setSplit(on, start2, end2) {
  const can2 = !editingShiftId;
  $('s-split').hidden = !(on && can2);
  $('s-split-on').hidden = !can2 || (on && can2);
  $('s-start2').value = on && can2 ? (start2 || '') : '';
  $('s-end2').value = on && can2 ? (end2 || '') : '';
}
function splitOn() { return !$('s-split').hidden; }
$('s-split-on').onclick = function () { setSplit(true, '', ''); renderTemplateChips(); $('s-start2').focus(); };
$('s-split-off').onclick = function () { setSplit(false); renderTemplateChips(); };

// 追加フォームにテンプレのボタンを並べる
function renderTemplateChips() {
  const loc = $('s-location').value;
  const list = usableTemplates(loc);
  $('s-templates').innerHTML = (list.length ? list.map(function (t, i) {
    const on = $('s-start').value === t.start && $('s-end').value === t.end && (splitOn() ? $('s-start2').value : '') === (t.start2 || '') && (splitOn() ? $('s-end2').value : '') === (t.end2 || '') ? ' on' : '';
    return '<span class="tpl' + on + '" data-i="' + i + '">' + escapeHtml(t.name) + '<small>' + tplTimeText(t) + '</small>' +
      '<b class="tpl-del" data-i="' + i + '" title="テンプレを削除">×</b></span>';
  }).join('') : '<span class="note">テンプレはまだありません</span>');
  Array.prototype.forEach.call($('s-templates').querySelectorAll('.tpl'), function (el) {
    el.onclick = function (e) {
      const t = list[el.dataset.i];
      if (e.target.classList.contains('tpl-del')) return deleteTemplate(t);
      $('s-start').value = t.start;
      $('s-end').value = t.end;
      setSplit(!!t.start2, t.start2, t.end2);   // 中抜けのテンプレは、2つめの時間も入れる（修正のときは1つめだけ）
      renderTemplateChips();
    };
  });
}

// 今の開始・終了をテンプレとして保存する
function saveTemplate() {
  const start = $('s-start').value, end = $('s-end').value;
  if (!start || !end) return toast('先に開始と終了を入れてください', true);
  const name = prompt('テンプレの名前（例：早番）\n' + $('s-location').value + ' 用として保存します', '');
  if (!name) return;
  const data = { name: name.trim(), location: $('s-location').value, start: start, end: end };
  if (splitOn()) {
    if (!$('s-start2').value || !$('s-end2').value) return toast('中抜けのあとの開始と終了を入れてください', true);
    data.start2 = $('s-start2').value; data.end2 = $('s-end2').value;
  }
  call('adminSaveTemplate', admin.name, admin.pin, data).then(function (list) {
    adminInfo.templates = list;
    renderTemplateChips();
    if (typeof renderTemplateTable === 'function') renderTemplateTable();
    toast('テンプレ「' + data.name + '」を保存しました');
  }).catch(showError);
}

// テンプレを削除する（確認してから）
function deleteTemplate(t) {
  if (!confirm('テンプレ「' + t.name + '」を削除しますか？（登録済みのシフトは消えません）')) return;
  call('adminDeleteTemplate', admin.name, admin.pin, { name: t.name, location: t.location }).then(function (list) {
    adminInfo.templates = list;
    renderTemplateChips();
    if (typeof renderTemplateTable === 'function') renderTemplateTable();
    toast('テンプレを削除しました');
  }).catch(showError);
}

$('s-save-tpl').onclick = saveTemplate;
$('s-location').addEventListener('change', renderTemplateChips);
$('s-start').addEventListener('input', renderTemplateChips);
$('s-end').addEventListener('input', renderTemplateChips);

// ---------- 時間帯の表（右クリック・ドラッグ&ドロップ） ----------

// 分を "09:30" の形にする（24時を超えたら翌日の時刻）
function minutesToTime(m) {
  const v = ((m % 1440) + 1440) % 1440;
  return String(Math.floor(v / 60)).padStart(2, '0') + ':' + String(v % 60).padStart(2, '0');
}

// 時間帯の表に、右クリックとドラッグの操作を付ける（items：{ s: シフト, off: 日のずれ（分） }）
function bindTimeline(items, range) {
  Array.prototype.forEach.call($('a-day').querySelectorAll('.tl-bar'), function (bar) {
    const v = items[bar.dataset.i];
    const s = v.s;
    enableDrag(bar, s, [range[0] - v.off, range[1] - v.off]);
    bar.addEventListener('contextmenu', function (e) { e.preventDefault(); showMenu(e.clientX, e.clientY, barMenuItems(s)); });
  });
  Array.prototype.forEach.call($('a-day').querySelectorAll('.tl-track'), function (track) {
    enableDragCreate(track, range);
    onMenuGesture(track, function (x, y, e) {
      if (e.target.closest && e.target.closest('.tl-bar')) return;
      const raw = minuteAt(track, x, range, 30);
      const date = raw >= 1440 ? addDays(selectedDay, 1) : raw < 0 ? addDays(selectedDay, -1) : selectedDay;   // 表が翌日にかかるとき
      const minute = ((raw % 1440) + 1440) % 1440;
      const member = track.dataset.member;
      showMenu(x, y, [{ label: '＋ ' + (date === selectedDay ? '' : date === addDays(selectedDay, 1) ? '翌日 ' : '前日 ') + minutesToTime(minute) + ' から ' + member + ' さんのシフトを追加', action: function () {
        openShiftDialog(null, date, { start: minutesToTime(minute), end: minutesToTime(minute + 8 * 60), member: member });
      } }]);
    });
  });
}

// 名前の行の空いているところを横にドラッグして離すと、その時間のシフト（確定。確定できない人は未確定）がそのまま入る（マウス・ペン。指は長押しのメニューで）
function enableDragCreate(track, range) {
  track.addEventListener('pointerdown', function (e0) {
    if (e0.button !== 0 || e0.pointerType === 'touch') return;
    if (e0.target.closest && e0.target.closest('.tl-bar')) return;
    e0.preventDefault();
    const from = minuteAt(track, e0.clientX, range, SNAP_MIN);
    const total = range[1] - range[0];
    let ghost = null, a = from, b = from;
    function onMove(e) {
      if (!ghost && Math.abs(e.clientX - e0.clientX) < 6) return;
      const at = Math.max(range[0], Math.min(range[1], minuteAt(track, e.clientX, range, SNAP_MIN)));
      a = Math.min(from, at); b = Math.max(from, at);
      if (!ghost) {
        ghost = document.createElement('div');
        ghost.className = 'tl-bar ghost';
        track.appendChild(ghost);
      }
      ghost.style.left = (a - range[0]) / total * 100 + '%';
      ghost.style.width = (b - a) / total * 100 + '%';
      ghost.textContent = shiftTimeText({ start: minutesToTime(a), end: minutesToTime(b) });
    }
    function cleanup() {
      if (ghost) ghost.remove();
      track.removeEventListener('pointermove', onMove);
      track.removeEventListener('pointerup', onUp);
      track.removeEventListener('pointercancel', cleanup);
    }
    function onUp(eUp) {
      const made = !!ghost;
      cleanup();
      if (!made || b - a < SNAP_MIN) return;
      // 表が翌日（または前日）にかかっているときは、始まりの時刻の日にする
      const date = a >= 1440 ? addDays(selectedDay, 1) : a < 0 ? addDays(selectedDay, -1) : selectedDay;
      // 離したら、そのままシフトとして保存する（直すときは、できた棒を押す）
      const data = { date: date, member: track.dataset.member, location: shiftLocation, start: minutesToTime(a), end: minutesToTime(b), memo: '', task: '', status: newShiftStatus() };
      const save = function (task) {
        data.task = task;
        saveShiftChecked(data).then(function () {
          window._lastShift = { start: data.start, end: data.end };
          toast(data.member + ' さんのシフト（' + shiftTimeText(data) + (task ? '・' + task : '') + '・' + data.status + '）を追加しました');
          loadShifts();
        }).catch(function (e) { showError(e); loadShifts(); });
      };
      // 拠点に区分（朝食・昼食など）があれば、離したところで区分を選ぶ（選ぶとそのまま入る。メニューの外を押すとやめる）
      const groups = (shiftRule && shiftRule.groups) || [];
      if (!groups.length) { save(''); return; }
      showMenu(eUp.clientX, eUp.clientY, [{ title: data.member + '　' + shiftTimeText(data) + '　区分を選ぶと入ります' }].concat(
        groups.map(function (g) { return { label: '🏷 ' + g, action: function () { save(g); } }; }),
        ['-', { label: '区分なしで入れる', action: function () { save(''); } }, { label: '✕ やめる', action: function () {} }]));
    }
    try { track.setPointerCapture(e0.pointerId); } catch (err) {}
    track.addEventListener('pointermove', onMove);
    track.addEventListener('pointerup', onUp);
    track.addEventListener('pointercancel', cleanup);
  });
}

// 棒の右クリックメニュー（編集・確定する／未確定に戻す・削除）
function barMenuItems(s) {
  return [
    { label: '✎ 編集する（' + s.member + '　' + shiftTimeText(s) + '）', action: function () { openShiftDialog(s); } },
    { label: s.status === '確定' ? '↩ 未確定に戻す' : '✅ 確定する', action: function () {
      const next = s.status === '確定' ? '未確定' : '確定';
      saveShiftChecked({ id: s.id, date: s.date, member: s.member, location: s.location, start: s.start, end: s.end, memo: s.memo, task: s.task, status: next }).then(function () {
        toast(s.member + ' さんのシフト（' + shiftTimeText(s) + '）を' + (next === '確定' ? '確定しました' : '未確定に戻しました'));
        loadShifts();
      }).catch(function (e) { showError(e); loadShifts(); });
    } },
    { label: '🗑 削除する', danger: true, action: function () { editingShiftId = s.id; deleteShift(); } },
  ].concat(groupMenuItems(s));
}
// 区分（朝食・昼食など）を、メニューから1回で付けかえる
function setShiftGroups(items, done) {
  call('adminSetShiftTasks', admin.name, admin.pin, { location: shiftLocation, items: items }).then(function (r) {
    done(r); loadShifts();
  }).catch(function (e) { showError(e); loadShifts(); });
}
function groupMenuItems(s) {
  const groups = (shiftRule && shiftRule.groups) || [];
  if (!groups.length || s.location !== shiftLocation) return [];
  const set = function (g) { return function () { setShiftGroups([{ id: s.id, task: g }], function () { toast(s.member + ' さんのシフトを' + (g ? '「' + g + '」にしました' : '区分なしにしました')); }); }; };
  // 未確定のシフト：区分を選ぶのと確定を、1回でできるようにする
  const confirmAs = function (g) {
    return function () {
      saveShiftChecked({ id: s.id, date: s.date, member: s.member, location: s.location, start: s.start, end: s.end, memo: s.memo, task: g, status: '確定' }).then(function () {
        toast(s.member + ' さんのシフト（' + shiftTimeText(s) + '）を「' + g + '」で確定しました');
        loadShifts();
      }).catch(function (e) { showError(e); loadShifts(); });
    };
  };
  const quick = s.status === '確定' ? [] : ['-', { title: '区分をつけて確定する（1回で）' }].concat(
    groups.map(function (g) { return { label: '✅ ' + g + ' で確定する', action: confirmAs(g) }; }));
  return quick.concat(['-', { title: (s.status === '確定' ? '区分：' : '区分だけ変える（未確定のまま）：今は ') + (s.task || 'なし') }],
    groups.filter(function (g) { return g !== s.task; }).map(function (g) { return { label: '🏷 ' + g + ' にする', action: set(g) }; }),
    s.task ? [{ label: '区分をはずす', action: set('') }] : []);
}

// ---------- 区分をまとめて付ける（その月の「区分なし」のシフトを、時間ごとにまとめて） ----------
function openGroupBulk() {
  const groups = (shiftRule && shiftRule.groups) || [];
  const month = $('f-month').value;
  const slots = {}, keys = [];
  adminShiftList.forEach(function (s) {
    if (s.date.slice(0, 7) !== month || s.location !== shiftLocation || groups.indexOf(s.task) >= 0) return;
    const k = s.start + '〜' + s.end + '\n' + (s.task || '');
    if (!slots[k]) { slots[k] = []; keys.push(k); }
    slots[k].push(s);
  });
  keys.sort();
  $('gb-target').textContent = shiftLocation + '・' + month.replace('-', '年') + '月の、区分が付いていないシフト（' + keys.reduce(function (n, k) { return n + slots[k].length; }, 0) + '件）';
  $('gb-body').innerHTML = keys.map(function (k, i) {
    const list = slots[k], s = list[0];
    const names = list.map(function (x) { return x.member; }).filter(function (v, j, a) { return a.indexOf(v) === j; });
    return '<tr><td><b>' + shiftTimeText(s) + '</b>' + (s.task ? '<br><small>今の業務内容：' + escapeHtml(s.task) + '</small>' : '') + '</td><td>' + list.length + '件<br><small>' + escapeHtml(names.slice(0, 4).join('、')) + (names.length > 4 ? ' ほか' : '') + '</small></td>' +
      '<td><select data-k="' + i + '"><option value="">付けない（そのまま）</option>' + groups.map(function (g) { return '<option>' + escapeHtml(g) + '</option>'; }).join('') + '</select></td></tr>';
  }).join('') || '<tr><td colspan="3">区分が付いていないシフトは、この月にはありません。</td></tr>';
  $('gb-save').hidden = !keys.length;
  $('gb-save').onclick = function () {
    const items = [];
    Array.prototype.forEach.call($('gb-body').querySelectorAll('select'), function (sel) {
      if (sel.value) slots[keys[Number(sel.dataset.k)]].forEach(function (s) { items.push({ id: s.id, task: sel.value }); });
    });
    if (!items.length) { toast('付ける区分を、どれか選んでください', true); return; }
    $('gb-save').disabled = true;
    call('adminSetShiftTasks', admin.name, admin.pin, { location: shiftLocation, items: items }).then(function (r) {
      $('gb-save').disabled = false;
      $('group-bulk-dialog').hidden = true;
      toast(r.changed + '件のシフトに区分を付けました');
      loadShifts();
    }).catch(function (e) { $('gb-save').disabled = false; showError(e); });
  };
  $('group-bulk-dialog').hidden = false;
}
$('group-bulk-btn').onclick = openGroupBulk;

// ---------- 区分を決める（シフトの画面から。マスタ管理の「シフトの区分」と同じもの） ----------
let gsGroups = [];
function readGsGroups() { gsGroups = Array.prototype.map.call($('gs-groups').querySelectorAll('input'), function (i) { return i.value; }); }
function renderGsGroups() {
  $('gs-groups').innerHTML = gsGroups.map(function (g, i) {
    return '<div class="sr-group"><span class="sr-group-no g' + (i % 8) + '">' + (i + 1) + '</span><input type="text" maxlength="30" placeholder="例：朝食" value="' + escapeHtml(g) + '">' +
      '<button type="button" data-act="up" data-i="' + i + '" title="上へ"' + (i === 0 ? ' disabled' : '') + '>▲</button>' +
      '<button type="button" data-act="down" data-i="' + i + '" title="下へ"' + (i === gsGroups.length - 1 ? ' disabled' : '') + '>▼</button>' +
      '<button type="button" data-act="del" data-i="' + i + '" title="消す">×</button></div>';
  }).join('') || '<span class="note">まだありません。「＋ 区分を追加」を押してください。</span>';
  Array.prototype.forEach.call($('gs-groups').querySelectorAll('button'), function (b) {
    b.onclick = function () {
      readGsGroups();
      const i = Number(b.dataset.i), j = b.dataset.act === 'up' ? i - 1 : i + 1;
      if (b.dataset.act === 'del') gsGroups.splice(i, 1);
      else { const t = gsGroups[i]; gsGroups[i] = gsGroups[j]; gsGroups[j] = t; }
      renderGsGroups();
    };
  });
}
$('group-set-btn').onclick = function () {
  gsGroups = ((shiftRule && shiftRule.groups) || []).slice();
  $('gs-title').textContent = shiftLocation + ' のシフトの区分を決める';
  renderGsGroups();
  $('group-set-dialog').hidden = false;
};
$('gs-add').onclick = function () {
  readGsGroups();
  if (gsGroups.length >= 12) { toast('区分は12個までです', true); return; }
  gsGroups.push('');
  renderGsGroups();
  const inputs = $('gs-groups').querySelectorAll('input');
  inputs[inputs.length - 1].focus();
};
$('gs-close').onclick = function () { $('group-set-dialog').hidden = true; };
$('gs-save').onclick = function () {
  readGsGroups();
  const loc = shiftLocation;
  call('adminSaveShiftGroups', admin.name, admin.pin, { location: loc, groups: gsGroups }).then(function () {
    $('group-set-dialog').hidden = true;
    toast(loc + ' の区分を保存しました');
    loadShifts();
  }).catch(showError);
};
$('gb-close').onclick = function () { $('group-bulk-dialog').hidden = true; };

// 表の上の横位置 x が何時何分か（step 分ごとに丸める）
function minuteAt(track, x, range, step) {
  const r = track.getBoundingClientRect();
  const m = range[0] + (x - r.left) / r.width * (range[1] - range[0]);
  return Math.round(m / step) * step;
}

// 棒をドラッグで動かせるようにする（真ん中＝移動、両端＝開始/終了の変更）
function enableDrag(bar, s, range) {
  bar.addEventListener('pointerdown', function (e) {
    if (e.button !== 0) return;
    e.preventDefault();
    const r = bar.getBoundingClientRect();
    const mode = e.clientX - r.left < 10 ? 'start' : r.right - e.clientX < 10 ? 'end' : 'move';
    startDrag(bar, s, range, mode, e);
  });
}

// ドラッグ中の動きと、離したときの保存
function startDrag(bar, s, range, mode, e0) {
  const track = bar.parentNode;
  const width = track.getBoundingClientRect().width;
  const total = range[1] - range[0];
  const orig = shiftSpan(s);
  let cur = orig.slice(), moved = false;
  let target = null;   // 上下に動かして、ほかの人の行に重ねたとき：その人の名前
  let pressTimer = e0.pointerType === 'touch' ? setTimeout(function () {
    pressTimer = null;
    if (!moved) { cleanup(); showMenu(e0.clientX, e0.clientY, barMenuItems(s)); }
  }, LONG_PRESS_MS) : null;
  bar.setPointerCapture(e0.pointerId);
  bar.classList.add('dragging');

  function onMove(e) {
    const dx = e.clientX - e0.clientX, dy = e.clientY - e0.clientY;
    if (!moved && Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
    moved = true;
    if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
    const delta = Math.round(dx / width * total / SNAP_MIN) * SNAP_MIN;
    cur = dragSpan(orig, delta, mode);
    bar.style.left = (cur[0] - range[0]) / total * 100 + '%';
    bar.style.width = (cur[1] - cur[0]) / total * 100 + '%';
    // 真ん中をつかんで上下に動かしたら、重ねた行の人に移す
    if (mode === 'move') {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const over = el && el.closest ? el.closest('#a-day .tl-row') : null;
      const t = over ? over.querySelector('.tl-track') : null;
      const name = t && t.dataset.member !== s.member ? t.dataset.member : null;
      setTarget(name, t);
    }
    const time = shiftTimeText({ start: minutesToTime(cur[0]), end: minutesToTime(cur[1]) });
    bar.querySelector('.lbl').textContent = target ? '→ ' + target + ' さん ' + time : time;
  }
  function setTarget(name, track) {
    Array.prototype.forEach.call(document.querySelectorAll('#a-day .tl-track.drop-to'), function (x) { x.classList.remove('drop-to'); });
    target = name;
    if (name && track) track.classList.add('drop-to');
  }
  function onUp() {
    cleanup();
    if (!moved) { if (Date.now() - lastMenuAt > 700) openShiftDialog(s); return; }
    if (target) {
      const to = target;
      const time = shiftTimeText({ start: minutesToTime(cur[0]), end: minutesToTime(cur[1]) });
      if (!confirm(s.member + ' さんのシフト（' + time + '）を、' + to + ' さんに移しますか？\n（' + s.member + ' さんと ' + to + ' さんに、お知らせが届きます）')) { loadShifts(); return; }
      saveDraggedShift(s, cur, to);
      return;
    }
    if (cur[0] === orig[0] && cur[1] === orig[1]) return;
    saveDraggedShift(s, cur);
  }
  function cleanup() {
    if (pressTimer) clearTimeout(pressTimer);
    Array.prototype.forEach.call(document.querySelectorAll('#a-day .tl-track.drop-to'), function (x) { x.classList.remove('drop-to'); });
    bar.classList.remove('dragging');
    bar.removeEventListener('pointermove', onMove);
    bar.removeEventListener('pointerup', onUp);
    bar.removeEventListener('pointercancel', cleanup);
  }
  bar.addEventListener('pointermove', onMove);
  bar.addEventListener('pointerup', onUp);
  bar.addEventListener('pointercancel', cleanup);
}

// ドラッグした量から、新しい開始・終了（分）を出す
function dragSpan(orig, delta, mode) {
  let a = orig[0], b = orig[1];
  if (mode === 'move') { a += delta; b += delta; }
  if (mode === 'start') a = Math.min(a + delta, b - SNAP_MIN);
  if (mode === 'end') b = Math.max(b + delta, a + SNAP_MIN);
  if (a < 0) { b -= a; a = 0; }
  if (a > 1439) { b -= a - 1439; a = 1439; }
  if (b - a >= 1440) b = a + 1440 - SNAP_MIN;
  return [a, b];
}

// ドラッグで変えた時間を保存する（重なりなどで保存できなければ元に戻す）
// to：ほかの人に移すときの名前
function saveDraggedShift(s, span, to) {
  const data = { id: s.id, date: s.date, member: to || s.member, location: s.location,
    start: minutesToTime(span[0]), end: minutesToTime(span[1]), memo: s.memo, task: s.task || '', status: s.status };
  saveShiftChecked(data).then(function () {
    toast(to ? s.member + ' さんのシフトを ' + to + ' さんに移しました（' + shiftTimeText(data) + '）' : s.member + ' さんを ' + shiftTimeText(data) + ' に変更しました');
    loadShifts();
  }).catch(function (e) { showError(e); loadShifts(); });
}

// ---------------------------------------------
// 未確定のシフトをまとめて確定する
// ---------------------------------------------
$('confirm-open').onclick = function () {
  const month = $('f-month').value;
  const tent = adminShiftList.filter(function (s) { return s.status === '未確定' && s.date.slice(0, 7) === month; }).length;
  $('cf-target').textContent = shiftLocation + '　（この月の未確定：' + tent + '件）';
  $('cf-from').value = month + '-01';
  $('cf-to').value = month + '-' + String(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate()).padStart(2, '0');
  renderConfirmGroups();
  $('confirm-dialog').hidden = false;
};
// まとめて確定の画面：期間の未確定のシフトを時間ごとに並べて、区分を選べるようにする（区分を決めている拠点だけ）
function renderConfirmGroups() {
  const groups = (shiftRule && shiftRule.groups) || [];
  const from = $('cf-from').value, to = $('cf-to').value;
  const slots = {}, keys = [];
  if (groups.length && shiftLocation) adminShiftList.forEach(function (s) {
    if (s.status !== '未確定' || s.location !== shiftLocation || s.date < from || s.date > to) return;
    const k = s.start + '-' + s.end;
    if (!slots[k]) { slots[k] = []; keys.push(k); }
    slots[k].push(s);
  });
  keys.sort();
  $('cf-groups').hidden = !keys.length;
  $('cf-body').innerHTML = keys.map(function (k) {
    const list = slots[k];
    const names = list.map(function (x) { return x.member; }).filter(function (v, j, a) { return a.indexOf(v) === j; });
    const now = list.map(function (x) { return x.task || 'なし'; }).filter(function (v, j, a) { return a.indexOf(v) === j; });
    return '<tr><td><b>' + shiftTimeText(list[0]) + '</b><br><small>今の区分：' + escapeHtml(now.join('、')) + '</small></td><td>' + list.length + '件<br><small>' + escapeHtml(names.slice(0, 4).join('、')) + (names.length > 4 ? ' ほか' : '') + '</small></td>' +
      '<td><select data-k="' + k + '"><option value="">今のまま</option>' + groups.map(function (g) { return '<option>' + escapeHtml(g) + '</option>'; }).join('') + '</select></td></tr>';
  }).join('');
}
$('cf-from').onchange = $('cf-to').onchange = renderConfirmGroups;
// その日だけを、まとめて確定の画面で開く（区分を選べるように）
function openConfirmDay(date, count) {
  $('cf-target').textContent = shiftLocation + '　（この日の未確定：' + count + '件）';
  $('cf-from').value = $('cf-to').value = date;
  renderConfirmGroups();
  $('confirm-dialog').hidden = false;
}
$('cf-close').onclick = function () { $('confirm-dialog').hidden = true; };
$('cf-save').onclick = function () {
  const data = { location: shiftLocation, from: $('cf-from').value, to: $('cf-to').value, tasks: {} };
  if (!$('cf-groups').hidden) Array.prototype.forEach.call($('cf-body').querySelectorAll('select'), function (sel) { if (sel.value) data.tasks[sel.dataset.k] = sel.value; });
  call('adminConfirmShifts', admin.name, admin.pin, data).then(function (r) {
    $('confirm-dialog').hidden = true;
    toast(r.count ? r.count + '件のシフトを確定しました（' + (r.noticed ? r.noticed + '人にお知らせ' : 'お知らせなし') + '）' + skipNote(r) : r.skipped ? skipNote(r).trim() : '未確定のシフトはありませんでした', false);
    loadShifts();
  }).catch(showError);
};

// まとめて確定で、確定しなかった希望（ほかの拠点でもうシフトが組まれている時間と重なる「全拠点OK」の希望）の説明
function skipNote(r) {
  return r && r.skipped ? '　※ ほかの拠点のシフトと重なる希望 ' + r.skipped + '件は、確定していません（時間を直してから確定してください）' : '';
}
