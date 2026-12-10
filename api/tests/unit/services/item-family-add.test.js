'use strict';

/**
 * Adding variants to a family that already exists (addFamilyVariants).
 * New variants borrow the family's shared settings from an existing member
 * (stock tracking above all), refuse values the family already has, and
 * roll back everything when one of them cannot be created.
 */

const { ObjectId } = require('mongodb');
const ItemService = require('../../../src/services/item.service');

const GROUP = '64a00000000000000000aaa1';
const LICENSE = '64a00000000000000000ccc1';

function makeService(members) {
  const svc = Object.create(ItemService.prototype);
  svc.calls = [];
  svc.deleted = [];
  svc.filters = [];
  let counter = 0;
  svc.addItem = async ({ data }) => {
    svc.calls.push(data);
    if (data.variant_value === 'FAIL') return { status: false, data: null, message: 'boom' };
    counter++;
    return { status: true, data: { id: 'id-' + counter }, message: 'ok' };
  };
  svc.repository = {
    collectionName: 'items',
    getCollection: async () => ({
      find: (filter) => {
        svc.filters.push(filter);
        return { sort: () => ({ toArray: async () => members }) };
      },
    }),
    hardDeleteItems: async (ids) => {
      svc.deleted.push(...ids);
      return { deleted: ids.length };
    },
  };
  return svc;
}

const member = (value, extra = {}) => ({
  _id: new ObjectId(),
  name: 'Shirt / ' + value,
  variant_group_id: new ObjectId(GROUP),
  variant_axis: 'Size',
  variant_value: value,
  variant_parent_name: 'Shirt',
  track_inventory: false,
  available_quantity: 0,
  selling_price: 120,
  company_price: 60,
  category_id: '64a00000000000000000bbb1',
  category_name: 'Ropa',
  unit: 'pieza',
  barcode_id: '2000000000011',
  image: '/uploads/shirt.jpg',
  ...extra,
});

const add = (items) => ({
  data: { group_id: GROUP, items },
  branchId: 'B1',
  licenseId: LICENSE,
  user: { name: 'T' },
});

test('new variants inherit the family settings, including "do not track stock"', async () => {
  const svc = makeService([member('S'), member('M')]);
  const r = await svc.addFamilyVariants(add([{ variant_value: 'XL', available_quantity: 5 }]));
  expect(r.status).toBe(true);
  expect(svc.calls).toHaveLength(1);
  expect(svc.calls[0]).toMatchObject({
    name: 'Shirt / XL',
    inventory: false,
    available_quantity: 0,
    selling_price: 120,
    company_price: 60,
    category_name: 'Ropa',
    unit: 'pieza',
    cover_image: '/uploads/shirt.jpg',
    variant_group_id: GROUP,
    variant_axis: 'Size',
    variant_value: 'XL',
    variant_parent_name: 'Shirt',
  });
  expect(svc.calls[0].barcode_id).toBeUndefined();
  expect(String(svc.filters[0].license)).toBe(LICENSE);
});

test('a tracked family keeps tracking and takes the opening stock and own price', async () => {
  const svc = makeService([member('S', { track_inventory: true, available_quantity: 9 })]);
  const r = await svc.addFamilyVariants(
    add([{ variant_value: 'L', available_quantity: '3', selling_price: 150 }])
  );
  expect(r.status).toBe(true);
  expect(svc.calls[0]).toMatchObject({
    inventory: true,
    available_quantity: 3,
    selling_price: 150,
  });
});

test('a value the family already has is refused before anything is created', async () => {
  const svc = makeService([member('S'), member('M')]);
  const r = await svc.addFamilyVariants(add([{ variant_value: 'XL' }, { variant_value: 'm' }]));
  expect(r.status).toBe(false);
  expect(svc.calls).toHaveLength(0);
});

test('an unknown family or empty request is refused', async () => {
  expect((await makeService([]).addFamilyVariants(add([{ variant_value: 'XL' }]))).status).toBe(
    false
  );
  expect((await makeService([member('S')]).addFamilyVariants(add([]))).status).toBe(false);
  const bad = await makeService([member('S')]).addFamilyVariants({
    data: { group_id: 'nope', items: [{ variant_value: 'XL' }] },
  });
  expect(bad.status).toBe(false);
});

test('a failure part-way removes the variants already added', async () => {
  const svc = makeService([member('S')]);
  const r = await svc.addFamilyVariants(add([{ variant_value: 'XL' }, { variant_value: 'FAIL' }]));
  expect(r.status).toBe(false);
  expect(svc.deleted).toEqual(['id-1']);
});
