'use strict';

jest.mock('../../../src/models/base.model', () => ({}));
jest.mock('../../../src/utils/helpers', () => ({
  safeJsonParse: jest.fn((value) => JSON.parse(value)),
  toObjectId: jest.fn((value) => value),
}));
jest.mock('../../../src/models/user.model', () => ({
  findById: jest.fn(() => ({
    select: jest.fn(() => ({
      lean: jest.fn(async () => ({ _id: 'u1', name: 'User One', email: 'u1@example.com' })),
    })),
  })),
}));
jest.mock('mongoose', () => ({
  Types: {
    ObjectId: function ObjectId(value) {
      this.value = value;
    },
  },
}));

const helper = require('../../../src/helpers/sales.helper');

describe('sales.helper', () => {
  test('sale time does not change when a bill is edited or served later', () => {
    const date = new Date('2026-10-08T07:00:00Z');
    const result = helper.formatSaleListEntry({
      date,
      created_date: new Date('2026-10-08T06:00:00Z'),
      updated_date: new Date('2026-10-09T08:00:00Z'),
    });
    expect(result.string_date).toBe(date.toISOString());
  });
  test('exports sales helper functions', () => {
    expect(helper.normalizeReportType('weekly')).toBe('Weekly');
    expect(helper.roundToTwo('12.345')).toBe(12.35);
  });
});
test('the desktop KOT list keeps distinct Captain preparation IDs', () => {
  const { formatSaleListEntry } = require('../../../src/helpers/sales.helper');
  const result = formatSaleListEntry({
    _id: 'order',
    items: [
      { item_id: 'water', line_id: 'first', item_quantity: 1 },
      { item_id: 'water', line_id: 'second', item_quantity: 2 },
    ],
  });
  expect(result.items.map((line) => line.line_id)).toEqual(['first', 'second']);
});

test('order list preserves its opening time and takeaway number after later updates', () => {
  const { formatSaleListEntry } = require('../../../src/helpers/sales.helper');
  const created = new Date('2026-10-05T10:00:00Z');
  const updated = new Date('2026-10-05T10:45:00Z');
  const result = formatSaleListEntry({
    created_date: created,
    updated_date: updated,
    token_id: '7',
    takeaway_number: 7,
    sales_id: 'S-ABC-00123',
  });
  expect(result.created_date).toEqual(created);
  expect(result.updated_date).toEqual(updated);
  expect(result.token_id).toBe('7');
  expect(result.takeaway_number).toBe(7);
});

describe('parseSalesFilters date range', () => {
  const { parseSalesFilters } = require('../../../src/helpers/sales.helper');

  test("keeps the till's own end of day, so Yesterday in Mexico stops at local midnight", () => {
    const f = parseSalesFilters({
      date: { $gte: '2026-12-14T06:00:00.000Z', $lte: '2026-12-15T05:59:59.999Z' },
    });
    expect(f.date.$gte.toISOString()).toBe('2026-12-14T06:00:00.000Z');
    expect(f.date.$lte.toISOString()).toBe('2026-12-15T05:59:59.999Z');
  });

  test('a bare date still runs through the end of that day', () => {
    const f = parseSalesFilters({ date: { $lte: '2026-12-15' } });
    const end = f.date.$lte;
    expect([end.getHours(), end.getMinutes(), end.getSeconds()]).toEqual([23, 59, 59]);
  });
});

test('the sales list counts pieces, not lines', () => {
  const { formatSaleListEntry } = require('../../../src/helpers/sales.helper');
  const count = (doc) => formatSaleListEntry(doc).number_of_items;
  expect(count({ number_of_items: 1, items: [{ item_quantity: 2 }] })).toBe(2);
  expect(count({ number_of_items: 2, items: [{ item_quantity: '2' }, { quantity: 3 }] })).toBe(5);
  expect(count({ items: [{ item_quantity: 0.1 }, { item_quantity: 0.2 }] })).toBe(0.3);
  expect(count({ number_of_items: 0, items: [] })).toBe(0);
  expect(count({ number_of_items: 4 })).toBe(4);
});
