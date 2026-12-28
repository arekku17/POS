const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');

const source = fs.readFileSync('frontend/static/script/js/core/sale-date.js', 'utf8');
const html = fs.readFileSync('frontend/modules/sales_write.html', 'utf8');
const row = html.slice(html.indexOf('<div class="card-footer" id="sale_past_date_row"'));
const jquery = fs.readFileSync('frontend/static/script/js/jquery.min.js', 'utf8');

// 28 Dec 2026, 14:20 in Mexico City.
const NOW = Date.UTC(2026, 11, 28, 20, 20);
const pad = (n) => String(n).padStart(2, '0');

/* The few moment calls the module makes, with the shop six hours behind UTC. */
function fakeMoment(clock) {
    const make = (y, mo, d, h, mi, ok = true) => ({
        isValid: () => ok, year: () => y,
        format: (f) => f === 'YYYY-MM-DDTHH:mm'
            ? `${y}-${pad(mo)}-${pad(d)}T${pad(h)}:${pad(mi)}`
            : `${y}/${pad(mo)}/${pad(d)} ${pad(h % 12 || 12)}:${pad(mi)} ${h < 12 ? 'AM' : 'PM'}`
    });
    return (value) => {
        if (value === undefined) {
            return { tz: () => {
                const t = new Date(clock.now - 6 * 3600e3);
                return make(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate(), t.getUTCHours(), t.getUTCMinutes());
            } };
        }
        let m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)$/.exec(value);
        if (m) { return make(...m.slice(1).map(Number)); }
        m = /^(\d{4})\/(\d\d)\/(\d\d) (\d\d):(\d\d) (AM|PM)$/.exec(value);
        if (m) { return make(+m[1], +m[2], +m[3], (+m[4] % 12) + (m[6] === 'PM' ? 12 : 0), +m[5]); }
        return make(0, 0, 0, 0, 0, false);
    };
}

function setup({ allowed = 'true' } = {}) {
    const dom = new JSDOM('<!doctype html><body><input id="time-format" class="commonDate">' + row, { runScripts: 'outside-only' });
    const w = dom.window;
    const clock = { now: NOW };
    const alerts = [];
    w.eval(jquery);
    w.moment = fakeMoment(clock);
    w.PosnicPro = {
        sales: { renderTenderReceiptPreview: () => {}, SaleAction: 'add', EditRecentSaleParams: [], _orderRequestId: 'r1' },
        timeZone: () => 'America/Mexico_City', local: { get: () => allowed },
        i18n: { t: (_k, f) => f }, alert: (_t, m) => alerts.push(m)
    };
    w.eval(source);
    const date = w.PosnicPro.saleDate;
    const type = (value) => {
        const input = w.document.getElementById('sale_past_date');
        input.value = value;
        input.dispatchEvent(new w.Event('change', { bubbles: true }));
    };
    const plain = () => JSON.parse(JSON.stringify(date.payload()));
    const visible = (id) => w.document.getElementById(id).style.display !== 'none';
    return { w, clock, alerts, date, type, plain, visible, sales: w.PosnicPro.sales };
}

test('empty by default: the sale is dated when it is saved, not when the screen opened', () => {
    const { w, date, clock, plain, visible } = setup();
    date.clockSet('2026/12/28 09:00 AM');
    w.document.getElementById('time-format').value = '2026/12/28 09:00 AM';
    date.open();
    assert.ok(visible('sale_past_date_row'));
    assert.equal(w.document.getElementById('sale_past_date').value, '');
    clock.now += 5 * 60e3;
    assert.deepEqual(plain(), { date: '2026/12/28 02:25 PM' });
});

test('sending the same order again repeats its date; the next order gets its own', () => {
    const { clock, plain, sales } = setup();
    const first = plain();
    clock.now += 10 * 60e3;
    assert.deepEqual(plain(), first);
    sales._orderRequestId = 'r2';
    assert.deepEqual(plain(), { date: '2026/12/28 02:30 PM' });
});

test('a past date is sent as the shop clock and stays until the cart is done', () => {
    const { w, date, type, plain } = setup();
    date.open();
    type('2026-12-26T18:45');
    assert.equal(date.check(), true);
    assert.equal(date.moment().format('YYYY-MM-DDTHH:mm'), '2026-12-26T18:45');
    assert.deepEqual(plain(), { date: '2026/12/26 06:45 PM', past_sale: 'true' });
    assert.equal(w.document.getElementById('time-format').value, '2026/12/26 06:45 PM');
    date.open();
    assert.equal(w.document.getElementById('sale_past_date').value, '2026-12-26T18:45');
    date.clear();
    assert.deepEqual(plain(), { date: '2026/12/28 02:20 PM' });
});

test('a future or impossible date is refused', () => {
    const { date, type, alerts } = setup();
    date.open();
    type('2026-12-28T14:21');
    assert.equal(date.check(), false);
    type('0026-12-28T14:21');
    assert.equal(date.check(), false);
    assert.equal(alerts.length, 2);
    type('');
    assert.equal(date.check(), true);
});

test('a date chosen on the clock beside the title is kept', () => {
    const { w, date, plain } = setup();
    date.clear();
    w.document.getElementById('time-format').value = '2026/12/20 10:00 AM';
    date.open();
    assert.equal(w.document.getElementById('sale_past_date').value, '2026-12-20T10:00');
    assert.equal(plain().past_sale, 'true');
});

test('parked sales can be dated; edits, returns and old bills keep their own', () => {
    const { w, date, sales, plain, visible } = setup();
    sales.SaleAction = 'edit';
    sales.EditRecentSaleParams = { sale_process: 'Hold' };
    date.open();
    assert.ok(visible('sale_past_date_row'));
    w.document.getElementById('time-format').value = '2026/12/01 10:00 AM';
    for (const change of [{ EditRecentSaleParams: { sale_process: 'Add' } }, { SaleAction: 'return' }, { SaleAction: 'add', paymentOnlyMode: true }]) {
        Object.assign(sales, change);
        date.open();
        assert.equal(visible('sale_past_date_row'), false);
        assert.deepEqual(plain(), { date: '2026/12/01 10:00 AM' });
    }
});

test('"Allow changing sale date" off: no field and always now', () => {
    const { date, type, plain, visible } = setup({ allowed: 'false' });
    date.open();
    assert.equal(visible('sale_past_date_row'), false);
    type('2026-12-26T18:45');
    assert.deepEqual(plain(), { date: '2026/12/28 02:20 PM' });
});
