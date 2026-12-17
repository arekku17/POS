'use strict';

const { customRange } = require('../../../src/utils/zoned-day');

describe('zoned-day customRange()', () => {
  const tz = 'America/Mexico_City';

  test('one date is that whole day on the shop clock', () => {
    const r = customRange('2026-12-10', '', tz);
    expect(r.start_date.toISOString()).toBe('2026-12-10T06:00:00.000Z');
    expect(r.end_date.toISOString()).toBe('2026-12-11T05:59:59.999Z');
  });

  test('a range includes both ends, and reversed dates are swapped', () => {
    const r = customRange('2026-12-17', '2026-12-15', tz);
    expect(r.start_date.toISOString()).toBe('2026-12-15T06:00:00.000Z');
    expect(r.end_date.toISOString()).toBe('2026-12-18T05:59:59.999Z');
  });

  test('bad dates give null', () => {
    expect(customRange('2026-02-30', '2026-03-01', tz)).toBeNull();
    expect(customRange('', '', tz)).toBeNull();
    expect(customRange('hoy', null, tz)).toBeNull();
  });
});
