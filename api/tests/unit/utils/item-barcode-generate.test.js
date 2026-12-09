'use strict';

/*
 * A new item saved without a barcode gets one: an EAN-13 in the GS1 in-store
 * range (prefix 20), never one another item of the branch already answers to.
 */
const itemBarcodes = require('../../../src/utils/item-barcodes');
const gtin = require('../../../src/utils/gtin');

const fakeCollection = (taken) => {
  const asked = [];
  return {
    asked,
    findOne: async (filter) => {
      const code = filter.$or[0].barcode_id.$in[0];
      asked.push(code);
      return taken(asked.length) ? { _id: 'x', name: 'Taken', barcode_id: code } : null;
    },
  };
};

describe('item barcode generation', () => {
  test('is a valid in-store EAN-13', async () => {
    const code = await itemBarcodes.generate(fakeCollection(() => false), {
      branchId: 'b',
      licenseId: 'l',
    });
    expect(code).toMatch(/^20\d{11}$/);
    expect(gtin.isValid(code)).toBe(true);
  });

  test('skips a code the branch already uses', async () => {
    const collection = fakeCollection((n) => n === 1);
    const code = await itemBarcodes.generate(collection, { branchId: 'b', licenseId: 'l' });
    expect(collection.asked).toHaveLength(2);
    expect(code).toBe(collection.asked[1]);
  });

  test('gives up rather than looping forever', async () => {
    await expect(
      itemBarcodes.generate(fakeCollection(() => true), { branchId: 'b', licenseId: 'l' })
    ).rejects.toThrow(/unique barcode/);
  });
});
