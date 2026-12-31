const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { renderReport } = require('../src/escpos-report');

/* The corte de caja lists each product once and stops at the totals. */
const source = fs.readFileSync(path.join(__dirname, '../frontend/static/script/js/modules/js/report_dailysales.js'), 'utf8');
const body = source.slice(source.indexOf('  _slipDoc: function'), source.indexOf('  _printSlipElectron: function'));
const PosnicPro = { local: { get: () => '$' } };
const { _slipDoc } = new Function('PosnicPro', 'return {' + body + '};')(PosnicPro);

const report = (over) => Object.assign({
  branch: { branch_name: 'Mi Tienda' }, period: 'Full day',
  from: '2026/12/30 12:00 AM', to: '2026/12/30 11:59 PM',
  total: 1095, tenderTotal: 1095,
  payments: [{ label: 'cash', amount: 600 }, { label: 'Tarjeta', amount: 95 }, { label: 'card', amount: 400 }],
  products: [
    { name: 'Gorra', qty: 1, total: 95 },
    { name: 'Playera / M', qty: 2, total: 300 },
    { name: 'playera / Negra / G', qty: 4, total: 700 },
  ],
}, over);

test('sizes of a product are one line with their total', () => {
  const doc = _slipDoc(report());
  assert.deepStrictEqual(doc.sections[0].rows, [
    { label: '6 Playera', value: '$1000.00' },
    { label: '1 Gorra', value: '$95.00' },
  ]);
});

test('each payment method has one total', () => {
  const pay = _slipDoc(report()).sections[2];
  assert.deepStrictEqual(pay.rows, [
    { label: 'Efectivo', value: '$600.00' },
    { label: 'Tarjeta', value: '$495.00' },
  ]);
  assert.strictEqual(pay.total.value, '$1095.00');
});

test('nothing is left to fill in, on any rail', () => {
  const doc = _slipDoc(report());
  assert.ok(!doc.sections.some((s) => s.type === 'blanks'));
  const text = renderReport(doc, { paperWidth: '58' }).toString('latin1');
  assert.match(text, /6 Playera +\$1000\.00/);
  assert.doesNotMatch(text, /Firma|Fondo|Entregado|\.{6}/);
});

test('a whole day shows its date, a range shows both ends', () => {
  assert.deepStrictEqual(_slipDoc(report()).meta.map((m) => m.label), ['Fecha', 'Impreso']);
  assert.strictEqual(_slipDoc(report()).meta[0].value, '30/12/2026');
  const range = _slipDoc(report({ from: '2026/12/01 12:00 AM' }));
  assert.deepStrictEqual(range.meta.map((m) => m.label), ['Desde', 'Hasta', 'Impreso']);
});
