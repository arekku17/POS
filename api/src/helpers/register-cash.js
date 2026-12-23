'use strict';

/*
 * Money a register session really took, by payment method.
 *
 * The session keeps one line per sale, written when the sale was saved. That
 * line does not know that a bill was left unpaid, or that it was settled later
 * with another method, so whoever counts the drawer was told to expect money
 * nobody handed over. The sale itself does know: when it is supplied, it wins.
 */

const CASH = 'Cash';
const number = (value) => parseFloat(value) || 0;
const cents = (value) => Math.round(value * 100) / 100;

function isCash(method) {
  return ['cash', 'efectivo'].includes(
    String(method || '')
      .trim()
      .toLowerCase()
  );
}

function methodLabel(method) {
  const name = String(method || '').trim();
  if (isCash(name)) return CASH;
  const label = name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
  return label === 'Creditcard' ? 'Card' : label;
}

function splitPayments(value) {
  let split = value;
  if (typeof split === 'string') {
    try {
      split = JSON.parse(split);
    } catch (e) {
      split = {};
    }
  }
  if (!split || typeof split !== 'object') return [];
  return Object.entries(split).filter(([, amount]) => number(amount) !== 0);
}

/** A sale nobody has paid anything on: unpaid, or parked. */
function isUnpaid({ payment_status: status, sale_process: process }) {
  return process === 'Hold' || String(status || '').toLowerCase() === 'unpaid';
}

/** { Cash: 120, Card: 80 } for one sale. */
function takings({ status, process, mode, split, total, paid, returned }) {
  if (isUnpaid({ payment_status: status, sale_process: process })) return {};
  const result = {};
  const parts = splitPayments(split);
  if (parts.length) {
    for (const [method, amount] of parts) {
      const label = methodLabel(method);
      result[label] = (result[label] || 0) + number(amount);
    }
    // The split is what the customer first paid. Money given back comes out of
    // the cash part, then of whatever else was used.
    let refund = number(returned);
    for (const label of [CASH, ...Object.keys(result).filter((key) => key !== CASH)]) {
      if (refund <= 0 || !(result[label] > 0)) continue;
      const taken = Math.min(refund, result[label]);
      result[label] -= taken;
      refund -= taken;
    }
    return result;
  }
  if (!String(mode || '').trim()) return {};
  const partial = /^partial/i.test(String(status || ''));
  result[methodLabel(mode)] = partial ? number(paid) : number(total);
  return result;
}

function saleTakings(sale) {
  return takings({
    status: sale.payment_status,
    process: sale.sale_process,
    mode: sale.payment_mode,
    split: sale.multi_payment,
    total: sale.sales_total,
    paid: sale.partial_balance,
    returned: sale.items_return_total,
  });
}

function entryTakings(entry, sale, sessionId) {
  const own =
    sale && (!sale.cashregister_id || String(sale.cashregister_id) === String(sessionId || ''));
  const returned = number(entry.registerItems_return_total);
  return takings({
    status: own ? sale.payment_status : entry.payment_status,
    process: own ? sale.sale_process : entry.sale_process,
    mode: own ? sale.payment_mode : entry.register_paymentmode,
    split: own ? sale.multi_payment : entry.multi_payment,
    // A return rewrites the amount on the session line, not on the sale.
    total: own && !returned ? (sale.sales_total ?? entry.register_amount) : entry.register_amount,
    paid: own ? sale.partial_balance : entry.paid_amount,
    returned,
  });
}

/**
 * What the drawer should hold and where it comes from.
 * @param {object} session cashregister document
 * @param {Map<string, object>} [sales] current sales by id
 */
function sessionCash(session, sales = new Map()) {
  const methods = {};
  const add = (part) => {
    for (const [label, amount] of Object.entries(part || {}))
      methods[label] = (methods[label] || 0) + number(amount);
  };
  for (const entry of session.register_sales || [])
    add(entryTakings(entry, sales.get(String(entry.sales_id || '')), session._id));
  // Bills from an earlier session that were settled in this one.
  for (const entry of session.register_collected || []) add(entry.takings);

  let cashIn = 0;
  let cashOut = 0;
  for (const entry of session.cashInOutDetail || []) {
    if (!entry) continue;
    cashIn += number(entry.cashin_amount);
    cashOut += number(entry.cashout_amount);
  }
  for (const label of Object.keys(methods)) methods[label] = cents(methods[label]);
  const opening = number(session.opening_float);
  const cashSales = methods[CASH] || 0;
  return {
    methods,
    opening: cents(opening),
    cash_sales: cashSales,
    cash_in: cents(cashIn),
    cash_out: cents(cashOut),
    expected: cents(opening + cashSales + cashIn - cashOut),
  };
}

/** What an edit added per method, from the takings before it: { Cash: 50 }. */
function newlyPaid(before, sale) {
  const now = saleTakings(sale);
  const result = {};
  for (const label of new Set([...Object.keys(before), ...Object.keys(now)])) {
    const change = cents((now[label] || 0) - (before[label] || 0));
    if (change) result[label] = change;
  }
  return result;
}

module.exports = { sessionCash, saleTakings, newlyPaid, isUnpaid };
