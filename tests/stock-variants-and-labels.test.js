const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');

const stockHtml = fs.readFileSync('frontend/stock.html', 'utf8');

function setupStock({ autoPrintLabels = false, itemOverride = {} } = {}) {
    const calls = [];
    const baseItem = {
        id: '64a000000000000000001111',
        name: 'Camisa Lisa',
        price: 15000,
        quantity: 5000,
        tracked: true,
        quantityScale: 1,
        unit: 'pieza',
        revision: 'a'.repeat(64),
        familyId: '',
        familyName: '',
        familyAxis: '',
        ...itemOverride
    };

    const dom = new JSDOM(stockHtml, {
        runScripts: 'dangerously',
        url: 'https://posnic.test/stock.html',
        beforeParse(w) {
            w.localStorage.setItem('language_code', 'es');
            w.scrollTo = () => {};
            w.crypto = {
                getRandomValues(arr) {
                    for (let i = 0; i < arr.length; i++) arr[i] = i + 1;
                    return arr;
                }
            };
            w.fetch = async (url, init) => {
                const path = String(url).replace(/^https?:\/\/[^/]+\//, '');
                const body = init && init.body ? JSON.parse(init.body) : null;
                calls.push({ path, method: (init && init.method) || 'GET', body });

                let payload = {};
                if (path.startsWith('mobile/v1/inventory/catalogue')) {
                    payload = {
                        shopId: 'shop1',
                        branchId: 'branch1',
                        staffId: 'user1',
                        autoPrintLabels,
                        rows: [baseItem],
                        next: null
                    };
                } else if (path === 'items/family/variants') {
                    payload = {
                        status: true,
                        data: {
                            variant_group_id: '64a000000000000000002222',
                            created: ['64a000000000000000003333'],
                            labelPrintJob: body && body.print_labels ? { queued: true, totalLabels: 4, jobIds: ['j1'] } : { queued: false, totalLabels: 0, jobIds: [] }
                        }
                    };
                } else if (path === 'mobile/v1/inventory/operations') {
                    payload = {
                        id: body.id,
                        operationId: 'f'.repeat(64),
                        mode: body.mode,
                        state: 'prepared',
                        approvalRequired: false
                    };
                } else if (path.endsWith('/confirm')) {
                    const lastOp = [...calls].reverse().find((c) => c.path === 'mobile/v1/inventory/operations');
                    const printed = !!(lastOp && lastOp.body && lastOp.body.printLabels);
                    payload = {
                        state: 'complete',
                        labelPrintJob: printed ? { queued: true, totalLabels: 6, jobIds: ['j2'] } : undefined
                    };
                }

                return {
                    ok: true,
                    status: 200,
                    headers: { get: () => null },
                    json: async () => payload
                };
            };
        }
    });
    const w = dom.window;

    return { dom, w, calls };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 40));

test('stock.html allows adding a variant to an existing standalone item and sends label print signal', async () => {
    const { dom, w, calls } = setupStock({ autoPrintLabels: true });
    try {
        await flush();
        const itemBtn = w.document.querySelector('#list .item');
        assert.ok(itemBtn, 'item row rendered');
        itemBtn.click();

        const addVarBtn = w.document.querySelector('.sheet .add-variant');
        assert.ok(addVarBtn, 'Add variant button appears even for standalone items without familyId');
        addVarBtn.click();

        const sheet = w.document.querySelector('.sheet');
        const inputs = sheet.querySelectorAll('input');
        // Inputs order for standalone: axis, baseValue, newValues, price, openingQty, printChk, multInput
        inputs[0].value = 'Color';
        inputs[1].value = 'Blanca';
        inputs[2].value = 'Negra';
        inputs[2].dispatchEvent(new w.Event('input'));
        inputs[3].value = '150';
        inputs[4].value = '2';
        inputs[4].dispatchEvent(new w.Event('input'));
        assert.equal(inputs[5].checked, true);
        inputs[6].value = '2';
        inputs[6].dispatchEvent(new w.Event('input'));

        const saveBtn = Array.from(sheet.querySelectorAll('button')).find((b) => /Agregar variantes/i.test(b.textContent));
        saveBtn.click();
        await flush();

        const req = calls.find((c) => c.path === 'items/family/variants');
        assert.ok(req, 'posted to items/family/variants');
        assert.equal(req.body.base_item_id, '64a000000000000000001111');
        assert.equal(req.body.variant_axis, 'Color');
        assert.equal(req.body.base_variant_value, 'Blanca');
        assert.equal(req.body.print_labels, true);
        assert.equal(req.body.labels_per_unit, 2);
        assert.equal(req.body.items[0].variant_value, 'Negra');
        assert.equal(req.body.items[0].available_quantity, 2);
        assert.match(w.document.querySelector('.toast').textContent, /4 etiqueta/);
    } finally {
        dom.window.close();
    }
});

test('stock.html sends label print signal on positive stock adjustments and hides it on negative adjustments', async () => {
    const { dom, w, calls } = setupStock({ autoPrintLabels: true });
    try {
        await flush();
        w.document.querySelector('#list .item').click();
        const sheet = w.document.querySelector('.sheet');
        const stepperInput = sheet.querySelector('.stepper input');
        const chk = sheet.querySelector('.check input[type="checkbox"]');
        assert.ok(chk, 'label print checkbox present in stock adjustment sheet');
        assert.equal(chk.closest('div').hidden, true, 'hidden when count has 0 delta');

        // Count up from 5 to 8 (+3 positive delta)
        stepperInput.value = '8';
        stepperInput.dispatchEvent(new w.Event('input'));
        assert.equal(chk.closest('div').hidden, false, 'shown when count increases stock');

        // Switch to damage -> hidden
        const modes = sheet.querySelectorAll('.modes button');
        modes[2].click();
        assert.equal(chk.closest('div').hidden, true, 'hidden on damage mode');

        // Switch to receive -> shown, set +3 with multiplier 2
        modes[1].click();
        stepperInput.value = '3';
        stepperInput.dispatchEvent(new w.Event('input'));
        assert.equal(chk.closest('div').hidden, false, 'shown on receive mode');
        const multInput = chk.closest('div').querySelector('input[type="number"]');
        multInput.value = '2';
        multInput.dispatchEvent(new w.Event('input'));

        const saveBtn = Array.from(sheet.querySelectorAll('button')).find((b) => b.textContent === 'Guardar');
        saveBtn.click();
        await flush();

        const op = calls.find((c) => c.path === 'mobile/v1/inventory/operations');
        assert.ok(op, 'prepared inventory operation');
        assert.equal(op.body.mode, 'receive');
        assert.equal(op.body.printLabels, true);
        assert.equal(op.body.labelsPerUnit, 2);
        assert.match(w.document.querySelector('.toast').textContent, /6 etiqueta/);
    } finally {
        dom.window.close();
    }
});
