/*
 * How this shop shows a number: whole, with a comma every three digits.
 * 148630.00 is shown as 148,630.
 *
 * Only what is SHOWN is rounded. The till reads several amounts back off the
 * page (the cart is a table whose cells are the sale), so an amount written
 * with html() keeps the exact figure beside the shown one, and jQuery's text()
 * hands the exact figure back. Without that, "1,250" read with parseFloat is 1.
 *
 *   money(v)  text for the screen, a ticket or a PDF       1,250
 *   html(v)   the same, as markup that remembers 1250.00
 *   qty(v)    a quantity; a real fraction stays            1,200 / 0.75
 *   field(v)  an editable box: no comma, cents only if any 1250 / 99.50
 */
(function (root) {
    'use strict';

    /* A missing amount is an error, as it was with value.toFixed(2): a ticket
       must never print 0 for a figure that did not arrive. */
    function number(value) {
        if (value === null || value === undefined) { throw new TypeError('No amount to show'); }
        return Number(typeof value === 'string' ? value.replace(/,/g, '') : value);
    }

    function group(value, digits) {
        if (!Number.isFinite(value)) { return String(value); }
        // en-US on purpose: the comma must not depend on the browser's language.
        var text = Math.abs(value).toLocaleString('en-US', { maximumFractionDigits: digits });
        return value < 0 && text !== '0' ? '-' + text : text;
    }

    var api = {
        money: function (value) {
            value = number(value);
            // toPrecision first, so 1.005 * 100 style noise cannot tip a half.
            return group(Math.sign(value) * Math.round(Number(Math.abs(value).toPrecision(12))), 0);
        },
        qty: function (value) { return group(number(value), 3); },
        field: function (value) { return number(value).toFixed(2).replace(/\.00$/, ''); },
        html: function (value, digits) {
            var exact = number(value).toFixed(digits === undefined ? 2 : digits);
            return '<span data-exact="' + exact + '">' + api.money(value) + '</span>';
        },
        /* What the person sees in a jQuery set, for the few places that repeat it. */
        shown: function ($el) {
            return $el.get().map(function (node) { return node.textContent; }).join('');
        }
    };

    if (typeof module === 'object' && module.exports) { module.exports = api; }
    root.WholeNumbers = api;

    var $ = root.jQuery;
    if (!$ || !$.fn || !$.fn.text) { return; }

    function exactText(node) {
        if (node.nodeType === 3 || node.nodeType === 4) { return node.nodeValue; }
        if (node.nodeType === 1 && node.hasAttribute('data-exact')) { return node.getAttribute('data-exact'); }
        var text = '';
        for (var child = node.firstChild; child; child = child.nextSibling) { text += exactText(child); }
        return text;
    }

    var plainText = $.fn.text;
    $.fn.text = function () {
        if (arguments.length && arguments[0] !== undefined) { return plainText.apply(this, arguments); }
        var marked = false;
        this.each(function () {
            if (this.nodeType === 1 && (this.hasAttribute('data-exact') || this.querySelector('[data-exact]'))) {
                marked = true;
                return false;
            }
        });
        return marked ? this.get().map(exactText).join('') : plainText.call(this);
    };

    /* jquery.number fills most totals. Same calls, whole numbers. */
    var plainNumber = $.fn.number;
    $.fn.number = function (value, digits) {
        if (this.is('input')) { return plainNumber ? plainNumber.apply(this, arguments) : this; }
        return this.each(function () {
            var $el = $(this);
            var amount = Number(value === true ? $el.text().replace(/[^0-9.\-]/g, '') : String(value).replace(/,/g, ''));
            $el.html(api.html(Number.isFinite(amount) ? amount : 0, digits));
        });
    };
})(typeof window !== 'undefined' ? window : globalThis);
