const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const jquery = require('jquery');

const salesSource = fs.readFileSync('frontend/static/script/js/modules/js/sales.js', 'utf8');
const salesHtml = fs.readFileSync('frontend/modules/sales_write.html', 'utf8');
const customCss = fs.readFileSync('frontend/static/style/css/custom.css', 'utf8');

function setupQuickSale() {
    const dom = new JSDOM('<!doctype html><html><body>' + salesHtml + '</body></html>', {
        runScripts: 'outside-only',
        url: 'https://posnic.test/#/sales/new'
    });
    const w = dom.window;
    const $ = jquery(w);
    w.$ = w.jQuery = $;
    w.requestAnimationFrame = (cb) => setTimeout(cb, 0);

    $.fn.modal = function (action) {
        return this.each(function () {
            const $el = $(this);
            if (action === 'show') {
                setTimeout(() => {
                    $el.addClass('show');
                    this.focus();
                    $el.trigger('shown.bs.modal');
                }, 20);
            } else if (action === 'hide') {
                $el.removeClass('show');
                $el.trigger('hidden.bs.modal');
            }
        });
    };

    w.PosnicPro = {
        i18n: { t: (_key, fallback) => fallback },
        local: { get: () => '' },
        sales: { taxFeatureOn: () => false }
    };

    const start = salesSource.indexOf('PosnicPro.sales.quickSale = {');
    const end = salesSource.indexOf('document.addEventListener(\'click\', function (e) {', start);
    w.eval(salesSource.slice(start, end));

    return { dom, w, $ };
}

test('quick sale focuses amount reliably after modal finishes opening and when reopened', async () => {
    const { dom, w, $ } = setupQuickSale();
    try {
        $('#quick_sale_btn').trigger('click');
        w.PosnicPro.sales.quickSale.open();
        assert.equal($('#quick_sale_amount').attr('autofocus'), 'autofocus');

        await new Promise((resolve) => setTimeout(resolve, 90));
        assert.equal(w.document.activeElement.id, 'quick_sale_amount');

        // Re-opening while already shown still moves focus back to amount.
        w.document.getElementById('quick_sale_note').focus();
        assert.equal(w.document.activeElement.id, 'quick_sale_note');
        w.PosnicPro.sales.quickSale.open();
        assert.equal(w.document.activeElement.id, 'quick_sale_amount');
    } finally {
        dom.window.close();
    }
});

test('quick sale deferred focus does not override note if cashier tabbed into it', async () => {
    const { dom, w, $ } = setupQuickSale();
    try {
        w.PosnicPro.sales.quickSale.open();
        await new Promise((resolve) => setTimeout(resolve, 25));
        w.document.getElementById('quick_sale_note').focus();
        await new Promise((resolve) => setTimeout(resolve, 70));
        assert.equal(w.document.activeElement.id, 'quick_sale_note');
    } finally {
        dom.window.close();
    }
});

test('right Shift closes quick sale popup when pressed alone, without breaking Left Shift or uppercase typing', async () => {
    const { dom, w, $ } = setupQuickSale();
    try {
        w.PosnicPro.sales.quickSale.open();
        await new Promise((resolve) => setTimeout(resolve, 40));
        assert.equal($('#quick_sale_modal').hasClass('show'), true);

        // Left Shift must NOT close the popup.
        w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Shift', code: 'ShiftLeft', location: 1, bubbles: true }));
        w.document.dispatchEvent(new w.KeyboardEvent('keyup', { key: 'Shift', code: 'ShiftLeft', location: 1, bubbles: true }));
        assert.equal($('#quick_sale_modal').hasClass('show'), true);

        // Right Shift + letter while typing a note must NOT close the popup.
        const note = w.document.getElementById('quick_sale_note');
        note.focus();
        note.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Shift', code: 'ShiftRight', location: 2, bubbles: true }));
        note.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'A', code: 'KeyA', shiftKey: true, bubbles: true }));
        note.dispatchEvent(new w.KeyboardEvent('keyup', { key: 'A', code: 'KeyA', shiftKey: true, bubbles: true }));
        note.dispatchEvent(new w.KeyboardEvent('keyup', { key: 'Shift', code: 'ShiftRight', location: 2, bubbles: true }));
        assert.equal($('#quick_sale_modal').hasClass('show'), true);

        // Tapping Right Shift alone closes the popup (via code or location === 2).
        w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Shift', code: 'ShiftRight', location: 2, bubbles: true }));
        w.document.dispatchEvent(new w.KeyboardEvent('keyup', { key: 'Shift', code: 'ShiftRight', location: 2, bubbles: true }));
        assert.equal($('#quick_sale_modal').hasClass('show'), false);

        // Also works when browser provides key='Shift' + location=2 without code='ShiftRight'.
        w.PosnicPro.sales.quickSale.open();
        await new Promise((resolve) => setTimeout(resolve, 40));
        assert.equal($('#quick_sale_modal').hasClass('show'), true);
        w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Shift', location: 2, bubbles: true }));
        w.document.dispatchEvent(new w.KeyboardEvent('keyup', { key: 'Shift', location: 2, bubbles: true }));
        assert.equal($('#quick_sale_modal').hasClass('show'), false);
    } finally {
        dom.window.close();
    }
});

test('new sale items table hides Discount and Tax columns via CSS while keeping DOM structure', () => {
    const dom = new JSDOM('<!doctype html><html><head><style>' + customCss + '</style></head><body>' + salesHtml + '</body></html>');
    const doc = dom.window.document;
    try {
        const discTh = doc.querySelector('#sales_new #sales_table thead th.sales-col-disc');
        const taxTh = doc.querySelector('#sales_new #sales_table thead th.sales-col-tax');
        assert.ok(discTh, 'Disc header has sales-col-disc class');
        assert.ok(taxTh, 'Tax header has sales-col-tax class');
        assert.equal(dom.window.getComputedStyle(discTh).display, 'none');
        assert.equal(dom.window.getComputedStyle(taxTh).display, 'none');

        const tbody = doc.querySelector('#sales_new #sales_table tbody');
        tbody.innerHTML =
            '<tr id="touch_row_1">' +
            '<td id="addSalesLineItemName_1">Item</td>' +
            '<td id="addSalesLineItemQty_1">1</td>' +
            '<td name="addSalesLineItemUnit" id="addSalesLineItemUnit_1">qty</td>' +
            '<td name="addSalesLineItemPrice" id="addSalesLineItemPrice_1">10.00</td>' +
            '<td name="addSalesLineItemDiscount" id="addSalesLineItemDiscountprint_1">0%</td>' +
            '<td name="addSalesLineItemTax" id="addSalesLineItemTax_1">5%</td>' +
            '<td name="addSalesLineTotal" id="addSalesLineTotal_1">10.00</td>' +
            '<td id="addSalesRemoveLineItem_1"></td>' +
            '<td name="addSalesLineItemId" id="addSalesLineItemId_1" style="display:none;">1</td>' +
            '</tr>';
        assert.equal(dom.window.getComputedStyle(doc.getElementById('addSalesLineItemDiscountprint_1')).display, 'none');
        assert.equal(dom.window.getComputedStyle(doc.getElementById('addSalesLineItemTax_1')).display, 'none');
        assert.notEqual(dom.window.getComputedStyle(doc.getElementById('addSalesLineTotal_1')).display, 'none');
    } finally {
        dom.window.close();
    }
});
