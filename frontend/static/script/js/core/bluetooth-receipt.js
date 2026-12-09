/* Bluetooth receipt printing for the web app.
 *
 * The header's printer button pairs a BLE thermal printer (Web Bluetooth,
 * Chrome/Edge over HTTPS or localhost). While it is connected:
 *   - every sale receipt from the receipt designer is drawn to an image
 *     (html2canvas), converted to ESC/POS raster (esc-pos-encoder) and sent
 *     to the printer instead of the browser print dialog;
 *   - a paid sale prints automatically, even when the shop's "print after
 *     sale" setting is off - connecting the printer is the opt-in.
 *
 * The pairing is a property of this browser and this printer, so it stays in
 * this browser (localStorage). Nothing about it is synced to other tills. */
(function () {
    'use strict';
    var STORE_PAPER = 'bt_printer_paper';
    var STORE_DEVICE = 'bt_printer_device_id';
    // Printable width of the print head, in dots at 203 dpi.
    var PAPER = {
        '58': { contentMm: 48, dots: 384 },
        '80': { contentMm: 72, dots: 576 }
    };
    // Rows per raster image; small strips keep cheap printers' buffers happy.
    var STRIP = 240;

    var printer = null;
    var busy = false;

    function t(key, fallback) {
        return PosnicPro.i18n && PosnicPro.i18n.t ? PosnicPro.i18n.t(key, fallback) : fallback;
    }

    function supported() {
        // The desktop app prints through Hardware Manager instead.
        return !window.electronAPI && !!window.ThermalPrinter && window.ThermalPrinter.isSupported();
    }

    function getPrinter() {
        if (printer) return printer;
        printer = new window.ThermalPrinter();
        printer.onConnected = function (device) {
            try { localStorage.setItem(STORE_DEVICE, device.id); } catch (_) { /* private mode */ }
            refresh();
        };
        printer.onDisconnected = function () { refresh(); };
        return printer;
    }

    function isConnected() {
        return !!(printer && printer.isConnected());
    }

    function paper() {
        var saved = null;
        try { saved = localStorage.getItem(STORE_PAPER); } catch (_) { /* private mode */ }
        return PAPER[saved] ? saved : '58';
    }

    function setPaper(value) {
        if (!PAPER[value]) return;
        try { localStorage.setItem(STORE_PAPER, value); } catch (_) { /* private mode */ }
        refresh();
    }

    function refresh() {
        var li = document.getElementById('bt_printer_li');
        if (!li) return;
        if (!supported()) { li.style.display = 'none'; return; }
        li.style.display = '';
        var connected = isConnected();
        var name = connected && printer.printDevice ? (printer.printDevice.name || '') : '';
        $('#bt_printer_btn').toggleClass('bt-printer-on', connected);
        $('#bt_printer_dot').css('background', connected ? '#2e7d32' : '#9e9e9e');
        $('#bt_printer_status').text(connected
            ? t('lang_bt_printer_connected_to', 'Connected to') + ' ' + (name || t('lang_bt_printer', 'Bluetooth printer'))
            : t('lang_bt_printer_not_connected', 'No printer connected'));
        $('#bt_printer_connect').toggle(!connected);
        $('#bt_printer_test, #bt_printer_disconnect').toggle(connected);
        $('#bt_printer_paper').val(paper());
    }

    function connect() {
        if (!supported()) {
            PosnicPro.alert('error', t('lang_bt_printer_unsupported', 'This browser cannot use Bluetooth printers. Use Chrome or Edge over HTTPS.'));
            return Promise.resolve();
        }
        var p = getPrinter();
        $('#bt_printer_status').text(t('lang_bt_printer_connecting', 'Connecting...'));
        return p.connect(null).then(function () {
            PosnicPro.alert('success', t('lang_bt_printer_ready', 'Bluetooth printer connected. Paid sales will print automatically.'));
        }).catch(function (error) {
            refresh();
            // Closing the chooser is not an error worth shouting about.
            if (error && error.name === 'NotFoundError') return;
            PosnicPro.alert('error', t('lang_bt_printer_connect_failed', 'Could not connect the Bluetooth printer.') + ' ' + (error && error.message || ''));
        });
    }

    function disconnect() {
        try { localStorage.removeItem(STORE_DEVICE); } catch (_) { /* private mode */ }
        return printer ? printer.disconnect().then(refresh) : Promise.resolve();
    }

    /* Chrome can hand back a device this site was already allowed to use, so
       a reload reconnects without the chooser. Where getDevices() is not
       available the cashier presses Connect again. */
    function reconnectRemembered() {
        var id = null;
        try { id = localStorage.getItem(STORE_DEVICE); } catch (_) { /* private mode */ }
        if (!id || !supported() || !navigator.bluetooth.getDevices) return;
        navigator.bluetooth.getDevices().then(function (devices) {
            var device = devices.find(function (d) { return d.id === id; });
            if (!device) return;
            var p = getPrinter();
            return p.connect(device).catch(function () {
                // Printer off or out of range: connect as soon as it advertises.
                p.printDevice = device;
                p._disconnected();
            });
        }).catch(function () { /* permission backend not available */ });
    }

    function loadLibraries() {
        var needs = [];
        if (!window.html2canvas) needs.push(PosnicPro.lazy.load('html2canvas'));
        if (!window.EscPosEncoder) needs.push(PosnicPro.lazy.load('escpos'));
        return Promise.all(needs);
    }

    /* Render the receipt in an isolated, script-less frame so the page's own
       theme (dark mode, bootstrap) cannot leak into the printed image. */
    function renderToCanvas(html, format) {
        var spec = PAPER[format] || PAPER[paper()];
        var doc = '<!doctype html><html><head><meta charset="utf-8"><style>' +
            'html,body{margin:0;padding:0;background:#fff;color:#000;}' +
            'body{width:' + spec.contentMm + 'mm;}' +
            '.rd-document{max-width:none!important;width:' + spec.contentMm + 'mm!important;margin:0!important;}' +
            '</style></head><body>' + html + '</body></html>';
        var frame = $('<iframe title="Receipt print" data-t-title="lang_receipt_print" sandbox="allow-same-origin">').css({
            position: 'fixed', left: '-10000px', top: 0, width: spec.contentMm + 'mm', height: '2000px', border: 0
        });
        return new Promise(function (resolve, reject) {
            var timer = setTimeout(function () { reject(new Error(t('lang_bt_printer_render_timeout', 'The receipt took too long to prepare.'))); }, 15000);
            frame.on('load', function () {
                var win = frame[0].contentWindow;
                Promise.resolve(PosnicPro.waitForPrintAssets ? PosnicPro.waitForPrintAssets(win.document) : null).then(function () {
                    var target = win.document.querySelector('.rd-document') || win.document.body;
                    var widthPx = target.getBoundingClientRect().width || 1;
                    // Draw at twice the head resolution, then scale down once.
                    return window.html2canvas(target, {
                        scale: (spec.dots * 2) / widthPx,
                        useCORS: true,
                        backgroundColor: '#FFFFFF',
                        logging: false,
                        windowWidth: Math.ceil(widthPx)
                    });
                }).then(function (canvas) {
                    clearTimeout(timer);
                    resolve(canvas);
                }).catch(function (error) {
                    clearTimeout(timer);
                    reject(error);
                });
            });
            frame.attr('srcdoc', doc).appendTo('body');
        }).finally(function () { frame.remove(); });
    }

    function encode(canvas, format) {
        var spec = PAPER[format] || PAPER[paper()];
        var width = spec.dots;
        var height = Math.max(8, Math.round(canvas.height * width / canvas.width));
        var full = document.createElement('canvas');
        full.width = width;
        full.height = Math.ceil(height / 8) * 8;
        var ctx = full.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, full.width, full.height);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(canvas, 0, 0, width, height);

        var encoder = new window.EscPosEncoder({ imageMode: 'raster', columns: format === '80' ? 48 : 32 });
        encoder.initialize();
        for (var top = 0; top < full.height; top += STRIP) {
            var rows = Math.min(STRIP, full.height - top);
            var strip = document.createElement('canvas');
            strip.width = width;
            strip.height = rows;
            strip.getContext('2d').drawImage(full, 0, top, width, rows, 0, 0, width, rows);
            encoder.image(strip, width, rows, 'atkinson');
        }
        encoder.newline().newline().newline().newline();
        return encoder.encode();
    }

    /* Print one rendered receipt (receipt designer HTML) on the connected
       printer. Rejects with a readable message; the caller reports it. */
    function printHtml(html, format) {
        if (!isConnected()) return Promise.reject(new Error(t('lang_bt_printer_not_connected', 'No printer connected')));
        if (busy) return Promise.reject(new Error(t('lang_bt_printer_busy', 'The Bluetooth printer is still printing the previous receipt.')));
        busy = true;
        var chosen = PAPER[format] ? format : paper();
        return loadLibraries()
            .then(function () { return renderToCanvas(html, chosen); })
            .then(function (canvas) { return printer.print(encode(canvas, chosen)); })
            .finally(function () { busy = false; });
    }

    function printTest() {
        var now = new Date().toLocaleString('es-MX');
        var html = '<article class="rd-document" data-receipt-design="' + paper() + '" style="font-family:Arial,sans-serif;font-size:14px;text-align:center;padding:2mm 0">' +
            '<div style="font-weight:bold;font-size:18px">' + PosnicPro.escapeHtml(t('lang_bt_printer_test_title', 'Test print')) + '</div>' +
            '<div>' + PosnicPro.escapeHtml(t('lang_bt_printer_test_body', 'The Bluetooth printer is working.')) + '</div>' +
            '<div>' + PosnicPro.escapeHtml(now) + '</div></article>';
        return printHtml(html, paper()).catch(function (error) {
            PosnicPro.alert('error', error.message || t('lang_bt_printer_print_failed', 'Bluetooth printing failed.'));
        });
    }

    $(document)
        .on('click', '#bt_printer_connect', function (e) { e.preventDefault(); connect(); })
        .on('click', '#bt_printer_disconnect', function (e) { e.preventDefault(); disconnect(); })
        .on('click', '#bt_printer_test', function (e) { e.preventDefault(); printTest(); })
        .on('show.bs.dropdown', '#dropdown-bt-printer', function () { refresh(); })
        .on('change', '#bt_printer_paper', function () { setPaper(this.value); });

    $(function () {
        refresh();
        reconnectRemembered();
    });

    PosnicPro.bluetoothPrinter = {
        supported: supported,
        isConnected: isConnected,
        paper: paper,
        connect: connect,
        disconnect: disconnect,
        printHtml: printHtml,
        refresh: refresh
    };

    /* ---------------------------------------------------------------------
     * Sale receipts are printed in Spanish, with the store's logo and without
 * the default "Made with Posnic" footer.
     *
     * The receipt renderer already reads its labels from a wording snapshot
     * when the sale carries one, so the Spanish catalogue is supplied as that
     * snapshot for the current UI locale. The shop's own saved Spanish
     * wording still wins over the catalogue.
     * ------------------------------------------------------------------- */
    var spanish = null;
    var ES_TEXT = {
        'Thank you! Visit again.': '¡Gracias por su compra! Vuelva pronto.',
        'Thank you for shopping!': '¡Gracias por su compra!'
    };

    function loadSpanish() {
        if (!spanish) {
            spanish = fetch('languages/es.json', { credentials: 'same-origin' })
                .then(function (r) { if (!r.ok) throw new Error('es.json ' + r.status); return r.json(); })
                .catch(function (error) { spanish = null; throw error; });
        }
        return spanish;
    }

    function hasStoreLogo(data) {
        var logo = data.logo || data.branch_image;
        return !!logo && logo !== 'store.png' && !/static\/images\/default\/store\.png$/.test(logo);
    }

    function applySpanish(data) {
        var designer = PosnicPro.receiptDesigner;
        return loadSpanish().catch(function (error) {
            console.warn('[receipt] Spanish wording unavailable:', error.message);
            return null;
        }).then(function (dict) {
            var out = Object.assign({}, data);
            if (dict) {
                var snap = data.wording_snapshot;
                var shop = snap && snap.schemaVersion === 1 && snap.locales && snap.locales.es && snap.locales.es.values;
                var locale = PosnicPro.i18n && PosnicPro.i18n.code ? PosnicPro.i18n.code() : 'en';
                var locales = {};
                locales[locale] = { values: Object.assign({}, dict, shop || {}) };
                out.wording_snapshot = { schemaVersion: 1, locales: locales };
            }
            if (data.receipt_designs && designer) {
                var designs = designer.copy(data.receipt_designs);
                var branding = String(designs.brandingText || '').trim();
                // No "Made with Posnic" line; a footer the shop wrote itself still prints.
                if (!branding || /^(Made with|Hecho con) Posnic/i.test(branding)) designs.showBranding = false;
                var logo = hasStoreLogo(data);
                Object.keys(designs.layouts || {}).forEach(function (format) {
                    var layout = designs.layouts[format];
                    if (!layout || !Array.isArray(layout.blocks)) return;
                    layout.blocks.forEach(function (b) {
                        if (b.type === 'text' && ES_TEXT[String(b.text || '').trim()]) b.text = ES_TEXT[String(b.text).trim()];
                    });
                    var sheet = designer.contract && designer.contract.formats[format] && designer.contract.formats[format].height;
                    if (logo && !layout.blocks.some(function (b) { return b.type === 'logo'; })) {
                        layout.blocks.unshift(designer.block('logo', { align: sheet ? 'left' : 'center' }));
                    }
                });
                out.receipt_designs = designs;
            }
            return out;
        });
    }

    PosnicPro.saleReceiptSpanish = { apply: applySpanish };
}());
