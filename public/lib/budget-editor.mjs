import { sales } from './data.mjs';

// Fixed local editor for verified exports. The model never supplies executable code.
const script = String.raw`'use strict';
const by = id => document.getElementById(id);
const form = by('amount-form'), edit = by('edit-amounts'), tools = by('amount-tools');
function toggle(open) {
  form.hidden = !open;
  tools.hidden = open;
  (open ? by('sales1') : edit).focus();
}
const fields = [...form.querySelectorAll('input')];
let previous = [];
edit.onclick = () => {
  previous = fields.map(input => input.value);
  toggle(true);
};
by('cancel-amounts').onclick = () => {
  fields.forEach((input, i) => { input.value = previous[i]; });
  toggle(false);
};
function refresh() {
  const rows = [1,2,3].map(month => {
    const [sales, cost, other] = ['sales','cost','other'].map(key => by(key + month).valueAsNumber);
    return {month, sales, cost, other, balance:sales-cost-other};
  });
  if (form.dataset.order === 'balance') rows.sort((a,b) => b.balance-a.balance);
  const scale = Math.max(1, ...rows.map(r => Math.abs(r.balance)));
  for (const {month, sales, cost, other, balance} of rows) {
    const row = document.querySelector('tbody .m'+month);
    const bar = document.querySelector('section .m'+month);
    const cells = row.querySelectorAll('td');
    const values = cells.length === 4 ? [sales,cost,other,balance] : [sales,balance];
    cells.forEach((cell,i) => {cell.textContent = values[i].toLocaleString('ko-KR');});
    bar.querySelector('b').textContent = balance.toLocaleString('ko-KR');
    bar.querySelector('i').style.setProperty('--w', 100*Math.abs(balance)/scale+'%');
    bar.classList.toggle('loss',balance<0);
    row.classList.toggle('loss',balance<0);
    row.parentNode.append(row);
    bar.parentNode.append(bar);
  }
}
form.onsubmit = event => {
  event.preventDefault();
  if (!form.reportValidity()) return;
  refresh(); toggle(false);
  by('status').textContent = '변경한 금액 적용 완료';
};
by('restore-amounts').onclick = () => {
  form.reset();
  refresh();
  by('status').textContent = '원본 복원 완료';
};`;
export const editorPolicy = "script-src 'sha256-OI1KQMsqYA3lA/cJY6yNizvrrYnsGqDdYGD9PBY/n50='; ";
const fields = [['sales','매출'],['cost','원가'],['other','기타 비용']];
export function budgetEditor(order) {
  const rows = sales.map((s) => '<strong>' + s.month + '월</strong>' + fields.map(([key,label]) =>
    '<input type="number" id="' + key + s.month + '" value="' + s[key] + '" aria-label="' + s.month +
    '월 ' + label + '" min="0" max="9999999" step="1" required inputmode="numeric">').join('')).join('');
  return `<style>
  #amount-tools,#amount-form{margin-top:16px}
  button{border:1px solid #bdc9d3;border-radius:5px;padding:8px 14px;margin-right:6px;cursor:pointer;color:inherit;background:white;font:inherit;font-weight:600}
  #edit-amounts,button[type=submit]{background:var(--a);border-color:var(--a);color:white}
  button:focus-visible{outline:3px solid #bf5500;outline-offset:2px}
  .fields{display:grid;gap:6px;align-items:center;grid-template-columns:36px repeat(3,minmax(0,1fr));margin:8px 0 12px}
  .fields input{position:static;opacity:1;width:100%;font:inherit;padding:6px;border:1px solid #91a3b4;border-radius:4px;text-align:right;color:inherit}
  .loss b,.loss td:last-child{color:#a32a22}.loss i{background:#a32a22}
  .bar i{max-width:calc(100% - 138px)}.line div{grid-template-columns:34px 1fr auto}
  td,th,b{overflow-wrap:anywhere}table{table-layout:fixed}th:first-child{width:38px}
  @media(max-width:480px){body{padding:10px}td,th{font-size:13px}#status{display:block;margin-top:6px}.fields{font-size:14px;gap:4px;grid-template-columns:28px repeat(3,minmax(0,1fr))}.fields input{padding:6px 2px}.column b{font-size:12px}}
  </style><div id="amount-tools"><button id="edit-amounts">금액 변경</button><button id="restore-amounts">원본 복원</button><span id="status" role="status"></span></div>
  <form hidden id="amount-form" data-order="${order}"><strong>금액 변경 · 만 원</strong>
  <div class="fields"><span>월</span><span>매출</span><span>원가</span><span>기타 비용</span>${rows}</div>
  <button type="submit">적용</button><button type="button" id="cancel-amounts">취소</button></form>
  <script>${script}</script>`;
}
