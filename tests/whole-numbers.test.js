'use strict';
/*
 * Every amount is shown without decimals and with a comma for the thousands.
 * The screen also stores amounts in the page and reads them back to save the
 * sale, so what is read must stay the exact amount: "1,250" read as a number
 * is 1.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const whole = require('../frontend/static/script/js/core/whole-numbers.js');
const server = require('../api/src/utils/whole-numbers.js');

function page(body) {
  const { window } = new JSDOM(body || '', { runScripts: 'outside-only' });
  window.$ = window.jQuery = require('jquery')(window);
  window.eval(read('frontend/static/script/js/jquery.number.min.js'));
  window.eval(read('frontend/static/script/js/core/whole-numbers.js'));
  return window;
}

test('money is whole, with a comma for the thousands, on both sides', () => {
  for (const [value, shown] of [[0, '0'], [99.49, '99'], [99.5, '100'], [1000, '1,000'], ['1250.00', '1,250'],
    ['1,250.60', '1,251'], [1234567.5, '1,234,568'], [-1250.5, '-1,251'], [-0.2, '0'], [1.005 * 100, '101']]) {
    assert.equal(whole.money(value), shown, String(value));
    assert.equal(server.money(value), shown, 'api ' + value);
  }
  assert.throws(() => whole.money(undefined), TypeError);
});

test('a weighed quantity keeps its fraction; an editable amount keeps real cents', () => {
  assert.equal(whole.qty(0.75), '0.75');
  assert.equal(whole.qty(1200), '1,200');
  assert.equal(whole.field(1250), '1250');
  assert.equal(whole.field('99.5'), '99.50');
});

test('the page shows the whole amount and the code reads the exact one', () => {
  const { $ } = page('<table><tr><td id="a"></td></tr></table><span class="number">1250.40</span><b id="c">2,500.75</b>');
  $('#a').html('$' + whole.html(1250.4) + '<i></i>');
  assert.equal($('#a')[0].textContent, '$1,250');
  assert.equal($('#a').text(), '$1250.40');
  assert.equal(parseFloat($('#a span').text()), 1250.4);

  $('.number').number(true, 2);
  $('.number').number(true, 2);
  assert.equal($('.number')[0].textContent, '1,250');
  assert.equal(parseFloat($('.number').text()), 1250.4);

  assert.equal($('#c').text(), '2,500.75', 'plain text is untouched');
  assert.equal($('#c').text('9').text(), '9');
});

test('every page loads the formatter before the code that uses it', () => {
  const map = JSON.parse(read('frontend/pages_css_js_map.json'));
  const lists = [];
  (function walk(node) {
    if (Array.isArray(node)) { if (node.every((x) => typeof x === 'string')) lists.push(node); else node.forEach(walk); }
    else if (node && typeof node === 'object') Object.values(node).forEach(walk);
  })(map);
  let checked = 0;
  for (const list of lists) {
    const main = list.findIndex((file) => /core\/PosnicPro\.js$/.test(file));
    if (main < 0) continue;
    checked++;
    const at = list.findIndex((file) => /core\/whole-numbers\.js$/.test(file));
    assert.ok(at >= 0 && at < main, 'whole-numbers.js is missing or late');
  }
  assert.ok(checked > 0);
});
