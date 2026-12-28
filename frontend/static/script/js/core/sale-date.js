/*
 * When the sale happened, asked on the payment screen (owner ask, 2026-12-28).
 *
 * Optional: left empty, the sale is dated the moment it is saved. A sale that
 * was never rung up can be given its own date and time instead. The choice
 * belongs to the cart, so it survives closing the payment screen to add one
 * more product and is forgotten once that cart is paid or cleared.
 *
 * Times are the shop's wall clock, whatever zone the browser is in.
 */
PosnicPro.saleDate = (function () {
    'use strict';
    var SENT = 'YYYY/MM/DD hh:mm A';    // what the API reads, in the shop's zone
    var INPUT = 'YYYY-MM-DDTHH:mm';
    var picked = '';                    // INPUT format, '' = now
    var shown = '';                     // what the clock beside the title was set to
    var stamp = { request: null, date: '' };

    function field() { return document.getElementById('sale_past_date'); }
    function clock() { return $('#time-format'); }
    function now() { return moment().tz(PosnicPro.timeZone()); }
    function sent(value) { return moment(value, INPUT, true).format(SENT); }

    /* The current time, once per order request: sending the same order again
       after a dropped connection must repeat it exactly, or it is refused as a
       changed order. */
    function savedNow() {
        var request = PosnicPro.sales._orderRequestId;
        if (!request || stamp.request !== request) { stamp = { request: request, date: now().format(SENT) }; }
        return stamp.date;
    }

    function allowed() { return PosnicPro.local.get('allow_sale_date_edit') !== 'false'; }

    /* A new sale, or a parked one being charged. Never a return, an edit of an
       old sale or a payment on a bill that already has its date. */
    function applies() {
        var sales = PosnicPro.sales;
        if (sales.paymentOnlyMode === true || sales.saleProcess === 'KOT' || sales.salesExchange === true) { return false; }
        return sales.SaleAction === 'add' ||
            (sales.SaleAction !== 'return' && !!sales.EditRecentSaleParams && sales.EditRecentSaleParams.sale_process === 'Hold');
    }

    /* The clock beside the title has its own calendar; a date chosen there counts. */
    function adoptClock() {
        var value = clock().val();
        if (picked || !allowed() || !clock().hasClass('commonDate') || !value || !shown || value === shown) { return; }
        var date = moment(value, SENT, true);
        if (date.isValid()) { picked = date.format(INPUT); }
    }

    function showClock() {
        if (!clock().hasClass('commonDate')) { return; }
        shown = now().format(SENT);
        clock().val(picked ? sent(picked) : shown);
    }

    /* Why the typed date cannot be used, or ''. */
    function problem() {
        var input = field();
        if (input && input.validity && input.validity.badInput) {
            return PosnicPro.i18n.t('lang_sale_date_incomplete', 'Complete the date and time of the sale, or clear them.');
        }
        if (!picked) { return ''; }
        var date = moment(picked, INPUT, true);
        if (!date.isValid() || date.year() < 2000) {
            return PosnicPro.i18n.t('lang_sale_date_incomplete', 'Complete the date and time of the sale, or clear them.');
        }
        if (picked > now().format(INPUT)) {
            return PosnicPro.i18n.t('lang_sale_date_future', 'The date of the sale cannot be in the future.');
        }
        return '';
    }

    function paint() {
        var text = problem();
        $('#sale_past_date').toggleClass('is-invalid', !!text);
        $('#sale_past_date_error').text(text).toggle(!!text);
        $('#sale_past_date_hint').toggle(!text);
        $('#sale_past_date_clear').toggle(!!picked || !!text);
    }

    return {
        /* The payment screen opened. */
        open: function () {
            var show = applies() && allowed();
            $('#sale_past_date_row').toggle(show);
            if (!show) { return; }
            adoptClock();
            showClock();
            $('#sale_past_date').attr('max', now().format(INPUT)).val(picked);
            paint();
        },
        change: function (value) {
            picked = value || '';
            if (!problem()) { showClock(); }
            paint();
        },
        /* For the preview of the ticket. */
        moment: function () {
            return picked && applies() && allowed() && !problem() ? moment(picked, INPUT, true) : now();
        },
        clear: function () {
            picked = '';
            $('#sale_past_date').val('');
            showClock();
            paint();
        },
        /* commonDate() has just put the current time in the clock. */
        clockSet: function (value) {
            shown = value;
            if (picked) { clock().filter('.commonDate').val(sent(picked)); }
        },
        /* False, with the reason on screen, when the sale must not be saved yet. */
        check: function () {
            if (!applies() || !allowed()) { return true; }
            var text = problem();
            if (!text) { return true; }
            paint();
            PosnicPro.alert('error', text);
            $('#sale_past_date').trigger('focus');
            return false;
        },
        /* The date fields of the request. */
        payload: function () {
            if (!applies()) { return { date: clock().val() }; }
            adoptClock();
            if (!picked || !allowed()) { return { date: savedNow() }; }
            return { date: sent(picked), past_sale: 'true' };
        }
    };
})();

$(document).on('input change', '#sale_past_date', function () { PosnicPro.saleDate.change(this.value); });
$(document).on('click', '#sale_past_date_clear', function () { PosnicPro.saleDate.clear(); });
// The ticket beside it shows the date it will be printed with.
$(document).on('change', '#sale_past_date', function () { PosnicPro.sales.renderTenderReceiptPreview(); });
$(document).on('click', '#sale_past_date_clear', function () { PosnicPro.sales.renderTenderReceiptPreview(); });
