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
    var STORE_MODE = 'bt_printer_image_mode';
    // Printable width of the print head, in dots at 203 dpi.
    var PAPER = {
        '58': { contentMm: 48, dots: 384 },
        '80': { contentMm: 72, dots: 576 }
    };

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

    /* 'lines' (default): the receipt goes as 24-dot image lines (ESC *),
       each ended by a line feed. The printer prints a line only once it has
       all of it, so a slow Bluetooth link (Windows) just pauses between
       lines. 'raster': one GS v 0 image, which the printer starts printing
       while it still arrives; when the data comes slower than the paper
       moves, rows get torn and blank gaps appear. */
    function imageMode() {
        var saved = null;
        try { saved = localStorage.getItem(STORE_MODE); } catch (_) { /* private mode */ }
        return saved === 'raster' ? 'raster' : 'lines';
    }

    function setImageMode(value) {
        try { localStorage.setItem(STORE_MODE, value === 'raster' ? 'raster' : 'lines'); } catch (_) { /* private mode */ }
        refresh();
    }

    function refresh() {
        var li = document.getElementById('bt_printer_li');
        if (!li) return;
        // The same menu holds the EoloPrinter settings, which work wherever
        // the web app runs; only the Bluetooth part needs Web Bluetooth.
        var eolo = PosnicPro.eoloPrinter && PosnicPro.eoloPrinter.supported();
        if (!supported()) {
            li.style.display = eolo ? '' : 'none';
            $('#bt_printer_box').hide();
            return;
        }
        li.style.display = '';
        $('#bt_printer_box').show();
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
        $('#bt_printer_mode').val(imageMode());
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

    /* The store's own images (logo, footer) kept in memory after the first
       receipt, at most as wide as the print head needs: later receipts neither
       ask the server for them nor decode the full-size file. Their addresses are
       remembered so the first receipt of the day is quick too; every page load
       reads them again, so a changed logo is picked up. */
    var STORE_IMAGES = 'receipt_image_urls';
    var IMAGE_MAX_PX = 1152;
    var images = {};

    function keepImage(img) {
        var src = img.getAttribute('src');
        if (!src || /^(data|blob):/i.test(src) || images[src] || !img.naturalWidth) return;
        try {
            var scale = Math.min(1, IMAGE_MAX_PX / img.naturalWidth);
            var c = document.createElement('canvas');
            c.width = Math.max(1, Math.round(img.naturalWidth * scale));
            c.height = Math.max(1, Math.round(img.naturalHeight * scale));
            var ctx = c.getContext('2d');
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, 0, 0, c.width, c.height);
            images[src] = c.toDataURL('image/png');
            localStorage.setItem(STORE_IMAGES, JSON.stringify(Object.keys(images).slice(-4)));
        } catch (_) { /* another origin, or no storage: loaded each time */ }
    }

    function warmImages() {
        var urls = [];
        try { urls = JSON.parse(localStorage.getItem(STORE_IMAGES)) || []; } catch (_) { /* nothing remembered */ }
        if (!Array.isArray(urls)) return;
        urls.forEach(function (src) {
            if (typeof src !== 'string' || images[src]) return;
            var img = new Image();
            img.onload = function () { keepImage(img); };
            img.setAttribute('src', src);
        });
    }

    function withKeptImages(html) {
        Object.keys(images).forEach(function (src) {
            html = html.split('src="' + PosnicPro.escapeHtml(src) + '"').join('src="' + images[src] + '"');
        });
        return html;
    }

    /* Render the receipt in an isolated, script-less frame so the page's own
       theme (dark mode, bootstrap) cannot leak into the printed image. */
    function renderToCanvas(html, format) {
        var spec = PAPER[format] || PAPER[paper()];
        var doc = '<!doctype html><html><head><meta charset="utf-8"><style>' +
            'html,body{margin:0;padding:0;background:#fff;color:#000;}' +
            'body{width:' + spec.contentMm + 'mm;}' +
            '.rd-document{max-width:none!important;width:' + spec.contentMm + 'mm!important;margin:0!important;}' +
            '</style></head><body>' + withKeptImages(html) + '</body></html>';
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
                    Array.from(win.document.images).forEach(keepImage);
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

        if (imageMode() === 'raster') {
            // One image for the whole receipt.
            var encoder = new window.EscPosEncoder({ imageMode: 'raster', columns: format === '80' ? 48 : 32 });
            encoder.initialize();
            encoder.image(full, width, full.height, 'atkinson');
            encoder.newline().newline().newline().newline();
            return encoder.encode();
        }
        return encodeLines(full, width);
    }

    /* Atkinson dithering to 1 bit, then one ESC * 33 (24-dot) line per band
       with the line spacing set to exactly 24 dots, so bands touch. */
    function encodeLines(canvas, width) {
        var height = Math.ceil(canvas.height / 24) * 24;
        var rgba = canvas.getContext('2d').getImageData(0, 0, width, canvas.height).data;
        var gray = new Float32Array(width * height).fill(255);
        for (var i = 0; i < width * canvas.height; i++) {
            gray[i] = rgba[i * 4] * 0.299 + rgba[i * 4 + 1] * 0.587 + rgba[i * 4 + 2] * 0.114;
        }
        var black = new Uint8Array(width * height);
        var spread = [[1, 0], [2, 0], [-1, 1], [0, 1], [1, 1], [0, 2]];
        for (var y = 0; y < height; y++) {
            for (var x = 0; x < width; x++) {
                var at = y * width + x;
                var old = gray[at];
                var value = old < 128 ? 0 : 255;
                black[at] = value === 0 ? 1 : 0;
                var err = (old - value) / 8;
                for (var k = 0; k < spread.length; k++) {
                    var nx = x + spread[k][0];
                    var ny = y + spread[k][1];
                    if (nx >= 0 && nx < width && ny < height) gray[ny * width + nx] += err;
                }
            }
        }
        var bands = height / 24;
        var out = new Uint8Array(5 + bands * (5 + width * 3 + 1) + 2 + 4);
        var p = 0;
        out.set([27, 64, 27, 51, 24], p); p += 5; // initialize; line spacing 24 dots
        for (var band = 0; band < bands; band++) {
            out.set([27, 42, 33, width & 255, (width >> 8) & 255], p); p += 5;
            for (var col = 0; col < width; col++) {
                for (var part = 0; part < 3; part++) {
                    var byte = 0;
                    for (var bit = 0; bit < 8; bit++) {
                        var row = band * 24 + part * 8 + bit;
                        if (black[row * width + col]) byte |= 0x80 >> bit;
                    }
                    out[p++] = byte;
                }
            }
            out[p++] = 10;
        }
        out.set([27, 50, 10, 10, 10, 10], p); // default line spacing, feed out
        return out;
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
            .then(function (canvas) {
                var sent = printer.print(encode(canvas, chosen));
                if (PosnicPro.ticketSent) PosnicPro.ticketSent();
                return sent;
            })
            .finally(function () { busy = false; });
    }

    /* The receipt as a black-and-white PNG (data URL) exactly as wide as the
       print head, for printers fed by another program (EoloPrinter). */
    function renderImage(html, format) {
        var chosen = PAPER[format] ? format : paper();
        var spec = PAPER[chosen];
        var libs = window.html2canvas ? Promise.resolve() : PosnicPro.lazy.load('html2canvas');
        return libs.then(function () { return renderToCanvas(html, chosen); }).then(function (canvas) {
            var height = Math.max(8, Math.round(canvas.height * spec.dots / canvas.width));
            var out = document.createElement('canvas');
            out.width = spec.dots;
            out.height = height;
            var ctx = out.getContext('2d');
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, out.width, out.height);
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(canvas, 0, 0, spec.dots, height);
            return out.toDataURL('image/png');
        });
    }

    /* Fetch the drawing libraries before the first receipt needs them. */
    function warm() {
        var eolo = PosnicPro.eoloPrinter && PosnicPro.eoloPrinter.enabled();
        if (isConnected() || eolo) warmImages();
        if (isConnected()) loadLibraries().catch(function () { /* loaded on print */ });
        else if (eolo && !window.html2canvas) PosnicPro.lazy.load('html2canvas').catch(function () { /* loaded on print */ });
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
        .on('change', '#bt_printer_paper', function () { setPaper(this.value); })
        .on('change', '#bt_printer_mode', function () { setImageMode(this.value); });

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
        renderImage: renderImage,
        warm: warm,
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

    PosnicPro.saleReceiptSpanish = { apply: applySpanish, warm: function () { loadSpanish().catch(function () { /* loaded on print */ }); } };
}());
