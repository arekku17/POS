const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const items = fs.readFileSync(path.join(__dirname, '..', 'frontend/static/script/js/modules/js/items.js'), 'utf8');
const es = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'languages/es.json'), 'utf8'));

test('each item row has a three-dots menu that adjusts that item\'s stock', () => {
  assert.match(items, /class="btn btn-sm btn-light i-row-menu" data-toggle="dropdown"/);
  assert.match(items, /icon-more-vertical"/);
  assert.match(items, /openStockAdjustmentFromRow\(\\'' \+ esc\(r\._id\)/);
  // A click on the menu must not open the item behind it.
  assert.match(items, /'#items_list_rows \.i-col-menu', function \(e\) \{\n    e\.stopPropagation\(\);/);
});

test('the item page "More" menu offers the same adjustment', () => {
  assert.match(items, /PosnicPro\.items\.openStockAdjustmentFor\(\\'' \+ esc\(id\)/);
});

test('the adjustment popup opens with the item already on it', () => {
  const body = items.slice(items.indexOf('openStockAdjustmentFor: function'), items.indexOf('openStockAdjustmentFromRow: function'));
  assert.match(body, /PosnicPro\.items\.openStockAdjustment\(\);/);
  assert.match(body, /_adjRows\[String\(id\)\] = \{ name: name \|\| '', stock: current, qty: current, prefilled: true \}/);
});

test('the option reads in Spanish', () => {
  assert.equal(es.lang_adjust_stock_of_item, 'Ajustar inventario');
  assert.equal(es.lang_item_options, 'Opciones del artículo');
});
