'use strict';

const {
  validateOverviewFilter,
  validateDashboardFilter,
  handleValidationErrors,
} = require('../../../src/middleware/dashboard.validation');

// Run a validator chain + handleValidationErrors against a fake request.
async function run(chain, queryParams) {
  const req = { query: { ...queryParams } };
  for (const v of chain) await v.run(req);
  let status = 200;
  let body = null;
  let passed = false;
  const res = {
    status(code) {
      status = code;
      return this;
    },
    json(b) {
      body = b;
      return this;
    },
  };
  handleValidationErrors(req, res, () => {
    passed = true;
  });
  return { passed, status, body };
}

describe('getOverview filter validation', () => {
  test.each([
    [{ filter: 'day' }],
    [{ filter: 'week' }],
    [{ filter: 'custom', from: '2026-12-24', to: '2026-12-24' }],
    [{ filter: 'custom', from: '2026-12-18', to: '2026-12-24' }],
    [{ filter: 'custom', from: '2026-12-24' }],
  ])('accepts %j', async (q) => {
    const r = await run(validateOverviewFilter, q);
    expect(r.passed).toBe(true);
  });

  test.each([
    [{ filter: 'custom' }],
    [{ filter: 'custom', from: '24/12/2026' }],
    [{ filter: 'custom', from: '2026-12-24', to: 'mañana' }],
    [{ filter: 'decade' }],
  ])('rejects %j', async (q) => {
    const r = await run(validateOverviewFilter, q);
    expect(r.passed).toBe(false);
    expect(r.status).toBe(400);
  });

  test('other dashboard endpoints still only take the fixed periods', async () => {
    const r = await run(validateDashboardFilter, { filter: 'custom' });
    expect(r.passed).toBe(false);
  });
});
