/* EoloPrinter: a local print server (Windows) that prints on the PC's
 * receipt printer. It listens on http://localhost:<port>/print and takes a
 * JSON array of commands, e.g. ["Append('Hola')", "FullPaperCut()"] or
 * { "cmd": "ImageBase64", "args": ["<png base64>"] }.
 *
 * Sale receipts and the corte de caja are drawn to an image (the same
 * drawing the Bluetooth printer gets) and sent as one ImageBase64 command,
 * so the paper looks exactly like the other rails. EoloPrinter scales the
 * image to its own paper width (58 or 80 mm, set in the program).
 *
 * On by default (owner ask), port 9000 by default; both are kept in this
 * browser (localStorage), since the program runs on this computer. The
 * program must list this site's address under "Orígenes permitidos". */
(function () {
    'use strict';
    var STORE_ENABLED = 'eolo_printer_enabled';
    var STORE_PORT = 'eolo_printer_port';
    var STORE_OK = 'eolo_printer_ok';
    var STORE_PAPER = 'eolo_printer_paper';
    var DEFAULT_PORT = 9000;
    var TIMEOUT_MS = 20000;

    function t(key, fallback) {
        return PosnicPro.i18n && PosnicPro.i18n.t ? PosnicPro.i18n.t(key, fallback) : fallback;
    }

    function read(key) {
        try { return localStorage.getItem(key); } catch (_) { return null; }
    }

    function write(key, value) {
        try {
            if (value == null) localStorage.removeItem(key);
            else localStorage.setItem(key, String(value));
        } catch (_) { /* private mode */ }
    }

    function supported() {
        // The desktop app prints through Hardware Manager instead.
        return !window.electronAPI && typeof fetch === 'function';
    }

    function enabled() {
        return supported() && read(STORE_ENABLED) !== 'false';
    }

    function setEnabled(on) {
        write(STORE_ENABLED, on ? 'true' : 'false');
        if (!on) write(STORE_OK, null);
        refresh();
    }

    function port() {
        var n = parseInt(read(STORE_PORT), 10);
        return n >= 1 && n <= 65535 ? n : DEFAULT_PORT;
    }

    function setPort(value) {
        var n = parseInt(value, 10);
        if (!(n >= 1 && n <= 65535)) {
            PosnicPro.alert('warning', t('lang_eolo_printer_port_invalid', 'The port must be a number between 1 and 65535.'));
            refresh();
            return;
        }
        if (n !== port()) write(STORE_OK, null);
        write(STORE_PORT, n);
        refresh();
    }

    /* Match the paper width set in EoloPrinter: it shrinks a wider image
       but never enlarges a narrower one. */
    function paper() {
        return read(STORE_PAPER) === '80' ? '80' : '58';
    }

    function setPaper(value) {
        write(STORE_PAPER, value === '80' ? '80' : '58');
        refresh();
    }

    function url() {
        return 'http://localhost:' + port() + '/print';
    }

    /* The last print reached the program. A paid sale then prints by itself,
       like it does with a connected Bluetooth printer. */
    function ready() {
        return enabled() && read(STORE_OK) === '1';
    }

    function refresh() {
        var on = enabled();
        $('#eolo_printer_enabled').prop('checked', on);
        $('#eolo_printer_port').val(port()).prop('disabled', !on);
        $('#eolo_printer_paper').val(paper()).prop('disabled', !on);
        $('#eolo_printer_test').prop('disabled', !on);
        $('#eolo_printer_status').text(!on
            ? t('lang_eolo_printer_off', 'Off')
            : (ready() ? t('lang_eolo_printer_ok', 'Ready') + ' · ' : '') + 'localhost:' + port());
        $('#eolo_printer_status').attr('title', lastTicket).append(lastTicket ? $('<div class="small text-muted">').text(lastTicket) : '');
        $('#eolo_printer_dot').css('background', ready() ? '#2e7d32' : '#9e9e9e');
    }

    /* POST the commands. Resolves with EoloPrinter's answer, rejects with a
       readable message (program closed, origin not allowed, printer error). */
    function send(commands) {
        if (!enabled()) return Promise.reject(new Error(t('lang_eolo_printer_off', 'Off')));
        var controller = window.AbortController ? new AbortController() : null;
        var timer = setTimeout(function () { if (controller) controller.abort(); }, TIMEOUT_MS);
        return fetch(url(), {
            method: 'POST',
            mode: 'cors',
            credentials: 'omit',
            cache: 'no-store',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(commands),
            signal: controller ? controller.signal : undefined
        }).then(function (response) {
            return response.json().catch(function () { return {}; }).then(function (body) {
                if (!response.ok || body.ok === false) {
                    var msg = (body.mensaje || ('HTTP ' + response.status)) + (body.detalle ? ': ' + body.detalle : '');
                    throw new Error('EoloPrinter: ' + msg);
                }
                write(STORE_OK, '1');
                refresh();
                return body;
            });
        }, function (error) {
            write(STORE_OK, null);
            refresh();
            var where = ' (localhost:' + port() + (error && error.name === 'AbortError' ? ', timeout' : '') + ')';
            return networkPermission().then(function (state) {
                // Chrome/Edge ask before a site on the internet may reach this
                // computer (Local Network Access). Without it the request never
                // leaves the browser, so the program sees nothing.
                if (state === 'denied' || state === 'prompt') {
                    throw new Error(t('lang_eolo_printer_permission', 'The browser blocked access to this computer. Click the padlock next to the address, open the site permissions, set "Local network access" to Allow and reload the page.') + where);
                }
                throw new Error(t('lang_eolo_printer_unreachable', 'Could not reach EoloPrinter. Check that the program is open, the port is right and this site is in its allowed origins.') + where);
            });
        }).finally(function () { clearTimeout(timer); });
    }

    /* 'granted', 'denied', 'prompt' or '' where the browser has no such
       permission (Firefox, Safari, older Chrome). */
    function networkPermission() {
        if (!navigator.permissions || !navigator.permissions.query) return Promise.resolve('');
        var names = ['loopback-network', 'local-network-access'];
        var i = 0;
        function next() {
            if (i >= names.length) return Promise.resolve('');
            return navigator.permissions.query({ name: names[i++] })
                .then(function (status) { return status.state; }, next);
        }
        return next();
    }

    /* Where the last 1 / 2 charge spent its time, shown in the printer menu:
       a slow ticket is either the server, this computer or the printer. */
    var lastTicket = '';
    function note(times, drawn) {
        var s = function (from, to) { return (Math.max(0, to - from) / 1000).toFixed(1) + ' s'; };
        lastTicket = t('lang_eolo_printer_last_ticket', 'Last ticket') + ': ' +
            t('lang_eolo_printer_step_save', 'save') + ' ' + s(times.key, times.saved) + ' · ' +
            t('lang_eolo_printer_step_draw', 'draw') + ' ' + s(times.saved, drawn) + ' · ' +
            t('lang_eolo_printer_step_print', 'printer') + ' ' + s(drawn, Date.now());
        refresh();
    }

    /* Draw receipt-designer HTML to a PNG at the head's width and print it. */
    function printHtml(html) {
        var bt = PosnicPro.bluetoothPrinter;
        if (!bt || !bt.renderImage) return Promise.reject(new Error('EoloPrinter: renderer not loaded'));
        var times = PosnicPro.ticketTimes;
        PosnicPro.ticketTimes = null;
        return bt.renderImage(html, paper()).then(function (dataUrl) {
            var drawn = Date.now();
            var sent = send([
                'InitializePrinter()',
                'AlignCenter()',
                { cmd: 'ImageBase64', args: [dataUrl.replace(/^data:image\/\w+;base64,/, '')] },
                'NewLines(4)',
                'PartialPaperCut()'
            ]);
            if (PosnicPro.ticketSent) PosnicPro.ticketSent();
            return sent.then(function (body) {
                if (times && times.saved) note(times, drawn);
                return body;
            });
        });
    }

    function printTest() {
        var now = new Date().toLocaleString('es-MX');
        return send([
            'InitializePrinter()',
            'AlignCenter()',
            { cmd: 'BoldMode', args: [t('lang_bt_printer_test_title', 'Test print')] },
            { cmd: 'Append', args: ['EoloPrinter - Posnic'] },
            { cmd: 'Append', args: [now] },
            'NewLines(4)',
            'PartialPaperCut()'
        ]).then(function () {
            PosnicPro.alert('success', t('lang_eolo_printer_test_sent', 'Test sent to EoloPrinter.'));
        }).catch(function (error) {
            PosnicPro.alert('error', error.message);
        });
    }

    $(document)
        .on('change', '#eolo_printer_enabled', function () { setEnabled(this.checked); })
        .on('change', '#eolo_printer_port', function () { setPort(this.value); })
        .on('change', '#eolo_printer_paper', function () { setPaper(this.value); })
        .on('click', '#eolo_printer_port, #eolo_printer_paper, #eolo_printer_enabled', function (e) { e.stopPropagation(); })
        .on('click', '#eolo_printer_test', function (e) { e.preventDefault(); e.stopPropagation(); printTest(); })
        .on('show.bs.dropdown', '#dropdown-bt-printer', function () { refresh(); });

    $(function () {
        if (!supported()) { $('#eolo_printer_box').hide(); return; }
        refresh();
    });

    PosnicPro.eoloPrinter = {
        supported: supported,
        enabled: enabled,
        ready: ready,
        port: port,
        paper: paper,
        setPort: setPort,
        setEnabled: setEnabled,
        send: send,
        printHtml: printHtml,
        printTest: printTest,
        refresh: refresh
    };
}());
