/* Thermal label receiver station for stock.html print signals. */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PosnicLabelStation = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';

  var WORDS = {
    es: {
      title: 'Estación de etiquetas',
      panel: 'Panel',
      loginNeeded: 'Inicia sesión para usar la estación de etiquetas.',
      login: 'Iniciar sesión',
      loginBack: 'Después vuelve a esta página.',
      listening: 'Escuchando señales',
      paused: 'Pausado',
      offline: 'Sin conexión',
      connecting: 'Conectando…',
      pauseBtn: 'Pausar',
      resumeBtn: 'Reanudar',
      checkNow: 'Buscar ahora',
      reloadFormat: 'Recargar formato',
      testPrint: 'Imprimir prueba',
      policyOff: 'El envío automático desde stock.html está desactivado en la configuración de Inventario.',
      policyEnable: 'Activar envío automático',
      policyEnabled: 'Envío automático activado.',
      printerSection: 'Impresora en esta computadora',
      printerLabel: 'Impresora',
      choosePrinter: 'Elige una impresora',
      methodLabel: 'Método de impresión',
      methodDriver: 'Controlador de impresora (A4 o etiquetas)',
      methodThermal: 'Impresora térmica 80 mm (ESC/POS)',
      cutLabel: 'Corte automático',
      cutEach: 'Cortar después de cada etiqueta',
      cutBatch: 'Cortar al final del lote',
      cutNone: 'Sin corte',
      refreshPrinters: 'Actualizar impresoras',
      browserHelp: 'En navegador web se usará el diálogo de impresión del sistema con tu impresora térmica predeterminada. Para imprimir sin diálogo usa Chrome con --kiosk-printing o abre esta página desde Posnic Desktop.',
      formatSection: 'Formato guardado (módulo de etiquetas)',
      paperRoll: 'Rollo térmico',
      paperA4: 'Hoja A4',
      codeBarcode: 'Código de barras',
      codeQr: 'Código QR',
      codeNone: 'Sin código',
      jobsSection: 'Trabajos de impresión recientes',
      noJobs: 'Aún no hay etiquetas en cola ni impresas recientemente.',
      reprint: 'Reimprimir',
      dismiss: 'Descartar',
      labelsWord: 'etiquetas',
      productsWord: 'productos',
      printedOk: 'Impreso: {label} ({n} etiquetas)',
      printErr: 'Error al imprimir {label}: {err}',
      choosePrinterErr: 'Elige una impresora antes de imprimir.',
      thermalWidthErr: 'Para impresora térmica ESC/POS 80 mm elige Rollo térmico y ancho de hasta 72 mm.',
      statusQueued: 'En cola',
      statusPrinting: 'Imprimiendo',
      statusDone: 'Impreso',
      statusAttention: 'Requiere atención',
      statusFailed: 'Error',
      branchLabel: 'Sucursal',
      testSampleName: 'Producto de prueba',
      networkErr: 'Sin conexión con el servidor.',
      printJsUnavailable: 'El componente de impresión del navegador no está disponible. Recarga la página.',
    },
    en: {
      title: 'Thermal Label Station',
      panel: 'Dashboard',
      loginNeeded: 'Sign in to use the thermal label station.',
      login: 'Sign in',
      loginBack: 'Then come back to this page.',
      listening: 'Listening live',
      paused: 'Paused',
      offline: 'Offline',
      connecting: 'Connecting…',
      pauseBtn: 'Pause',
      resumeBtn: 'Resume',
      checkNow: 'Check now',
      reloadFormat: 'Reload format',
      testPrint: 'Print test label',
      policyOff: 'Automatic sending from stock.html is currently off in Inventory settings.',
      policyEnable: 'Enable automatic sending',
      policyEnabled: 'Automatic sending enabled.',
      printerSection: 'Printer on this computer',
      printerLabel: 'Printer',
      choosePrinter: 'Choose a printer',
      methodLabel: 'Print method',
      methodDriver: 'Printer driver (A4 or label printer)',
      methodThermal: '80 mm receipt printer (ESC/POS)',
      cutLabel: 'Automatic cutting',
      cutEach: 'Cut after each label',
      cutBatch: 'Cut after the batch',
      cutNone: 'No cut',
      refreshPrinters: 'Refresh printers',
      browserHelp: 'In a web browser, printing uses the system print dialog with your default thermal printer. For unattended silent printing, launch Chrome with --kiosk-printing or open this page from Posnic Desktop.',
      formatSection: 'Saved format (shelf label module)',
      paperRoll: 'Label roll',
      paperA4: 'A4 sheet',
      codeBarcode: 'Barcode',
      codeQr: 'QR code',
      codeNone: 'None',
      jobsSection: 'Recent print jobs',
      noJobs: 'No queued or recent label jobs yet.',
      reprint: 'Reprint',
      dismiss: 'Dismiss',
      labelsWord: 'labels',
      productsWord: 'products',
      printedOk: 'Printed: {label} ({n} labels)',
      printErr: 'Print failed for {label}: {err}',
      choosePrinterErr: 'Choose a printer before printing.',
      thermalWidthErr: 'For the 80 mm ESC/POS printer, use Label roll and width up to 72 mm.',
      statusQueued: 'Queued',
      statusPrinting: 'Printing',
      statusDone: 'Printed',
      statusAttention: 'Needs attention',
      statusFailed: 'Failed',
      branchLabel: 'Branch',
      testSampleName: 'Sample product',
      networkErr: 'Cannot reach the server.',
      printJsUnavailable: 'Browser print component unavailable. Reload the page.',
    },
  };

  function resolveLang() {
    var saved = '';
    try { saved = (root.localStorage.getItem('language_code') || '').toLowerCase(); } catch (_) {}
    var nav = (root.navigator && root.navigator.language || 'es').toLowerCase();
    var code = saved || nav;
    return code.indexOf('es') === 0 ? 'es' : 'en';
  }

  function pickSavedLayout(remoteLayout, localLayout) {
    if (remoteLayout && !localLayout) return remoteLayout;
    if (localLayout && !remoteLayout) return localLayout;
    if (!remoteLayout && !localLayout) return null;
    var rAt = Number(remoteLayout.updatedAt) || 0;
    var lAt = Number(localLayout.updatedAt) || 0;
    return rAt >= lAt ? remoteLayout : localLayout;
  }

  function normalizeJobEntries(entries) {
    if (!Array.isArray(entries)) return [];
    return entries
      .filter(function (e) { return e && e.item && Number(e.copies) > 0; })
      .map(function (e) {
        return {
          item: e.item,
          copies: Math.min(999, Math.max(1, Math.round(Number(e.copies) || 1))),
        };
      });
  }

  function boot() {
    var doc = root.document;
    if (!doc || !doc.getElementById('ls-app')) return null;

    var lang = resolveLang();
    doc.documentElement.lang = lang;
    function t(key, vars) {
      var s = (WORDS[lang] && WORDS[lang][key]) || WORDS.en[key] || key;
      if (vars) Object.keys(vars).forEach(function (k) { s = s.split('{' + k + '}').join(vars[k]); });
      return s;
    }
    doc.querySelectorAll('[data-w]').forEach(function (el) { el.textContent = t(el.getAttribute('data-w')); });
    doc.title = 'Posnic · ' + t('title');

    var API = root.location.protocol.indexOf('http') === 0 ? root.location.origin + '/' : 'http://localhost:5555/';
    var csrf = null;
    var stationId = '';
    try {
      stationId = root.localStorage.getItem('posnic.label-station.id') || '';
      if (!stationId) {
        stationId = 'station-' + Math.random().toString(36).slice(2, 10);
        root.localStorage.setItem('posnic.label-station.id', stationId);
      }
    } catch (_) {
      stationId = 'station-browser';
    }

    var state = {
      active: true,
      sseConnected: false,
      config: null,
      layout: null,
      printing: false,
      claiming: false,
      claimPending: false,
      eventSource: null,
      pollTimer: null,
    };

    function $(id) { return doc.getElementById(id); }
    function el(tag, cls, text) {
      var n = doc.createElement(tag);
      if (cls) n.className = cls;
      if (text != null) n.textContent = text;
      return n;
    }

    var toastTimer;
    function toast(msg, kind) {
      var old = doc.querySelector('.toast');
      if (old) old.remove();
      var n = el('div', 'toast ' + (kind || ''), msg);
      n.setAttribute('role', 'status');
      doc.body.appendChild(n);
      clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { n.remove(); }, 4000);
    }

    function api(path, method, body) {
      var headers = { Accept: 'application/json' };
      try {
        var branch = root.localStorage.getItem('branch_id_set');
        if (branch) headers['X-Branch-Id'] = branch;
      } catch (_) {}
      if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
        if (csrf) headers['X-XSRF-TOKEN'] = csrf;
      }
      var clean = path.replace(/^\//, '');
      return root.fetch(API + clean, {
        method: method || (body === undefined ? 'GET' : 'POST'),
        credentials: 'include',
        headers: headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      }).catch(function () {
        throw new Error(t('networkErr'));
      }).then(function (res) {
        var tok = res.headers.get('X-CSRF-TOKEN');
        if (tok) csrf = tok;
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (res.status === 401) {
            $('view-login').hidden = false;
            $('ls-app').hidden = true;
            root.location.replace('login.html?next=label-station.html&relogin=1');
            throw new Error(t('loginNeeded'));
          }
          if (!res.ok || (data && data.type === 'error') || (data && data.status === false)) {
            throw new Error((data && data.message) || (data && data.error && data.error.message) || t('networkErr'));
          }
          return data.data !== undefined ? data.data : data;
        });
      });
    }

    function hasDesktopPrinter() {
      var p = root.electronAPI && root.electronAPI.printer;
      return !!(p && typeof p.print === 'function' && typeof p.list === 'function');
    }

    function readLocalLayout() {
      try {
        return JSON.parse(root.localStorage.getItem('posnic.shelf-label-layout') || 'null');
      } catch (_) {
        return null;
      }
    }

    function activeSettings(payload) {
      var ctx = {
        branchName: (payload && payload.branchName) || (state.config && state.config.branchName) || '',
        currencySign: (payload && payload.currencySign) != null ? payload.currencySign : ((state.config && state.config.currencySign) || ''),
        printedDate: new Date().toLocaleDateString(),
      };
      var chosen = pickSavedLayout(state.config && state.config.layout, readLocalLayout());
      state.layout = chosen;
      return root.PosnicShelfLabels.normalizeLayout(chosen, ctx);
    }

    function renderConnectionPill() {
      var pill = $('ls-conn-pill');
      var toggle = $('ls-toggle');
      if (!state.active) {
        pill.className = 'pill warn';
        pill.textContent = t('paused');
        toggle.textContent = t('resumeBtn');
      } else if (state.sseConnected) {
        pill.className = 'pill ok';
        pill.textContent = t('listening');
        toggle.textContent = t('pauseBtn');
      } else {
        pill.className = 'pill warn';
        pill.textContent = t('connecting');
        toggle.textContent = t('pauseBtn');
      }
    }

    function renderFormatPreview() {
      try {
        var s = activeSettings();
        var g = root.PosnicShelfLabels.geometry(s);
        var codeLabel = s.codeKind === 'qr' ? t('codeQr') : (s.codeKind === 'none' ? t('codeNone') : t('codeBarcode') + ' (' + s.format + ')');
        var paperLabel = s.paper === 'a4' ? t('paperA4') : t('paperRoll');
        $('ls-format-summary').textContent = paperLabel + ' · ' + s.width + ' × ' + s.height + ' mm · ' + codeLabel;

        var sampleItem = {
          _id: 'sample',
          name: t('testSampleName'),
          barcode_id: '7501000000011',
          sku: 'SKU-001',
          label_price: 25,
          label_currency_digits: (state.config && state.config.currencyDigits) ?? 2,
        };
        var sampleS = Object.assign({}, s, { paper: 'roll', previewPaper: s.paper });
        var sampleG = root.PosnicShelfLabels.geometry(sampleS);
        var page = root.PosnicShelfLabels.sheet(doc, [sampleItem], sampleS, root.JsBarcode);
        var allCss = root.PosnicShelfLabels.css(sampleS, sampleG);
        var scoped = allCss.slice(allCss.indexOf('.sl-sheet')).replace(/(^|})(\.sl-[^{]+)/g, '$1#ls-sample $2');
        var host = $('ls-sample');
        host.innerHTML = '';
        var style = doc.createElement('style');
        style.textContent = scoped;
        host.appendChild(style);
        host.appendChild(page);
      } catch (e) {
        $('ls-format-summary').textContent = e.message || String(e);
      }
    }

    async function loadPrinters() {
      var desktop = hasDesktopPrinter();
      $('ls-desktop-printer').hidden = !desktop;
      $('ls-browser-help').hidden = desktop;
      if (!desktop) return;
      var s = activeSettings();
      var paper = s.paper || 'roll';
      var savedPrinter = '', savedMethod = '';
      try {
        savedPrinter = root.localStorage.getItem('posnic.shelf-label-printer.' + paper) || '';
        savedMethod = root.localStorage.getItem('posnic.shelf-label-method.' + paper) || s.printMethod || 'driver';
      } catch (_) {}
      $('ls-method').value = ['thermal', 'driver'].includes(savedMethod) ? savedMethod : 'driver';
      $('ls-cut').value = s.cutMode || 'each';
      $('ls-cut-wrap').hidden = $('ls-method').value !== 'thermal';
      var select = $('ls-printer');
      select.innerHTML = '';
      var defOpt = el('option', null, t('choosePrinter'));
      defOpt.value = '';
      select.appendChild(defOpt);
      try {
        var printers = await root.electronAPI.printer.list();
        printers.forEach(function (p) {
          var opt = el('option', null, p.displayName || p.name);
          opt.value = p.name;
          select.appendChild(opt);
        });
        if (printers.some(function (p) { return p.name === savedPrinter; })) {
          select.value = savedPrinter;
        }
      } catch (e) {
        toast(e.message || 'Could not load printers', 'bad');
      }
    }

    async function printEntries(rawEntries, payload, title) {
      var entries = normalizeJobEntries(rawEntries);
      if (!entries.length) return;
      var s = activeSettings(payload);
      var g = root.PosnicShelfLabels.geometry(s);
      if (s.photo) {
        entries = await root.PosnicShelfLabels.inlinePhotos(entries, doc, root.fetch, root.FileReader);
      }
      var total = root.PosnicShelfLabels.count(entries);
      var desktop = hasDesktopPrinter();

      if (desktop) {
        var printerName = $('ls-printer').value;
        if (!printerName) throw new Error(t('choosePrinterErr'));
        var thermal = $('ls-method').value === 'thermal';
        var cutMode = $('ls-cut').value || s.cutMode || 'each';
        if (thermal && (s.paper !== 'roll' || s.width > 72)) {
          throw new Error(t('thermalWidthErr'));
        }
        try {
          root.localStorage.setItem('posnic.shelf-label-printer.' + s.paper, printerName);
          root.localStorage.setItem('posnic.shelf-label-method.' + s.paper, thermal ? 'thermal' : 'driver');
        } catch (_) {}

        for (var start = 1; start <= total; start += 2000) {
          var batchAmount = Math.min(2000, total - start + 1);
          var first = root.PosnicShelfLabels.slots(entries, g, 0, start, batchAmount);
          var docs = [];
          if (thermal) {
            for (var p = 0; p < first.pages; p++) {
              var labelHtml = root.PosnicShelfLabels.sheet(doc, root.PosnicShelfLabels.slots(entries, g, p, start, batchAmount).cells, s, root.JsBarcode).outerHTML;
              docs.push('<div class="rd-document" data-receipt-design="80" style="width:72mm;margin:0">' + labelHtml + '</div>');
            }
          } else {
            var html = '';
            for (var p2 = 0; p2 < first.pages; p2++) {
              html += root.PosnicShelfLabels.sheet(doc, root.PosnicShelfLabels.slots(entries, g, p2, start, batchAmount).cells, s, root.JsBarcode).outerHTML;
            }
            docs.push(html);
          }
          for (var j = 0; j < docs.length; j++) {
            var res = await root.electronAPI.printer.print(
              '<!doctype html><html><head><meta charset="utf-8"><style>' + root.PosnicShelfLabels.css(s, g) + '</style></head><body>' + docs[j] + '</body></html>',
              {
                printerName: printerName,
                pageSize: thermal ? '80mm' : { width: Math.round(g.width * 1000), height: Math.round(g.height * 1000) },
                thermalRaster: thermal,
                cut: cutMode === 'each' || (cutMode === 'batch' && j === docs.length - 1),
                exactPageSize: true,
                silent: true,
                copies: 1,
                landscape: false,
                printBackground: true,
                margins: { marginType: 'none' },
              }
            );
            if (!res || !res.success) throw new Error((res && res.error) || 'Printer error');
          }
        }
        return total;
      }

      if (typeof root.printJS !== 'function') throw new Error(t('printJsUnavailable'));
      var fullHtml = '';
      for (var from = 1; from <= total; from += 2000) {
        var amt = Math.min(2000, total - from + 1);
        var info = root.PosnicShelfLabels.slots(entries, g, 0, from, amt);
        for (var pg = 0; pg < info.pages; pg++) {
          fullHtml += root.PosnicShelfLabels.sheet(doc, root.PosnicShelfLabels.slots(entries, g, pg, from, amt).cells, s, root.JsBarcode).outerHTML;
        }
      }
      root.printJS({
        printable: fullHtml,
        type: 'raw-html',
        style: root.PosnicShelfLabels.css(s, g, true),
        scanStyles: false,
        documentTitle: title || t('title'),
      });
      return total;
    }

    function statusBadge(status) {
      var map = {
        queued: ['warn', t('statusQueued')],
        printing: ['warn', t('statusPrinting')],
        done: ['ok', t('statusDone')],
        needs_attention: ['bad', t('statusAttention')],
        failed: ['bad', t('statusFailed')],
      };
      var pair = map[status] || ['warn', status];
      return el('span', 'pill ' + pair[0], pair[1]);
    }

    function renderJobs(jobs) {
      var host = $('ls-jobs');
      host.innerHTML = '';
      if (!jobs || !jobs.length) {
        host.appendChild(el('p', 'muted', t('noJobs')));
        return;
      }
      jobs.forEach(function (job) {
        var row = el('div', 'job-row');
        var info = el('div', 'job-info');
        var top = el('div', 'job-top');
        top.appendChild(el('strong', null, job.label || t('title')));
        top.appendChild(statusBadge(job.status));
        info.appendChild(top);
        var metaParts = [
          job.totalLabels + ' ' + t('labelsWord'),
          job.productCount + ' ' + t('productsWord'),
          job.createdAt ? new Date(job.createdAt).toLocaleString() : '',
          job.createdBy || '',
        ].filter(Boolean);
        info.appendChild(el('div', 'muted', metaParts.join(' · ')));
        if (job.lastError && job.lastError !== 'Dismissed by operator') {
          info.appendChild(el('div', 'err-text', job.lastError));
        }
        row.appendChild(info);

        var actions = el('div', 'job-actions');
        var reprintBtn = el('button', 'btn secondary sm', t('reprint'));
        reprintBtn.type = 'button';
        reprintBtn.addEventListener('click', function () {
          reprintBtn.disabled = true;
          api('items/shelfLabelJobs/' + encodeURIComponent(job.id) + '/reprint', 'POST', {})
            .then(function () { return claimAndPrint(); })
            .catch(function (e) { toast(e.message, 'bad'); })
            .finally(function () { reprintBtn.disabled = false; });
        });
        actions.appendChild(reprintBtn);

        if (job.status === 'queued' || job.status === 'needs_attention') {
          var dismissBtn = el('button', 'btn secondary sm', t('dismiss'));
          dismissBtn.type = 'button';
          dismissBtn.addEventListener('click', function () {
            dismissBtn.disabled = true;
            api('items/shelfLabelJobs/' + encodeURIComponent(job.id) + '/dismiss', 'POST', {})
              .then(refreshJobs)
              .catch(function (e) { toast(e.message, 'bad'); });
          });
          actions.appendChild(dismissBtn);
        }
        row.appendChild(actions);
        host.appendChild(row);
      });
    }

    function refreshJobs() {
      return api('items/shelfLabelJobs/recent?limit=20', 'GET')
        .then(function (data) { renderJobs((data && data.jobs) || []); })
        .catch(function () {});
    }

    async function claimAndPrint() {
      if (!state.active) return;
      if (state.claiming) {
        state.claimPending = true;
        return;
      }
      state.claiming = true;
      try {
        do {
          state.claimPending = false;
          var data = await api('items/shelfLabelJobs/claim', 'POST', { stationId: stationId, limit: 5 });
          var jobs = (data && data.jobs) || [];
          for (var i = 0; i < jobs.length; i++) {
            var job = jobs[i];
            try {
              var count = await printEntries(job.payload && job.payload.entries, job.payload, job.label);
              await api('items/shelfLabelJobs/finish', 'POST', { id: job.id, ok: true });
              toast(t('printedOk', { label: job.label || '', n: count || 0 }), 'ok');
            } catch (err) {
              await api('items/shelfLabelJobs/finish', 'POST', {
                id: job.id,
                ok: false,
                error: err && err.message ? err.message : 'Print failed',
              }).catch(function () {});
              toast(t('printErr', { label: job.label || '', err: (err && err.message) || '' }), 'bad');
            }
          }
          await refreshJobs();
        } while (state.claimPending && state.active);
      } catch (e) {
        if (e && e.message && e.message !== t('loginNeeded')) {
          toast(e.message, 'bad');
        }
      } finally {
        state.claiming = false;
      }
    }

    function startEvents() {
      if (state.eventSource || typeof root.EventSource === 'undefined') return;
      try {
        var es = new root.EventSource(API + 'events');
        state.eventSource = es;
        es.onopen = function () {
          state.sseConnected = true;
          renderConnectionPill();
          if (state.active) claimAndPrint();
        };
        es.onerror = function () {
          state.sseConnected = false;
          renderConnectionPill();
        };
        es.onmessage = function (msg) {
          var ev;
          try { ev = JSON.parse(msg.data); } catch (_) { return; }
          if (!ev || ev.type !== 'print' || ev.kind !== 'shelf_label') return;
          if (state.config && state.config.branchId && ev.branchId && String(ev.branchId) !== String(state.config.branchId)) return;
          if (state.active) claimAndPrint();
        };
      } catch (_) {}
      clearInterval(state.pollTimer);
      state.pollTimer = setInterval(function () {
        if (state.active) claimAndPrint();
      }, 25000);
    }

    function loadConfig() {
      return api('items/shelfLabelConfig', 'GET').then(function (cfg) {
        state.config = cfg;
        $('view-login').hidden = true;
        $('ls-app').hidden = false;
        $('ls-branch').textContent = t('branchLabel') + ': ' + (cfg.branchName || '—');
        $('ls-policy-banner').hidden = !!cfg.autoPrintLabels;
        $('ls-policy-enable').hidden = !cfg.canManagePolicy;
        renderFormatPreview();
        return loadPrinters();
      });
    }

    $('ls-toggle').addEventListener('click', function () {
      state.active = !state.active;
      renderConnectionPill();
      if (state.active) claimAndPrint();
    });
    $('ls-check').addEventListener('click', function () {
      if (!state.active) { state.active = true; renderConnectionPill(); }
      claimAndPrint();
    });
    $('ls-reload-format').addEventListener('click', function () {
      loadConfig().then(function () { toast(t('reloadFormat'), 'ok'); }).catch(function (e) { toast(e.message, 'bad'); });
    });
    $('ls-test').addEventListener('click', function () {
      var sample = [{
        item: {
          _id: 'test',
          name: t('testSampleName'),
          barcode_id: '7501000000011',
          sku: 'TEST-001',
          label_price: 25,
          label_currency_digits: (state.config && state.config.currencyDigits) ?? 2,
        },
        copies: 1,
      }];
      printEntries(sample, state.config, t('testPrint'))
        .then(function () { toast(t('printedOk', { label: t('testPrint'), n: 1 }), 'ok'); })
        .catch(function (e) { toast(e.message, 'bad'); });
    });
    $('ls-policy-enable').addEventListener('click', function () {
      var btn = $('ls-policy-enable');
      btn.disabled = true;
      api('items/shelfLabelPolicy', 'POST', { autoPrintLabels: true })
        .then(function () {
          toast(t('policyEnabled'), 'ok');
          return loadConfig();
        })
        .catch(function (e) { toast(e.message, 'bad'); })
        .finally(function () { btn.disabled = false; });
    });
    $('ls-refresh-printers').addEventListener('click', loadPrinters);
    $('ls-printer').addEventListener('change', function () {
      var s = activeSettings();
      try { root.localStorage.setItem('posnic.shelf-label-printer.' + s.paper, this.value); } catch (_) {}
    });
    $('ls-method').addEventListener('change', function () {
      $('ls-cut-wrap').hidden = this.value !== 'thermal';
      var s = activeSettings();
      try { root.localStorage.setItem('posnic.shelf-label-method.' + s.paper, this.value); } catch (_) {}
    });

    renderConnectionPill();
    loadConfig()
      .then(function () {
        startEvents();
        return refreshJobs();
      })
      .catch(function (e) {
        if (e && e.message !== t('loginNeeded')) toast(e.message, 'bad');
      });
  }

  boot();
  return { pickSavedLayout: pickSavedLayout, normalizeJobEntries: normalizeJobEntries };
});
