'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const html = fs.readFileSync(path.join(__dirname, '../frontend/order-taker.html'), 'utf8');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const size = (value, barcode, more) => ({
  item_id: 'item-' + value, name: 'Shoe / ' + value, variant_value: value,
  variant_group_id: 'family', variant_parent_name: 'Shoe', selling_price: 200,
  barcode_id: barcode, itemid: 'SKU-' + value, ...more,
});

/* Opens the page with a camera that reads `code`, and presses Scan. */
async function scan(code, { exact = [], searched = [] }) {
  const calls = [];
  const dom = new JSDOM(html, {
    url: 'http://localhost/order-taker.html', runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse(w) {
      w.localStorage.setItem('accessToken', 'test');
      w.localStorage.setItem('token', 'test');
      w.HTMLMediaElement.prototype.play = () => Promise.resolve();
      Object.defineProperty(w.navigator, 'mediaDevices', {
        value: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) },
      });
      w.BarcodeDetector = class {
        static async getSupportedFormats() { return ['qr_code']; }
        async detect() { return [{ rawValue: code }]; }
      };
      w.fetch = async (url) => {
        calls.push(String(url));
        const params = new URL(url, 'http://localhost/').searchParams;
        const rows = params.get('type') === 'barcode' ? exact
          : params.get('query') === code ? searched
          : params.get('variantGroup') ? [size('30', '111'), size('31', '222')] : [];
        return {
          ok: rows.length > 0, status: rows.length ? 200 : 404, headers: new Headers(),
          json: async () => ({ suggestions: rows }),
        };
      };
    },
  });
  await wait(30);
  const d = dom.window.document;
  d.querySelector('#scan-btn').click();
  await wait(120);
  return { dom, d, calls };
}

test('scanning a size opens that exact size, not its family', async () => {
  const { dom, d, calls } = await scan('222', { exact: [size('31', '222')], searched: [size('31', '222')] });
  try {
    assert.ok(calls.some((u) => /type=barcode&query=222/.test(u)));
    assert.equal(d.querySelectorAll('.sheet-bg').length, 1);
    assert.match(d.querySelector('.sheet').textContent, /Shoe \/ 31/);
    assert.equal(d.querySelector('.vsheet'), null);
    assert.equal(d.querySelector('.scanner'), null);
  } finally { dom.window.close(); }
});

test('a label QR holding the SKU opens the product too', async () => {
  const { dom, d } = await scan('SKU-31', { searched: [size('31', '')] });
  try { assert.match(d.querySelector('.sheet').textContent, /Shoe \/ 31/); }
  finally { dom.window.close(); }
});

test('a scan that only resembles a code opens nothing and leaves the results', async () => {
  const { dom, d } = await scan('22', { searched: [size('31', '222')] });
  try {
    assert.equal(d.querySelector('.sheet-bg'), null);
    assert.equal(d.querySelector('#q').value, '22');
    assert.match(d.querySelector('#list').textContent, /Shoe/);
  } finally { dom.window.close(); }
});
