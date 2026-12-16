const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const jquery = require('jquery');

const salesSource = fs.readFileSync('frontend/static/script/js/modules/js/sales.js', 'utf8');
const salesHtml = fs.readFileSync('frontend/modules/sales_write.html', 'utf8');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/*
 * The quick sale pad plus a fake tender: openTenderModel draws Cash and
 * Tarjeta buttons and calls quickPay.ready() the way the real one does;
 * cartOrderSubmit records what it would have saved.
 */
function setup(options) {
    const opts = Object.assign({ methods: ['Cash', 'Tarjeta'], addFails: false }, options);
    const dom = new JSDOM('<!doctype html><html><body>' + salesHtml + '</body></html>', {
        runScripts: 'outside-only',
        url: 'https://posnic.test/#/sales/new',
        pretendToBeVisual: true
    });
    const w = dom.window;
    const $ = jquery(w);
    w.$ = w.jQuery = $;
    w.requestAnimationFrame = (cb) => setTimeout(cb, 0);
    $.fn.modal = function (action) {
        return this.each(function () {
            const $el = $(this);
            if (action === 'show') {
                setTimeout(() => { $el.addClass('show'); $el.trigger('shown.bs.modal'); }, 5);
            } else if (action === 'hide') {
                setTimeout(() => { $el.removeClass('show'); $el.trigger('hidden.bs.modal'); }, 5);
            }
        });
    };
    const saved = [];
    const alerts = [];
    let rows = 0;
    const sales = {
        taxFeatureOn: () => false,
        SaleAction: 'add',
        saleProcess: 'Add',
        paymentOnlyMode: false,
        extraDiscount: { sale_new_tot: 0 },
        addSalesLineItems: function (line) {
            rows += 1;
            sales.extraDiscount.sale_new_tot += Number(line.selling_price);
            $('#sales_new_items_tbody').append('<tr id="touch_row_' + rows + '"><td name="addSalesLineItemId">' + rows + '</td></tr>');
        },
        openTenderModel: function () {
            setTimeout(function () {
                $('#payment_id').html(opts.methods.map(function (m) {
                    return '<label class="btn btn-payment-mode"><input type="radio" class="payment_mode" name="payment_mode" id="' + m + '" value="' + m + '"></label>';
                }).join(''));
                $('#infobar-settings-sidebar-tender-details').show();
                sales.quickPay.ready();
            }, 5);
        },
        addSale: {
            cartOrderSubmit: function () {
                saved.push({
                    mode: $('#payment_id .payment_mode:checked').attr('id'),
                    partial: $('#Partial_amount').val(),
                    tendered: $('#tendered_amount').val(),
                    print: sales.quickPay.takePrint()
                });
            }
        }
    };
    w.PosnicPro = {
        i18n: { t: (_key, fallback) => fallback },
        local: { get: () => '' },
        alert: (type, message) => alerts.push({ type, message }),
        post: (params, ok, fail) => setTimeout(function () {
            if (opts.addFails) { fail({ responseText: '{"message":"nope"}' }); return; }
            const body = JSON.parse(params.data);
            ok({ type: 'success', data: { id: 'i' + Date.now(), name: body.items_name, selling_price: body.items_selling_price } });
        }, 10),
        sales: sales
    };
    // #Partial_amount lives in the tender markup the real screen renders.
    if (!w.document.getElementById('Partial_amount')) { $('body').append('<input id="Partial_amount">'); }
    const start = salesSource.indexOf('PosnicPro.sales.quickSale = {');
    const end = salesSource.indexOf('document.addEventListener(\'click\', function (e) {', start);
    w.eval(salesSource.slice(start, end));
    return { dom, w, $, saved, alerts, sales };
}

function press(w, target, key) {
    const ev = new w.KeyboardEvent('keydown', { key: key, bubbles: true, cancelable: true });
    target.dispatchEvent(ev);
    return ev;
}

test('"+" opens the quick sale pad from the page and from the product search box only', async () => {
    const { dom, w, $ } = setup();
    try {
        const search = w.document.getElementById('sales_new_item_name');
        search.focus();
        const ev = press(w, search, '+');
        assert.equal(ev.defaultPrevented, true, 'the + is not typed into the search');
        await wait(20);
        assert.equal($('#quick_sale_modal').hasClass('show'), true);

        // Not from another field, e.g. the customer box.
        $('#quick_sale_modal').removeClass('show');
        $('body').append('<input id="some_qty_box">');
        const other = w.document.getElementById('some_qty_box');
        other.focus();
        assert.equal(press(w, other, '+').defaultPrevented, false);

        // Not on another screen.
        w.location.hash = '#/sales';
        assert.equal(press(w, w.document.body, '+').defaultPrevented, false);
    } finally {
        dom.window.close();
    }
});

test('E adds the typed amount, charges it as cash and asks for the receipt', async () => {
    const { dom, w, $, saved } = setup();
    try {
        w.PosnicPro.sales.quickSale.open();
        await wait(20);
        const amount = w.document.getElementById('quick_sale_amount');
        amount.focus();
        amount.value = '125.5';
        const ev = press(w, amount, 'e');
        assert.equal(ev.defaultPrevented, true, 'e is not typed into the number box');
        await wait(300);
        assert.equal($('#quick_sale_modal').hasClass('show'), false);
        assert.deepEqual(saved, [{ mode: 'Cash', partial: '125.50', tendered: '125.50', print: true }]);
    } finally {
        dom.window.close();
    }
});

test('T with an empty pad charges the cart as card (Tarjeta)', async () => {
    const { dom, w, saved, sales } = setup();
    try {
        sales.addSalesLineItems({ selling_price: 80 });
        w.PosnicPro.sales.quickSale.open();
        await wait(20);
        press(w, w.document.getElementById('quick_sale_amount'), 'T');
        await wait(100);
        assert.deepEqual(saved, [{ mode: 'Tarjeta', partial: '80.00', tendered: '80.00', print: true }]);
    } finally {
        dom.window.close();
    }
});

test('E and T are just letters in the item-name box', async () => {
    const { dom, w, $, saved } = setup();
    try {
        w.PosnicPro.sales.quickSale.open();
        await wait(20);
        const note = w.document.getElementById('quick_sale_note');
        note.focus();
        assert.equal(press(w, note, 'e').defaultPrevented, false);
        assert.equal(press(w, note, 't').defaultPrevented, false);
        await wait(80);
        assert.equal($('#quick_sale_modal').hasClass('show'), true);
        assert.equal(saved.length, 0);
    } finally {
        dom.window.close();
    }
});

test('nothing to charge, a failed line, or no card method: no sale is saved', async () => {
    let ctx = setup();
    try {
        ctx.w.PosnicPro.sales.quickSale.open();
        await wait(20);
        press(ctx.w, ctx.w.document.getElementById('quick_sale_amount'), 'e');
        await wait(80);
        assert.equal(ctx.saved.length, 0);
        assert.equal(ctx.$('#quick_sale_modal').hasClass('show'), true);
    } finally { ctx.dom.window.close(); }

    ctx = setup({ addFails: true });
    try {
        ctx.w.PosnicPro.sales.quickSale.open();
        await wait(20);
        ctx.$('#quick_sale_amount').val('50');
        press(ctx.w, ctx.w.document.getElementById('quick_sale_amount'), 'e');
        await wait(200);
        assert.equal(ctx.saved.length, 0);
        assert.equal(ctx.$('#quick_sale_modal').hasClass('show'), true);
    } finally { ctx.dom.window.close(); }

    ctx = setup({ methods: ['Cash'] });
    try {
        ctx.sales.addSalesLineItems({ selling_price: 10 });
        ctx.w.PosnicPro.sales.quickSale.open();
        await wait(20);
        press(ctx.w, ctx.w.document.getElementById('quick_sale_amount'), 't');
        await wait(100);
        assert.equal(ctx.saved.length, 0);
        assert.equal(ctx.alerts.length, 1);
    } finally { ctx.dom.window.close(); }
});
