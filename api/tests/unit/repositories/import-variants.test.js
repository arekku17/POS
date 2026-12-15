'use strict';

/* Owner: "Poder agregar variantes en el Excel" - see utils/import-variants. */

jest.mock('../../../src/constants/items.constants', () => ({
  DEFAULTS: { IMAGE: 'item.svg' },
  ITEM_STATUS: { REGULAR: 'regular', INSTANT: 'instant' },
  SUCCESS_MESSAGES: { ITEM_CREATED: 'Created', ITEM_UPDATED: 'Updated' },
  ERROR_MESSAGES: {
    ITEM_NOT_FOUND: 'Not found',
    BRANCH_LICENSE_REQUIRED: 'Required',
    BARCODE_EXISTS: 'Barcode exists',
  },
}));

jest.mock('mongodb', () => {
  const m = jest.fn((id) => ({ toString: () => id, toHexString: () => id }));
  m.isValid = jest.fn(() => true);
  return { ObjectId: m };
});

jest.mock('../../../src/models/item.model', () => ({
  LegacyItemModel: { fields: { name: {}, price: {} }, collectionName: 'items' },
}));

jest.mock('../../../src/models/branch.model', () => ({
  findById: jest.fn().mockReturnValue({ lean: jest.fn().mockResolvedValue(null) }),
  findOne: jest.fn().mockReturnValue({
    select: jest.fn().mockReturnValue({
      lean: jest.fn().mockResolvedValue({ branch_name: 'Main Branch' }),
    }),
  }),
}));

jest.mock(
  '../../../src/repositories/stock-log.repository',
  () =>
    class {
      createStockLog() {
        return Promise.resolve();
      }
      updateItemNameInStockLogs() {
        return Promise.resolve();
      }
    }
);

jest.mock('../../../src/models/base.model', () => {
  function MockBaseModel(c) {
    this.collectionName = c;
  }
  MockBaseModel.prototype.toObjectId = jest.fn((id) => id);
  MockBaseModel.prototype.checkPlan = jest.fn().mockResolvedValue(0);
  MockBaseModel.simplifyFields = jest.fn((d) => d);
  MockBaseModel.getSelectFields = jest.fn(() => ({}));
  MockBaseModel.currentTimeZone = 'Asia/Kolkata';
  MockBaseModel.license = null;
  return MockBaseModel;
});

const ItemRepository = require('../../../src/repositories/item.repository');

const BRANCH = '64f9a1c2e3b4d5e6f7000002';
const LICENSE = '64f9a1c2e3b4d5e6f7000003';

/* The eighteen columns the export has produced for years, plus whatever the
   test is actually about. */
const row = (extra = {}) => ({
  name: 'Chicken Biryani',
  itemid: 'BIR-1',
  barcode_id: '',
  supplier_name: 'Kitchen',
  category_name: 'Biryani',
  discount_amount: 0,
  discount_percentage: 0,
  tax: 5,
  tax_type: 'exclusive',
  mrp_price: 260,
  company_price: 120,
  selling_price: 240,
  available_quantity: 50,
  unit: 'qty',
  sort_order: 1,
  ...extra,
});

const ObjectIdMock = require('mongodb').ObjectId;

describe('variants from the import file', () => {
  let repo;
  let col;
  let existingFamily;
  let groupSeq;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'log').mockImplementation(() => {});
    groupSeq = 0;
    ObjectIdMock.mockImplementation((id) => {
      const v = id || `group-${++groupSeq}`;
      return { toString: () => v, toHexString: () => v };
    });
    existingFamily = null;
    col = {
      find: jest.fn(() => ({
        sort: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        toArray: jest.fn().mockResolvedValue(existingFamily ? existingFamily.members : []),
      })),
      findOne: jest.fn(async (q) =>
        existingFamily && q && q.variant_parent_name ? existingFamily.head : null
      ),
      insertOne: jest.fn(async (doc) => ({ insertedId: `id-${doc.name}` })),
      updateOne: jest.fn().mockResolvedValue({ matchedCount: 1, modifiedCount: 1 }),
      countDocuments: jest.fn().mockResolvedValue(0),
      aggregate: jest.fn().mockReturnValue({ toArray: jest.fn().mockResolvedValue([]) }),
    };
    repo = new ItemRepository();
    repo.getCollection = jest.fn().mockResolvedValue(col);
    repo.logItemChanges = jest.fn().mockResolvedValue();
  });

  afterEach(() => jest.restoreAllMocks());

  const run = (rows) => repo.importItems(rows, { branchId: BRANCH, licenseId: LICENSE });
  const items = () =>
    col.insertOne.mock.calls.map(([d]) => d).filter((d) => d && d.itemid !== undefined);

  test('rows that share a name and carry a value become one family', async () => {
    const result = await run([
      row({ name: 'Playera', itemid: 'P-S', variant_axis: 'Talla', variant_value: 'S' }),
      row({ name: 'Playera', itemid: 'P-M', variant_value: 'M' }),
      row({ name: 'Taza', itemid: 'T-1' }),
    ]);
    expect(result.status).toBe(true);
    const [s, m, taza] = items();
    expect(s.name).toBe('Playera / S');
    expect(m.name).toBe('Playera / M');
    expect(String(s.variant_group_id)).toBe(String(m.variant_group_id));
    expect(s.variant_parent_name).toBe('Playera');
    expect(m.variant_axis).toBe('Talla');
    expect(m.variant_value).toBe('M');
    expect(taza).not.toHaveProperty('variant_group_id');
  });

  test('an explicit parent column keeps the row name as written', async () => {
    await run([
      row({
        name: 'Playera roja',
        itemid: 'R',
        variant_parent_name: 'Playera',
        variant_value: 'Roja',
      }),
      row({
        name: 'Playera azul',
        itemid: 'A',
        variant_parent_name: 'playera',
        variant_value: 'Azul',
      }),
    ]);
    const [r, a] = items();
    expect(r.name).toBe('Playera roja');
    expect(String(r.variant_group_id)).toBe(String(a.variant_group_id));
    expect(r.variant_axis).toBe('Variante');
  });

  test('two families in one file get different ids', async () => {
    await run([
      row({ name: 'Playera', itemid: '1', variant_value: 'S' }),
      row({ name: 'Gorra', itemid: '2', variant_value: 'S' }),
    ]);
    const [a, b] = items();
    expect(String(a.variant_group_id)).not.toBe(String(b.variant_group_id));
  });

  test('a repeated value stops the whole file', async () => {
    const result = await run([
      row({ name: 'Playera', itemid: '1', variant_value: 'M' }),
      row({ name: 'Playera', itemid: '2', variant_value: 'm' }),
    ]);
    expect(result.status).toBe(false);
    expect(result.data[0].status).toMatch(/repetida/);
    expect(items()).toHaveLength(0);
  });

  test('a parent with no value is reported', async () => {
    const result = await run([row({ name: 'Playera', variant_parent_name: 'Playera' })]);
    expect(result.status).toBe(false);
    expect(result.data[0].status).toMatch(/variant_value/);
  });

  test('joins a family the shop already has', async () => {
    const gid = { toString: () => 'old-family' };
    existingFamily = {
      head: {
        _id: 'x1',
        variant_group_id: gid,
        variant_axis: 'Talla',
        variant_parent_name: 'Playera',
      },
      members: [{ _id: 'x1', variant_value: 'S' }],
    };
    const result = await run([row({ name: 'Playera', itemid: 'P-L', variant_value: 'L' })]);
    expect(result.status).toBe(true);
    const [l] = items();
    expect(l.variant_group_id).toBe(gid);
    expect(l.variant_axis).toBe('Talla');
  });

  test('refuses a value the existing family already has', async () => {
    existingFamily = {
      head: { _id: 'x1', variant_group_id: 'old', variant_parent_name: 'Playera' },
      members: [{ _id: 'x1', variant_value: 'S' }],
    };
    const result = await run([row({ name: 'Playera', itemid: 'new', variant_value: 's' })]);
    expect(result.status).toBe(false);
    expect(result.data[0].status).toMatch(/ya tiene/);
  });

  test('a plain re-import does not touch the family link', async () => {
    col.findOne.mockResolvedValueOnce({ _id: 'e1', name: 'Chicken Biryani', itemid: 'BIR-1' });
    await run([row()]);
    const set = col.updateOne.mock.calls.map(([, u]) => u && u.$set).find(Boolean);
    expect(set).not.toHaveProperty('variant_group_id');
  });

  describe('rows without a barcode', () => {
    test('each new product and each variant gets its own EAN-13', async () => {
      await run([
        row({ name: 'Playera', itemid: 'P-S', variant_value: 'S' }),
        row({ name: 'Playera', itemid: 'P-M', variant_value: 'M' }),
        row({ name: 'Taza', itemid: 'T-1', barcode_id: '7501234567890' }),
      ]);
      const [s, m, taza] = items();
      expect(s.barcode_id).toMatch(/^20\d{11}$/);
      expect(m.barcode_id).toMatch(/^20\d{11}$/);
      expect(s.barcode_id).not.toBe(m.barcode_id);
      expect(taza.barcode_id).toBe('7501234567890');
    });

    test('skips a code another item of the branch already has', async () => {
      const crypto = require('crypto');
      const spy = jest.spyOn(crypto, 'randomInt').mockReturnValueOnce(1).mockReturnValue(2);
      col.findOne.mockImplementation(async (q) =>
        q && q.$or && q.$or[0].barcode_id && q.$or[0].barcode_id.$in[0].startsWith('200000000001')
          ? { _id: 'taken', name: 'Otro', barcode_id: q.$or[0].barcode_id.$in[0] }
          : null
      );
      await run([row({ name: 'Taza', itemid: 'T-1' })]);
      expect(items()[0].barcode_id.startsWith('200000000002')).toBe(true);
      spy.mockRestore();
    });

    test('a re-imported product keeps the code it has', async () => {
      col.findOne.mockResolvedValueOnce({
        _id: 'e1',
        name: 'Chicken Biryani',
        itemid: 'BIR-1',
        barcode_id: '2012345678905',
      });
      await run([row()]);
      const set = col.updateOne.mock.calls.map(([, u]) => u && u.$set).find(Boolean);
      expect(set.barcode_id).toBe('2012345678905');
    });
  });
});
