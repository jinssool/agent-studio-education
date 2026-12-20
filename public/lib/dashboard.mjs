import { editorPolicy, budgetEditor } from './budget-editor.mjs';
import { sales } from './data.mjs';

// The model authors a small, inspectable dashboard program. No model-provided JS,
// CSS, URL, attributes or HTML are evaluated. Compilation is bounded to 3 rows.
export const schema = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'formula', 'filter', 'chart', 'color', 'showCosts', 'order'],
  properties: {
    title: { type: 'string' },
    formula: { type: 'string', enum: ['sales-cost-other', 'sales-cost'] },
    filter: { type: 'boolean' },
    chart: { type: 'string', enum: ['bar', 'column', 'line'] },
    color: { type: 'string', enum: ['blue', 'green', 'purple', 'orange'] },
    showCosts: { type: 'boolean' },
    order: { type: 'string', enum: ['month', 'balance'] },
  },
};
const colors = { blue: '#1e57a3', green: '#00775f', purple: '#7449a0', orange: '#af4b17' };
function parse(code) {
  if (typeof code !== 'string' || code.length > 1800) throw Error('실행 코드 길이를 확인하세요.');
  const a = JSON.parse(code);
  if (!a || Object.keys(a).length !== schema.required.length)
    throw Error('필요한 항목을 모두 갖춘 코드만 실행할 수 있습니다.');
  for (const k of schema.required) {
    const field = schema.properties[k];
    if (typeof a[k] !== field.type || (field.enum && !field.enum.includes(a[k])))
      throw Error('올바르지 않은 항목 · ' + k);
  }
  if (!a.title.trim() || a.title.length > 60 || /[<>\x00-\x1f]/.test(a.title))
    throw Error('제목을 짧은 일반 문장으로 바꿔 주세요.');
  return a;
}
export function inspect(code) {
  const a = parse(code);
  const balances = sales.map((s) => s.sales - s.cost - (a.formula === 'sales-cost' ? 0 : s.other));
  return {
    balances,
    valid: balances.every((v, i) => v === sales[i].sales - sales[i].cost - sales[i].other),
    filter: a.filter,
  };
}
export const faulty = (code) => JSON.stringify({ ...parse(code), formula: 'sales-cost' }, null, 2);
export function exportHtml(code) {
  if (!inspect(code).valid) throw Error('검산에 실패한 버전입니다. 기타 비용 차감을 확인하세요.');
  return html(code)
    .replace("default-src 'none'; ", "default-src 'none'; " + editorPolicy)
    .replace('</body>', () => budgetEditor(parse(code).order) + '</body>');
}
export function html(code) {
  const a = parse(code),
    title = a.title.replaceAll('&', '&amp;'),
    { balances } = inspect(code);
  const rows = sales.map((s, i) => ({ ...s, balance: balances[i] }));
  if (a.order === 'balance') rows.sort((x, y) => y.balance - x.balance);
  const hi = Math.max(...balances);
  const filters = ['전체', '1월', '2월', '3월'];
  const attr = (i) => ' class="m' + i + '"';
  const list = rows
    .map(
      (s) =>
        '<div' +
        attr(s.month) +
        '><em>' +
        s.month +
        '월</em><i style="--w:' +
        ((s.balance / hi) * 100).toFixed(5) +
        '%"></i><b>' +
        s.balance +
        '</b></div>',
    )
    .join('');
  const body = rows
    .map(
      (s) =>
        '<tr' +
        attr(s.month) +
        '><th>' +
        s.month +
        '월</th><td>' +
        s.sales.toLocaleString('ko-KR') +
        '</td>' +
        (a.showCosts ? '<td>' + s.cost + '</td><td>' + s.other + '</td>' : '') +
        '<td>' +
        s.balance +
        '</td></tr>',
    )
    .join('');
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
  <style>*{box-sizing:border-box}body{margin:0 auto;max-width:820px;padding:16px;background:white;color:#172e49;font:15px/1.4 system-ui,sans-serif;--a:${colors[a.color]}}h1{font-size:20px;margin:0 0 10px;overflow-wrap:anywhere}small{float:right;margin-left:10px;color:#526478}input{position:absolute;opacity:0}label{display:inline-block;padding:5px 12px;border:1px solid #bdc9d3;cursor:pointer;margin-right:4px;border-radius:4px}input:focus-visible+label{outline:3px solid #bf5500}input:checked+label{background:var(--a);color:white;border-color:var(--a)}section{margin:14px 0;min-height:100px}section div{display:flex;align-items:center;gap:8px;margin:8px 0}.bar div{display:grid;grid-template-columns:36px minmax(0,1fr) var(--number-width,48px)}i{width:var(--w);height:15px;background:var(--a);border-radius:2px}em{font-style:normal;min-width:35px}b{color:var(--a)}.column{display:flex;align-items:flex-end;height:122px}.column div{flex:1;height:100%;flex-direction:column-reverse;gap:2px;margin:0}.column i{min-width:30px;width:44%;height:var(--w)}.line div{display:grid;grid-template-columns:36px 1fr 40px}.line i{height:3px;max-width:100%}.line i:after{content:'';float:right;margin-top:-4px;background:inherit;border-radius:50%;width:11px;height:11px}table{width:100%;border-collapse:collapse;text-align:right;font-size:14px}td,th{padding:6px 4px;border-bottom:1px solid #ddd}thead{background:#eff4f9}th:first-child{text-align:left}td:last-child{color:var(--a);font-weight:700}
  ${[1, 2, 3].map((n) => '#f' + n + ':checked~section div:not(.m' + n + '),#f' + n + ':checked~table tbody tr:not(.m' + n + '){display:none}').join('')}</style></head>
  <body><small>단위 만 원</small><h1>${title}</h1>${a.filter ? filters.map((f, i) => '<input type="radio" id="f' + i + '" name="month" ' + (i ? '' : 'checked') + '><label for="f' + i + '">' + f + '</label>').join('') : ''}
  <section aria-label="월별 잔액" class="${a.chart}">${list}</section><table><thead><tr><th>월</th><th>매출</th>${a.showCosts ? '<th>원가</th><th>기타 비용</th>' : ''}<th>잔액</th></tr></thead><tbody>${body}</tbody></table></body></html>`;
}
