// =============================================
// 給与明細（PDF）を作って保存する
// =============================================

let pdfUrl = null;

let slipFilter = null;

// 給与明細を作る画面を開く（member が空なら、表示中の全員分。members があれば、チェックした人だけ）。備考を入れてから作る
function makePayslip(member, members) {
  slipFilter = { month: $('f-month').value, location: $('f-location').value, member: member || $('f-member').value, members: members || [] };
  const m = slipFilter.month;
  const who = slipFilter.members.length ? slipFilter.members.join('・') + ' さん（' + slipFilter.members.length + '人）'
    : slipFilter.member ? slipFilter.member + ' さん' : '表示中の全員';
  $('slip-target').textContent = m.slice(0, 4) + '年' + Number(m.slice(5)) + '月　' + who +
    (slipFilter.location ? '（' + slipFilter.location + '）' : '');
  $('slip-note').value = (adminInfo.settings && adminInfo.settings.payslipNote) || '';
  $('slip-dialog').hidden = false;
}

$('slip-make').onclick = function () {
  call('adminPayslipPdf', admin.name, admin.pin, slipFilter, $('slip-note').value).then(function (res) {
    $('slip-dialog').hidden = true;
    showPdf(res);
  }).catch(showError);
};
$('slip-publish').onclick = function () {
  if (!confirm('この明細を、本人のスマホに公開しますか？\n（本人のアプリにお知らせが届きます。すでに公開している人は上書きされます）')) return;
  call('adminPublishPayslips', admin.name, admin.pin, slipFilter, $('slip-note').value).then(function (res) {
    $('slip-dialog').hidden = true;
    toast('明細をスマホに公開しました');
    renderPayroll(res);
  }).catch(showError);
};
$('slip-close').onclick = function () { $('slip-dialog').hidden = true; };

// できた PDF を保存できるようにする（ボタンを押すと保存）
function showPdf(res) {
  const bin = atob(res.data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  if (pdfUrl) URL.revokeObjectURL(pdfUrl);
  pdfUrl = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  $('pdf-link').href = pdfUrl;
  $('pdf-link').download = res.fileName;
  $('pdf-name').textContent = res.fileName + '（' + res.count + '人分）';
  $('pdf-dialog').hidden = false;
}

$('payslip-all-btn').onclick = function () { makePayslip(''); };
$('pdf-close').onclick = function () { $('pdf-dialog').hidden = true; };
