/* One label renderer for single-item, bulk, roll and A4 printing. */
(function (root, factory) {
    'use strict';
    var api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.PosnicShelfLabels = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
    'use strict';
    function geometry(s) {
        ['width', 'height', 'margin', 'gap'].forEach(function (key) {
            if (!Number.isFinite(s[key]) || s[key] < 0) throw Error('Enter valid label dimensions.');
        });
        if (s.width < 15 || s.height < 15) throw Error('Labels must be at least 15 mm wide and high.');
        if (s.paper === 'roll') return { columns: 1, rows: 1, capacity: 1, start: 1, width: s.width, height: s.height };
        var columns = Math.floor((210 - 2 * s.margin + s.gap) / (s.width + s.gap));
        var rows = Math.floor((297 - 2 * s.margin + s.gap) / (s.height + s.gap));
        if (columns < 1 || rows < 1) throw Error('Labels do not fit on A4. Reduce size, margins or gaps.');
        var capacity = columns * rows;
        if (!Number.isInteger(s.start) || s.start < 1 || s.start > capacity) throw Error('Starting position must be between 1 and ' + capacity + '.');
        return { columns: columns, rows: rows, capacity: capacity, start: s.start, width: 210, height: 297 };
    }
    function count(entries) {
        return entries.reduce(function (n, entry) {
            if (!Number.isInteger(entry.copies) || entry.copies < 1 || entry.copies > 999) throw Error('Copies must be between 1 and 999.');
            return n + entry.copies;
        }, 0);
    }
    function slots(entries, layout, page, from, amount) {
        var total = count(entries), first = from == null ? 1 : from, limit = amount == null ? total : amount;
        if (!Number.isInteger(first) || first < 1 || first > total) throw Error('Choose a valid first label.');
        if (!Number.isInteger(limit) || limit < 1 || limit > 2000) throw Error('Print up to 2,000 labels per batch.');
        limit = Math.min(limit, total - first + 1);
        var pages = Math.ceil((layout.start - 1 + limit) / layout.capacity);
        if (!Number.isInteger(page) || page < 0 || page >= pages) throw Error('Choose a valid page.');
        var offsets = [], running = 0;
        entries.forEach(function (entry) { offsets.push(running); running += entry.copies; });
        var cells = [];
        for (var i = 0; i < layout.capacity; i++) {
            var position = page * layout.capacity + i - layout.start + 1;
            if (position < 0 || position >= limit) { cells.push(null); continue; }
            var index = first - 1 + position, owner = 0;
            while (owner + 1 < offsets.length && offsets[owner + 1] <= index) owner++;
            cells.push(entries[owner].item);
        }
        return { cells: cells, pages: pages, amount: limit, total: total };
    }
    // Receipt rolls (80/58 mm, printable 72/48 mm) are continuous paper whose
    // drivers rotate a landscape page, so the browser keeps them portrait. A
    // die-cut label such as 40 x 30 mm needs its exact size: with "portrait"
    // Chrome turns the driver's 4X3CM paper into 30 x 40 mm and shrinks the label.
    function pageSize(s, browserPrint) {
        if (s.paper === 'a4') return 'A4';
        if (browserPrint && (s.width === 72 || s.width === 48)) return 'portrait';
        return s.width + 'mm ' + s.height + 'mm';
    }
    function css(s, g, browserPrint) {
        return '@page{size:' + pageSize(s, browserPrint) + ';margin:0}' +
            'html,body{margin:0;padding:0}*{box-sizing:border-box}.sl-sheet{width:' + g.width + 'mm;height:' + g.height + 'mm;' +
            'padding:' + (s.paper === 'a4' ? s.margin : 0) + 'mm;display:grid;grid-template-columns:repeat(' + g.columns + ',' + s.width + 'mm);' +
            'grid-template-rows:repeat(' + g.rows + ',' + s.height + 'mm);gap:' + (s.paper === 'a4' ? s.gap : 0) + 'mm;break-after:page;overflow:hidden}' +
            '.sl-sheet:last-child{break-after:auto}.sl-label{width:' + s.width + 'mm;height:' + s.height + 'mm;padding:1mm;overflow:hidden;' +
            'display:flex;flex-direction:column;justify-content:' + ((s.previewPaper || s.paper) === 'roll' ? 'flex-start' : 'center') + ';gap:1px;border:' + (s.guides ? '.15mm dashed #aaa' : 'none') + ';font-family:' + s.font + ';font-size:' + s.fontSize + 'px;text-align:' + s.align +
            ';font-weight:' + (s.fontOptions?.includes('bold') ? '700' : '400') + ';font-style:normal' +
            ';color:' + s.ink + ';background:' + s.background + ';print-color-adjust:exact;-webkit-print-color-adjust:exact}' +
            '.sl-label.sl-with-image{flex-direction:row;align-items:center;gap:2mm}.sl-label-content{display:flex;flex-direction:column;min-width:0;flex:1;max-height:100%;gap:1px}.sl-product-image{object-fit:contain;max-height:100%;flex-shrink:0}.sl-label p{margin:0;line-height:1.15;overflow-wrap:anywhere}.sl-name{font-weight:' + (s.nameBold === false ? 400 : 700) + ';font-size:' + (s.nameSize ?? s.fontSize * 1.35) + 'px}.sl-price{font-weight:' + (s.priceBold === false ? 400 : 700) + ';font-size:' + (s.priceSize ?? s.fontSize * 2.6) + 'px}.sl-barcode{display:block;flex-shrink:1;min-height:0;max-width:100%;max-height:45%;' +
            'margin-left:' + (s.align === 'left' ? '0' : 'auto') + ';margin-right:' + (s.align === 'right' ? '0' : 'auto') + '}.sl-foot{font-size:' + (s.footSize ?? s.fontSize * .75) + 'px;font-weight:' + (s.footBold ? 700 : 400) + ';font-style:normal}.sl-shop{font-size:' + (s.shopSize ?? s.fontSize * .75) + 'px;font-weight:' + (s.shopBold ? 700 : 400) + ';font-style:normal}' +
            '.sl-split{display:flex;flex-direction:row;align-items:center;gap:1.5mm;width:100%;min-height:0;max-height:100%;flex:1}.sl-code-col{flex-shrink:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;max-height:100%;min-width:0}' +
            '.sl-code-col.sl-code-bar{width:50%}.sl-code-col .sl-barcode{max-height:100%}.sl-info{display:flex;flex-direction:column;justify-content:center;gap:1px;min-width:0;flex:1;max-height:100%;overflow:hidden}' +
            '.sl-logo{display:block;flex-shrink:0;object-fit:contain;max-width:100%;height:' + (s.logoSize || 8) + 'mm;max-height:' + (s.logoSize || 8) + 'mm;' +
            'margin-left:' + (s.align === 'left' ? '0' : 'auto') + ';margin-right:' + (s.align === 'right' ? '0' : 'auto') + '}.sl-code-col .sl-logo{margin-left:auto;margin-right:auto}';
    }
    function validateDesign(s) {
        if (!/^[a-zA-Z ,\-]+$/.test(s.font) || !['left', 'center', 'right'].includes(s.align) || !/^#[a-f\d]{6}$/i.test(s.background) || !/^#[a-f\d]{6}$/i.test(s.ink)) throw Error('Invalid label design.');
        ['name', 'price', 'shop', 'foot'].forEach(function (key) { if (s[key + 'Size'] !== undefined && (!Number.isFinite(s[key + 'Size']) || s[key + 'Size'] < 3 || s[key + 'Size'] > 96)) throw Error('Text sizes must be between 3 and 96 pixels.'); });
        if (!Number.isFinite(s.fontSize) || s.fontSize < 3 || s.fontSize > 36) throw Error('Choose a font size between 3 and 36.');
        if (s.logoSize !== undefined && (!Number.isFinite(s.logoSize) || s.logoSize < 3 || s.logoSize > 40)) throw Error('Logo size must be between 3 and 40 mm.');
    }
    var LOGO_DATA = /^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+\/=]+$/i;
    function codePayload(item, s) {
        return String(item.barcode_id || item.sku || item.item_code || '').trim();
    }
    function label(doc, item, s, barcode) {
        var showPrice = s.showPrice !== false;
        if (showPrice && !Number.isFinite(item.label_price)) throw Error(item.name + ': ' + (item.label_price_error || 'A fixed price is required.'));
        var div = doc.createElement('div'); div.className = 'sl-label';
        var info = doc.createElement('div'); info.className = 'sl-info';
        var position = ['left', 'right'].includes(s.codePosition) ? s.codePosition : 'inline';
        var codeEl = null, logoEl = null;
        function text(value, cls) { var p = doc.createElement('p'); p.className = cls || ''; p.textContent = value; info.appendChild(p); }
        if (s.logo && typeof s.logoData === 'string' && LOGO_DATA.test(s.logoData)) {
            logoEl = doc.createElement('img'); logoEl.className = 'sl-logo'; logoEl.alt = ''; logoEl.src = s.logoData;
            if (s.logoPlace !== 'code' || position === 'inline') info.appendChild(logoEl);
        }
        if (s.showName !== false) text(item.name, 'sl-name');
        if ((s.codeKind || (s.barcode === false ? 'none' : 'barcode')) === 'barcode' && item.barcode_id) {
            var svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.classList.add('sl-barcode'); codeEl = svg;
            barcode(svg, String(item.barcode_id), { format: s.format, width: s.barWidth, height: s.barHeight, margin: s.barMargin,
            marginTop: s.top, marginBottom: s.bottom, marginLeft: s.left, marginRight: s.right,
            displayValue: s.barText, textMargin: s.textMargin, font: s.font, fontSize: s.fontSize,
            textAlign: s.align, fontOptions: s.fontOptions || '', lineColor: s.ink, background: s.background });
        }
        if (s.codeKind === 'qr') {
            var payload = s.qrSource === 'custom' ? s.qrCustom : codePayload(item, s);
            if (payload) {
                var matrix = root.PosnicLabelQR.create(payload, { errorCorrectionLevel: 'M' }).modules;
                var qr = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
                qr.setAttribute('viewBox', '0 0 ' + (matrix.size + 8) + ' ' + (matrix.size + 8));
                qr.setAttribute('class', 'sl-qr'); qr.setAttribute('role', 'img'); qr.setAttribute('aria-label', 'QR code');
                qr.style.cssText = 'width:' + (s.qrSize || 12) + 'mm;height:' + (s.qrSize || 12) + 'mm;max-width:100%;max-height:100%;flex-shrink:' + (position === 'inline' ? 0 : 1) + ';align-self:center;background:white';
                var path = doc.createElementNS('http://www.w3.org/2000/svg', 'path'), pixels = '';
                for (var y = 0; y < matrix.size; y++) for (var x = 0; x < matrix.size; x++) if (matrix.get(y, x)) pixels += 'M' + (x + 4) + ' ' + (y + 4) + 'h1v1h-1z';
                path.setAttribute('d', pixels); path.setAttribute('fill', '#000'); qr.appendChild(path); codeEl = qr;
            }
        }
        if (codeEl && position === 'inline') info.appendChild(codeEl);
        if (showPrice) text(s.currency + ' ' + item.label_price.toFixed(item.label_currency_digits ?? 2), 'sl-price');
        if (s.codeText && codePayload(item, s)) text(codePayload(item, s), 'sl-foot sl-code-text');
        if (s.mrp && Number(item.mrp_price) > 0) text('MRP ' + s.currency + ' ' + Number(item.mrp_price).toFixed(item.label_currency_digits ?? 2), 'sl-foot');
        if (s.mfg && item.items_mfg_date) text('MFG ' + String(item.items_mfg_date).split(' ')[0], 'sl-foot');
        if (s.exp && item.items_expiry_date) text('EXP ' + String(item.items_expiry_date).split(' ')[0], 'sl-foot');
        if (s.shop) text(s.shop, 'sl-shop');
        if (s.address) text(s.address, 'sl-foot');
        if (s.date) text(s.printedDate, 'sl-foot');
        if (position !== 'inline' && (codeEl || (logoEl && !logoEl.parentNode))) {
            // Code in its own column; the product information fills the other side.
            var row = doc.createElement('div'); row.className = 'sl-split';
            var col = doc.createElement('div'); col.className = 'sl-code-col' + (codeEl && codeEl.classList.contains('sl-barcode') ? ' sl-code-bar' : '');
            if (codeEl) col.appendChild(codeEl);
            if (logoEl && !logoEl.parentNode) col.appendChild(logoEl);
            if (position === 'left') { row.appendChild(col); row.appendChild(info); }
            else { row.appendChild(info); row.appendChild(col); }
            div.appendChild(row);
        } else {
            if (logoEl && !logoEl.parentNode) info.insertBefore(logoEl, info.firstChild);
            while (info.firstChild) div.appendChild(info.firstChild);
        }
        if (s.photo && item.image) {
            try {
                var url = new URL(item.image, doc.baseURI);
                if (!['http:', 'https:'].includes(url.protocol) && !/^data:image\/(png|jpeg|webp|gif);base64,/i.test(url.href)) return div;
                var content = doc.createElement('div'); content.className = 'sl-label-content';
                while (div.firstChild) content.appendChild(div.firstChild);
                var img = doc.createElement('img'); img.className = 'sl-product-image'; img.alt = '';
                img.style.width = (s.photoWidth || 30) + '%'; img.src = url.href;
                div.classList.add('sl-with-image');
                img.onerror = function () { img.remove(); div.classList.remove('sl-with-image'); };
                if (s.photoSide === 'right') { div.appendChild(content); div.appendChild(img); }
                else { div.appendChild(img); div.appendChild(content); }
            } catch (_) { /* Invalid image URLs leave the product text visible. */ }
        }
        return div;
    }
    function sheet(doc, cells, s, barcode) {
        var page = doc.createElement('div'); page.className = 'sl-sheet';
        cells.forEach(function (item) { page.appendChild(item ? label(doc, item, s, barcode) : doc.createElement('div')); });
        return page;
    }
    var state = { entries: [], byId: new Map(), viewIds: [], filters: {}, step: 0, furthestStep: 0, page: 0, productPage: 1, totalPages: 1, total: 0, loading: false, printing: false, bulkLoading: false, token: 0, loadError: null, completeKey: null };
    var searchTimer, syncTimer, lastLayoutAt = 0, logoData = '';
    function serializeLayout(s, updatedAt) {
        return {
            paper: s.paper, width: s.width, height: s.height, margin: s.margin, gap: s.gap, start: s.start, guides: s.guides,
            codeKind: s.codeKind, qrSource: s.qrSource, qrCustom: s.qrCustom, qrSize: s.qrSize,
            photo: s.photo, photoSide: s.photoSide, photoWidth: s.photoWidth,
            codePosition: s.codePosition || 'inline', showName: s.showName !== false, showPrice: s.showPrice !== false, codeText: s.codeText === true,
            logo: s.logo === true, logoData: typeof s.logoData === 'string' && LOGO_DATA.test(s.logoData) ? s.logoData : '', logoSize: s.logoSize, logoPlace: s.logoPlace === 'code' ? 'code' : 'info',
            barcode: s.barcode, barText: s.barText, shop: !!s.shop, address: s.address || '', date: s.date, mrp: s.mrp, mfg: s.mfg, exp: s.exp,
            printMethod: s.printMethod || 'driver', cutMode: s.cutMode || 'each',
            updatedAt: Number.isFinite(Number(updatedAt)) ? Number(updatedAt) : Date.now(),
            design: { nameSize: s.nameSize, priceSize: s.priceSize, shopSize: s.shopSize, footSize: s.footSize, nameBold: s.nameBold, priceBold: s.priceBold, shopBold: s.shopBold, footBold: s.footBold, font: s.font, fontSize: s.fontSize, align: s.align, ink: s.ink, background: s.background, format: s.format, barWidth: s.barWidth, barHeight: s.barHeight, barMargin: s.barMargin, textMargin: s.textMargin, top: s.top, bottom: s.bottom, left: s.left, right: s.right, fontOptions: s.fontOptions }
        };
    }
    function normalizeLayout(saved, ctx) {
        saved = saved && typeof saved === 'object' ? saved : {};
        ctx = ctx && typeof ctx === 'object' ? ctx : {};
        var d = saved.design && typeof saved.design === 'object' ? saved.design : {};
        var paper = ['a4', 'roll'].includes(saved.paper) ? saved.paper : 'roll';
        var fontSize = Number.isFinite(Number(d.fontSize)) ? Number(d.fontSize) : 12;
        var codeKind = saved.codeKind || (saved.barcode === false ? 'none' : 'barcode');
        var s = {
            paper: paper,
            width: Number.isFinite(Number(saved.width)) ? Number(saved.width) : (paper === 'a4' ? 63 : 72),
            height: Number.isFinite(Number(saved.height)) ? Number(saved.height) : 33,
            margin: Number.isFinite(Number(saved.margin)) ? Number(saved.margin) : 5,
            gap: Number.isFinite(Number(saved.gap)) ? Number(saved.gap) : 2,
            start: Number.isFinite(Number(saved.start)) ? Number(saved.start) : 1,
            guides: saved.guides === true,
            font: typeof d.font === 'string' && /^[a-zA-Z ,\-]+$/.test(d.font) ? d.font : 'monospace',
            fontSize: fontSize,
            align: ['left', 'center', 'right'].includes(d.align) ? d.align : 'center',
            fontOptions: typeof d.fontOptions === 'string' ? d.fontOptions : '',
            background: typeof d.background === 'string' && /^#[a-f\d]{6}$/i.test(d.background) ? d.background : '#ffffff',
            ink: typeof d.ink === 'string' && /^#[a-f\d]{6}$/i.test(d.ink) ? d.ink : '#000000',
            format: typeof d.format === 'string' && d.format ? d.format : 'CODE128',
            barWidth: Number.isFinite(Number(d.barWidth)) ? Number(d.barWidth) : 1,
            barHeight: Number.isFinite(Number(d.barHeight)) ? Number(d.barHeight) : 30,
            barMargin: Number.isFinite(Number(d.barMargin)) ? Number(d.barMargin) : 0,
            textMargin: Number.isFinite(Number(d.textMargin)) ? Number(d.textMargin) : 2,
            top: Number.isFinite(Number(d.top)) ? Number(d.top) : 0,
            bottom: Number.isFinite(Number(d.bottom)) ? Number(d.bottom) : 0,
            left: Number.isFinite(Number(d.left)) ? Number(d.left) : 0,
            right: Number.isFinite(Number(d.right)) ? Number(d.right) : 0,
            codeKind: codeKind,
            qrSource: saved.qrSource === 'custom' ? 'custom' : 'product',
            qrCustom: String(saved.qrCustom || '').trim(),
            qrSize: Number.isFinite(Number(saved.qrSize)) ? Number(saved.qrSize) : 12,
            photo: saved.photo === true,
            photoSide: saved.photoSide === 'right' ? 'right' : 'left',
            photoWidth: Number.isFinite(Number(saved.photoWidth)) ? Number(saved.photoWidth) : 30,
            codePosition: ['left', 'right'].includes(saved.codePosition) ? saved.codePosition : 'inline',
            showName: saved.showName !== false,
            showPrice: saved.showPrice !== false,
            codeText: saved.codeText === true,
            logo: saved.logo === true,
            logoData: typeof saved.logoData === 'string' && LOGO_DATA.test(saved.logoData) ? saved.logoData : '',
            logoSize: Number.isFinite(Number(saved.logoSize)) ? Number(saved.logoSize) : 8,
            logoPlace: saved.logoPlace === 'code' ? 'code' : 'info',
            barcode: codeKind === 'barcode' && saved.barcode !== false,
            barText: saved.barText !== false,
            mrp: saved.mrp === true,
            mfg: saved.mfg === true,
            exp: saved.exp === true,
            shop: saved.shop !== false ? (ctx.branchName || '') : '',
            address: String(saved.address || ''),
            date: saved.date === true,
            printedDate: ctx.printedDate || new Date().toLocaleDateString(),
            currency: ctx.currencySign != null ? String(ctx.currencySign) : '',
            printMethod: saved.printMethod === 'thermal' ? 'thermal' : 'driver',
            cutMode: ['each', 'batch', 'none'].includes(saved.cutMode) ? saved.cutMode : 'each',
            nameSize: Number.isFinite(Number(d.nameSize)) ? Number(d.nameSize) : Math.round(fontSize * 1.35 * 10) / 10,
            priceSize: Number.isFinite(Number(d.priceSize)) ? Number(d.priceSize) : Math.round(fontSize * 2.6 * 10) / 10,
            shopSize: Number.isFinite(Number(d.shopSize)) ? Number(d.shopSize) : Math.round(fontSize * 0.75 * 10) / 10,
            footSize: Number.isFinite(Number(d.footSize)) ? Number(d.footSize) : Math.round(fontSize * 0.75 * 10) / 10,
            nameBold: d.nameBold ?? (true || (d.fontOptions || '').includes('bold')),
            priceBold: d.priceBold ?? (true || (d.fontOptions || '').includes('bold')),
            shopBold: d.shopBold ?? (d.fontOptions || '').includes('bold'),
            footBold: d.footBold ?? (d.fontOptions || '').includes('bold'),
        };
        validateDesign(s); geometry(s);
        return s;
    }
    async function inlinePhotos(entries, doc, fetchFn, FileReaderCtor) {
        var photos = new Map();
        var doFetch = fetchFn || root.fetch;
        var Reader = FileReaderCtor || root.FileReader;
        return Promise.all(entries.map(async function (entry) {
            var item = Object.assign({}, entry.item);
            if (item.image) {
                if (!photos.has(item.image)) photos.set(item.image, (async function (source) {
                    try {
                        var url = new URL(source, doc.baseURI);
                        if (/^data:image\/(png|jpeg|webp|gif);base64,/i.test(url.href)) return url.href;
                        if (!['http:', 'https:'].includes(url.protocol)) return '';
                        var response = await doFetch(url.href, { signal: AbortSignal.timeout(10000) });
                        if (!response.ok) return '';
                        var blob = await response.blob();
                        if (!/^image\/(png|jpeg|webp|gif)$/.test(blob.type) || blob.size > 10000000) return '';
                        return await new Promise(function (resolve) { var reader = new Reader(); reader.onload = function () { resolve(reader.result); }; reader.onerror = function () { resolve(''); }; reader.readAsDataURL(blob); });
                    } catch (_) { return ''; }
                })(item.image));
                item.image = await photos.get(item.image);
            }
            return Object.assign({}, entry, { item: item });
        }));
    }
    function syncLayoutToServer(serialized) {
        if (typeof root.PosnicPro?.put !== 'function') return;
        clearTimeout(syncTimer);
        syncTimer = setTimeout(function () {
            try {
                root.PosnicPro.put({ url: 'items/shelfLabelLayout', data: JSON.stringify({ layout: serialized }) }, function () {}, function () {});
            } catch (_) { /* Optional server sync. */ }
        }, 500);
    }
    function applySavedLayout(saved) {
        if (!saved || typeof saved !== 'object') return;
        if (['a4', 'roll'].includes(saved.paper)) $('#sl-paper').val(saved.paper);
        ['width', 'height', 'margin', 'gap', 'start'].forEach(function (key) { if (Number.isFinite(saved[key])) $('#sl-' + key).val(saved[key]); });
        ['guides', 'date', 'mrp', 'shop'].forEach(function (key) { if (typeof saved[key] === 'boolean') $('#sl-' + key).prop('checked', saved[key]); });
        ['mfg', 'exp'].forEach(function (key) { if (typeof saved[key] === 'boolean') $('#' + key + '_checkbox').prop('checked', saved[key]); });
        if (typeof saved.address === 'string') $('#address-value').val(saved.address);
        if (['each', 'batch', 'none'].includes(saved.cutMode)) $('#sl-cut-mode').val(saved.cutMode);
        $('#sl-code-kind').val(saved.codeKind || (saved.barcode === false ? 'none' : 'barcode'));
        $('#sl-photo').prop('checked', !!saved.photo);
        $('#sl-code-position').val(['left', 'right'].includes(saved.codePosition) ? saved.codePosition : 'inline');
        $('#sl-show-name').prop('checked', saved.showName !== false); $('#sl-show-price').prop('checked', saved.showPrice !== false);
        $('#sl-code-text').prop('checked', saved.codeText === true); $('#sl-logo').prop('checked', saved.logo === true);
        logoData = typeof saved.logoData === 'string' && LOGO_DATA.test(saved.logoData) ? saved.logoData : '';
        if (Number.isFinite(Number(saved.logoSize))) $('#sl-logo-size').val(Number(saved.logoSize));
        $('#sl-logo-place').val(saved.logoPlace === 'code' ? 'code' : 'info');
        Object.entries({qrSource:'sl-qr-source',qrCustom:'sl-qr-custom',qrSize:'sl-qr-size',photoSide:'sl-photo-side',photoWidth:'sl-photo-width'}).forEach(function (pair) { if (saved[pair[0]] !== undefined) $('#' + pair[1]).val(saved[pair[0]]); });
        if (typeof saved.barcode === 'boolean') $('#sl-show-barcode').prop('checked', saved.barcode);
        if (typeof saved.barText === 'boolean') $('#sl-bar-text').prop('checked', saved.barText);
        if (saved.design) {
            var d = saved.design;
            ['name', 'price', 'shop', 'foot'].forEach(function (key) {
                var scale = {name: 1.35, price: 2.6, shop: .75, foot: .75}[key];
                $('#sl-' + key + '-size').val(d[key + 'Size'] ?? Math.round((d.fontSize || 12) * scale * 10) / 10);
                $('#sl-' + key + '-bold').prop('checked', d[key + 'Bold'] ?? (key === 'name' || key === 'price' || (d.fontOptions || '').includes('bold')));
            });
            Object.entries({ font: 'font', fontSize: 'bar-fontSize', ink: 'line-color', background: 'background-color', format: 'barcodeLabelType', barWidth: 'bar-width', barHeight: 'bar-height', barMargin: 'bar-margin', textMargin: 'bar-text-margin', top: 'margin_top', bottom: 'margin_bottom', left: 'margin_left', right: 'margin_right' }).forEach(function (pair) { if (d[pair[0]] !== undefined) $('#' + pair[1]).val(d[pair[0]]); });
            if (['left', 'center', 'right'].includes(d.align)) $('.text-align').removeClass('btn-primary').filter('[value="' + d.align + '"]').addClass('btn-primary');
            $('.font-option').each(function () { $(this).toggleClass('btn-primary', typeof d.fontOptions === 'string' && d.fontOptions.split(' ').includes(this.value)); });
        }
        if (Number.isFinite(Number(saved.updatedAt))) lastLayoutAt = Number(saved.updatedAt);
    }
    function $() { return root.jQuery.apply(null, arguments); }
    function t(key, fallback) { return root.PosnicPro?.i18n?.t(key, fallback) || fallback; }
    function filters() {
        var result = Object.assign({}, state.filters), search = String($('#sl-search').val() || '').trim();
        if ($('#sl-category').val()) result.category_id = $('#sl-category').val();
        if (search) {
            var escaped = search.split('').map(function (c) { return ['.', '*', '+', '?', '^', '$', '{', '}', '(', ')', '|', '[', ']', String.fromCharCode(92)].includes(c) ? String.fromCharCode(92) + c : c; }).join('');
            var terms = { $or: [{ name: { $regex: escaped, $options: 'i' } }, { barcode_id: { $regex: escaped, $options: 'i' } }] };
            if (result.$or) { result.$and = (result.$and || []).concat([{ $or: result.$or }, terms]); delete result.$or; }
            else result.$or = terms.$or;
        }
        return result;
    }
    function settings() {
        var s = {
            paper: $('#sl-paper').val(), width: Number($('#sl-width').val()), height: Number($('#sl-height').val()),
            margin: Number($('#sl-margin').val()), gap: Number($('#sl-gap').val()), start: Number($('#sl-start').val()), guides: $('#sl-guides').is(':checked'),
            font: $('#font').val(), fontSize: Number($('#bar-fontSize').val()), align: $('#view_print_lable .text-align.btn-primary').val() || 'center',
            fontOptions: $('#view_print_lable .font-option.btn-primary').map(function () { return this.value; }).get().join(' '),
            background: $('#background-color').val(), ink: $('#line-color').val(), format: $('#barcodeLabelType').val(),
            barWidth: Number($('#bar-width').val()), barHeight: Number($('#bar-height').val()), barMargin: Number($('#bar-margin').val()), textMargin: Number($('#bar-text-margin').val()),
            top: Number($('#margin_top').val()), bottom: Number($('#margin_bottom').val()), left: Number($('#margin_left').val()), right: Number($('#margin_right').val()),
            codeKind: $('#sl-code-kind').val(), qrSource: $('#sl-qr-source').val(), qrCustom: String($('#sl-qr-custom').val() || '').trim(), qrSize: Number($('#sl-qr-size').val()),
            photo: $('#sl-photo').is(':checked'), photoSide: $('#sl-photo-side').val(), photoWidth: Number($('#sl-photo-width').val()),
            codePosition: $('#sl-code-position').val() || 'inline', showName: $('#sl-show-name').length ? $('#sl-show-name').is(':checked') : true,
            showPrice: $('#sl-show-price').length ? $('#sl-show-price').is(':checked') : true, codeText: $('#sl-code-text').is(':checked'),
            logo: $('#sl-logo').is(':checked'), logoData: logoData, logoSize: $('#sl-logo-size').length ? Number($('#sl-logo-size').val()) : 8, logoPlace: $('#sl-logo-place').val() === 'code' ? 'code' : 'info',
            barcode: $('#sl-show-barcode').is(':checked'), barText: $('#sl-bar-text').is(':checked'), mrp: $('#sl-mrp').is(':checked'), mfg: $('#mfg_checkbox').is(':checked'), exp: $('#exp_checkbox').is(':checked'),
            printMethod: $('#sl-print-method').val() || 'driver', cutMode: $('#sl-cut-mode').val() || 'each',
            shop: $('#sl-shop').is(':checked') ? root.PosnicPro.local.get('branchname') || '' : '', address: $('#address-value').val(),
            date: $('#sl-date').is(':checked'), printedDate: new Date().toLocaleDateString(), currency: root.PosnicPro.local.get('currencySign') || ''
        };
        ['name', 'price', 'shop', 'foot'].forEach(function (key) { s[key + 'Size'] = Number($('#sl-' + key + '-size').val()); s[key + 'Bold'] = $('#sl-' + key + '-bold').is(':checked'); });
        if (s.codeKind === 'qr' && (!Number.isFinite(s.qrSize) || s.qrSize < 10 || s.qrSize > 60)) throw Error('QR size must be between 10 and 60 mm.');
        if (s.photo && (!Number.isFinite(s.photoWidth) || s.photoWidth < 15 || s.photoWidth > 50)) throw Error('Image width must be between 15% and 50%.');
        validateDesign(s); geometry(s); return s;
    }
    function chosen() { return state.entries.filter(function (e) { return e.selected; }); }
    function error(e) { $('#sl-status').text(e.message || String(e)); $('#sl-print,#sl-test').prop('disabled', true); }
    function selectedCount() {
        var entries = chosen(), copies;
        try { copies = count(entries); } catch (_) { copies = '—'; }
        $('#sl-selection-count').text(entries.length + ' ' + t('lang_sl_products_count', 'products') + ' · ' + copies + ' ' + t('lang_sl_labels_count', 'labels'));
        $('#sl-clear').prop('disabled', !entries.length && !state.bulkLoading);
        $('#sl-apply-copies').prop('disabled', !entries.length);
        $('#sl-next-step').prop('disabled', !entries.length || state.loading || !!state.loadError);
        $('[data-sl-step]').each(function () { var step = Number(this.getAttribute('data-sl-step')); this.disabled = step > 0 && (!entries.length || step > state.furthestStep + 1 || state.loading || !!state.loadError); });
        var current = state.entries.filter(function (e) { return state.viewIds.includes(String(e.item._id)); });
        var selected = current.filter(function (e) { return e.selected; }).length;
        $('#sl-page-all').prop('checked', current.length > 0 && selected === current.length).prop('indeterminate', selected > 0 && selected < current.length).prop('disabled', !current.length);
        var complete = state.completeKey === JSON.stringify(filters());
        $('#sl-all').prop('checked', state.bulkLoading || (complete && state.total > 0 && current.length > 0 && selected === current.length && matchingEntries().every(function (e) { return e.selected; })))
            .prop('indeterminate', !state.bulkLoading && selected > 0 && !(complete && matchingEntries().every(function (e) { return e.selected; }))).prop('disabled', state.loading && !state.bulkLoading);
    }
    function matchingEntries() {
        var search = String($('#sl-search').val() || '').trim().toLowerCase(), category = $('#sl-category').val();
        return state.entries.filter(function (e) { return (!category || String(e.item.category_id) === category) && (!search || (e.item.name + ' ' + (e.item.barcode_id || '')).toLowerCase().includes(search)); });
    }
    function mountPreview(host, cells, s, g) {
        var doc = root.document, page = sheet(doc, cells, s, root.JsBarcode), style = doc.createElement('style'), allCss = css(s, g);
        // Scope preview rules: printing's html/body and @page rules never affect the application.
        style.textContent = allCss.slice(allCss.indexOf('.sl-sheet')).replace(/(^|})(\.sl-[^{]+)/g, '$1' + host + ' $2');
        var $host = $(host).empty().append(style, page);
        var thermal = s.paper === 'roll' && $('#sl-print-method').val() === 'thermal';
        var previewWidth = thermal ? 80 : g.width;
        var available = $host.parent().width() || 400;
        var scale = Math.min(1.4, available / (previewWidth * 96 / 25.4));
        if (s.paper === 'a4' && host !== '#sl-sample') {
            if (host === '#sl-preview' && $('#sl-preview-zoom').val() === 'actual') scale = 1;
            else {
                var availableHeight = Math.min(720, (root.innerHeight || 900) - 280);
                if (host === '#sl-preview') {
                    var body = $('#view_print_lable .sl-body')[0], area = $host.parent()[0];
                    var bodyTop = body.getBoundingClientRect().top, areaTop = area.getBoundingClientRect().top;
                    var bodyLimit = parseFloat($(body).css('max-height')) || (root.innerHeight || 900) - 255;
                    availableHeight = Math.max(160, Math.min(bodyTop + bodyLimit, (root.innerHeight || 900) - 100) - areaTop - 44);
                }
                scale = Math.min(scale, availableHeight / (g.height * 96 / 25.4));
            }
        }
        $(page).css({ transform: 'scale(' + scale + ')', transformOrigin: 'top left', marginLeft: thermal ? 4 * 96 / 25.4 * scale + 'px' : 0 });
        $host.css({ width: previewWidth * 96 / 25.4 * scale + 'px', height: g.height * 96 / 25.4 * scale + 'px', background: '#fff' });
        $host.attr('aria-label', thermal ? '80 mm roll, 72 mm printable width. Printer feed and cutter margins vary.' : 'Label print preview');
        return page;
    }
    var presets = {
        a4: { paper: 'a4', width: 63, height: 33, margin: 5, gap: 2 },
        a4small: { paper: 'a4', width: 48, height: 25, margin: 5, gap: 2 },
        a4large: { paper: 'a4', width: 99, height: 38, margin: 5, gap: 2 },
        thermal80: { paper: 'roll', width: 72, height: 33 },
        thermal58: { paper: 'roll', width: 48, height: 33 },
        label40: { paper: 'roll', width: 40, height: 30 },
        label50: { paper: 'roll', width: 50, height: 30 },
        label60: { paper: 'roll', width: 60, height: 40 }
    };
    function capacityText(g) {
        return g.columns + ' ' + t('lang_sl_columns', 'columns') + ' × ' + g.rows + ' ' + t('lang_sl_rows', 'rows') + ' · ' + g.capacity + ' ' + t('lang_sl_per_sheet', 'labels per A4 sheet');
    }
    function choiceCards() {
        [['sl-paper', 'sl-paper-cards'], ['sl-preset', 'sl-size-cards']].forEach(function (pair) {
            var host = $('#' + pair[1]);
            if (!host.children().length) $('#' + pair[0] + ' option').each(function () {
                var value = this.value, card = $('<button type="button" class="sl-choice">').attr('data-value', value);
                if (pair[0] === 'sl-paper') card.append($('<i aria-hidden="true" class="feather">').addClass(value === 'roll' ? 'icon-printer' : 'icon-file-text'), ' ');
                card.append($('<span>').html($(this).html()));
                if (pair[0] === 'sl-preset' && presets[value]?.paper === 'a4') card.append($('<small>').text(capacityText(geometry(Object.assign({ start: 1 }, presets[value])))));
                card.on('click', function () { $('#' + pair[0]).val(value).trigger('change'); });
                host.append(card);
            });
            host.children().each(function () {
                var value = $(this).attr('data-value');
                $(this).attr('aria-pressed', String($('#' + pair[0]).val() === value));
                if (pair[0] === 'sl-preset') $(this).prop('hidden', value !== 'custom' && presets[value]?.paper !== $('#sl-paper').val());
            });
        });
    }
    function printPlan(entries, result, from, s, g) {
        var repeated = entries.some(function (e) { return e.copies > 1; });
        $('#sl-plan-mode').text(entries.length + ' ' + t('lang_sl_products_count', 'products') + ' · ' + (repeated ? t('lang_sl_repeated', 'Repeated labels') : t('lang_sl_one_each', 'One label per selected product')));
        var host = $('#sl-plan-products').empty();
        entries.forEach(function (e) {
            var input = $('<input type="number" class="sl-input" min="1" max="999">').val(e.copies).attr('aria-label', t('lang_print_copies', 'Copies') + ' ' + e.item.name);
            input.on('change', function () { e.copies = Number(this.value); $('#sl-from').val(1); state.page = 0; refresh(); });
            host.append($('<label class="sl-plan-row">').append($('<span>').text(e.item.name), input));
        });
        $('#sl-plan-batch').text(t('lang_sl_this_batch', 'This print batch') + ': ' + result.amount + ' / ' + result.total + ' ' + t('lang_sl_labels_count', 'labels') + ' · ' + from + '–' + (from + result.amount - 1) + ' · ' + result.pages + ' ' + (s.paper === 'a4' ? t('lang_sl_sheets', 'A4 sheets') : t('lang_sl_roll_labels', 'individual roll labels')));
        if (s.paper === 'a4') $('#sl-plan-batch').append($('<small style="display:block">').text(capacityText(g)));
    }
    function refresh(persistToServer) {
        var rawRoll = $('#sl-paper').val() === 'roll' && $('#sl-print-method').val() === 'thermal';
        $('#sl-cut-field').prop('hidden', !rawRoll);
        $('#sl-driver-cut-help').prop('hidden', rawRoll || $('#sl-paper').val() !== 'roll');
        var matched = Object.keys(presets).find(function (key) {
            return ['paper', 'width', 'height', 'margin', 'gap'].every(function (field) {
                return presets[key][field] === undefined || String(presets[key][field]) === String($('#sl-' + field).val());
            });
        });
        $('#sl-preset').val(matched || 'custom');
        choiceCards();
        selectedCount();
        if (!$('#view_print_lable').hasClass('show')) return;
        $('#sl-a4-settings').prop('hidden', $('#sl-paper').val() !== 'a4');
        $('#sl-qr-options').prop('hidden', $('#sl-code-kind').val() !== 'qr');
        $('#sl-qr-custom-field').prop('hidden', $('#sl-qr-source').val() !== 'custom');
        $('#sl-photo-options').prop('hidden', !$('#sl-photo').is(':checked'));
        $('#sl-logo-options').prop('hidden', !$('#sl-logo').is(':checked'));
        $('#sl-logo-place-field').prop('hidden', $('#sl-code-position').val() === 'inline');
        $('#sl-logo-thumb').prop('hidden', !logoData).attr('src', logoData || null);
        $('#sl-logo-missing').prop('hidden', !!logoData || !$('#sl-logo').is(':checked'));
        $('#sl-bar-text,#barcodeLabelType').prop('disabled', !$('#sl-show-barcode').is(':checked'));
        $('#sl-status').empty();
        if (state.loadError) return error(state.loadError);
        var entries = chosen();
        var selectionKey = JSON.stringify(entries.map(function (e) { return [String(e.item._id), e.copies]; }));
        if (state.batchSelection !== selectionKey) {
            state.batchSelection = selectionKey; state.manualBatch = false;
            $('#sl-from').val(1);
        }
        if (!state.manualBatch) {
            try { $('#sl-batch').val(Math.min(2000, Math.max(1, count(entries) - Number($('#sl-from').val()) + 1))); } catch (_) { /* Validation below reports invalid copies. */ }
        }
        if (!entries.length) {
            $('#sl-sample,#sl-preview,#sl-print-sample').empty();
            $('#sl-summary').text(t('lang_select_products_to_print', 'Select products to print.'));
            error(Error(t('lang_select_products_to_print', 'Select products to print.'))); return;
        }
        try {
            var s = settings(), g = geometry(s), amount = Number($('#sl-batch').val()), from = Number($('#sl-from').val());
            $('#sl-capacity').text(s.paper === 'a4' ? capacityText(g) : t('lang_label_roll_one_label_per_page', 'Label roll · one label per page'));
            $('#sl-start').attr('max', g.capacity); $('#sl-dimensions').text(s.width + ' × ' + s.height + ' mm');
            var serialized = serializeLayout(s, persistToServer ? Date.now() : (lastLayoutAt || undefined));
            lastLayoutAt = serialized.updatedAt;
            try { root.localStorage.setItem('posnic.shelf-label-layout', JSON.stringify(serialized)); } catch (_) { /* Optional storage. */ }
            if (persistToServer) syncLayoutToServer(serialized);
            if (state.step === 1) {
                var sampleGeometry = geometry(Object.assign({}, s, { paper: 'roll' }));
                try { mountPreview('#sl-sample', [entries[0].item], Object.assign({}, s, { paper: 'roll', previewPaper: s.paper }), sampleGeometry); }
                catch (e) { $('#sl-sample').empty().append($('<p class="sl-muted">').text(e.message || String(e))); }
            }
            if (state.step < 2) return;
            var batchError = null;
            try { slots(entries, g, 0, from, amount); } catch (e) { batchError = e; }
            // A test label remains available while the batch quantity is being edited.
            if (batchError) { slots(entries, g, 0, from, 1); amount = 1; }
            var pages = Math.ceil((g.start - 1 + Math.min(amount, count(entries) - from + 1)) / g.capacity);
            state.page = Math.max(0, Math.min(state.page, pages - 1));
            var result = slots(entries, g, state.page, from, amount);
            if (state.step === 2) mountPreview('#sl-preview', result.cells, s, g);
            if (state.step === 3) mountPreview('#sl-print-sample', result.cells, s, g);
            $('#sl-summary').text(entries.length + ' ' + t('lang_sl_products_count', 'products') + ' · ' + result.amount + ' / ' + result.total + ' ' + t('lang_sl_labels_count', 'labels') + ' · ' + result.pages + ' ' + t('lang_sl_pages_count', 'pages'));
            $('#sl-layout-summary').text(s.paper === 'a4' ? g.columns + ' × ' + g.rows + ' · A4' : s.width + ' × ' + s.height + ' mm');
            $('#sl-page').text((state.page + 1) + ' / ' + result.pages);
            $('#sl-prev').prop('disabled', state.page === 0); $('#sl-next').prop('disabled', state.page === result.pages - 1);
            $('#sl-job-paper').text(s.paper === 'a4' ? 'A4 · 210 × 297 mm' : s.width + ' × ' + s.height + ' mm');
            $('#sl-job-total').text(result.amount); $('#sl-job-pages').text(result.pages);
            printPlan(entries, result, from, s, g);
            var busy = !!(state.loading || state.printing);
            $('#sl-test').prop('disabled', busy);
            $('#sl-print').prop('disabled', busy || !!batchError);
            if (state.loading) $('#sl-status').text(t('lang_sl_wait_loading', 'Wait for products to finish loading.'));
            else if (state.printing) $('#sl-status').text(t('lang_sl_sending', 'Sending labels to the printer. Please wait.'));
            else if (batchError) $('#sl-status').text(batchError.message);
        } catch (e) { error(e); }
    }
    function setStep(step) {
        if (step < 0 || step > 3 || step > state.furthestStep + 1) return;
        if (step > 0 && (!chosen().length || state.loading || state.loadError)) return;
        if (step >= 2) {
            try {
                var s = settings(), g = geometry(s), entries = chosen();
                // Validate every selected item, including later pages; never hide a print failure behind a good first sheet.
                entries.forEach(function (e) {
                    if (s.showPrice !== false && !Number.isFinite(e.item.label_price)) throw Error(e.item.name + ': ' + (e.item.label_price_error || t('lang_sl_fixed_price', 'A fixed price is required.')));
                    if (s.codeKind === 'qr') label(root.document, e.item, s, root.JsBarcode);
                    if (s.codeKind === 'barcode' && e.item.barcode_id) {
                        try { root.JsBarcode({}, String(e.item.barcode_id), { format: s.format }); }
                        catch (_) { throw Error(e.item.name + ': ' + t('lang_sl_barcode_format', 'The barcode does not match this format. Choose another format or switch off Show barcode.')); }
                    }
                });
                slots(entries, g, 0, Number($('#sl-from').val()), Number($('#sl-batch').val()));
            } catch (e) { error(e); return; }
        }
        state.step = step;
        state.furthestStep = Math.max(state.furthestStep, step);
        $('[data-sl-panel]').each(function () { this.hidden = Number(this.getAttribute('data-sl-panel')) !== step; });
        $('[data-sl-step]').removeAttr('aria-current').filter('[data-sl-step="' + step + '"]').attr('aria-current', 'step');
        $('#sl-back').prop('hidden', step === 0); $('#sl-print').prop('hidden', step !== 3); $('#sl-next-step').prop('hidden', step === 3)
            .text([t('lang_sl_choose_layout', 'Choose layout →'), t('lang_sl_preview_labels', 'Preview labels →'), t('lang_sl_print_settings', 'Print settings →')][step] || '');
        $('#view_print_lable .sl-body').scrollTop(0); refresh();
    }
    function renderRows() {
        var body = $('#sl-products').empty(), current = state.entries.filter(function (e) { return state.viewIds.includes(String(e.item._id)); });
        current.forEach(function (e, index) {
            var row = $('<div class="sl-product-row">'), checked = $('<input type="checkbox">').prop('checked', e.selected).attr('aria-label', t('lang_select', 'Select') + ' ' + e.item.name);
            checked.attr('id', 'sl-product-select-' + index);
            checked.on('change', function () { cancelBulk(); e.selected = this.checked; state.page = 0; state.furthestStep = 0; refresh(); });
            var name = $('<label>').attr('for', checked.attr('id')).css({ margin: 0, cursor: 'pointer' }).text(e.item.name).append($('<small>').text(e.item.barcode_id || t('lang_sl_no_barcode', 'No barcode')));
            row.css('cursor', 'pointer').on('click', function (event) {
                if ($(event.target).closest('input,label,button,a,select,textarea').length) return;
                checked.prop('checked', !checked.prop('checked')).trigger('change');
            });
            var money = Number.isFinite(e.item.label_price) ? (root.PosnicPro.local.get('currencySign') || '') + ' ' + e.item.label_price.toFixed(e.item.label_currency_digits ?? 2) : '—';
            var copies = $('<input type="number" min="1" max="999" class="sl-input">').val(e.copies).attr('aria-label', t('lang_print_copies', 'Copies') + ' ' + e.item.name);
            copies.on('change', function () { e.copies = Number(this.value); state.page = 0; state.furthestStep = 0; refresh(); });
            row.append(checked, name, $('<div class="sl-product-price">').text(money), copies); body.append(row);
        });
        if (!current.length) body.append($('<div class="sl-empty">').text(state.loading ? t('lang_sl_loading_products', 'Loading products…') : t('lang_sl_no_matches', 'No matching products.')));
        $('#sl-listed').text(state.productPage + ' / ' + state.totalPages + ' · ' + state.total + ' ' + t('lang_sl_products_count', 'products'));
        $('#sl-product-prev').prop('disabled', state.loading || state.productPage <= 1); $('#sl-product-next').prop('disabled', state.loading || state.productPage >= state.totalPages);
        $('#sl-product-note').text(t('lang_sl_none_automatic', 'Click a product row or checkbox to select or deselect it.'));
        refresh();
    }
    function request(params) {
        return new Promise(function (resolve, reject) {
            root.PosnicPro.get(params, function (r) { if (r && r.type === 'success') resolve(r.data); else reject(Error(r?.message || t('lang_sl_load_failed', 'Could not load product prices.'))); }, function () { reject(Error(t('lang_sl_load_failed', 'Could not load product prices.'))); });
        });
    }
    function remember(items, selected) {
        return items.map(function (item) {
            var existing = state.byId.get(String(item._id));
            if (existing) { existing.item = item; if (selected !== undefined) existing.selected = selected; return existing; }
            var entry = { item: item, selected: selected === true, copies: 1 }; state.entries.push(entry); state.byId.set(String(item._id), entry); return entry;
        });
    }
    function cancelBulk() {
        if (!state.bulkLoading) return;
        state.token++; state.bulkLoading = false; state.loading = false; state.completeKey = null;
        $('#sl-all').prop('disabled', false);
    }
    async function loadPage(page) {
        var token = ++state.token; state.loading = true; state.bulkLoading = false; state.loadError = null;
        state.productPage = page; renderRows();
        try {
            var data = await request({ url: 'items', data: { page: page, limit: 30, filters: JSON.stringify(filters()), label_pricing: 'true' } });
            if (state.token !== token) return;
            var current = remember(data.list || []);
            state.viewIds = current.map(function (e) { return String(e.item._id); });
            state.total = Number(data.total) || 0; state.totalPages = Math.max(1, Number(data.total_pages) || 1);
        } catch (e) { if (state.token === token) state.loadError = e; }
        finally { if (state.token === token) { state.loading = false; renderRows(); } }
    }
    async function loadAll() {
        if (state.loading) return;
        var token = ++state.token, query = filters(), key = JSON.stringify(query), loaded = [], expectedTotal;
        state.loading = true; state.bulkLoading = true; state.loadError = null; selectedCount();
        $('#sl-clear').prop('disabled', false);
        try {
            for (var page = 1, last = 1; page <= last; page++) {
                var data = await request({ url: 'items', data: { page: page, limit: 100, filters: key, label_pricing: 'true' } });
                if (state.token !== token) return;
                if (expectedTotal === undefined) expectedTotal = Number(data.total);
                if (Number(data.total) !== expectedTotal) throw Error(t('lang_sl_catalogue_changed', 'The catalogue changed while loading. Reload before printing.'));
                last = Number(data.total_pages) || 1; loaded = loaded.concat(data.list || []);
                $('#sl-product-note').text(t('lang_sl_loading_products', 'Loading products…') + ' ' + loaded.length + ' / ' + expectedTotal);
                if (loaded.length > 100000) throw Error(t('lang_sl_narrow_filter', 'Too many products. Narrow the Items filter before printing.'));
            }
            if (loaded.length !== expectedTotal || new Set(loaded.map(function (item) { return String(item._id); })).size !== loaded.length) throw Error(t('lang_sl_catalogue_changed', 'The catalogue changed while loading. Reload before printing.'));
            remember(loaded, true); state.completeKey = key; state.total = expectedTotal; state.furthestStep = 0;
        } catch (e) { if (state.token === token) state.loadError = e; }
        finally { if (state.token === token) { state.loading = false; state.bulkLoading = false; renderRows(); } }
    }
    function clear() {
        cancelBulk(); state.entries.forEach(function (e) { e.selected = false; }); state.page = 0; state.furthestStep = 0; state.loadError = null;
        setStep(0); renderRows();
    }
    function open(id) {
        state.token++; state.entries = []; state.byId = new Map(); state.viewIds = []; state.step = 0; state.furthestStep = 0; state.page = 0; state.loading = false; state.bulkLoading = false; state.loadError = null; state.completeKey = null;
        state.total = 0; state.totalPages = 1; state.productPage = 1;
        // The wizard owns its visible search/category filters. Tenant scope remains enforced by the Items API.
        state.filters = {};
        $('#sl-search').val(''); $('#sl-category').val(''); $('#sl-from').val(1); $('#sl-batch').val(1); state.manualBatch = false; state.batchSelection = null; $('#sl-copies').val(1);
        $('#sl-paper').val('roll'); $('#sl-width').val(72); $('#sl-height').val(33); $('#sl-start').val(1);
        try {
            var saved = JSON.parse(root.localStorage.getItem('posnic.shelf-label-layout') || 'null');
            if (saved) applySavedLayout(saved);
        } catch (_) { /* Use current controls if storage is unavailable. */ }
        $('#document_width').val(Number($('#sl-width').val()) / 25.4); $('#document_height').val(Number($('#sl-height').val()) / 25.4);
        $('#view_print_lable').modal('show'); setStep(0); renderRows(); loadPrinters();
        var scopeToken = state.token;
        if (typeof root.PosnicPro?.put === 'function' && typeof root.PosnicPro?.get === 'function') {
            root.PosnicPro.get({ url: 'items/shelfLabelConfig' }, function (response) {
                if (state.token !== scopeToken || !$('#view_print_lable').hasClass('show')) return;
                var remote = response && response.data && response.data.layout;
                if (remote && (!lastLayoutAt || (Number(remote.updatedAt) || 0) > lastLayoutAt)) {
                    applySavedLayout(remote);
                    try { root.localStorage.setItem('posnic.shelf-label-layout', JSON.stringify(remote)); } catch (_) {}
                    $('#document_width').val(Number($('#sl-width').val()) / 25.4); $('#document_height').val(Number($('#sl-height').val()) / 25.4);
                    refresh(false);
                }
            }, function () {});
        }
        root.PosnicPro.get({ url: 'categories/getCategoryAjaxList', data: 'query=' }, function (response) {
            if (!$('#view_print_lable').hasClass('show') || !response) return;
            var category = $('#sl-category').val(); $('#sl-category option:not(:first)').remove();
            (response.suggestions || []).forEach(function (item) { $('#sl-category').append($('<option>').val(item.id).text(item.name || item.value)); });
            $('#sl-category').val(category || '');
        });
        if (!id) { loadPage(1); return; }
        state.loading = true; renderRows();
        request({ url: 'items/' + id, data: { label_pricing: 'true' } }).then(function (item) {
            if (state.token !== scopeToken) return;
            remember([item], true); state.viewIds = [String(item._id)]; state.total = 1; state.loading = false; renderRows();
        }).catch(function (e) { if (state.token === scopeToken) { state.loading = false; state.loadError = e; refresh(); } });
    }
    async function print(test) {
        if (state.printing) return false;
        try {
            if (state.step !== 3) throw Error(t('lang_sl_review_first', 'Review the labels before printing.'));
            if (state.loading) throw Error(t('lang_sl_wait_loading', 'Wait for products to finish loading.'));
            if (state.loadError) throw state.loadError;
            var s = settings(), g = geometry(s), entries = chosen(), from = Number($('#sl-from').val()), amount = test ? 1 : Number($('#sl-batch').val());
            if (s.photo) {
                state.printing = true; $('#sl-print,#sl-test').prop('disabled', true);
                entries = await inlinePhotos(entries, root.document);
            }
            var first = slots(entries, g, 0, from, amount), html = '';
            for (var i = 0; i < first.pages; i++) html += sheet(root.document, slots(entries, g, i, from, amount).cells, s, root.JsBarcode).outerHTML;
            var printer = root.electronAPI && root.electronAPI.printer;
            if (printer && printer.print) {
                var name = $('#sl-printer').val();
                if (!name) throw Error('Choose a shelf-label printer.');
                var thermal = $('#sl-print-method').val() === 'thermal';
                var cutMode = $('#sl-cut-mode').val() || 'each';
                if (thermal && (s.paper !== 'roll' || s.width > 72)) throw Error('For the 80 mm receipt printer, choose Label roll and a label width of 72 mm or less.');
                state.printing = true;
                $('#sl-print,#sl-test').prop('disabled', true);
                $('#sl-status').text('Sending labels to printer…');
                var documents = thermal ? Array.from({ length: first.pages }, function (_, page) {
                    var labelHtml = sheet(root.document, slots(entries, g, page, from, amount).cells, s, root.JsBarcode).outerHTML;
                    return '<div class="rd-document" data-receipt-design="80" style="width:72mm;margin:0">' + labelHtml + '</div>';
                }) : [html];
                for (var job = 0; job < documents.length; job++) {
                    var result = await printer.print('<!doctype html><html><head><meta charset="utf-8"><style>' + css(s, g) + '</style></head><body>' + documents[job] + '</body></html>', {
                        printerName: name, pageSize: thermal ? '80mm' : { width: Math.round(g.width * 1000), height: Math.round(g.height * 1000) },
                        thermalRaster: thermal, cut: cutMode === 'each' || (cutMode === 'batch' && job === documents.length - 1), exactPageSize: true, silent: true, copies: 1, landscape: false,
                        printBackground: true, margins: { marginType: 'none' }
                    });
                    if (!result || !result.success) throw Error((result && result.error || 'Labels could not be sent to the printer.') +
                        (thermal ? ' ' + job + ' earlier label(s) were sent; check the printer before retrying.' : ''));
                }
                try { root.localStorage.setItem('posnic.shelf-label-printer.' + s.paper, name); root.localStorage.setItem('posnic.shelf-label-method.' + s.paper, thermal ? 'thermal' : 'driver'); } catch (_) {}
                $('#sl-status').text('Sent ' + first.amount + ' label(s) to ' + name + '. Check the printed output.');
            } else {
                if (typeof root.printJS !== 'function') throw Error(t('lang_sl_browser_unavailable', 'The browser print component is unavailable. Reload this page and try again.'));
                root.printJS({ printable: html, type: 'raw-html', style: css(s, g, true), scanStyles: false, documentTitle: t('lang_shelf_label_products', 'Shelf / product labels') });
            }
        } catch (e) { error(e); }
        finally {
            state.printing = false;
            var message = $('#sl-status').text();
            refresh();
            if (message) $('#sl-status').text(message);
        }
        return false;
    }
    async function loadPrinters(requestedMethod) {
        var printer = root.electronAPI && root.electronAPI.printer;
        var desktop = !!(printer && printer.print && printer.list);
        $('#sl-desktop-printer').prop('hidden', !desktop);
        $('#sl-browser-print-help').prop('hidden', desktop);
        var explicitMethod = ['thermal', 'driver'].includes(requestedMethod);
        $('#sl-print-method').val(explicitMethod ? requestedMethod : 'driver'); $('#sl-thermal-help').prop('hidden', requestedMethod !== 'thermal');
        if (!desktop) return;
        var paper = $('#sl-paper').val(), saved = '';
        try { saved = root.localStorage.getItem('posnic.shelf-label-printer.' + paper) || ''; } catch (_) {}
        $('#sl-printer').empty().append($('<option>').val('').text(PosnicPro.i18n.t('lang_choose_a_printer', 'Choose a printer')));
        try {
            var printers = await printer.list();
            if ($('#sl-paper').val() !== paper) return;
            printers.forEach(function (p) { $('#sl-printer').append($('<option>').val(p.name).text(p.displayName || p.name)); });
            if (printers.some(function (p) { return p.name === saved; })) $('#sl-printer').val(saved);
            try { if (!explicitMethod && paper === 'roll' && root.localStorage.getItem('posnic.shelf-label-method.' + paper) === 'thermal') { $('#sl-print-method').val('thermal'); $('#sl-thermal-help').prop('hidden', false); } } catch (_) {}
            refresh();
        } catch (_) { $('#sl-status').text(PosnicPro.i18n.t('lang_could_not_load_printers_check_the_connecti', 'Could not load printers. Check the connection and refresh printers.')); }
    }
    // Logos are shrunk to a small PNG data URL so the saved layout carries them
    // to every printer, including the label station on another computer.
    function useLogo(source, quiet) {
        var img = new root.Image();
        img.onload = function () {
            try {
                var max = 400, ratio = Math.min(1, max / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
                var canvas = root.document.createElement('canvas');
                canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio)); canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
                canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
                logoData = canvas.toDataURL('image/png');
                $('#sl-logo').prop('checked', true);
                state.furthestStep = Math.min(state.furthestStep, 1);
                refresh(true);
            } catch (_) { if (!quiet) error(Error(t('lang_sl_logo_failed', 'The logo could not be read. Upload it from this computer.'))); }
        };
        img.onerror = function () { if (!quiet) error(Error(t('lang_sl_logo_failed', 'The logo could not be read. Upload it from this computer.'))); refresh(); };
        img.src = source;
    }
    function useBranchLogo(explicit) {
        var branch = root.PosnicPro?.local?.get('branchimage') || '';
        if (!branch) { if (explicit) error(Error(t('lang_sl_logo_no_branch', 'This branch has no logo. Upload one from this computer.'))); refresh(); return; }
        useLogo(branch, !explicit);
    }
    function init() {
        if (!root.jQuery || !root.document) return;
        $(root.document).on('click', '[data-sl-step]', function () { setStep(Number(this.getAttribute('data-sl-step'))); });
        $(root.document).on('click', '#sl-next-step', function () { setStep(state.step + 1); });
        $(root.document).on('click', '#sl-back', function () { setStep(state.step - 1); });
        $(root.document).on('input change', '#view_print_lable input:not(#sl-search):not(#sl-all):not(#sl-page-all):not(#sl-category),#view_print_lable select:not(#sl-category):not(#sl-preset),#view_print_lable textarea', function () {
            if (this.id === 'sl-batch') state.manualBatch = true;
            if (this.id === 'sl-width' || this.id === 'sl-height') { $('#document_width').val(Number($('#sl-width').val()) / 25.4); $('#document_height').val(Number($('#sl-height').val()) / 25.4); }
            if (state.step === 1) state.furthestStep = 1;
            state.page = 0; refresh(true);
            if (state.step === 1 && typeof root.newBarcode === 'function') root.newBarcode();
        });
        $(root.document).on('click', '#view_print_lable .text-align,#view_print_lable .font-option', function () {
            if ($(this).hasClass('text-align')) $('#view_print_lable .text-align').removeClass('btn-primary').filter(this).addClass('btn-primary');
            else $(this).toggleClass('btn-primary');
            state.furthestStep = 1;
            if (typeof root.newBarcode === 'function') root.newBarcode();
            refresh(true);
        });
        $(root.document).on('shown.bs.modal', '#view_print_lable', function () { refresh(false); });
        $(root.document).on('hidden.bs.modal', '#view_print_lable', function () { state.token++; state.loading = false; state.bulkLoading = false; clearTimeout(searchTimer); });
        $(root.document).on('change', '#sl-all', function () { if (this.checked) loadAll(); else clear(); });
        $(root.document).on('change', '#sl-page-all', function () { cancelBulk(); var selected = this.checked; state.entries.forEach(function (e) { if (state.viewIds.includes(String(e.item._id))) e.selected = selected; }); state.furthestStep = 0; renderRows(); });
        $(root.document).on('click', '#sl-clear', clear);
        $(root.document).on('click', '#sl-apply-copies', function () { var n = Number($('#sl-copies').val()); if (!Number.isInteger(n) || n < 1 || n > 999) return error(Error(t('lang_sl_valid_copies', 'Copies must be between 1 and 999.'))); chosen().forEach(function (e) { e.copies = n; }); state.furthestStep = 0; renderRows(); });
        $(root.document).on('input', '#sl-search', function () { cancelBulk(); clearTimeout(searchTimer); searchTimer = setTimeout(function () { state.completeKey = null; loadPage(1); }, 250); });
        $(root.document).on('keydown', '#sl-search', function (e) { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(searchTimer); loadPage(1); } });
        $(root.document).on('change', '#sl-category', function () { cancelBulk(); state.completeKey = null; loadPage(1); });
        $(root.document).on('click', '#sl-product-prev,#sl-product-next', function () { loadPage(state.productPage + (this.id === 'sl-product-next' ? 1 : -1)); });
        $(root.document).on('click', '#sl-prev,#sl-next', function () { state.page += this.id === 'sl-next' ? 1 : -1; refresh(); });
        $(root.document).on('click', '#sl-test', function () { print(true); });
        $(root.document).on('click', '#sl-print', function () { print(false); });
        $(root.document).on('change', '#sl-paper', function () { $('#sl-preset').val(this.value === 'a4' ? 'a4' : 'thermal80').trigger('change'); loadPrinters(); });
        $(root.document).on('click', '#sl-one-each', function () { chosen().forEach(function (e) { e.copies = 1; }); $('#sl-from').val(1); state.page = 0; renderRows(); });
        $(root.document).on('click', '#sl-edit-products', function () { setStep(0); renderRows(); });
        $(root.document).on('change', '#sl-preset', function () {
            var preset = presets[this.value];
            if (!preset) { choiceCards(); $('#sl-width').trigger('focus'); return; }
            ['paper', 'width', 'height', 'margin', 'gap'].forEach(function (field) { if (preset[field] !== undefined) $('#sl-' + field).val(preset[field]); });
            $('#sl-start').val(1);
            $('#document_width').val(preset.width / 25.4); $('#document_height').val(preset.height / 25.4);
            state.page = 0; state.furthestStep = 1;
            refresh(true);
        });
        $(root.document).on('click', '#sl-refresh-printers', loadPrinters);
        $(root.document).on('change', '#sl-code-kind', function () { $('#sl-show-barcode').prop('checked', this.value === 'barcode'); refresh(true); });
        $(root.document).on('change', '#sl-show-barcode', function () { $('#sl-code-kind').val(this.checked ? 'barcode' : 'none'); refresh(true); });
        $(root.document).on('change', '#sl-print-method', function () { $('#sl-thermal-help').prop('hidden', this.value !== 'thermal'); try { root.localStorage.setItem('posnic.shelf-label-method.' + $('#sl-paper').val(), this.value); } catch (_) {} refresh(true); });
        $(root).on('resize', function () { if (state.step > 0) refresh(false); });
        $(root.document).on('change', '#sl-logo-file', function () {
            var file = this.files && this.files[0]; this.value = '';
            if (!file) return;
            if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) return error(Error(t('lang_sl_logo_type', 'Choose a PNG, JPG, WEBP or GIF image.')));
            var reader = new root.FileReader();
            reader.onload = function () { useLogo(String(reader.result)); };
            reader.readAsDataURL(file);
        });
        $(root.document).on('click', '#sl-logo-branch', function () { useBranchLogo(true); });
        $(root.document).on('click', '#sl-logo-remove', function () { logoData = ''; $('#sl-logo').prop('checked', false); refresh(true); });
        $(root.document).on('change', '#sl-logo', function () { if (this.checked && !logoData) useBranchLogo(false); });
    }
    init();
    return { geometry: geometry, count: count, slots: slots, css: css, label: label, sheet: sheet, normalizeLayout: normalizeLayout, serializeLayout: serializeLayout, inlinePhotos: inlinePhotos, open: open, print: print, refresh: refresh };
});
