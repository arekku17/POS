const { test } = require('node:test');
const assert = require('node:assert/strict');
const { assess, payload, familyChanges, editableFrom } = require('../frontend/static/script/js/modules/js/items_v2');
const base = { name: 'Tea', price: '25', cost: '', quantity: '', kind: 'product', stock: 'tracked', zeroStock: '', confirmZero: false, barcode: '', sku: '', description: '', taxType: 'inclusive' };

test('name alone cannot silently create a zero-price item', () => {
  assert.equal(assess({ ...base, price: '' }).field, 'iv2-confirm-zero');
});
test('zero stock needs an explicit choice even after confirming zero price', () => {
  assert.equal(assess({ ...base, price: '', confirmZero: true }).field, 'iv2-zero-stock');
});
test('save for later does not enable negative stock', () => {
  const item = payload({ ...base, price: '', confirmZero: true, zeroStock: 'later' });
  assert.equal(item.selling_price, 0); assert.equal(item.inventory, true); assert.equal(item.negative_stock, false);
});
test('untracked goods are products, not services, and do not retain stale quantities', () => {
  const item = payload({ ...base, stock: 'untracked', quantity: '17' });
  assert.equal(item.item_kind, 'product'); assert.equal(item.inventory, false); assert.equal(item.available_quantity, 0);
});
test('below-zero sales are enabled only by the explicit item choice', () => {
  assert.equal(payload({ ...base, zeroStock: 'negative' }).negative_stock, true);
  assert.equal(payload({ ...base, quantity: '2' }).negative_stock, false);
});
test('services cannot accidentally track stock', () => {
  assert.equal(payload({ ...base, kind: 'service' }).inventory, false);
});
test('invalid and negative prices and stock are blocked', () => {
  for (const price of ['-1', 'Infinity', 'bad']) assert.ok(assess({ ...base, price }).error);
  for (const quantity of ['-1', 'Infinity', 'bad']) assert.equal(assess({ ...base, quantity }).field, 'iv2-quantity');
});
test('tax and item codes use the existing API contract', () => {
  const item = payload({ ...base, quantity: '3', taxId: 'tax', taxName: 'GST', taxRate: '5', taxType: 'exclusive', sku: ' TE ', barcode: '12345' });
  assert.equal(item.tax, 5); assert.equal(item.tax_type, 'exclusive'); assert.equal(item.sku_id, 'TE'); assert.equal(item.available_quantity, 3);
});

const { list, combinations, validGtin } = require('../frontend/static/script/js/modules/js/items-v2-details');
test('open-price items explicitly defer price entry to the cashier', () => {
  assert.equal(assess({ ...base, price: '', openPrice: true, stock: 'untracked' }).error, undefined);
});
test('variant generation trims, deduplicates and combines values', () => {
  assert.deepEqual(list(' S, M, S, '), ['S','M']);
  assert.deepEqual(combinations('S,M', 'Blue, White'), ['S / Blue','S / White','M / Blue','M / White']);
});
test('optional GTIN validates length and check digit', () => {
  assert.equal(validGtin(''), true);
  assert.equal(validGtin('4006381333931'), true);
  assert.equal(validGtin('4006381333932'), false);
  assert.equal(validGtin('SOAP-123'), false);
});

test('all standard item edit and duplicate entry points use the new editor', () => {
    const source = require('node:fs').readFileSync('frontend/static/script/js/modules/js/items.js', 'utf8');
    for (const method of ['showEdit', 'editItem']) {
        assert.match(source, new RegExp(method + ': function \\(id\\) \\{\\s*(?:return )?PosnicPro.items_v2.showEdit\\(id\\)'));
    }
    for (const method of ['showClone', 'cloneItem']) {
        assert.match(source, new RegExp(method + ': function \\(id\\) \\{\\s*(?:return )?PosnicPro.items_v2.showClone\\(id\\)'));
    }
});
test('apply-to-family carries shared fields only, never what makes a variant itself', () => {
  const shared = familyChanges({
    image: [{ name: 'tenis.jpg', size: 10, cover: 'yes' }], cover_image: 'tenis.jpg', inventory: false, category_id: 'c1',
    name: 'Tenis / 22', selling_price: 999, company_price: 1, mrp_price: 2, discount_percentage: 10, available_quantity: 5,
    barcode_id: '123', sku_id: '9', plu_code: '1', gtin: '1', barcodes: ['x'], translations: {}, position: 3, items_expiry_date: '2030-01-01',
  });
  assert.deepEqual(Object.keys(shared).sort(), ['category_id', 'cover_image', 'image', 'inventory']);
  assert.equal(shared.inventory, false);
});
test('a sibling is rewritten from its own stored record plus the shared change', () => {
  const stored = { _id: 's', id: 's', name: 'Tenis / 23', itemid: '42', barcode_id: '777', selling_price: 450, available_quantity: 12,
    track_inventory: true, hsncode: '', hsndescription: '', sort_order: 4, image: 'old.jpg', multi_image: [{ name: 'old.jpg' }],
    branch_id: 'b', license: 'l', variant_group_id: 'g' };
  const body = editableFrom(stored, familyChanges({ inventory: false, image: [{ name: 'new.jpg', cover: 'yes' }], cover_image: 'new.jpg', selling_price: 1 }));
  assert.equal(body.name, 'Tenis / 23'); assert.equal(body.sku_id, '42'); assert.equal(body.barcode_id, '777');
  assert.equal(body.selling_price, 450); assert.equal(body.inventory, false); assert.equal(body.cover_image, 'new.jpg');
  assert.equal(body.variant_group_id, 'g');
  for (const k of ['_id', 'id', 'branch_id', 'license', 'available_quantity']) assert.ok(!(k in body), k);
});
