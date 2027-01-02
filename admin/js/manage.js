// =============================================
// 管理者画面の切りかえ（打刻・シフト・給料・マスタ管理）と、マスタ管理の画面
// =============================================

let masterData = null;
let editingStaff = null;

// ---------- 画面の切りかえ ----------

// 指定した欄だけを表示する
var currentSec = '';
function showSection(sec) {
  Array.prototype.forEach.call(document.querySelectorAll('#admin-nav button'), function (b) {
    b.classList.toggle('on', b.dataset.sec === sec);
  });
  Array.prototype.forEach.call(document.querySelectorAll('#content > [data-sec]'), function (el) {
    if (el.id === 'forgotten' || el.id === 'reports-card' || el.id === 'autoouts-card') el.hidden = sec !== 'records' || !el.innerHTML || el.dataset.empty === '1';
    else if (el.id === 'admin-card') el.hidden = sec !== 'manage' || !(masterData && masterData.admins) || currentMtab !== 'admins';
    else if (el.dataset.mtab) el.hidden = sec !== 'manage' || el.dataset.mtab !== currentMtab;
    else el.hidden = el.dataset.sec !== sec;
  });
  currentSec = sec;
  updateSideGuide();
  sideGuideJump();
  if (sec === 'manage') markMtab();
  $('filter-card').hidden = sec === 'manage';
  if (sec === 'manage') loadMaster();
  if (sec === 'payroll') { loadLaborCost(); if (adminInfo) loadPayroll(); }   // マスタで手当などを変えたあとでも最新で出す
  if (sec === 'shifts' && adminInfo) loadShifts();   // 拠点の設定（シフト表の時間など）を変えたあとでも最新で出す
}

Array.prototype.forEach.call(document.querySelectorAll('#admin-nav button'), function (b) {
  b.onclick = function () { showSection(b.dataset.sec); };
});

// ---------- マスタ管理の項目タブ（押した項目だけを下に出す） ----------

let currentMtab = 'company';
try { currentMtab = localStorage.getItem('kintai-mtab') || 'company'; } catch (e) {}

function markMtab() {
  Array.prototype.forEach.call(document.querySelectorAll('#mtabs button'), function (b) {
    b.classList.toggle('on', b.dataset.mtab === currentMtab);
  });
}

// 項目を切りかえる（管理者の項目が出せない人は会社の情報にもどす）
function showMtab(key) {
  if (key === 'admins' && !(masterData && masterData.admins)) key = 'company';
  if (adminInfo && !canMtab(key)) key = firstMtab();
  currentMtab = key;
  try { localStorage.setItem('kintai-mtab', key); } catch (e) {}
  Array.prototype.forEach.call(document.querySelectorAll('#content > [data-mtab]'), function (el) {
    el.hidden = el.dataset.mtab !== key;
  });
  markMtab();
  if (key === 'manual' && admin) showGuide();   // 取扱説明：開いたときに読みこむ
  sideGuideJump();
  window.scrollTo(0, 0);
}

Array.prototype.forEach.call(document.querySelectorAll('#mtabs button'), function (b) {
  b.onclick = function () { showMtab(b.dataset.mtab); };
});

// ---------- 登録データの読みこみ ----------

// 拠点とスタッフを読みこむ
function loadMaster() {
  if (!canMaster()) { showMtab(currentMtab); return; }   // マスタ管理ができない人は、自分の暗証番号と取扱説明だけ
  call('adminMasterData', admin.name, admin.pin).then(renderMaster).catch(showError);
}

// 登録画面を描く
function renderMaster(data) {
  masterData = data;
  if (currentMtab === 'manual' && !guideData) showGuide();   // 取扱説明のタブを開いたままだったとき
  renderSettings(data);
  renderLocationTable(data);
  renderStaffTable(data);
  renderTemplateTable();
  renderDeductionItems(data);
  renderNeeds(data);
  renderHopeDeadlines(data);
  renderShiftRule(data);
  if (can('items')) loadLaborGoals();
  renderDevices(data);
  renderAdminTable(data);
}

// ---------- 打刻用の端末 ----------

// 登録済みの打刻用端末の一覧（登録は、勤務地のタブレットで、スタッフ用アプリの「この端末の設定」から行う）
function renderDevices(data) {
  // 拠点の絞り込み（選んだ拠点の端末だけ）
  const keep = $('dev-loc').value;
  const names = (data.locations || []).map(function (l) { return l.name; });
  $('dev-loc').innerHTML = '<option value="">すべての拠点</option>' + names.map(function (n) {
    return '<option' + (n === keep ? ' selected' : '') + '>' + escapeHtml(n) + '</option>';
  }).join('');
  const loc = names.indexOf(keep) >= 0 ? keep : '';
  $('dev-loc').onchange = function () { renderDevices(data); };
  $('dev-body').innerHTML = data.devices.map(function (x, i) {
    if (loc && x.location !== loc) return '';
    return '<tr><td class="mt-name">📱 ' + escapeHtml(x.name) + '</td><td><b class="al-loc">' + escapeHtml(x.location) + '</b></td><td>' + escapeHtml(x.by || '') + '</td><td class="mt-sub">' +
      escapeHtml(x.createdAt) + '</td><td class="mt-act"><button class="mini btn-del dev-del" data-i="' + i + '">外す</button></td></tr>';
  }).join('') || '<tr><td colspan="5">' + (loc ? escapeHtml(loc) + ' の端末はまだありません' : 'まだ登録された端末はありません') + '</td></tr>';
  Array.prototype.forEach.call($('dev-body').querySelectorAll('.dev-del'), function (b) {
    b.onclick = function () { removeDevice(data.devices[b.dataset.i]); };
  });
}

// 端末の登録を外す
function removeDevice(x) {
  if (!confirm(x.name + '（' + x.location + '）の登録を外しますか？\nその端末からは打刻できなくなります。')) return;
  call('adminDeleteDevice', admin.name, admin.pin, x.id).then(function (d) {
    toast('登録を外しました');
    renderMaster(d);
  }).catch(showError);
}

// ---------- 会社の情報 ----------

function renderSettings(data) {
  const st = data.settings || {};
  $('set-company').value = st.companyName || '';
  $('set-info').value = st.companyInfo || '';
  $('set-note').value = st.payslipNote || '';
  $('set-paymethod').innerHTML = optionsHtml(data.payMethods, st.payMethod || data.defaultPayMethod);
  $('set-payday').innerHTML = optionsHtml(data.payDays, st.payDay || data.defaultPayDay);
  $('set-taxstart').value = st.taxStart || '';
  $('set-paytrack').value = st.payTrackStart || '';
  ['set-company', 'set-info', 'set-note', 'set-paymethod', 'set-payday', 'set-taxstart', 'set-paytrack'].forEach(function (id) { $(id).disabled = !data.canEditSettings; });
  $('set-save').hidden = !data.canEditSettings;
  $('set-msg').hidden = data.canEditSettings;
}

$('set-save').onclick = function () {
  const data = { companyName: $('set-company').value, companyInfo: $('set-info').value, payslipNote: $('set-note').value,
    payMethod: $('set-paymethod').value, payDay: $('set-payday').value, taxStart: $('set-taxstart').value, payTrackStart: $('set-paytrack').value };
  call('adminSaveSettings', admin.name, admin.pin, data).then(function (d) {
    adminInfo.settings = d.settings;
    toast('会社の情報を保存しました');
    renderMaster(d);
  }).catch(showError);
};

// ---------- シフトのテンプレ ----------

function renderTemplateTable() {
  const list = adminInfo.templates || [];
  // 修正中のテンプレが消されていたら、修正をやめる
  if (editingTpl && !list.some(function (t) { return t.name === editingTpl.name && (t.location || '') === editingTpl.location; })) {
    editingTpl = null;
    ['tpl-name', 'tpl-start', 'tpl-end', 'tpl-start2', 'tpl-end2'].forEach(function (id) { $(id).value = ''; });
    tplFormMode();
  }
  // 拠点の絞り込み（選んだ拠点のテンプレと、全拠点で使うテンプレを出す）
  const keep = $('tpl-filter').value;
  $('tpl-filter').innerHTML = '<option value="">すべての拠点</option>' + adminInfo.locations.map(function (l) {
    return '<option' + (l === keep ? ' selected' : '') + '>' + escapeHtml(l) + '</option>';
  }).join('');
  const loc = adminInfo.locations.indexOf(keep) >= 0 ? keep : '';
  $('tpl-filter').onchange = renderTemplateTable;
  $('tpl-body').innerHTML = list.map(function (t, i) {
    if (loc && t.location && t.location !== loc) return '';
    const editing = editingTpl && editingTpl.name === t.name && editingTpl.location === t.location;
    return '<tr' + (editing ? ' class="tpl-editing"' : '') + '><td class="mt-name">' + escapeHtml(t.name) + '</td><td>' + (t.location ? '<b class="al-loc">' + escapeHtml(t.location) + '</b>' : '<b class="al-loc al-all">全拠点</b>') + '</td><td class="mt-time">' + t.start + '〜' +
      (t.end <= t.start ? '<span class="mt-next">翌</span>' : '') + t.end + (t.start2 ? '<span class="tpl-split">中抜け → ' + t.start2 + '〜' + (t.end2 <= t.start2 ? '<span class="mt-next">翌</span>' : '') + t.end2 + '</span>' : '') + '</td><td class="mt-act"><button class="mini btn-edit tpl-row-edit" data-i="' + i + '">修正</button><button class="mini btn-del tpl-row-del" data-i="' + i + '">削除</button></td></tr>';
  }).join('') || '<tr><td colspan="4">' + (loc ? escapeHtml(loc) + ' のテンプレはまだありません' : 'テンプレはまだありません') + '</td></tr>';
  const tplLocKeep = $('tpl-loc').value;
  $('tpl-loc').innerHTML = (masterData && masterData.canEditLocations ? '<option value="">全拠点で使う</option>' : '') +
    adminInfo.locations.map(function (l) { return '<option value="' + escapeHtml(l) + '">' + escapeHtml(l) + '</option>'; }).join('');
  // 下の追加欄の拠点は、絞り込んだ拠点に合わせる（すべてのときは前の選択のまま）
  $('tpl-loc').value = loc || tplLocKeep;
  if ($('tpl-loc').selectedIndex < 0) $('tpl-loc').selectedIndex = 0;
  if (editingTpl) $('tpl-loc').value = editingTpl.location;
  Array.prototype.forEach.call($('tpl-body').querySelectorAll('.tpl-row-del'), function (b) {
    b.onclick = function () { deleteTemplate(list[b.dataset.i]); };
  });
  Array.prototype.forEach.call($('tpl-body').querySelectorAll('.tpl-row-edit'), function (b) {
    b.onclick = function () { startEditTemplate(list[b.dataset.i]); };
  });
}

// テンプレの修正：下の欄に今の内容を入れて「変更を保存」にする
let editingTpl = null;
function startEditTemplate(t) {
  editingTpl = { name: t.name, location: t.location || '' };
  $('tpl-name').value = t.name;
  $('tpl-start').value = t.start;
  $('tpl-end').value = t.end;
  $('tpl-start2').value = t.start2 || '';
  $('tpl-end2').value = t.end2 || '';
  tplFormMode();
  renderTemplateTable();
  $('tpl-name').focus();
}
function stopEditTemplate() {
  editingTpl = null;
  ['tpl-name', 'tpl-start', 'tpl-end', 'tpl-start2', 'tpl-end2'].forEach(function (id) { $(id).value = ''; });
  tplFormMode();
  renderTemplateTable();
}
function tplFormMode() {
  $('tpl-add-btn').textContent = editingTpl ? '変更を保存' : '＋ 追加';
  $('tpl-cancel').hidden = !editingTpl;
  $('tpl-edit-note').hidden = !editingTpl;
  if (editingTpl) $('tpl-edit-note').textContent = '「' + editingTpl.name + '」（' + (editingTpl.location || '全拠点') + '）を修正中です。名前・拠点・時間を変えて「変更を保存」を押してください。';
}

$('tpl-add-btn').onclick = function () {
  const data = { name: $('tpl-name').value.trim(), location: $('tpl-loc').value, start: $('tpl-start').value, end: $('tpl-end').value, start2: $('tpl-start2').value, end2: $('tpl-end2').value };
  if (!data.name) return toast('テンプレの名前を入れてください', true);
  if (!data.start || !data.end) return toast('開始と終了の時刻を入れてください', true);
  if (!data.start2 !== !data.end2) return toast('中抜けのあとの時間は、開始と終了の両方を入れてください', true);
  if (editingTpl) data.original = editingTpl;
  call('adminSaveTemplate', admin.name, admin.pin, data).then(function (list) {
    adminInfo.templates = list;
    toast('テンプレ「' + data.name + '」を' + (editingTpl ? '修正しました' : '保存しました'));
    if (typeof renderTemplateChips === 'function') renderTemplateChips();
    stopEditTemplate();
  }).catch(showError);
};
$('tpl-cancel').onclick = stopEditTemplate;

// 登録が変わったら、管理者画面の拠点やメンバーの選択肢も新しくする
function refreshAdminInfo(data) {
  renderMaster(data);
  return call('adminLogin', admin.name, admin.pin).then(function (info) {
    const month = $('f-month').value;
    adminInfo = applyLocOrder(info);
    updateNavAlert(info.missingContact);
    $('admin-label').textContent = adminLabelText();
    applyPerms();   // 自分の「できること」が変わっていたら、すぐ画面に反映する
    $('f-location').innerHTML = options(info.locations, 'すべての担当拠点');
    fillMemberFilter();
    $('f-month').value = month; syncMonthPick();
  });
}

// ---------- 拠点 ----------

// 拠点の表（拠点の追加はだれでも。設定の変更・削除は自分の担当拠点だけ）
function renderLocationTable(data) {
  const sel = function (loc, key, on, can) {
    if (!can) return on ? 'あり' : 'なし';
    return '<select class="mini-sel" data-loc="' + escapeHtml(loc) + '" data-key="' + key + '"><option' + (on ? ' selected' : '') +
      '>あり</option><option' + (on ? '' : ' selected') + '>なし</option></select>';
  };
  $('loc-body').innerHTML = data.locations.map(function (l) {
    const can = l.mine;
    const ren = can ? '<button class="mini btn-edit" data-ren="' + escapeHtml(l.name) + '">名前を変える</button>' : '';
    const del = !can ? '' : l.inUse ? '<button class="mini btn-del" disabled title="打刻の記録があるので削除できません">削除</button>'
      : '<button class="mini btn-del" data-del="' + escapeHtml(l.name) + '">削除</button>';
    const view = !can ? (l.viewStart ? l.viewStart + '〜' + (l.viewEnd <= l.viewStart ? '翌' : '') + l.viewEnd : '自動')
      : '<span class="view-time"><input type="time" class="vt" data-loc="' + escapeHtml(l.name) + '" data-key="viewStart" value="' + (l.viewStart || '') + '">〜' +
        '<input type="time" class="vt" data-loc="' + escapeHtml(l.name) + '" data-key="viewEnd" value="' + (l.viewEnd || '') + '"></span>';
    const close = !can ? (l.closeTime || 'なし')
      : '<input type="time" class="ct" data-loc="' + escapeHtml(l.name) + '" value="' + (l.closeTime || '') + '">';
    let slipOpts = '<option value="">確かめてから公開</option>';
    for (let dd = 1; dd <= 28; dd++) slipOpts += '<option value="' + dd + '"' + (l.slipAuto === dd ? ' selected' : '') + '>自動：毎月' + dd + '日</option>';
    const slip = !can ? (l.slipAuto ? '自動：毎月' + l.slipAuto + '日' : '確かめてから公開') : '<select class="slip-sel" data-loc="' + escapeHtml(l.name) + '">' + slipOpts + '</select>';
    return '<tr><td>' + escapeHtml(l.name) + '</td><td>' + sel(l.name, 'overtime', l.overtime, can) + '</td><td>' +
      sel(l.name, 'night', l.night, can) + '</td><td>' + view + '</td><td>' + close + '</td><td>' + slip + '</td><td><span class="loc-btns">' + ren + del + '</span></td></tr>';
  }).join('') || '<tr><td colspan="7">拠点がまだありません</td></tr>';
  $('loc-add').hidden = false;
  $('loc-note').textContent = '「シフト表の時間」は、シフトの画面のカレンダーの下の表で見る時間です（例：10:00〜06:00 なら翌朝6時まで）。空欄なら、その日のシフトに合わせて自動。' +
    '「勤怠の締め時間」を入れると、退勤を押し忘れた人は、その時刻で自動的に退勤になります（打刻の画面に確認のお知らせが出ます）。だれも働いていない時刻（例：05:00）にしてください。' +
    '「明細の公開」を「自動」にすると、毎月その日の朝に、前の月の給与明細がスタッフのスマホに自動で公開されます（まだ公開していない人だけ。かけもちの人は、働いた拠点が全部「自動」のときだけ）。「確かめてから公開」なら、給料の画面で管理者が公開します。' +
    '残業代・深夜手当は、選ぶとすぐに保存されます。設定の変更と削除は、自分の担当拠点だけできます。' +
    '追加した拠点は、自分の担当拠点に入ります。打刻の記録がある拠点は削除できません。';
  bindLocationTable(data);
}

// 拠点の表のボタンや選択肢に処理をつなぐ
function bindLocationTable(data) {
  // 明細の公開（確かめてから／自動）。選ぶとすぐ保存
  Array.prototype.forEach.call($('loc-body').querySelectorAll('.slip-sel'), function (s) {
    s.onchange = function () {
      const l = data.locations.find(function (x) { return x.name === s.dataset.loc; });
      const v = s.value;
      if (v && !confirm(l.name + ' の給与明細を、毎月' + v + '日の朝に自動で公開します。\n\n・公開されるのは、前の月の明細です（まだ公開していない人だけ）。\n・打刻の直しや、手当・天引きの入力は、' + v + '日より前に済ませてください。\n・今日がもう' + v + '日を過ぎていて、前の月の明細をまだ公開していない人がいれば、次の朝に公開されます。')) { s.value = l.slipAuto || ''; return; }
      call('adminSaveLocation', admin.name, admin.pin, { name: l.name, overtime: l.overtime, night: l.night, slipAuto: v }).then(function (d) {
        toast(l.name + ' の明細の公開を「' + (v ? '自動：毎月' + v + '日' : '確かめてから公開') + '」にしました');
        renderMaster(d);
      }).catch(function (e) { showError(e); loadMaster(); });
    };
  });
  Array.prototype.forEach.call($('loc-body').querySelectorAll('select.mini-sel'), function (s) {
    s.onchange = function () {
      const l = data.locations.find(function (x) { return x.name === s.dataset.loc; });
      const next = { name: l.name, overtime: l.overtime, night: l.night };
      next[s.dataset.key] = s.value === 'あり';
      call('adminSaveLocation', admin.name, admin.pin, next).then(function (d) {
        toast(l.name + ' の設定を保存しました');
        renderMaster(d);
      }).catch(function (e) { showError(e); loadMaster(); });
    };
  });
  // 勤怠の締め時間（入れるとすぐ保存。消すと使わない）
  Array.prototype.forEach.call($('loc-body').querySelectorAll('.ct'), function (inp) {
    inp.onchange = function () {
      const l = data.locations.find(function (x) { return x.name === inp.dataset.loc; });
      const ct = inp.value;
      if (ct && !confirm(l.name + ' の勤怠の締め時間を ' + ct + ' にします。\n\n出勤したまま ' + ct + ' をこえた人は、' + ct + ' で自動的に退勤になります。\nいま退勤を押し忘れたままの人がいれば、その人もすぐ退勤になります。')) { inp.value = l.closeTime || ''; return; }
      call('adminSaveLocation', admin.name, admin.pin, { name: l.name, overtime: l.overtime, night: l.night, closeTime: ct }).then(function (d) {
        toast(l.name + ' の勤怠の締め時間を ' + (ct || 'なし') + ' にしました');
        renderMaster(d);
      }).catch(function (e) { showError(e); loadMaster(); });
    };
  });
  // シフト表の時間（開始・終了の両方が入ったら保存。両方消すと自動）
  Array.prototype.forEach.call($('loc-body').querySelectorAll('.vt'), function (inp) {
    inp.onchange = function () {
      const tr = inp.closest('tr');
      const vs = tr.querySelector('[data-key="viewStart"]').value, ve = tr.querySelector('[data-key="viewEnd"]').value;
      if (!!vs !== !!ve) return;   // 片方だけのときは、もう片方が入るまで待つ
      const l = data.locations.find(function (x) { return x.name === inp.dataset.loc; });
      call('adminSaveLocation', admin.name, admin.pin, { name: l.name, overtime: l.overtime, night: l.night, viewStart: vs, viewEnd: ve }).then(function (d) {
        toast(l.name + ' のシフト表の時間を ' + (vs ? vs + '〜' + (ve <= vs ? '翌' : '') + ve : '自動') + ' にしました');
        return refreshAdminInfo(d);
      }).catch(function (e) { showError(e); loadMaster(); });
    };
  });
  Array.prototype.forEach.call($('loc-body').querySelectorAll('[data-ren]'), function (b) {
    b.onclick = function () {
      const old = b.dataset.ren;
      const next = prompt(old + ' の新しい名前を入れてください。\n（打刻の記録・シフト・スタッフの所属なども、新しい名前に変わります）', old);
      if (next === null || !next.trim() || next.trim() === old) return;
      call('adminRenameLocation', admin.name, admin.pin, old, next).then(function (d) {
        toast(old + ' を「' + next.trim() + '」に変えました');
        return refreshAdminInfo(d);
      }).catch(showError);
    };
  });
  Array.prototype.forEach.call($('loc-body').querySelectorAll('[data-del]'), function (b) {
    b.onclick = function () {
      if (!confirm(b.dataset.del + ' を削除しますか？\nこの拠点の所属・シフト・テンプレ・打刻用の端末もいっしょに消えます。元には戻せません。')) return;
      call('adminDeleteLocation', admin.name, admin.pin, b.dataset.del).then(function (d) {
        toast('削除しました');
        return refreshAdminInfo(d);
      }).catch(showError);
    };
  });
}

// 拠点を追加する
$('loc-add-btn').onclick = function () {
  const data = { isNew: true, name: $('loc-name').value.trim(), overtime: $('loc-ot').checked, night: $('loc-night').checked };
  if (!data.name) return toast('拠点の名前を入れてください', true);
  call('adminSaveLocation', admin.name, admin.pin, data).then(function (d) {
    $('loc-name').value = '';
    toast(data.name + ' を追加しました');
    return refreshAdminInfo(d);
  }).catch(showError);
};

// ---------- スタッフ ----------

// 生年月日から、今日の年齢を出す
function todayText() { const d = new Date(), p = function (n) { return String(n).padStart(2, '0'); }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
function ageOf(birth) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birth || '')) return null;
  const t = todayText();
  const age = Number(t.slice(0, 4)) - Number(birth.slice(0, 4)) - (t.slice(5) < birth.slice(5) ? 1 : 0);
  return age >= 0 && age < 130 ? age : null;
}
function birthLabel(birth) {
  const a = ageOf(birth);
  return Number(birth.slice(0, 4)) + '年' + Number(birth.slice(5, 7)) + '月' + Number(birth.slice(8)) + '日' + (a === null ? '' : '（' + a + '歳）');
}
function updateStaffAge() {
  const a = ageOf($('st-birth').value);
  $('st-age').textContent = a === null ? '' : '今日の年齢：' + a + '歳';
}
$('st-birth').oninput = $('st-birth').onchange = updateStaffAge;

// スタッフの表
function renderStaffTable(data) {
  const missing = function (s) { return s.status !== '退職' && (!s.phone || !s.address || !s.birth); };
  const missList = data.staff.filter(missing);
  $('staff-alert').hidden = !missList.length;
  $('staff-alert').textContent = '⚠️ 電話番号・住所・生年月日のどれかが未入力のスタッフが ' + missList.length + ' 人います：' +
    missList.map(function (s) { return s.name; }).join('、') + '。「編集」から入力してください。';
  updateNavAlert(data.staff.filter(function (s) { return missing(s) && s.status !== '退職'; }).length);
  const q = $('staff-search').value.trim().toLowerCase().replace(/[\s　\-－ー]/g, '');
  const showAll = $('staff-show-all').checked;
  // 拠点の絞り込み（選んだ拠点で働く人だけ）
  const locKeep = $('staff-loc').value;
  const locNames = (data.locations || []).map(function (l) { return l.name; });
  $('staff-loc').innerHTML = '<option value="">すべての拠点</option>' + locNames.map(function (n) {
    return '<option' + (n === locKeep ? ' selected' : '') + '>' + escapeHtml(n) + '</option>';
  }).join('');
  const loc = locNames.indexOf(locKeep) >= 0 ? locKeep : '';
  const atLoc = function (s) { return !loc || s.assignments.some(function (a) { return a.location === loc; }); };
  const hits = function (s) {
    return [s.name, s.phone, s.address].some(function (t) { return String(t || '').toLowerCase().replace(/[\s　\-－ー]/g, '').indexOf(q) >= 0; });
  };
  // 年齢の絞り込み（今日の年齢。生年月日が空の人は「未入力」を選んだときだけ出る）
  const ageSel = $('staff-age').value;
  $('staff-age-range').hidden = ageSel !== 'custom';
  let ageMin = null, ageMax = null;
  if (ageSel === 'custom') {
    ageMin = $('staff-age-min').value === '' ? null : Number($('staff-age-min').value);
    ageMax = $('staff-age-max').value === '' ? null : Number($('staff-age-max').value);
  } else if (/^\d+-\d+$/.test(ageSel)) { ageMin = Number(ageSel.split('-')[0]); ageMax = Number(ageSel.split('-')[1]); }
  const ageOn = ageSel === 'none' || ageMin !== null || ageMax !== null;
  const ageOk = function (s) {
    if (!ageOn) return true;
    const a = ageOf(s.birth);
    if (ageSel === 'none') return a === null;
    return a !== null && (ageMin === null || a >= ageMin) && (ageMax === null || a <= ageMax);
  };
  const shown = data.staff.map(function (s, i) { return { s: s, i: i }; }).filter(function (x) {
    return atLoc(x.s) && ageOk(x.s) && (q ? hits(x.s) : (showAll || x.s.status === '在籍'));
  });
  $('staff-age-count').hidden = !ageOn;
  $('staff-age-count').textContent = shown.length + '人';
  const hidden = data.staff.filter(function (s) { return atLoc(s) && s.status !== '在籍'; }).length;
  $('staff-show-all').parentNode.lastChild.textContent = ' 休業・退職の人も表示（' + hidden + '人）';
  $('staff-body').innerHTML = shown.map(function (x) {
    const s = x.s, i = x.i;
    const lines = s.assignments.map(function (a) {
      // ほかの拠点：拠点名だけ（給料は出さない）
      if (a.other) return '<span class="assign-line other"><b class="al-loc">' + escapeHtml(a.location) + '</b>でも勤務</span>';
      const mine = adminInfo.locations.indexOf(a.location) >= 0;
      return '<span class="assign-line' + (mine ? '' : ' other') + '"><b class="al-loc">' + escapeHtml(a.location) +  '</b>' + a.payType + ' ' + (a.amountHidden ? '（金額は非公開）' : yen(a.amount)) +
        (a.payType === '月給' ? '（' + (a.monthlyHours || 160) + '時間）' : '') + '</span>' +
        (a.changes || []).map(function (c) {
          return '<span class="assign-line change">→ ' + dayText(c.start) + 'から ' + c.payType + ' ' + (c.amountHidden ? '（金額は非公開）' : yen(c.amount)) + '</span>';
        }).join('');
    }).join('') || '<span class="assign-line other">所属なし</span>';
    const extra = (s.payMethod || s.payDay ? '<span class="assign-line change">支払い：' + escapeHtml([s.payMethod, s.payDay].filter(Boolean).join('・')) + '</span>' : '') +
      (s.deductions.length ? '<span class="assign-line change">天引き：' + escapeHtml(s.deductions.join('・')) + '</span>' : '') +
      (s.taxKind ? '<span class="assign-line change">所得税：' + (s.taxKind === '甲' ? '甲欄・扶養' + s.dependents + '人' : s.taxKind === '乙' ? '乙欄' : s.taxKind === '丙' ? '丙欄' : '引かない') + '</span>' : '') +
      (s.socialIns ? '<span class="assign-line change">社会保険料：' + yen(s.socialIns) + '</span>' : '');
    const contact = (s.phone ? '<span class="contact-line">📞 ' + escapeHtml(s.phone) + '</span>' : '') +
      (s.address ? '<span class="contact-line">🏠 ' + escapeHtml(s.address) + '</span>' : '') +
      (s.birth ? '<span class="contact-line">🎂 ' + birthLabel(s.birth).replace(/（.*$/, '') + '</span>' : '') +
      (missing(s) ? '<span class="contact-missing">⚠️ ' + [!s.phone ? '電話番号' : '', !s.address ? '住所' : '', !s.birth ? '生年月日' : ''].filter(Boolean).join('・') + 'が未入力</span>' : '');
    const stClass = s.status === '在籍' ? 'st-on' : s.status === '休業' ? 'st-rest' : 'st-off';
    return '<tr class="' + (s.status === '在籍' ? '' : 'retired') + '"><td class="st-name"><b>' + escapeHtml(s.name) + '</b>' + (s.mobile ? '<span class="mobile-ok">スマホ打刻OK</span>' : '') +
      '</td><td class="st-contact">' + (contact || '<span class="contact-line">—</span>') +
      '</td><td class="st-age-cell">' + (ageOf(s.birth) === null ? '—' : ageOf(s.birth) + '歳') +
      '</td><td><span class="st-badge ' + stClass + '">' + s.status + '</span></td><td class="st-assign">' + lines + extra +
      '</td><td><button class="mini btn-edit" data-i="' + i + '">編集</button></td></tr>';
  }).join('') || '<tr><td colspan="6">' + (q ? '「' + escapeHtml($('staff-search').value.trim()) + '」に合うスタッフはいません' + (loc ? '（' + escapeHtml(loc) + '）' : '') : loc ? escapeHtml(loc) + ' で働く' + (showAll ? '' : '在籍の') + 'スタッフはいません' : data.staff.length ? '在籍のスタッフはいません（「休業・退職の人も表示」で見られます）' : 'スタッフがまだいません') + '</td></tr>';
  Array.prototype.forEach.call($('staff-body').querySelectorAll('.btn-edit'), function (b) {
    b.onclick = function () { openStaffDialog(data.staff[b.dataset.i]); };
  });
  if (ageOn && !shown.length) $('staff-body').innerHTML = '<tr><td colspan="6">' + (ageSel === 'none' ? '生年月日が未入力のスタッフはいません' : 'この年齢に合うスタッフはいません（生年月日が未入力の人は出ません）') + '</td></tr>';
  fitStaffScroll();
}

// スタッフの追加・変更フォームを開く（s がなければ追加）
function openStaffDialog(s) {
  editingStaff = s || null;
  $('st-title').textContent = s ? s.name + ' さんを編集' : 'スタッフを追加';
  $('st-name').value = s ? s.name : '';
  $('st-name').disabled = !!(s && !s.canEditBasics);   // 担当拠点で働くスタッフなら、名前を直せる
  $('st-status').value = s ? s.status : '在籍';
  $('st-phone').value = s ? s.phone : '';
  $('st-address').value = s ? s.address : '';
  $('st-birth').value = s ? (s.birth || '') : '';
  $('st-birth').max = todayText();
  updateStaffAge();
  updateReturnBox();
  $('st-mobile').checked = !!(s && s.mobile);
  const locked = s && !s.canEditBasics;
  $('st-status').disabled = locked;
  $('st-phone').disabled = locked;
  $('st-address').disabled = locked;
  $('st-birth').disabled = locked;
  $('st-mobile').disabled = locked;
  const st = masterData.settings || {};
  $('st-paymethod').innerHTML = '<option value="">基本のまま（' + escapeHtml(st.payMethod || masterData.defaultPayMethod) + '）</option>' + optionsHtml(masterData.payMethods, s ? s.payMethod : '');
  $('st-payday').innerHTML = '<option value="">基本のまま（' + escapeHtml(st.payDay || masterData.defaultPayDay) + '）</option>' + optionsHtml(masterData.payDays, s ? s.payDay : '');
  $('st-deductions').innerHTML = (masterData.deductionItems || []).map(function (d) {
    const on = s && s.deductions.indexOf(d.name) >= 0;
    return '<label class="check"><input type="checkbox" value="' + escapeHtml(d.name) + '"' + (on ? ' checked' : '') + '> ' + escapeHtml(d.name) +
      '（' + d.kind + ' ' + yen(d.amount) + '）</label>';
  }).join('') || '<span class="note">天引きの項目はまだありません（マスタ管理の「天引きの項目」で作れます）</span>';
  $('st-taxkind').value = s ? s.taxKind || '' : '';
  $('st-dependents').value = s && s.taxKind === '甲' ? s.dependents : '';
  $('st-social').value = s ? s.socialIns : '';
  $('st-dep-wrap').hidden = $('st-taxkind').value !== '甲';
  ['st-taxkind', 'st-dependents', 'st-social'].forEach(function (id) { $(id).disabled = locked; });
  $('alw-names').innerHTML = (masterData.allowanceNames || []).map(function (n) { return '<option value="' + escapeHtml(n) + '">'; }).join('');
  $('st-allowances').innerHTML = '';
  (s ? s.allowances || [] : []).forEach(function (a) {
    const old = (masterData.allowanceItems || []).find(function (x) { return x.name === a.item; });
    addAllowanceLine(a.item, a.amount === null ? (old ? old.amount : '') : a.amount);
  });
  $('st-alw-add').hidden = locked;
  $('st-unav').innerHTML = '';
  (s ? s.unavailable || [] : []).forEach(addUnavailableLine);
  $('st-unav-add').hidden = locked;
  Array.prototype.forEach.call($('st-unav').querySelectorAll('input, select, button'), function (c) { c.disabled = locked; });
  Array.prototype.forEach.call($('st-allowances').querySelectorAll('input'), function (c) { c.disabled = locked; });
  $('st-hist').hidden = !s;
  $('st-hist').innerHTML = s ? historyHtml(s.history || []) : '';
  ['st-paymethod', 'st-payday'].forEach(function (id) { $(id).disabled = locked; });
  Array.prototype.forEach.call($('st-deductions').querySelectorAll('input'), function (c) { c.disabled = locked; });
  pinReset = false;
  renderPinState(s, locked);
  renderAssignRows(s);
  $('st-delete').hidden = !s;
  $('st-delete').disabled = !!(s && (s.hasRecords || locked));
  $('st-delete').title = s && s.hasRecords ? '打刻の記録があるので削除できません。辞めた人は「退職」にしてください' : '';
  $('staff-dialog').hidden = false;
}

$('st-taxkind').onchange = function () { $('st-dep-wrap').hidden = this.value !== '甲'; };

// 暗証番号の状態（決まっているか）と、リセットボタン
let pinReset = false;
function renderPinState(s, locked) {
  const has = s && s.hasPin && !pinReset;
  $('st-pin-state').textContent = !s ? '暗証番号：本人が最初のログインで決めます'
    : pinReset ? '暗証番号：保存するとリセットされます' : has ? '暗証番号：設定済み' : '暗証番号：まだ（本人が最初のログインで決めます）';
  $('st-pin-reset').hidden = !has || locked;
  $('st-pin-reset').parentNode.classList.toggle('reset', pinReset);
  $('st-pin-note').textContent = locked ? '担当拠点のスタッフではないため、暗証番号のリセットと状態の変更はできません。'
    : s ? '本人が暗証番号を忘れたときは「リセット」→「保存する」。次のログインで本人が決め直します。'
    : '登録したら、早めに本人にログインしてもらい、暗証番号を決めてもらってください。';
}

$('st-pin-reset').onclick = function () {
  if (!confirm(editingStaff.name + ' さんの暗証番号をリセットしますか？（保存すると、次のログインで本人が決め直します）')) return;
  pinReset = true;
  renderPinState(editingStaff, false);
};

// 担当拠点ごとに「働く／時給・月給／金額／所定時間」の入力欄を並べる
function renderAssignRows(s) {
  $('st-assign').innerHTML = adminInfo.locations.map(function (loc, i) {
    const a = s && s.assignments.find(function (x) { return x.location === loc; });
    const pay = a ? a.payType : '時給';
    return '<div class="as-row' + (a ? '' : ' off') + '" data-loc="' + escapeHtml(loc) + '">' +
      '<label class="check"><input type="checkbox" class="as-on"' + (a ? ' checked' : '') + '> ' + escapeHtml(loc) + ' で働く</label>' +
      '<div class="as-fields"><select class="as-type">' + ['時給', '日当', '月給'].map(function (t) {
        return '<option' + (pay === t ? ' selected' : '') + '>' + t + '</option>';
      }).join('') + '</select>' +
      '<input class="as-amount" type="number" inputmode="numeric" placeholder="' + (a && a.amountHidden ? '非公開（月給のままなら変わりません）' : '金額（円）') + '" value="' + (a && a.amount ? a.amount : '') + '">' +
      '<input class="as-hours" type="number" inputmode="numeric" placeholder="所定時間" value="' + (a && a.monthlyHours ? a.monthlyHours : 160) + '"' +
      (pay === '月給' ? '' : ' hidden') + ' title="月の所定労働時間"></div>' +
      '<p class="note as-hours-note"' + (pay === '月給' ? '' : ' hidden') + '>右の数字は「月の所定労働時間」です。その月の勤務がこれを超えた分が残業になります。月給は、金額を空（0円）のまま登録して、あとで入れることもできます。</p>' +
      (a ? payChangeHtml(a) : '') + '</div>';
  }).join('');
  Array.prototype.forEach.call($('st-assign').querySelectorAll('.as-row'), function (row) {
    row.querySelector('.as-on').onchange = function () { row.classList.toggle('off', !this.checked); };
    row.querySelector('.as-type').onchange = function () { row.querySelector('.as-hours').hidden = row.querySelector('.as-hours-note').hidden = this.value !== '月給'; };
    bindPayChange(row);
  });
}

// ---------- 月の途中から給料を変える ----------

// 'yyyy-MM-dd' → 'yyyy/M/d'
function dayText(d) {
  return d.slice(0, 4) + '/' + Number(d.slice(5, 7)) + '/' + Number(d.slice(8));
}

// 拠点ごとの「給料の変更」一覧と、追加の入力欄
function payChangeHtml(a) {
  const list = (a.changes || []).map(function (c) {
    return '<div class="pc-line"><span>' + dayText(c.start) +  ' から ' + c.payType + ' ' + (c.amountHidden ? '（金額は非公開）' : yen(c.amount)) +
      (c.payType === '月給' ? '（' + (c.monthlyHours || 160) + '時間）' : '') + '</span>' +
      '<button type="button" class="mini btn-del pc-del" data-start="' + c.start + '">取消</button></div>';
  }).join('');
  return '<div class="as-changes">' + (list ? '<div class="pc-cap">途中からの給料の変更（上の金額は、変更前の給料です）</div>' + list : '') +
    '<button type="button" class="link pc-open">＋ 途中から給料を変える（昇給など）</button>' +
    '<div class="pc-form" hidden>' +
    '<label>いつから<input type="date" class="pc-start"></label>' +
    '<div class="as-fields"><select class="pc-type"><option>時給</option><option>日当</option><option>月給</option></select>' +
    '<input class="pc-amount" type="number" inputmode="numeric" placeholder="新しい金額（円）">' +
    '<input class="pc-hours" type="number" inputmode="numeric" placeholder="所定時間" value="160" hidden></div>' +
    '<div class="row"><button type="button" class="tab pc-cancel">やめる</button><button type="button" class="primary pc-save">この変更を登録</button></div>' +
    '</div></div>';
}

// 給料の変更の入力欄に処理をつなぐ（登録・取消はその場で保存される）
function bindPayChange(row) {
  const box = row.querySelector('.as-changes');
  if (!box) return;
  const loc = row.dataset.loc;
  const form = box.querySelector('.pc-form');
  box.querySelector('.pc-open').onclick = function () {
    form.hidden = false;
    this.hidden = true;
    form.querySelector('.pc-type').value = row.querySelector('.as-type').value;
    form.querySelector('.pc-hours').hidden = form.querySelector('.pc-type').value !== '月給';
  };
  form.querySelector('.pc-type').onchange = function () { form.querySelector('.pc-hours').hidden = this.value !== '月給'; };
  form.querySelector('.pc-cancel').onclick = function () { form.hidden = true; box.querySelector('.pc-open').hidden = false; };
  form.querySelector('.pc-save').onclick = function () {
    const data = {
      member: editingStaff.name, location: loc, start: form.querySelector('.pc-start').value,
      payType: form.querySelector('.pc-type').value, amount: Number(form.querySelector('.pc-amount').value),
      monthlyHours: Number(form.querySelector('.pc-hours').value) || 160,
    };
    if (!data.start) return toast('いつから変えるかを選んでください', true);
    if (!(data.amount > 0)) return toast('新しい金額を入れてください', true);
    call('adminSavePayChange', admin.name, admin.pin, data).then(function (d) {
      toast(dayText(data.start) + ' からの給料を登録しました');
      afterPayChange(d, row, loc);
    }).catch(showError);
  };
  Array.prototype.forEach.call(box.querySelectorAll('.pc-del'), function (b) {
    b.onclick = function () {
      if (!confirm(dayText(b.dataset.start) + ' からの給料の変更を取り消しますか？')) return;
      call('adminDeletePayChange', admin.name, admin.pin, { member: editingStaff.name, location: loc, start: b.dataset.start }).then(function (d) {
        toast('取り消しました');
        afterPayChange(d, row, loc);
      }).catch(showError);
    };
  });
}

// 保存のあと、一覧とフォームのその拠点の部分だけを新しくする（ほかの入力中の内容は残す）
function afterPayChange(d, row, loc) {
  renderMaster(d);
  const s = d.staff.find(function (x) { return x.name === editingStaff.name; });
  const a = s && s.assignments.find(function (x) { return x.location === loc; });
  if (!s || !a) return;
  editingStaff = s;
  const tmp = document.createElement('div');
  tmp.innerHTML = payChangeHtml(a);
  row.replaceChild(tmp.firstChild, row.querySelector('.as-changes'));
  bindPayChange(row);
}

// フォームの内容を集める
function collectStaff() {
  const assignments = [];
  Array.prototype.forEach.call($('st-assign').querySelectorAll('.as-row'), function (row) {
    if (!row.querySelector('.as-on').checked) return;
    assignments.push({
      location: row.dataset.loc,
      payType: row.querySelector('.as-type').value,
      amount: Number(row.querySelector('.as-amount').value),
      monthlyHours: Number(row.querySelector('.as-hours').value) || 160,
    });
  });
  const deductions = Array.prototype.map.call($('st-deductions').querySelectorAll('input:checked'), function (c) { return c.value; });
  const allowances = Array.prototype.map.call($('st-allowances').querySelectorAll('.alw-line'), function (l) {
    return { item: l.querySelector('.alw-name').value.trim(), amount: l.querySelector('.alw-amt').value };
  });
  const unavailable = Array.prototype.map.call($('st-unav').querySelectorAll('.unav-line'), function (l) {
    const all = l.querySelector('.unav-all').checked;
    return { weekday: l.querySelector('.unav-day').value, start: all ? '' : l.querySelector('.unav-s').value, end: all ? '' : l.querySelector('.unav-e').value,
      reason: l.querySelector('.unav-reason').value.trim() };
  });
  return { unavailable: unavailable, isNew: !editingStaff, oldName: editingStaff ? editingStaff.name : '', name: $('st-name').value.trim(), resetPin: pinReset, status: $('st-status').value, mobile: $('st-mobile').checked,
    phone: $('st-phone').value.trim(), address: $('st-address').value.trim(), birth: $('st-birth').value,
    taxKind: $('st-taxkind').value, dependents: $('st-dependents').value, socialIns: $('st-social').value,
    payMethod: $('st-paymethod').value, payDay: $('st-payday').value, deductions: deductions, allowances: allowances, assignments: assignments };
}

// スタッフを保存する
$('st-save').onclick = function () {
  if (window._savingStaff) return;
  const data = collectStaff();
  if (!data.name) return toast('名前（フルネーム）を入れてください', true);
  if (!$('st-return').hidden && Array.prototype.some.call(document.querySelectorAll('.rt-check'), function (c) { return !c.checked; })) {
    return toast('復帰の確認の項目を、すべてチェックしてください', true);
  }
  const blank = [!data.phone ? '電話番号' : '', !data.address ? '住所' : '', !data.birth ? '生年月日' : ''].filter(Boolean);
  if (blank.length && data.status !== '退職' && !confirm(blank.join('と') + 'が未入力です。\nあとで必ず入力してください（マスタ管理に⚠️が出ます）。\nこのまま保存しますか？')) return;
  if (!data.isNew && data.oldName !== data.name && !confirm('「' + data.oldName + '」さんの名前を「' + data.name + '」に変えますか？\n\n・これまでの打刻・シフト・給料などの記録も、新しい名前に変わります\n・暗証番号はそのままです。次からはログイン画面で新しい名前を選びます')) return;
  if (!data.assignments.length && !confirm('働く拠点が選ばれていません。このまま保存しますか？（ログインしても打刻できません）')) return;
  saveStaffData(data);
};
function saveStaffData(data) {
  window._savingStaff = true;
  call('adminSaveStaff', admin.name, admin.pin, data).then(function (d) {
    window._savingStaff = false;
    // 同じ名前の人がもういる（ほかの拠点で登録済み）：同じ人として、この拠点にも所属させるか聞く
    if (d && d.needJoin) {
      const j = d.needJoin;
      if (j.here.length) return toast(j.name + ' さんは、もう ' + j.here.join('・') + ' に登録されています。一覧から「編集」で直してください', true);
      if (!data.assignments.length) return toast(j.name + ' さんはもう登録されています。この拠点で働く設定（時給など）を入れてから保存してください', true);
      const where = j.locations.length ? 'ほかの拠点（' + j.locations.join('・') + '）に' : '（働く拠点なしで）';
      const msg = j.name + ' さんは、' + where + 'もう登録されています。\n\n同じ人として、この拠点（' + data.assignments.map(function (a) { return a.location; }).join('・') + '）にも所属させますか？\n\n・入れた時給などが、この拠点の分として足されます\n・暗証番号はそのまま使えます\n・名前・電話番号・住所などは、前に登録した内容のままです' +
        (j.name !== data.name ? '\n\n（入れた名前「' + data.name + '」ではなく、「' + j.name + '」で登録されます）' : '');
      if (!confirm(msg)) return;
      return saveStaffData(Object.assign({}, data, { joinExisting: true, name: j.name }));
    }
    $('staff-dialog').hidden = true;
    toast(data.name + ' さんを保存しました');
    return refreshAdminInfo(d);
  }).catch(function (e) { window._savingStaff = false; showError(e); });
}

// ---------- 管理者（全拠点の管理者だけ） ----------

let editingAdmin = null;
let adminPinReset = false;

// 管理者の表
function renderAdminTable(data) {
  $('mtab-admins').hidden = !data.admins;
  if (!data.admins && currentMtab === 'admins' && document.querySelector('#admin-nav [data-sec=manage].on')) showMtab('company');
  $('admin-card').hidden = !data.admins || currentMtab !== 'admins' || !document.querySelector('#admin-nav [data-sec=manage].on');
  if (!data.admins) return;
  $('adm-add-btn').hidden = !!data.adminsLimited;
  $('adm-limited-note').hidden = !data.adminsLimited;
  $('adm-body').innerHTML = data.admins.map(function (a, i) {
    const permText = a.kind !== 'contract' ? '' : '<div class="adm-perms">' + (permSummary(data.permList || [], a.perms) || 'できること：<b>なし</b>') + '</div>';
    return '<tr><td class="mt-name">' + escapeHtml(a.name) + (a.isMe ? '<span class="mt-me">自分</span>' : '') + '</td><td><span class="adm-kind adm-' + a.kind + '">' + escapeHtml(a.kindLabel || '') + '</span>' + permText + '</td><td>' +
      (a.all ? '<b class="al-loc al-all">全拠点</b>' : a.locations.map(function (l) { return '<b class="al-loc">' + escapeHtml(l) + '</b>'; }).join('')) +
      '</td><td>' + (a.hasPin ? '<span class="st-badge st-on">設定済み</span>' : '<span class="st-badge st-rest">まだ</span>') +
      '</td><td class="mt-act"><button class="mini btn-edit adm-edit" data-i="' + i + '">編集</button></td></tr>';
  }).join('');
  Array.prototype.forEach.call($('adm-body').querySelectorAll('.adm-edit'), function (b) {
    b.onclick = function () { openAdminDialog(data.admins[b.dataset.i]); };
  });
}

// 管理者の追加・変更フォームを開く（a がなければ追加）
function openAdminDialog(a) {
  editingAdmin = a || null;
  adminPinReset = false;
  $('adm-temp-pin').value = '';
  $('adm-title').textContent = a ? a.name + ' さんを編集' : '管理者を追加';
  $('adm-name').value = a ? a.name : '';
  $('adm-name').disabled = false;   // 漢字のまちがいなどを直せるように、編集でも名前を変えられる
  $('adm-all').checked = !!(a && a.all);
  $('adm-locs').innerHTML = masterData.locations.map(function (l) {
    const on = a && a.locations.indexOf(l.name) >= 0;
    return '<label class="check"><input type="checkbox" value="' + escapeHtml(l.name) + '"' + (on ? ' checked' : '') + '> ' + escapeHtml(l.name) + '</label>';
  }).join('');
  $('adm-locs').classList.toggle('disabled', $('adm-all').checked);
  $('adm-delete').hidden = !a || a.isMe;
  // 種類と、業務委託の人の「できること」
  const limited = !!masterData.adminsLimited;   // 施設責任者（社員）：業務委託の人の「できること」だけ変えられる
  $('adm-contract').checked = !!(a && a.kind === 'contract');
  let group = '';
  $('adm-perm-list').innerHTML = (masterData.permList || []).map(function (p) {
    const on = a && a.kind === 'contract' ? a.perms[p.key] : ['rec_view', 'rec_edit', 'shift_view'].indexOf(p.key) >= 0;   // はじめは、打刻と、シフトを見るだけ
    const head = p.group !== group ? '<div class="adm-perm-group"><b>' + escapeHtml(p.group) + '</b><button type="button" class="mini adm-perm-all" data-group="' + escapeHtml(p.group) + '">全部</button><button type="button" class="mini adm-perm-none" data-group="' + escapeHtml(p.group) + '">外す</button></div>' : '';
    group = p.group;
    return head + '<label class="check"><input type="checkbox" value="' + p.key + '" data-group="' + escapeHtml(p.group) + '" data-needs="' + (p.needs || '') + '"' + (on ? ' checked' : '') + '> ' + escapeHtml(p.label) + '</label>';
  }).join('');
  bindPermChecks();
  $('adm-name').disabled = limited;
  $('adm-basic').hidden = limited;
  $('adm-kind-wrap').hidden = limited;
  if (limited) $('adm-delete').hidden = true;
  updateAdminKind();
  renderAdminPinState();
  document.querySelector('#adm-dialog .pin-box').hidden = limited;   // 暗証番号のリセットは、オーナーだけ
  $('adm-dialog').hidden = false;
}

function renderAdminPinState() {
  const a = editingAdmin;
  $('adm-pin-state').textContent = !a ? '暗証番号：下の「仮の暗証番号」で決めます'
    : adminPinReset ? '暗証番号：保存すると、下の「仮の暗証番号」に変わります' : a.hasPin ? '暗証番号：設定済み' : '暗証番号：まだ（「暗証番号をリセット」で仮の番号を決めてください）';
  const temp = !a || adminPinReset;
  $('adm-temp-wrap').hidden = !temp;
  if (!temp) $('adm-temp-pin').value = '';
  $('adm-pin-reset').hidden = !a || a.isMe || adminPinReset;
  $('adm-pin-reset').parentNode.classList.toggle('reset', adminPinReset);
}

// 管理者の表に出す「できること」のまとめ（区分ごとに1行）
function permSummary(list, perms) {
  const groups = [];
  list.forEach(function (p) {
    let g = groups.filter(function (x) { return x.name === p.group; })[0];
    if (!g) { g = { name: p.group, on: [], all: true }; groups.push(g); }
    if (perms[p.key]) g.on.push(p.label.replace(/（.*$/, '').replace(/する$/, '')); else g.all = false;
  });
  return groups.filter(function (g) { return g.on.length; }).map(function (g) {
    return '<div><b>' + escapeHtml(g.name) + '</b>：' + (g.all ? '全部' : escapeHtml(g.on.join('、'))) + '</div>';
  }).join('');
}

// 「できること」のチェック：「直す」に入れたら「見る」も入れる。「見る」を外したら、その先も外す。区分ごとの「全部」「外す」
function bindPermChecks() {
  const boxes = Array.prototype.slice.call($('adm-perm-list').querySelectorAll('input'));
  boxes.forEach(function (c) {
    c.onchange = function () {
      if (c.checked && c.dataset.needs) boxes.forEach(function (x) { if (x.value === c.dataset.needs) x.checked = true; });
      if (!c.checked) boxes.forEach(function (x) { if (x.dataset.needs === c.value) x.checked = false; });
    };
  });
  Array.prototype.forEach.call($('adm-perm-list').querySelectorAll('.adm-perm-all, .adm-perm-none'), function (b) {
    b.onclick = function () {
      const on = b.classList.contains('adm-perm-all');
      boxes.forEach(function (x) { if (x.dataset.group === b.dataset.group) x.checked = on; });
    };
  });
}

// 種類に合わせて、「できること」の欄を出し分ける（全拠点＝オーナーは、業務委託にできない）
function updateAdminKind() {
  const all = $('adm-all').checked;
  if (all) $('adm-contract').checked = false;
  $('adm-contract').disabled = all;
  $('adm-perms-wrap').hidden = !$('adm-contract').checked;
  $('adm-kind-now').textContent = all ? 'オーナー（何でもできます。管理者の登録もできます）' : $('adm-contract').checked ? '施設責任者（業務委託）：担当する拠点の中で、下でチェックを入れたことだけできます' : '施設責任者（社員）：担当する拠点の中で、何でもできます（今までどおり）';
}
$('adm-contract').onchange = updateAdminKind;
$('adm-all').onchange = function () { $('adm-locs').classList.toggle('disabled', this.checked); updateAdminKind(); };
$('adm-pin-reset').onclick = function () {
  if (!confirm(editingAdmin.name + ' さんの暗証番号をリセットしますか？（仮の暗証番号を決めて保存し、本人に伝えます）')) return;
  adminPinReset = true;
  renderAdminPinState();
};
$('adm-add-btn').onclick = function () { openAdminDialog(null); };
$('adm-close').onclick = function () { $('adm-dialog').hidden = true; };

// 管理者を保存する
$('adm-save').onclick = function () {
  const permKeys = Array.prototype.filter.call($('adm-perm-list').querySelectorAll('input'), function (c) { return c.checked; }).map(function (c) { return c.value; });
  if (masterData.adminsLimited) {   // 施設責任者（社員）：できることだけ保存する
    call('adminSaveAdmin', admin.name, admin.pin, { permsOnly: true, name: editingAdmin.name, perms: permKeys }).then(function (d) {
      $('adm-dialog').hidden = true;
      toast(editingAdmin.name + ' さんの「できること」を保存しました');
      renderMaster(d);
    }).catch(showError);
    return;
  }
  const data = {
    contract: $('adm-contract').checked,
    perms: permKeys,
    isNew: !editingAdmin,
    oldName: editingAdmin ? editingAdmin.name : '',
    name: $('adm-name').value.trim(),
    all: $('adm-all').checked,
    locations: Array.prototype.filter.call($('adm-locs').querySelectorAll('input'), function (c) { return c.checked; }).map(function (c) { return c.value; }),
    resetPin: adminPinReset,
    tempPin: $('adm-temp-pin').value.trim(),
  };
  if (!data.name) return toast('名前を入れてください', true);
  if ((data.isNew || data.resetPin) && !/^\d{4}$/.test(data.tempPin)) return toast('仮の暗証番号を4桁の数字で入れてください', true);
  const renamed = !data.isNew && data.oldName !== data.name;
  if (renamed && !confirm('「' + data.oldName + '」さんの名前を「' + data.name + '」に変えますか？\n次からは新しい名前でログインします（暗証番号はそのままです）。')) return;
  call('adminSaveAdmin', admin.name, admin.pin, data).then(function (d) {
    $('adm-dialog').hidden = true;
    toast(data.name + ' さんを保存しました');
    if (renamed && editingAdmin.isMe) {   // 自分の名前を変えたときは、ログイン中の名前も変える
      admin.name = data.name;
      const saved = savedAdminLogin();
      if (saved) saveAdminLogin(data.name, saved.pin, saved.until);
    }
    if (editingAdmin && editingAdmin.isMe) return refreshAdminInfo(d);   // 自分の担当が変わったとき
    renderMaster(d);
  }).catch(showError);
};

// 管理者を削除する
$('adm-delete').onclick = function () {
  if (!confirm(editingAdmin.name + ' さんを管理者から削除しますか？')) return;
  call('adminDeleteAdmin', admin.name, admin.pin, editingAdmin.name).then(function (d) {
    $('adm-dialog').hidden = true;
    toast('削除しました');
    renderMaster(d);
  }).catch(showError);
};

// 自分の暗証番号を変える
$('my-pin-btn').onclick = function () {
  const now = $('my-pin-now').value, pin = $('my-pin-new').value;
  if (!/^\d{4}$/.test(pin)) return toast('新しい暗証番号は4桁の数字にしてください', true);
  if (pin !== $('my-pin-new2').value) return toast('新しい番号が2回でちがいます。もう一度入れてください', true);
  call('adminChangeOwnPin', admin.name, admin.pin, now, pin).then(function () {
    admin.pin = pin;
    const saved = savedAdminLogin();
    if (saved) saveAdminLogin(admin.name, pin, saved.until);   // 保持中なら、新しい番号で覚え直す（期限はそのまま）
    ['my-pin-now', 'my-pin-new', 'my-pin-new2'].forEach(function (id) { $(id).value = ''; });
    toast('暗証番号を変えました。次からは新しい番号でログインしてください');
  }).catch(showError);
};

$('staff-add-btn').onclick = function () { openStaffDialog(null); };
$('st-close').onclick = function () { $('staff-dialog').hidden = true; };
$('st-delete').onclick = function () {
  const s = editingStaff;
  if (!s) return;
  if (s.hasRecords) return toast(s.name + ' さんには打刻の記録があるので削除できません。辞めた人は「退職」にしてください', true);
  if (!confirm(s.name + ' さんを削除しますか？\n所属・給料・シフトもいっしょに消えます。元には戻せません。')) return;
  call('adminDeleteStaff', admin.name, admin.pin, s.name).then(function (d) {
    $('staff-dialog').hidden = true;
    toast(s.name + ' さんを削除しました');
    return refreshAdminInfo(d);
  }).catch(showError);
};

// ---------- 二重に登録したスタッフを1人にまとめる ----------
function mergeInfo(name) {
  const st = ((masterData || {}).staff || []).find(function (x) { return x.name === name; });
  if (!st) return '';
  const locs = (st.assignments || []).map(function (a) { return a.location; }).join('・') || '所属なし';
  return '拠点：' + locs + '　状態：' + (st.status || '在籍') + (st.hasRecords ? '　打刻の記録あり' : '　打刻の記録なし');
}
function updateMergeInfo() {
  $('mg-to-info').textContent = mergeInfo($('mg-to').value);
  $('mg-from-info').textContent = mergeInfo($('mg-from').value);
  $('mg-run').disabled = !$('mg-to').value || !$('mg-from').value || $('mg-to').value === $('mg-from').value;
}
$('staff-merge-btn').onclick = function () {
  const names = ((masterData || {}).staff || []).map(function (x) { return x.name; });
  const opts = '<option value="">選んでください</option>' + names.map(function (n) { return '<option>' + escapeHtml(n) + '</option>'; }).join('');
  $('mg-to').innerHTML = opts;
  $('mg-from').innerHTML = opts;
  updateMergeInfo();
  $('merge-dialog').hidden = false;
};
$('mg-to').onchange = $('mg-from').onchange = updateMergeInfo;
$('mg-close').onclick = function () { $('merge-dialog').hidden = true; };
$('mg-run').onclick = function () {
  const to = $('mg-to').value, from = $('mg-from').value;
  if (!to || !from || to === from) return toast('ちがう2人を選んでください', true);
  askConfirm({
    title: '本当にまとめますか？',
    lead: '「' + from + '」の記録を、全部「' + to + '」にまとめます。',
    lines: ['残す名前：' + to, '取消：' + from + '（この名前は消えます）'],
    note: 'まとめたあとは、元の2人にはもどせません。',
    ok: 'まとめる',
  }).then(function (yes) {
    if (!yes) return;
    $('mg-run').disabled = true;
    call('adminMergeStaff', admin.name, admin.pin, { from: from, to: to }).then(function (res) {
      $('merge-dialog').hidden = true;
      const moved = Object.keys(res.result.moved || {}).map(function (k) { return k + ' ' + res.result.moved[k] + '件'; }).join('・');
      toast('「' + from + '」を「' + to + '」にまとめました' + (moved ? '（' + moved + '）' : ''));
      return refreshAdminInfo(res.master);
    }).catch(function (e) { $('mg-run').disabled = false; showError(e); });
  });
};

// ---------- 選択肢の共通 ----------

function optionsHtml(list, selected) {
  return (list || []).map(function (v) {
    return '<option' + (v === selected ? ' selected' : '') + '>' + escapeHtml(v) + '</option>';
  }).join('');
}

// ---------- 天引きの項目（寮費・賄いなど） ----------

function renderDeductionItems(data) {
  const can = data.canEditSettings;
  const list = data.deductionItems || [];
  $('ded-body').innerHTML = list.map(function (d, i) {
    if (!can) return '<tr><td class="mt-name">' + escapeHtml(d.name) + '</td><td>' + d.kind + '</td><td>' + yen(d.amount) + '</td><td></td></tr>';
    return '<tr><td class="mt-name">' + escapeHtml(d.name) + '</td><td><select class="mini-sel ded-kind-in" data-i="' + i + '">' + optionsHtml(['月額', '1回あたり'], d.kind) +
      '</select></td><td><input class="ded-row-in" type="number" min="0" data-i="' + i + '" value="' + d.amount + '"></td>' +
      '<td class="mt-act"><button class="mini btn-edit ded-save" data-i="' + i + '">保存</button><button class="mini btn-del ded-del" data-i="' + i + '">削除</button></td></tr>';
  }).join('') || '<tr><td colspan="4">天引きの項目はまだありません</td></tr>';
  $('ded-add').hidden = !can;
  $('ded-note').textContent = 'だれから引くかは、スタッフの「編集」で選びます。金額や種類を変えたら「保存」を押してください。全拠点で共通の項目です。';
  Array.prototype.forEach.call($('ded-body').querySelectorAll('.ded-save'), function (b) {
    b.onclick = function () {
      const d = list[b.dataset.i];
      const tr = b.closest('tr');
      saveDeductionItem({ name: d.name, kind: tr.querySelector('.ded-kind-in').value, amount: tr.querySelector('.ded-row-in').value });
    };
  });
  Array.prototype.forEach.call($('ded-body').querySelectorAll('.ded-del'), function (b) {
    b.onclick = function () {
      const d = list[b.dataset.i];
      if (!confirm(d.name + ' を削除しますか？\nスタッフの天引きの設定からも外れます。')) return;
      call('adminDeleteDeductionItem', admin.name, admin.pin, d.name).then(function (res) {
        toast(d.name + ' を削除しました');
        renderMaster(res);
      }).catch(showError);
    };
  });
}
function saveDeductionItem(data) {
  if (!data.name) return toast('項目の名前を入れてください', true);
  if (data.amount === '' || !(Number(data.amount) >= 0)) return toast('金額を入れてください', true);
  call('adminSaveDeductionItem', admin.name, admin.pin, data).then(function (res) {
    toast(data.name + ' を保存しました');
    if (data.isNew) { $('ded-name').value = ''; $('ded-amount').value = ''; }
    renderMaster(res);
  }).catch(showError);
}
$('ded-add-btn').onclick = function () {
  saveDeductionItem({ isNew: true, name: $('ded-name').value.trim(), kind: $('ded-kind').value, amount: $('ded-amount').value });
};

// ---------- スタッフの検索・未入力の知らせ・復帰の確認 ----------

$('staff-search').oninput = function () { if (masterData) renderStaffTable(masterData); };
$('staff-show-all').onchange = function () { if (masterData) renderStaffTable(masterData); };
$('staff-age').onchange = $('staff-age-min').oninput = $('staff-age-max').oninput = function () { if (masterData) renderStaffTable(masterData); };
$('staff-loc').onchange = function () { if (masterData) renderStaffTable(masterData); };

// 左のメニューの「マスタ管理」に⚠️を出す（電話番号・住所が未入力の人がいるとき）
function updateNavAlert(count) {
  $('nav-manage-alert').hidden = !count;
  $('mtab-staff-alert').hidden = !count;
  $('nav-manage-alert').title = count ? '電話番号・住所・生年月日のどれかが未入力のスタッフが ' + count + ' 人います' : '';
}

// 休業・退職から在籍に戻すときだけ、確認のチェック項目を出す
function updateReturnBox() {
  const back = !!editingStaff && editingStaff.status !== '在籍' && $('st-status').value === '在籍';
  $('st-return').hidden = !back;
  if (!back) Array.prototype.forEach.call(document.querySelectorAll('.rt-check'), function (c) { c.checked = false; });
}
$('st-status').onchange = updateReturnBox;

// スタッフの一覧は5人分の高さまで。それより多いときは枠の中でスクロールする
function fitStaffScroll() {
  const box = $('staff-scroll');
  const rows = $('staff-body').rows;
  box.style.maxHeight = '';
  if (rows.length <= 5 || !box.offsetHeight) return;
  let h = box.querySelector('thead').offsetHeight;
  for (let i = 0; i < 5; i++) h += rows[i].offsetHeight;
  box.style.maxHeight = (h + 2) + 'px';
}
window.addEventListener('resize', function () { if (masterData) fitStaffScroll(); });

// ---------- 人件費の前年実績・目標 ----------

function loadLaborGoals() {
  if (!$('lg-year').options.length) yearOptions($('lg-year'), new Date().getFullYear());
  const keep = $('lg-loc').value;
  $('lg-loc').innerHTML = adminInfo.locations.map(function (l) {
    return '<option' + (l === keep ? ' selected' : '') + '>' + escapeHtml(l) + '</option>';
  }).join('');
  call('adminLaborGoals', admin.name, admin.pin, $('lg-year').value).then(renderLaborGoals).catch(showError);
}
function renderLaborGoals(res) {
  window._laborGoals = res;
  const goals = res.goals, auto = (res.auto || {})[$('lg-loc').value] || {};
  const y = $('lg-year').value, loc = $('lg-loc').value;
  const v = function (x) { return x === null || x === undefined ? '' : x; };
  let rows = '';
  for (let m = 1; m <= 12; m++) {
    const month = y + '-' + ('0' + m).slice(-2);
    const g = goals.find(function (x) { return x.month === month && x.location === loc; }) || {};
    const a = auto[month];
    rows += '<tr data-month="' + month + '"><td class="mt-name">' + m + '月</td><td><input type="number" min="0" inputmode="numeric" class="lg-last" value="' + v(g.lastYear) + '"' +
      (a !== undefined ? ' placeholder="自動 ' + yen(a) + '"' : '') + '>' + (a !== undefined && v(g.lastYear) !== '' ? '<div class="note">自動なら ' + yen(a) + '</div>' : '') + '</td><td><input type="number" min="0" inputmode="numeric" class="lg-target" value="' + v(g.target) + '"></td></tr>';
  }
  $('lg-body').innerHTML = rows;
}
$('lg-year').onchange = loadLaborGoals;
$('lg-loc').onchange = function () { if (window._laborGoals) renderLaborGoals(window._laborGoals); };
$('lg-save').onclick = function () {
  const values = Array.prototype.map.call($('lg-body').querySelectorAll('tr'), function (tr) {
    return { month: tr.dataset.month, lastYear: tr.querySelector('.lg-last').value, target: tr.querySelector('.lg-target').value };
  });
  const data = { location: $('lg-loc').value, year: $('lg-year').value, values: values };
  call('adminSaveLaborGoals', admin.name, admin.pin, data).then(function (res) {
    renderLaborGoals(res);
    laborData = null;
    $('lc-year').innerHTML = '';   // 給料の画面を次に開いたとき、読み直す
    toast(data.location + ' の ' + data.year + '年の前年実績・目標を保存しました');
  }).catch(showError);
};



// ---------- シフトの必要人数（拠点・時間帯ごと） ----------

function fillLocSelect(id) {
  const cur = $(id).value;
  $(id).innerHTML = optionsHtml(adminInfo.locations, cur && adminInfo.locations.indexOf(cur) >= 0 ? cur : adminInfo.locations[0]);
}
function renderNeeds(data) {
  fillLocSelect('need-loc');
  needRows((data.staffNeeds || {})[$('need-loc').value] || []);
}
// 曜日の並び（画面は月〜日、データは 日=0 〜 土=6）
const NEED_DAYS = [1, 2, 3, 4, 5, 6, 0];
function needRows(rows) {
  $('need-body').innerHTML = rows.map(function (r) {
    return '<tr><td class="nd-time"><div class="nd-range"><input type="time" class="nd-start" value="' + r.start + '"><span>〜</span><input type="time" class="nd-end" value="' + r.end + '"></div>' +
      '<div class="nd-bulk"><input type="number" min="0" class="nd-all" placeholder="人数"><span>人を</span><button class="mini btn-edit" data-set="all">全曜日</button><button class="mini btn-edit" data-set="weekday">平日</button><button class="mini btn-edit" data-set="weekend">土日</button></div></td>' +
      NEED_DAYS.map(function (w) { return '<td class="nd-day"><input type="number" min="0" class="nd-w" data-w="' + w + '" value="' + r.counts[w] + '"></td>'; }).join('') +
      '<td class="nd-x"><button class="mini btn-del nd-del">消す</button></td></tr>';
  }).join('') || '<tr class="nd-empty"><td colspan="9">まだ決めていません（「＋ 時間帯を追加」）</td></tr>';
  Array.prototype.forEach.call($('need-body').querySelectorAll('.nd-del'), function (b) {
    b.onclick = function () { b.closest('tr').remove(); };
  });
  Array.prototype.forEach.call($('need-body').querySelectorAll('[data-set]'), function (b) {
    b.onclick = function () {
      const tr = b.closest('tr');
      const v = tr.querySelector('.nd-all').value;
      if (v === '') return toast('左の欄に人数を入れてから押してください', true);
      const days = { all: [0, 1, 2, 3, 4, 5, 6], weekday: [1, 2, 3, 4, 5], weekend: [0, 6] }[b.dataset.set];
      Array.prototype.forEach.call(tr.querySelectorAll('.nd-w'), function (inp) { if (days.indexOf(Number(inp.dataset.w)) >= 0) inp.value = v; });
    };
  });
}
function readNeedRows() {
  return Array.prototype.map.call($('need-body').querySelectorAll('tr:not(.nd-empty)'), function (tr) {
    const counts = [0, 0, 0, 0, 0, 0, 0];
    Array.prototype.forEach.call(tr.querySelectorAll('.nd-w'), function (inp) { counts[Number(inp.dataset.w)] = inp.value; });
    return { start: tr.querySelector('.nd-start').value, end: tr.querySelector('.nd-end').value, counts: counts };
  });
}
$('need-loc').onchange = function () { needRows((masterData.staffNeeds || {})[$('need-loc').value] || []); };
$('need-add').onclick = function () {
  const rows = readNeedRows();
  const last = rows[rows.length - 1];
  rows.push({ start: last ? last.end : '09:00', end: last ? last.start : '18:00', counts: [1, 1, 1, 1, 1, 1, 1] });
  needRows(rows);
};
$('need-save').onclick = function () {
  const loc = $('need-loc').value;
  call('adminSaveStaffNeeds', admin.name, admin.pin, { location: loc, rows: readNeedRows() }).then(function (res) {
    toast(loc + ' の必要人数を保存しました');
    renderMaster(res);
  }).catch(showError);
};

// ---------- 定休日・シフトのお知らせ・希望の見せ方（拠点ごと） ----------

function renderShiftRule(data) {
  fillLocSelect('sr-loc');
  showShiftRule(data);
}
function showShiftRule(data) {
  const loc = (data.locations || []).find(function (l) { return l.name === $('sr-loc').value; }) || {};
  const r = loc.rule || { closedDays: [], closedDates: [], openDates: [], holidayOpen: true, notice: 'すべて', showHopes: true };
  srDates = (r.closedDates || []).slice();
  srOpens = (r.openDates || []).slice();
  renderSrDates();
  $('sr-days').innerHTML = '月火水木金土日'.split('').map(function (d) {
    return '<label><input type="checkbox" value="' + d + '"' + (r.closedDays.indexOf(d) >= 0 ? ' checked' : '') + '> ' + d + '曜</label>';
  }).join('');
  $('sr-holiday').checked = r.holidayOpen;
  $('sr-notice').value = r.notice;
  $('sr-showhopes').checked = r.showHopes;
  srGroups = (r.groups || []).slice();
  renderSrGroups();
}
// シフトの区分（朝食・昼食など。保存するまでは画面の中だけ）
let srGroups = [];
function readSrGroups() {
  srGroups = Array.prototype.map.call($('sr-groups').querySelectorAll('input'), function (i) { return i.value; });
}
function renderSrGroups() {
  $('sr-groups').innerHTML = srGroups.map(function (g, i) {
    return '<div class="sr-group"><span class="sr-group-no g' + (i % 8) + '">' + (i + 1) + '</span><input type="text" maxlength="30" placeholder="例：朝食" value="' + escapeHtml(g) + '">' +
      '<button type="button" data-act="up" data-i="' + i + '" title="上へ"' + (i === 0 ? ' disabled' : '') + '>▲</button>' +
      '<button type="button" data-act="down" data-i="' + i + '" title="下へ"' + (i === srGroups.length - 1 ? ' disabled' : '') + '>▼</button>' +
      '<button type="button" data-act="del" data-i="' + i + '" title="消す">×</button></div>';
  }).join('') || '<span class="note">まだありません（区分を使わない拠点は、このままで大丈夫です）</span>';
  Array.prototype.forEach.call($('sr-groups').querySelectorAll('button'), function (b) {
    b.onclick = function () {
      readSrGroups();
      const i = Number(b.dataset.i), j = b.dataset.act === 'up' ? i - 1 : i + 1;
      if (b.dataset.act === 'del') srGroups.splice(i, 1);
      else { const t = srGroups[i]; srGroups[i] = srGroups[j]; srGroups[j] = t; }
      renderSrGroups();
    };
  });
}
// 臨時休業・臨時営業の日の一覧（保存するまでは画面の中だけ）
let srDates = [], srOpens = [];
function renderSrList(boxId, get, set) {
  const today = todayText();
  $(boxId).innerHTML = get().map(function (d) {
    const dt = new Date(d + 'T00:00:00');
    return '<span class="sr-date' + (d < today ? ' past' : '') + '">' + dt.getFullYear() + '/' + (dt.getMonth() + 1) + '/' + dt.getDate() + '(' + '日月火水木金土'[dt.getDay()] + ')' +
      '<button type="button" data-d="' + d + '" title="消す">×</button></span>';
  }).join('') || '<span class="note">まだありません</span>';
  Array.prototype.forEach.call($(boxId).querySelectorAll('button'), function (b) {
    b.onclick = function () { set(get().filter(function (x) { return x !== b.dataset.d; })); renderSrDates(); };
  });
}
function renderSrDates() {
  renderSrList('sr-dates', function () { return srDates; }, function (v) { srDates = v; });
  renderSrList('sr-opens', function () { return srOpens; }, function (v) { srOpens = v; });
}
// from〜to の日を list に足して返す（other に同じ日があれば、そちらからは外す）
function srAddRange(fromId, toId, word, list, other) {
  const from = $(fromId).value, to = $(toId).value || from;
  if (!from) { toast(word + 'を選んでください', true); return null; }
  if (to < from) { toast('「この日まで」は、' + word + 'より後にしてください', true); return null; }
  let n = 0;
  for (let d = new Date(from + 'T12:00:00Z'); d.toISOString().slice(0, 10) <= to && n < 62; d.setUTCDate(d.getUTCDate() + 1), n++) {
    const t = d.toISOString().slice(0, 10);
    if (list.indexOf(t) < 0) list.push(t);
    const k = other.indexOf(t);
    if (k >= 0) other.splice(k, 1);
  }
  list.sort();
  $(fromId).value = ''; $(toId).value = '';
  renderSrDates();
  toast('追加しました。「保存する」を押すと決まります');
}
$('sr-date-add').onclick = function () { srAddRange('sr-date', 'sr-date-to', '休む日', srDates, srOpens); };
$('sr-open-add').onclick = function () { srAddRange('sr-open', 'sr-open-to', '営業する日', srOpens, srDates); };
$('sr-loc').onchange = function () { showShiftRule(masterData); };
$('sr-group-add').onclick = function () {
  readSrGroups();
  if (srGroups.length >= 12) { toast('区分は12個までです', true); return; }
  srGroups.push('');
  renderSrGroups();
  const inputs = $('sr-groups').querySelectorAll('input');
  inputs[inputs.length - 1].focus();
};
$('sr-save').onclick = function () {
  const loc = $('sr-loc').value;
  const days = Array.prototype.filter.call($('sr-days').querySelectorAll('input'), function (i) { return i.checked; }).map(function (i) { return i.value; });
  readSrGroups();
  call('adminSaveShiftRule', admin.name, admin.pin, { location: loc, groups: srGroups, closedDays: days, closedDates: srDates, openDates: srOpens, holidayOpen: $('sr-holiday').checked, notice: $('sr-notice').value, showHopes: $('sr-showhopes').checked }).then(function (res) {
    toast(loc + ' の設定を保存しました');
    renderMaster(res);
  }).catch(showError);
};

// ---------- シフト希望の締め（拠点ごと。月に何回でも） ----------

function renderHopeDeadlines(data) {
  fillLocSelect('hd-loc');
  showHopeDeadlines((data.hopeDeadlines || {})[$('hd-loc').value] || []);
}
// 拠点の締めを画面に出す（曜日で区切る拠点は、週の設定を出す）
function showHopeDeadlines(list) {
  const weekly = list.find(function (d) { return d.mode === '曜日'; });
  $('hd-mode').value = weekly ? '曜日' : '日にち';
  hdRows(weekly ? [] : list);
  const w = weekly || { weekStart: '月', closeWeeks: 1, closeWeekday: '水' };
  $('hd-wstart').value = w.weekStart;
  $('hd-wweeks').value = String(w.closeWeeks);
  $('hd-wday').value = w.closeWeekday;
  hdModeView();
}
function hdModeView() {
  const weekly = $('hd-mode').value === '曜日';
  $('hd-day-box').hidden = weekly;
  $('hd-week-box').hidden = !weekly;
  $('hd-wend').textContent = $('hd-wstart').value === '月' ? '日曜' : '土曜';
  // 例：次の週の締め日
  const days = '日月火水木金土';
  const startDow = $('hd-wstart').value === '日' ? 0 : 1;
  const today = new Date();
  const next = new Date(today.getFullYear(), today.getMonth(), today.getDate() + ((startDow - today.getDay() + 7) % 7 || 7));
  const close = new Date(next.getFullYear(), next.getMonth(), next.getDate() - 7 * Number($('hd-wweeks').value) + (days.indexOf($('hd-wday').value) - startDow + 7) % 7);
  const end = new Date(next.getFullYear(), next.getMonth(), next.getDate() + 6);
  const md = function (d) { return (d.getMonth() + 1) + '/' + d.getDate() + '(' + days[d.getDay()] + ')'; };
  $('hd-wsample').textContent = '例：' + md(next) + '〜' + md(end) + ' の希望は、' + md(close) + ' まで出せます。';
}
['hd-mode', 'hd-wstart', 'hd-wweeks', 'hd-wday'].forEach(function (id) { $(id).onchange = hdModeView; });
function hdRows(rows) {
  $('hd-body').innerHTML = rows.map(function (r) {
    return '<tr><td><input type="number" min="1" max="31" class="hd-from" value="' + r.fromDay + '"> 日 〜 <input type="number" min="1" max="31" class="hd-to" value="' + r.toDay + '"> 日の希望</td>' +
      '<td><select class="hd-month">' + optionsHtml(['前月', '当月'], r.closeMonth) + '</select> <input type="number" min="1" max="31" class="hd-day" value="' + r.closeDay + '"> 日に締め</td>' +
      '<td class="mt-act"><button class="mini btn-del hd-del">消す</button></td></tr>';
  }).join('') || '<tr class="hd-empty"><td colspan="3">締めは決めていません（前の日まで希望を出せます）</td></tr>';
  Array.prototype.forEach.call($('hd-body').querySelectorAll('.hd-del'), function (b) {
    b.onclick = function () { b.closest('tr').remove(); };
  });
}
function readHdRows() {
  return Array.prototype.map.call($('hd-body').querySelectorAll('tr:not(.hd-empty)'), function (tr) {
    return { fromDay: tr.querySelector('.hd-from').value, toDay: tr.querySelector('.hd-to').value, closeMonth: tr.querySelector('.hd-month').value, closeDay: tr.querySelector('.hd-day').value };
  });
}
$('hd-loc').onchange = function () { showHopeDeadlines((masterData.hopeDeadlines || {})[$('hd-loc').value] || []); };
$('hd-add').onclick = function () {
  const rows = readHdRows();
  const last = rows[rows.length - 1];
  const from = last ? Number(last.toDay) + 1 : 1;
  rows.push({ fromDay: Math.min(from, 31), toDay: 31, closeMonth: '前月', closeDay: 20 });
  hdRows(rows);
};
// よく使う形（あとから日を直せます）
const HD_PRESETS = {
  1: [{ fromDay: 1, toDay: 31, closeMonth: '前月', closeDay: 20 }],
  2: [{ fromDay: 1, toDay: 15, closeMonth: '前月', closeDay: 25 }, { fromDay: 16, toDay: 31, closeMonth: '当月', closeDay: 10 }],
  4: [{ fromDay: 1, toDay: 7, closeMonth: '前月', closeDay: 25 }, { fromDay: 8, toDay: 14, closeMonth: '当月', closeDay: 1 },
    { fromDay: 15, toDay: 21, closeMonth: '当月', closeDay: 8 }, { fromDay: 22, toDay: 31, closeMonth: '当月', closeDay: 15 }],
};
Array.prototype.forEach.call(document.querySelectorAll('.hd-preset'), function (b) {
  b.onclick = function () { hdRows(HD_PRESETS[b.dataset.p]); toast('形を入れました。日を確かめて「保存する」を押してください'); };
});
$('hd-save').onclick = function () {
  const loc = $('hd-loc').value;
  const data = { location: loc, mode: $('hd-mode').value, rows: readHdRows(),
    week: { weekStart: $('hd-wstart').value, closeWeeks: $('hd-wweeks').value, closeWeekday: $('hd-wday').value } };
  call('adminSaveHopeDeadlines', admin.name, admin.pin, data).then(function (res) {
    toast(loc + ' のシフト希望の締めを保存しました');
    renderMaster(res);
  }).catch(showError);
};

// 給料の表だけを読み直す
function loadPayroll() {
  if (!can('pay_view')) return;
  const filter = { month: $('f-month').value, location: $('f-location').value, member: $('f-member').value };
  call('adminPayroll', admin.name, admin.pin, filter).then(renderPayroll).catch(showError);
}

// スタッフの編集画面：毎月の特別手当の1行（名前・金額・消す）
function addAllowanceLine(item, amount) {
  const div = document.createElement('div');
  div.className = 'alw-line';
  div.innerHTML = '<input type="text" class="alw-name" list="alw-names" placeholder="例：通勤費" value="' + escapeHtml(item || '') + '">' +
    '<input type="number" min="0" inputmode="numeric" class="alw-amt" placeholder="金額" value="' + (amount === '' || amount === null || amount === undefined ? '' : amount) + '"> 円' +
    '<button type="button" class="mini btn-del alw-x">消す</button>';
  div.querySelector('.alw-x').onclick = function () { div.remove(); };
  $('st-allowances').appendChild(div);
  return div;
}
$('st-alw-add').onclick = function () { addAllowanceLine('', '').querySelector('.alw-name').focus(); };

// スタッフの編集画面：出られない曜日・時間の1行（曜日・終日 or 時間・理由・消す）
function addUnavailableLine(u) {
  u = u || { weekday: '月', start: '', end: '', reason: '' };
  const div = document.createElement('div');
  div.className = 'unav-line';
  div.innerHTML = '<select class="unav-day">' + ['毎日', '月', '火', '水', '木', '金', '土', '日'].map(function (d) {
      return '<option value="' + d + '"' + (d === u.weekday ? ' selected' : '') + '>' + (d === '毎日' ? '毎日' : d + '曜日') + '</option>';
    }).join('') + '</select>' +
    '<label class="unav-allw"><input type="checkbox" class="unav-all"' + (u.start ? '' : ' checked') + '> 終日</label>' +
    '<span class="unav-time"><input type="time" step="300" class="unav-s" value="' + (u.start || '18:00') + '"> 〜 <input type="time" step="300" class="unav-e" value="' + (u.end || '22:00') + '"></span>' +
    '<input type="text" class="unav-reason" maxlength="50" placeholder="理由（任意）例：学校" value="' + escapeHtml(u.reason || '') + '">' +
    '<button type="button" class="mini btn-del">消す</button>';
  const sync = function () { div.querySelector('.unav-time').hidden = div.querySelector('.unav-all').checked; };
  div.querySelector('.unav-all').onchange = sync;
  div.querySelector('.btn-del').onclick = function () { div.remove(); };
  sync();
  $('st-unav').appendChild(div);
  return div;
}
$('st-unav-add').onclick = function () { addUnavailableLine(); };

// ---------- 取扱説明 ----------

// PDFを開く：押したときに先に新しいタブを開いておき、届いたらそこに出す（あとから開くと止められることがあるので）
Array.prototype.forEach.call(document.querySelectorAll('[data-manual]'), function (b) {
  b.onclick = function () {
    const tab = window.open('', '_blank');
    if (tab) tab.document.write('<p style="font-family:sans-serif;padding:24px">読みこみ中です…</p>');
    call('adminManual', admin.name, admin.pin, b.dataset.manual).then(function (m) {
      const bin = atob(m.data), bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      if (tab) { tab.location.href = url; return; }
      // 新しいタブを開けなかったとき：ファイルとして保存する
      const a = document.createElement('a');
      a.href = url; a.download = m.fileName;
      document.body.appendChild(a); a.click(); a.remove();
      toast(m.fileName + ' を保存しました');
    }).catch(function (e) { if (tab) tab.close(); showError(e); });
  };
});
// ---------- 右側に出す説明（画面を見ながら読む。必要なときだけ。どの画面でも） ----------

var sideGuideOn = false;
// マスタ管理の項目 → 説明のどこを開くか（[大きい項目, 小さい項目]。見出しの一部）
const SIDE_GUIDE_TOPIC = {
  company: ['マスタ管理'], loc: ['マスタ管理'], pin: ['マスタ管理'], manual: ['マスタ管理'],
  staff: ['マスタ管理', 'スタッフの表の見方'], tpl: ['マスタ管理', 'シフトのテンプレ'],
  device: ['このアプリでできること', '打刻できる端末'], admins: ['このアプリでできること', '管理者の種類'],
  need: ['シフト', '必要人数'], hope: ['シフト', 'シフト希望の締め（'],
  ded: ['給料', '特別手当・天引き'], labor: ['給料', '拠点ごとの人件費'],
};

// 打刻・シフト・給料の画面 → 説明のどこを開くか
const SIDE_GUIDE_SEC = { records: ['打刻の確認と修正'], shifts: ['シフト', 'シフトを作る'], payroll: ['給料', '計算のきまり'] };

// 出す・しまう
function updateSideGuide() {
  const show = sideGuideOn;
  $('side-guide').hidden = !show;
  document.body.classList.toggle('side-guide-on', show);
  $('side-guide-btn').classList.toggle('on', sideGuideOn);
  $('side-guide-btn').textContent = sideGuideOn ? '📖 横の説明をしまう' : '📖 説明を横に出す';
}

// 今の項目に合わせて、説明を開く
function sideGuideJump() {
  if (!sideGuideOn || !guideData) return;
  const t = currentSec === 'manage' ? (SIDE_GUIDE_TOPIC[currentMtab] || ['マスタ管理']) : (SIDE_GUIDE_SEC[currentSec] || ['このアプリでできること']);
  guideJump($('side-guide-box'), guideData.admin, t[0], t[1]);
}

$('side-guide-btn').onclick = function () {
  sideGuideOn = !sideGuideOn;
  updateSideGuide();
  if (!sideGuideOn) return;
  const ready = function () { renderGuide($('side-guide-box'), guideData.admin); sideGuideJump(); };
  if (guideData) return ready();
  call('adminGuide', admin.name, admin.pin).then(function (g) { guideData = g; ready(); }).catch(function (e) { sideGuideOn = false; updateSideGuide(); showError(e); });
};
$('side-guide-close').onclick = function () { sideGuideOn = false; updateSideGuide(); };

// 項目ごとに読む：取扱説明のタブを開いたときに読みこむ（一度読みこんだら覚えておく）
var guideData = null, guideKind = 'admin';
function showGuide() {
  Array.prototype.forEach.call(document.querySelectorAll('#guide-tabs button'), function (b) { b.classList.toggle('on', b.dataset.guide === guideKind); });
  if (guideData) return renderGuide($('guide-box'), guideData[guideKind]);
  call('adminGuide', admin.name, admin.pin).then(function (g) { guideData = g; renderGuide($('guide-box'), g[guideKind]); }).catch(showError);
}
Array.prototype.forEach.call(document.querySelectorAll('#guide-tabs button'), function (b) {
  b.onclick = function () { guideKind = b.dataset.guide; showGuide(); };
});
