const { sessionCash, newlyPaid, saleTakings } = require('../../../src/helpers/register-cash');

const line = (id, extra = {}) => ({
  sales_id: id,
  register_amount: 100,
  register_paymentmode: 'Cash',
  registerItems_return_total: 0,
  ...extra,
});
const session = (register_sales, extra = {}) => ({ _id: 'S', register_sales, ...extra });
const sales = (...rows) => new Map(rows.map((row) => [row._id, row]));

describe('what the drawer should hold', () => {
  test('opening + cash sales + in - out, cards apart', () => {
    const r = sessionCash(
      session([line('a'), line('b', { register_paymentmode: 'Tarjeta', register_amount: 80 })], {
        opening_float: 500,
        cashInOutDetail: [{ cashin_amount: 50 }, { cashout_amount: 20.5 }],
      })
    );
    expect(r).toEqual({
      methods: { Cash: 100, Tarjeta: 80 },
      opening: 500,
      cash_sales: 100,
      cash_in: 50,
      cash_out: 20.5,
      expected: 629.5,
    });
  });

  test('a bill left unpaid, or parked, puts no cash in the drawer', () => {
    const list = session([line('a'), line('b'), line('c')]);
    const now = sales(
      { _id: 'a', payment_status: 'Unpaid', payment_mode: 'Cash', sales_total: 100 },
      { _id: 'b', payment_status: 'Paid', sale_process: 'Hold', payment_mode: 'Cash' },
      { _id: 'c', payment_status: 'Paid', payment_mode: 'Cash', sales_total: 100 }
    );
    expect(sessionCash(list, now).expected).toBe(100);
  });

  test('a part payment counts only what was paid', () => {
    const now = sales({
      _id: 'a',
      payment_status: 'Partialy Paid',
      payment_mode: 'Cash',
      sales_total: 100,
      partial_balance: 40,
    });
    expect(sessionCash(session([line('a')]), now).expected).toBe(40);
  });

  test('a payment changed from cash to card leaves the drawer', () => {
    const now = sales({
      _id: 'a',
      payment_status: 'Paid',
      payment_mode: 'Card',
      sales_total: 100,
    });
    expect(sessionCash(session([line('a')]), now)).toMatchObject({
      expected: 0,
      methods: { Card: 100 },
    });
  });

  test('a return comes out of the drawer, with or without a split', () => {
    const back = { register_amount: 70, registerItems_return_total: 30 };
    expect(sessionCash(session([line('a', back)])).expected).toBe(70);
    expect(
      sessionCash(session([line('a', { ...back, multi_payment: { Cash: 100 } })])).expected
    ).toBe(70);
    expect(
      sessionCash(session([line('a', { ...back, multi_payment: { Cash: 20, Card: 80 } })])).methods
    ).toEqual({ Cash: 0, Card: 70 });
  });

  test('a bill edited in another session keeps what this one collected', () => {
    const now = sales({
      _id: 'a',
      cashregister_id: 'OTHER',
      payment_status: 'Paid',
      payment_mode: 'Cash',
      sales_total: 100,
    });
    expect(
      sessionCash(session([line('a', { payment_status: 'Unpaid', paid_amount: 100 })]), now).expected
    ).toBe(0);
  });

  test('old bills settled here add their money', () => {
    const r = sessionCash(
      session([], { register_collected: [{ takings: { Cash: 60, Card: 10 } }] })
    );
    expect(r.expected).toBe(60);
    expect(r.methods.Card).toBe(10);
  });

  test('Efectivo is cash', () => {
    expect(sessionCash(session([line('a', { register_paymentmode: 'Efectivo' })])).expected).toBe(
      100
    );
  });
});

test('newlyPaid is the difference an edit made', () => {
  const before = saleTakings({
    payment_status: 'Partialy Paid',
    payment_mode: 'Cash',
    sales_total: 100,
    partial_balance: 40,
  });
  expect(
    newlyPaid(before, { payment_status: 'Paid', payment_mode: 'Cash', sales_total: 100 })
  ).toEqual({ Cash: 60 });
});
