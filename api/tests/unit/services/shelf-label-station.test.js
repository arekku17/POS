'use strict';

const BRANCH_ID = '64a000000000000000000aaa';
const OTHER_BRANCH_ID = '64a000000000000000000bbb';
const LICENSE_ID = '64a000000000000000000ccc';

const service = require('../../../src/services/shelf-label-station');

describe('shelf-label-station', () => {
  test('computes N x stock copies per product and skips zero-stock tracked items', () => {
    expect(service.computeCopies({ track_inventory: true, available_quantity: 5 })).toBe(5);
    expect(
      service.computeCopies({ track_inventory: true, available_quantity: 5 }, { labelsPerUnit: 2 })
    ).toBe(10);
    expect(service.computeCopies({ track_inventory: true, available_quantity: 0 })).toBe(0);
    expect(service.computeCopies({ track_inventory: false, available_quantity: 0 })).toBe(0);
    expect(
      service.computeCopies(
        { track_inventory: false, available_quantity: 0 },
        { labelsPerUnit: 3, printUntracked: true }
      )
    ).toBe(3);
  });

  test('splits large copy counts across 999-copy entries and 2000-label batches', () => {
    const batches = service.splitIntoBatches([
      { item: { _id: '1', name: 'Shirt S' }, copies: 1500 },
      { item: { _id: '2', name: 'Shirt M' }, copies: 800 },
    ]);
    expect(batches).toHaveLength(2);
    expect(batches[0].totalLabels).toBe(1500);
    expect(batches[0].entries.map((e) => e.copies)).toEqual([999, 501]);
    expect(batches[1].totalLabels).toBe(800);
  });

  test('queues N x stock labels for variants, excluding zero-stock variants', async () => {
    const queued = [];
    const branch = { _id: BRANCH_ID, branch_name: 'Centro', currency: 'MXN' };
    const items = [
      {
        _id: '64f9a1c2e3b4d5e6f7000001',
        name: 'Playera / S',
        barcode_id: '7501000000011',
        selling_price: 199,
        tax: 0,
        track_inventory: true,
        available_quantity: 4,
      },
      {
        _id: '64f9a1c2e3b4d5e6f7000002',
        name: 'Playera / M',
        barcode_id: '7501000000028',
        selling_price: 199,
        tax: 0,
        track_inventory: true,
        available_quantity: 0,
      },
      {
        _id: '64f9a1c2e3b4d5e6f7000003',
        name: 'Playera / L',
        barcode_id: '7501000000035',
        selling_price: 219,
        tax: 0,
        track_inventory: true,
        available_quantity: 3,
      },
    ];

    const res = await service.queueLabelsForItems(
      {
        db: { databaseName: 'shop_1' },
        branch,
        branchId: BRANCH_ID,
        licenseId: LICENSE_ID,
        items,
        labelsPerUnit: 2,
        actor: 'ana',
        ticketKey: 'family-1',
      },
      {
        queueFn: async (job) => {
          queued.push(job);
          return { status: true, data: { id: '64f9a1c2e3b4d5e6f7000099' } };
        },
      }
    );

    expect(res.queued).toBe(true);
    expect(res.totalLabels).toBe(14); // (4 + 3) * 2
    expect(queued).toHaveLength(1);
    expect(queued[0].kind).toBe('shelf_label');
    expect(queued[0].dbName).toBe('shop_1');
    expect(queued[0].payload.entries).toHaveLength(2);
    expect(queued[0].payload.entries[0].copies).toBe(8);
    expect(queued[0].payload.entries[1].copies).toBe(6);
    expect(queued[0].payload.entries[0].item.label_price).toBe(199);
  });

  test('validates layout dimensions and design options', () => {
    const normalized = service.validateAndNormalizeLayout({
      paper: 'roll',
      width: 50,
      height: 30,
      codeKind: 'barcode',
      printMethod: 'thermal',
      cutMode: 'batch',
      design: { font: 'Arial', fontSize: 12, nameSize: 20, priceSize: 32, align: 'left' },
    });
    expect(normalized.width).toBe(50);
    expect(normalized.printMethod).toBe('thermal');
    expect(normalized.cutMode).toBe('batch');
    expect(normalized.design.nameSize).toBe(20);

    expect(() =>
      service.validateAndNormalizeLayout({ paper: 'roll', width: 5, height: 30 })
    ).toThrow(/between 15 and 210/);
  });

  test('keeps the code position, chosen lines and a safe business logo', () => {
    const logo = 'data:image/png;base64,iVBORw0KGgo=';
    const kept = service.validateAndNormalizeLayout({
      codePosition: 'left',
      showPrice: false,
      codeText: true,
      logo: true,
      logoData: logo,
      logoPlace: 'code',
      logoSize: 12,
    });
    expect(kept).toMatchObject({
      codePosition: 'left',
      showName: true,
      showPrice: false,
      codeText: true,
      logo: true,
      logoData: logo,
      logoPlace: 'code',
      logoSize: 12,
    });
    const unsafe = service.validateAndNormalizeLayout({
      codePosition: 'top',
      logo: true,
      logoData: 'javascript:alert(1)',
    });
    expect(unsafe).toMatchObject({ codePosition: 'inline', logo: false, logoData: '' });
  });

  test('enforces branch isolation on finishJob', async () => {
    const fakeModel = {
      findOne: jest.fn(async (query) => {
        if (String(query.branch_id) === BRANCH_ID) {
          return { _id: query._id, branch_id: BRANCH_ID, kind: 'shelf_label', status: 'printing' };
        }
        return null;
      }),
    };
    await expect(
      service.finishJob(
        { branchId: OTHER_BRANCH_ID, jobId: '64f9a1c2e3b4d5e6f7000099', ok: true },
        { Model: fakeModel }
      )
    ).rejects.toThrow(/not found for this branch/);
  });

  test('getConfig defaults autoPrintLabels to false when unset', async () => {
    const db = {
      collection: () => ({
        findOne: async () => ({ _id: BRANCH_ID, branch_name: 'Main', currency: 'USD' }),
      }),
    };
    const cfg = await service.getConfig({
      db,
      branchId: BRANCH_ID,
      licenseId: LICENSE_ID,
      user: { usertype: 'owner' },
    });
    expect(cfg.autoPrintLabels).toBe(false);
    expect(cfg.canManagePolicy).toBe(true);
    expect(cfg.layout).toBeNull();
  });
});
