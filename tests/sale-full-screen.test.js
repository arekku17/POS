const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');

const source = fs.readFileSync('frontend/static/script/js/core/sale-full-screen.js', 'utf8');
const ID = 'a'.repeat(24);

function setup({ hash = '#/sales/new', saved = false } = {}) {
    const dom = new JSDOM('<!doctype html><body><button id="sale_full_screen_exit"></button><p>x</p></body>', {
        runScripts: 'outside-only', url: 'https://posnic.test/' + hash
    });
    const w = dom.window;
    const seen = { hashes: [], alerts: [], native: 0 };
    if (saved) { w.sessionStorage.setItem('posnic_sale_full_screen', '1'); }
    w.document.documentElement.requestFullscreen = () => { seen.native += 1; return Promise.resolve(); };
    w.PosnicPro = { i18n: { t: (_k, f) => f }, alert: (_t, m) => seen.alerts.push(m) };
    w.hasher = { setHash: (h) => seen.hashes.push(h) };
    w.eval(source);
    return { w, seen, mode: w.PosnicPro.saleFullScreen };
}

test('off by default: every route opens', () => {
    const { mode, w } = setup();
    assert.equal(mode.active(), false);
    assert.equal(mode.guard('items', 'sales/new'), false);
    assert.equal(w.document.documentElement.classList.contains('sale-full-screen'), false);
});

test('on: other pages stay shut and the sale is not opened again', () => {
    const { mode, seen, w } = setup();
    mode.enter();
    assert.ok(w.document.documentElement.classList.contains('sale-full-screen'));
    assert.equal(seen.native, 1);
    for (const route of ['dashboard', 'items', 'settings/cashregister', 'sales', 'sales/' + ID, 'sales/' + ID + '/edit']) {
        assert.equal(mode.guard(route, 'sales/new'), true, route);
    }
    assert.ok(seen.hashes.every((h) => h === 'sales/new'));
    assert.equal(seen.alerts.length, 6);
});

test('on: what selling needs still opens', () => {
    const { mode } = setup();
    mode.enter();
    for (const route of ['sales/new', 'sales/customers/new', 'sales/' + ID + '/hold', 'sales/' + ID + '/print']) {
        assert.equal(mode.guard(route, 'sales/new'), false, route);
    }
});

test('back from a resumed parked sale returns to that sale', () => {
    const { mode, seen, w } = setup();
    mode.enter();
    w.location.hash = '#/items';
    mode.guard('items', 'sales/' + ID + '/hold');
    assert.deepEqual(seen.hashes, ['sales/' + ID + '/hold']);
});

test('a reload keeps the mode, opens the sale, and a tap asks for full screen again', () => {
    const { mode, seen, w } = setup({ hash: '#/items', saved: true });
    assert.equal(mode.active(), true);
    assert.equal(mode.guard('items', ''), true);
    assert.deepEqual(seen.hashes, ['sales/new']);
    assert.equal(seen.alerts.length, 0);
    w.document.querySelector('p').click();
    assert.equal(seen.native, 1);
});

test('the exit button ends it', () => {
    const { mode, seen, w } = setup({ saved: true });
    w.document.getElementById('sale_full_screen_exit').click();
    mode.exit();
    assert.equal(seen.native, 0);
    assert.equal(w.sessionStorage.getItem('posnic_sale_full_screen'), null);
    assert.equal(mode.guard('items', 'sales/new'), false);
});

test('the router, the menu shortcuts and the boot check know about it', () => {
    const read = (f) => fs.readFileSync(f, 'utf8');
    assert.match(read('frontend/static/script/js/routes.js'), /saleFullScreen\.guard\(newHash, currentHash\)/);
    assert.match(read('frontend/static/script/js/custom-shortcutkey.js'), /saleFullScreen\.active\(\)\) return true/);
    assert.match(read('frontend/dashboard.html'), /contains\('sale-full-screen'\)/);
});
