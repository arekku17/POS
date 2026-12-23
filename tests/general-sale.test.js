const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const jquery = require('jquery');

const source = fs.readFileSync('frontend/static/script/js/modules/js/sales.js', 'utf8');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const between = (from, to) => {
    const start = source.indexOf(from);
    return source.slice(start, source.indexOf(to, start));
};

function setup(options) {
    const opts = Object.assign({
        categories: [
            { id: 'c1', category_name: 'Accesorios' },
            { id: 'c2', category_name: 'Calzado' },
            { id: 'c3', category_name: 'Generales' }
        ]
    }, options);
    const dom = new JSDOM('<!doctype html><body><div id="grid"></div>' +
        '<input id="sales_new_item_name"><input id="other">' +
        '<table><tbody id="sales_new_items_tbody"></tbody></table>' +
        '<div id="infobar-settings-sidebar-tender-details"></div>' +
        '<div id="newsalespage" style="display:none"></div></body>', {
        runScripts: 'outside-only', url: 'https://posnic.test/#/sales/new', pretendToBeVisual: true
    });
    const w = dom.window;
    const $ = w.$ = w.jQuery = jquery(w);
    $.expr.pseudos.visible = (node) => node.style.display !== 'none';
    $.fn.modal = function (action) {
        this.toggleClass('show', action === 'show');
        return this.trigger(action === 'show' ? 'shown.bs.modal' : 'hide.bs.modal');
    };
    const seen = { posts: [], lines: [], charged: [], scanned: [], keys: [], alerts: [], grids: [] };
    w.Mousetrap = { trigger: (key) => seen.keys.push(key) };
    w.PosnicPro = {
        i18n: { t: (_key, fallback) => fallback },
        local: { get: () => '' },
        escapeHtml: (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'),
        alert: (type, message) => seen.alerts.push(message),
        get: (_url, ok) => setTimeout(() => ok({ type: 'success', data: opts.categories }), 0),
        post: (params, ok) => {
            const body = JSON.parse(params.data);
            seen.posts.push(body);
            setTimeout(() => ok({ type: 'success', data: { id: 'i' + seen.posts.length, name: body.items_name, selling_price: body.items_selling_price } }), 5);
        },
        sales: {
            SaleAction: 'add',
            saleProcess: 'Add',
            taxFeatureOn: () => true,
            quickSaleAllowed: () => true,
            itemsMenu: { onlineProductList: (id) => seen.grids.push(id) },
            addSalesLineItems: (line) => {
                seen.lines.push(line);
                $('#sales_new_items_tbody').append('<tr id="touch_row_' + line.item_id + '"></tr>');
            },
            addByBarcode: (code) => seen.scanned.push(code),
            openTenderModel: () => seen.charged.push(w.PosnicPro.sales.quickPay._pending.kind)
        }
    };
    w.eval(between('PosnicPro.sales.categoryTabs = {', '/******** START SALES CATEGORY MENU'));
    w.eval(between('PosnicPro.sales.addInstantLine = function', '// E / T inside the quick sale pad.'));
    return { dom, w, $, seen, sales: w.PosnicPro.sales };
}
function press(w, key, target) {
    const ev = new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    (target || w.document.body).dispatchEvent(ev);
    return ev;
}
const labels = ($) => $('.sale-cat-tab').map(function () { return this.textContent; }).get();

test('the tabs are Generales and Calzado, in that order and without All', async () => {
    const { dom, $, sales, seen } = setup();
    await sales.categoryTabs.load();
    assert.equal(sales.categoryTabs.generalId, 'c3');
    sales.categoryTabs.render($('#grid'), 'c3');
    await wait(5);
    assert.deepEqual(labels($), ['Generales', 'Calzado']);
    assert.equal($('.sale-cat-tab').first().attr('aria-pressed'), 'true');
    $('.sale-cat-tab').last().trigger('click');
    assert.deepEqual(seen.grids, ['c2']);
    dom.window.close();
});

test('a shop without Generales keeps All and every category', async () => {
    const { dom, $, sales } = setup({ categories: [{ id: 'a', category_name: 'Bebidas' }, { id: 'c2', category_name: 'Calzado' }] });
    sales.categoryTabs.render($('#grid'), '');
    await wait(10);
    assert.deepEqual(labels($), ['All', 'Bebidas', 'Calzado']);
    assert.equal(sales.generalSale.appliesTo(''), false);
    dom.window.close();
});

test('a Generales tile asks for the price, focused, and Enter adds one line per sale', async () => {
    const { dom, w, $, sales, seen } = setup();
    await sales.categoryTabs.load();
    assert.equal(sales.generalSale.appliesTo('c3'), true);
    assert.equal(sales.generalSale.appliesTo('c2'), false);
    const row = { category_id: 'c3', category_name: 'Generales', company_price: 50, tax: 16, unit: 'qty' };
    $('#grid').append('<div id="tile" ' + sales.generalSale.tileAttrs('family_"1', 'Playera', row) + '></div>');
    const key = $('#tile').attr('data-general-key');
    assert.equal(key, 'family_"1');

    sales.generalSale.open(key);
    assert.equal(w.document.activeElement.id, 'general_sale_price');
    press(w, 'Enter', w.document.activeElement);
    assert.equal(seen.posts.length, 0, 'no price, no line');

    $('#general_sale_price').val('150');
    $('#general_sale_size').val(' M ');
    press(w, 'Enter', $('#general_sale_size')[0]);
    press(w, 'Enter', $('#general_sale_size')[0]);
    await wait(15);
    assert.equal(seen.posts.length, 1, 'a second Enter while saving adds nothing');
    assert.equal(seen.posts[0].items_name, 'Playera / M');
    assert.equal(seen.posts[0].items_selling_price, 150);
    assert.equal(seen.posts[0].items_category_id, 'c3');
    assert.equal(seen.posts[0].items_tax, 16);
    assert.equal(seen.posts[0].items_tax_type, 'inclusive');
    assert.equal($('#general_sale_modal').hasClass('show'), false);
    assert.notEqual(w.document.activeElement.id, 'general_sale_size');

    sales.generalSale.open(key);
    assert.equal($('#general_sale_size').val(), '');
    $('#general_sale_price').val('200');
    press(w, 'Enter', $('#general_sale_price')[0]);
    await wait(15);
    assert.equal(seen.posts[1].items_name, 'Playera', 'the size is optional');
    assert.equal(seen.lines.length, 2);
    dom.window.close();
});

test('1 charges in cash and 2 by card; other letters stay shortcuts', async () => {
    const { dom, w, sales, seen } = setup();
    press(w, '1');
    await wait(200);
    assert.equal(seen.charged.length, 0, 'an empty cart is not charged');
    assert.equal(seen.alerts.length, 1);
    sales.addSalesLineItems({ item_id: 'x' });
    press(w, '1');
    await wait(200);
    press(w, '2');
    await wait(200);
    press(w, 'a');
    await wait(200);
    assert.deepEqual(seen.charged, ['cash', 'card']);
    assert.deepEqual(seen.keys, ['a']);
    dom.window.close();
});

test('1 and 2 are plain digits while typing, and in a dialog, an edit or another screen', async () => {
    const { dom, w, $, sales, seen } = setup();
    sales.addSalesLineItems({ item_id: 'x' });
    assert.equal(press(w, '1', w.document.getElementById('other')).defaultPrevented, false);
    assert.equal(press(w, '1', w.document.getElementById('sales_new_item_name')).defaultPrevented, false);
    $('body').append('<div class="modal show" id="m"></div>');
    assert.equal(press(w, '1').defaultPrevented, false);
    $('#m').remove();
    sales.SaleAction = 'edit';
    press(w, '1');
    await wait(200);
    sales.SaleAction = 'add';
    w.location.hash = '#/sales';
    assert.equal(press(w, '1').defaultPrevented, false);
    await wait(200);
    assert.equal(seen.charged.length, 0);
    dom.window.close();
});

test('a scan that starts with 1 or 2 is looked up, never charged', async () => {
    const { dom, w, sales, seen } = setup();
    sales.addSalesLineItems({ item_id: 'x' });
    for (const key of '2000000000014') { press(w, key); }
    press(w, 'Enter');
    for (const key of '1234567') { press(w, key); }   // scanner without Enter
    await wait(200);
    assert.deepEqual(seen.scanned, ['2000000000014', '1234567']);
    assert.equal(seen.charged.length, 0);
    dom.window.close();
});

test('charging waits for a product that is still loading', async () => {
    const { dom, w, sales, seen } = setup();
    sales.addSalesLineItems({ item_id: 'x' });
    sales._linesLoading = 1;
    press(w, '1');
    await wait(250);
    assert.equal(seen.charged.length, 0);
    sales._linesLoading = 0;
    await wait(350);
    assert.deepEqual(seen.charged, ['cash']);
    dom.window.close();
});

test('a 1 / 2 charge skips the payment-method request once the screen has fetched them', () => {
    const { dom, w, sales } = setup();
    const quick = sales.quickPay;
    let calls = 0;
    w.PosnicPro.local.get = () => 'branch-1';
    w.PosnicPro.get = (url, ok) => { calls += 1; assert.equal(url, 'setting/getPaymentAll'); ok({ type: 'success', data: [{ payment_value: 'Tarjeta' }] }); };
    quick._pending = { kind: 'cash', at: Date.now() };
    assert.equal(quick.methodsKnown(), false, 'nothing fetched yet: the tender must ask');
    quick.warm();
    assert.equal(quick.methodsKnown(), true);
    assert.equal(w.PosnicPro.configPaymentType[0].payment_value, 'Tarjeta');
    quick.warm();
    assert.equal(calls, 1, 'the focus hook runs many times per sale');
    w.PosnicPro.local.get = () => 'branch-2';
    assert.equal(quick.methodsKnown(), false, 'another branch has its own methods');
    quick._pending = null;
    w.PosnicPro.local.get = () => 'branch-1';
    assert.equal(quick.methodsKnown(), false, 'opening the tender by hand still asks');
    dom.window.close();
});

test('the ticket goes out before the screen is redrawn, and a stuck one never holds the till', async () => {
    const { dom, w, sales } = setup();
    const quick = sales.quickPay;
    let redrawn = 0;
    const next = () => { redrawn += 1; };
    quick.afterTicket(next);
    assert.equal(redrawn, 1, 'no roll printer: nothing to wait for');

    w.PosnicPro.eoloPrinter = { enabled: () => true };
    quick.TICKET_WAIT_MS = 60;
    quick.afterTicket(next);
    assert.equal(redrawn, 1);
    assert.equal(sales.submissionInProgress, true, 'no second charge while the first is finishing');
    w.PosnicPro.ticketSent();
    assert.equal(redrawn, 2);
    assert.equal(sales.submissionInProgress, false);
    await wait(100);
    assert.equal(redrawn, 2, 'once per sale');

    quick.afterTicket(next);
    await wait(100);
    assert.equal(redrawn, 3, 'the wait is capped');
    assert.equal(sales.submissionInProgress, false);
    dom.window.close();
});
