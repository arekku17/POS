PosnicPro.registers = {
    // Cash Register lives under Config > Modules now (user call): the old
    // #/registers route lands on Config with the Cash Register pane active.
    showDataTablePage: function () {
        PosnicPro.settings.showDataTablePage();
        $('#v-pills-cashregister-tab').click();
        PosnicPro.registers.paneInit();
    },
    paneInit: function () {
        PosnicPro.users.registerMenuDetails();
        PosnicPro.registers.renderOverview();
    },
    /*
     * The branch's registers and who holds each, at a glance - the page used
     * to show NOTHING unless you were mid-open or mid-close. Reuses the
     * annotated register list; pass data when a caller already fetched it.
     */
    renderOverview: function (data) {
        var paint = function (d) {
            var rows = (d && d.register_data) || [];
            PosnicPro.registers._overviewRows = rows;
            $('#register_overview_branch').text(
                PosnicPro.local.get('branchname') ? ' — ' + PosnicPro.local.get('branchname') : '');
            var html = '';
            for (var i = 0; i < rows.length; i++) {
                var r = rows[i];
                var status, action = '';
                if (r.in_use && r.in_use_by_me) {
                    status = '<span class="badge badge-success"><lang class="lang_open_your_session">Open, your session</lang></span>';
                    // Resume covers the browser that lost its local session
                    // record; when the session is already live here the
                    // details below the table are the whole story.
                    if (r.resume_required !== false || PosnicPro.local.get('userRegisterStatus') !== 'Open') {
                        action = '<button type="button" class="btn btn-primary btn-sm register-open-btn" data-idx="' + i + '"><i class="feather icon-unlock"></i> <lang class="lang_cash_resume">Resume</lang></button>';
                    }
                } else if (r.in_use) {
                    status = '<span class="badge badge-warning">Open, ' +
                        $('<span>').text(r.in_use_by || 'another till').html() + '</span>';
                } else {
                    status = '<span class="badge badge-light"><lang class="lang_closed">Closed</lang></span>';
                    action = '<button type="button" class="btn btn-primary btn-sm register-open-btn" data-idx="' + i + '"><i class="feather icon-unlock"></i> <lang class="lang_registeredopen">Open Register</lang></button>';
                }
                html += '<tr><td>' + (i + 1) + '</td><td>' +
                    $('<span>').text(r.register_name).html() + '</td><td>' + status +
                    '</td><td class="text-right">' + action + '</td></tr>';
            }
            if (!html) {
                html = '<tr><td colspan="4" class="text-muted"><lang class="lang_no_registers_configured_for_this_branch_ad">No registers configured for this branch - add them in Settings &gt; Branch.</lang></td></tr>';
            }
            $('#register_overview_body').html(html);
            // One register and it is the one on screen: the list says nothing new.
            $('#register_overview_row').toggle(!(rows.length === 1 && rows[0].in_use_by_me &&
                rows[0].resume_required === false && PosnicPro.local.get('userRegisterStatus') === 'Open'));
        };
        if (data && data.register_data) { paint(data); return; }
        PosnicPro.get({
            url: 'branches/userRegisterBranchSelect',
            data: { id: PosnicPro.local.get('branch_id_set') }
        }, function (response) {
            if (response.type === 'success') paint(response.data);
        }, function () { /* the page's other cards still render */ });
    },

    /* Row's Open/Resume button -> ask for the float -> open. */
    promptOpen: function (idx) {
        var r = (PosnicPro.registers._overviewRows || [])[idx];
        if (!r) return;
        PosnicPro.registers._openTarget = r;
        $('#register_open_name').text(r.register_name);
        $('#register_open_float').val('0.00');
        $('#register_open_modal').modal('show');
    },
    confirmOpen: function () {
        var r = PosnicPro.registers._openTarget;
        if (!r) return false;
        var params = {
            method: 'POST',
            url: 'registers/registerAdd',
            data: JSON.stringify({
                register_name: r.register_name,
                register_Id: r.register_id,
                opening_float: $('#register_open_float').val()
            })
        };
        PosnicPro.request(params, function (response) {
            if (response.type === 'success') {
                $('#register_open_modal').modal('hide');
                db.currentregister.put({id: '1', register_id: r.register_id,
                    register_name: r.register_name, register_status: 'open'});
                // Session locking: the server only accepts sales from the
                // session THIS open created - set every local the sale
                // payload reads, exactly like the login-path open does.
                PosnicPro.local.set('cash_register_id', response.data);
                PosnicPro.local.set('register_id', r.register_id);
                PosnicPro.local.set('register_name', r.register_name);
                PosnicPro.local.set('userRegisterStatus', 'Open');
                PosnicPro.local.set('hourAlertregister', 'false');
                $('#cash_last_close').hide();
                PosnicPro.users.registerMenuDetails();
                PosnicPro.registers.renderOverview();
                PosnicPro.alert(response.type, response.message);
            } else {
                PosnicPro.alert(response.type, response.message);
            }
        }, function (xhr) {
            var response = jQuery.parseJSON(xhr.responseText);
            PosnicPro.alert(response.type, response.message);
        });
        return false;
    },

    showDelete: function (id) {
        PosnicPro.deleteTableRowData(id, 'registers');
    },
    showDetails: function (id) {
        var loader = $(".loader-view-register");
        loader.find(".loadingSpinner:first").remove();
        PosnicPro.showViewModal('registers');
        PosnicPro.registers.viewRegister(id);
    },
    /*To display the registers details form*/
    viewRegister: function (id) {
        var loader = $(".loader-view-register");
        $("<div class='loadingSpinner'></div>").appendTo(loader);
        $('#registers_view').modal('show');
        PosnicPro.get('registers/' + id, function (response) {
            if (response.type === 'success') {
                var data = response.data;
                PosnicPro.record_id = id;
                $('#register_view_name').text(data.register_name);
                $('#register_view_amount').text(data.register_amount.toFixed(2));
                $('#register_view_branch_name').text(data.branch_name);
                $('#register_view_sale_id').text(data.sales_id);
                var updateDate = PosnicPro.convertDate(data.date);
                $('#register_view_date').text(updateDate);
                $('#register_view_created_by').text(data.created_by);
                loader.find(".loadingSpinner:first").remove();
            } else {
                PosnicPro.alert(response.type, response.message);
            }
        });

    },
    deleteSelectedRegisters: function () {
        PosnicPro.deleteTableData(PosnicPro.registers_checkbox, 'registers');
    },

    /* The open register, on the cash screen below. */
    cashReportRegister: function (id) {
        PosnicPro.registers.desk.load(id);
    },
    goToRegister: function () {
        hasher.setHash('registers');
    },

    branchChangeCloseRegisterFormSubmit: function () {
        let registerCloseData = {
            cash_register_id: PosnicPro.local.get('cash_register_id')
        };
        let params = {
            method: 'POST',
            url: 'registers/registerClose',
            data: JSON.stringify(Object.assign(registerCloseData))
        };
        PosnicPro.request(params, function (response) {
            if (response.type === 'success') {
                db.currentregister.put({id: '1', register_id: PosnicPro.local.get('register_id'),
                    register_name: PosnicPro.local.get('register_name'), register_status: 'close'});
                let branch_id = PosnicPro.local.get('changebranchid');
                PosnicPro.local.set('cash_register_id', '');
                PosnicPro.settings.listBranchName(branch_id);
                PosnicPro.alert(response.type, response.message);
            } else {
                PosnicPro.alert(response.type, response.message);
            }
        }, function (xhr) {
            var response = jQuery.parseJSON(xhr.responseText);
            PosnicPro.alert(response.type, response.message);
        });
        return false;
    },

    registerCheckTime: function () {
        if (PosnicPro.local.get('Registerstatus') !== 'Closed' && PosnicPro.local.get('RegisterId') !== null) {
            var register_Name = PosnicPro.local.get('RegisterName');
            var register_Id = PosnicPro.local.get('RegisterId');
            var url = 'registers/registeropendateFilter';
            var params = {
                url: url,
                data: {
                    register_name: register_Name,
                    register_Id: register_Id
                }
            };
            PosnicPro.get(params, function (response) {
                if (response.type === 'success') {
                    var data = response.data;
                    var register_opendate = data.register_opendate;
                    var currentDate = moment(new Date(), "MM/DD/YYYY HH:mm:ss a");
                    var registerDate = moment(register_opendate, "MM/DD/YYYY HH:mm:ss a");
                    var hoursDiff = moment(currentDate).diff(moment(registerDate), 'hours');
                    var dayDiff = currentDate.diff(registerDate, 'day');

                    if (hoursDiff > '24') {
                        $('#register_time_track').modal('show');
                        var regsiterName = data.register_name;
                        $('.cash_register_name').html(regsiterName);
                        $('.register_day_differ').html(dayDiff);
                        $('.cash_register_date').html(PosnicPro.local.get('openDate'));
                    } else {
                        $('#register_time_track').modal('hide');
                    }
                }
            }, function (xhr) {
                var response = jQuery.parseJSON(xhr.responseText);
                PosnicPro.alert(response.type, response.message);
            });
        }
    }
};

/*
 * The cash screen: what the drawer should hold, what it holds, money in and
 * out, and the close. The server does the sum (expected cash lives in one
 * place, helpers/register-cash.js); this only draws it and saves the count.
 * Closing prints nothing.
 */
PosnicPro.registers.desk = {
    data: null,        // the open session, as the server sent it
    pieces: {},        // { 500: 3 }
    counted: null,     // null = nobody has counted yet
    _timer: null,
    _saving: null,     // the save on its way
    _dirty: false,

    t: function (key, english) { return PosnicPro.i18n.t(key, english); },
    round: function (value) { return Math.round((Number(value) || 0) * 100) / 100; },
    money: function (value) {
        var amount = PosnicPro.registers.desk.round(value);
        return (amount < 0 ? '-' : '') + (PosnicPro.local.get('currencySign') || '') +
            Math.abs(amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    },
    number: function (text) {
        var value = parseFloat(String(text || '').replace(/,/g, ''));
        return Number.isFinite(value) && value >= 0 ? value : null;
    },
    fail: function (xhr) {
        var message = '';
        try { message = JSON.parse(xhr.responseText).message; } catch (e) { /* no body: offline */ }
        PosnicPro.alert('error', message || PosnicPro.registers.desk.t('lang_cash_save_failed', 'Not saved. Check the connection and try again.'));
    },

    load: function (registerId) {
        var desk = PosnicPro.registers.desk;
        PosnicPro.get({ url: 'registers/cashRegisterOpenManual', data: { id: registerId } }, function (response) {
            if (response.type !== 'success') { return; }
            var data = response.data;
            // Keep what is being typed when the same session is read again.
            var typing = desk._dirty && desk.data && desk.data._id === data._id;
            desk.data = data;
            PosnicPro.record_id = data._id;
            PosnicPro.local.set('openDate', data.register_opendate);
            PosnicPro.local.set('cash_register_id', data._id);
            PosnicPro.local.set('register_id', registerId);
            PosnicPro.local.set('register_name', data.register_name);
            if (!typing) { desk.readCount(data); }
            desk.render();
        }, desk.fail);
    },
    readCount: function (data) {
        var desk = PosnicPro.registers.desk;
        var saved = (data.countedAmount || []).filter(function (entry) {
            return String(entry.paymenttype || '').toLowerCase() === 'cash';
        })[0];
        desk.counted = saved ? desk.round(saved.value) : null;
        desk.pieces = {};
        var total = 0;
        $.each((data.cashDenomDetail || [])[0] || {}, function (key, rows) {
            if (!Array.isArray(rows)) { return; }
            rows.forEach(function (row) {
                var count = parseInt(row.value, 10) || 0;
                if (count > 0) {
                    desk.pieces[parseFloat(row.cash)] = count;
                    total += parseFloat(row.cash) * count;
                }
            });
        });
        // A total typed by hand is not explained by old pieces.
        if (desk.counted === null || desk.round(total) !== desk.counted) { desk.pieces = {}; }
    },

    /* Notes first, coins after, biggest at the top: the way a drawer is counted. */
    groups: function () {
        var sales = PosnicPro.sales;
        var own = (sales.SaleDenomination || []).map(function (d) { return parseFloat(d.amount); })
            .filter(function (value) { return value > 0; });
        var list = own.length ? own : sales.defaultDenominations();
        Object.keys(PosnicPro.registers.desk.pieces).forEach(function (value) {
            if (list.indexOf(parseFloat(value)) === -1) { list.push(parseFloat(value)); }
        });
        list = list.filter(function (value, i) { return list.indexOf(value) === i; })
            .sort(function (a, b) { return b - a; });
        var peso = /^(MX)?\$$/.test((PosnicPro.local.get('currencySign') || '').trim());
        if (!peso) { return [{ title: '', values: list }]; }
        return [
            { title: PosnicPro.registers.desk.t('lang_cash_notes', 'Notes'), values: list.filter(function (v) { return v >= 20; }) },
            { title: PosnicPro.registers.desk.t('lang_cash_coins', 'Coins'), values: list.filter(function (v) { return v < 20; }) }
        ].filter(function (group) { return group.values.length; });
    },

    render: function () {
        var desk = PosnicPro.registers.desk;
        var data = desk.data;
        $('#cash_desk_name').text(data.register_name);
        // The device's own clock, like the movements below.
        var opened = moment(new Date(data.drawer.opened_at || NaN));
        $('#cash_desk_since').text(opened.isValid() ? opened.format('DD/MM/YYYY h:mm a') : data.register_opendate);
        $('#cash_desk_user').text(data.current_user);
        $('.cash-sign').text(PosnicPro.local.get('currencySign') || '');
        desk.renderCount();
        desk.renderMovements();
        $('#cash_breakdown').html(desk.breakdown(data.drawer) +
            desk.line(desk.t('lang_cash_should_be', 'Should be in the drawer'), data.drawer.expected, 'total'));
        var others = Object.keys(data.drawer.methods).filter(function (method) {
            return method !== 'Cash' && data.drawer.methods[method];
        }).map(function (method) { return method + ' ' + desk.money(data.drawer.methods[method]); });
        $('#cash_other_methods').text(others.length
            ? desk.t('lang_cash_not_in_drawer', 'Paid another way, not in the drawer:') + ' ' + others.join(', ') : '');
        desk.renderTotals();
    },
    line: function (label, amount, className) {
        return '<div class="' + (className || '') + '"><dt>' + $('<i>').text(label).html() + '</dt><dd>' +
            $('<i>').text(PosnicPro.registers.desk.money(amount)).html() + '</dd></div>';
    },
    breakdown: function (drawer) {
        var desk = PosnicPro.registers.desk;
        return desk.line(desk.t('lang_opening_float', 'Opening Float'), drawer.opening) +
            desk.line(desk.t('lang_cash_sales', 'Cash sales'), drawer.cash_sales) +
            desk.line(desk.t('lang_cash_in_total', 'Total in'), drawer.cash_in) +
            desk.line(desk.t('lang_cash_out_total', 'Total out'), -drawer.cash_out);
    },
    renderTotals: function () {
        var desk = PosnicPro.registers.desk;
        var expected = desk.data.drawer.expected;
        $('#cash_expected').text(desk.money(expected));
        if (!$('#cash_counted').is(':focus')) {
            $('#cash_counted').val(desk.counted === null ? '' : desk.counted.toFixed(2));
        }
        var state = desk.compare(desk.counted, expected);
        $('#cash_difference_tile').removeClass('is-ok is-short is-over').addClass(state.css);
        $('#cash_difference_label').text(state.label);
        $('#cash_difference').text(state.css ? desk.money(Math.abs(state.difference)) : '—');
    },
    compare: function (counted, expected) {
        var desk = PosnicPro.registers.desk;
        if (counted === null || counted === undefined) {
            return { css: '', label: desk.t('lang_cash_not_counted', 'Not counted yet'), difference: 0 };
        }
        var difference = desk.round(counted - expected);
        if (!difference) { return { css: 'is-ok', label: desk.t('lang_cash_balanced', 'It matches'), difference: 0 }; }
        return difference < 0
            ? { css: 'is-short', label: desk.t('lang_cash_missing', 'Missing'), difference: difference }
            : { css: 'is-over', label: desk.t('lang_cash_extra', 'Left over'), difference: difference };
    },
    renderCount: function () {
        var desk = PosnicPro.registers.desk;
        $('#cash_count_rows').html(desk.groups().map(function (group) {
            return '<div class="cash-count-group">' + (group.title ? '<h6>' + $('<i>').text(group.title).html() + '</h6>' : '') +
                group.values.map(function (value) {
                    var name = $('<i>').text((PosnicPro.local.get('currencySign') || '') + value.toLocaleString('en-US')).html();
                    return '<div class="cash-count-row" data-value="' + value + '">' +
                        '<span class="cash-count-name">' + name + '</span>' +
                        '<button type="button" class="btn btn-light" data-step="-1" tabindex="-1" aria-label="- ' + name + '">−</button>' +
                        '<input type="text" inputmode="numeric" class="form-control cash-count-input" maxlength="5" placeholder="0" aria-label="' + name + '" value="' + (desk.pieces[value] || '') + '">' +
                        '<button type="button" class="btn btn-light" data-step="1" tabindex="-1" aria-label="+ ' + name + '">+</button>' +
                        '<span class="cash-count-sum"></span></div>';
                }).join('') + '</div>';
        }).join(''));
        desk.renderSums();
    },
    renderSums: function () {
        var desk = PosnicPro.registers.desk;
        $('.cash-count-row').each(function () {
            var value = parseFloat($(this).attr('data-value'));
            var count = desk.pieces[value] || 0;
            $(this).toggleClass('has-count', count > 0)
                .find('.cash-count-sum').text(count ? desk.money(value * count) : '');
        });
    },
    renderMovements: function () {
        var desk = PosnicPro.registers.desk;
        var html = (desk.data.cashInOutDetail || []).map(function (entry, index) {
            if (!entry) { return ''; }
            var out = parseFloat(entry.cashout_amount) > 0;
            var when = entry.date ? moment(new Date(entry.date)) : null;
            var note = (out ? entry.cashout_description : entry.cashin_description) ||
                (out ? desk.t('lang_cash_out_short', 'Money out') : desk.t('lang_cash_in_short', 'Money in'));
            var detail = [when && when.isValid() ? when.format('h:mm a') : '', entry.user || ''].filter(Boolean).join(' · ');
            return '<li><span class="cash-move-note">' + $('<i>').text(note).html() +
                (detail ? '<small class="text-muted">' + $('<i>').text(detail).html() + '</small>' : '') + '</span>' +
                '<strong class="' + (out ? 'text-danger' : 'text-success') + '">' + (out ? '-' : '+') +
                $('<i>').text(desk.money(out ? entry.cashout_amount : entry.cashin_amount)).html() + '</strong>' +
                '<button type="button" class="btn btn-sm btn-light delete-cashinout-btn" data-type="' + (out ? 'out' : 'in') +
                '" data-index="' + index + '" aria-label="Delete" data-t-aria-label="lang_delete"><i class="feather icon-trash"></i></button></li>';
        }).reverse().join('');
        $('#cash_move_list').html(html || '<li class="text-muted">' +
            $('<i>').text(desk.t('lang_cash_no_movements', 'Nothing yet in this session.')).html() + '</li>');
    },

    /* ---- counting ---- */
    setPieces: function (value, count) {
        var desk = PosnicPro.registers.desk;
        if (count > 0) { desk.pieces[value] = count; } else { delete desk.pieces[value]; }
        var total = 0;
        Object.keys(desk.pieces).forEach(function (key) { total += parseFloat(key) * desk.pieces[key]; });
        // Every box emptied again is "not counted"; an empty drawer is a typed 0.
        desk.counted = Object.keys(desk.pieces).length ? desk.round(total) : null;
        desk.renderSums();
        desk.changed();
    },
    setTotal: function (value) {
        var desk = PosnicPro.registers.desk;
        desk.counted = value === null ? null : desk.round(value);
        desk.pieces = {};
        $('.cash-count-input').val('');
        desk.renderSums();
        desk.changed();
    },
    changed: function () {
        var desk = PosnicPro.registers.desk;
        desk._dirty = true;
        desk.renderTotals();
        clearTimeout(desk._timer);
        desk._timer = setTimeout(desk.save, 700);
    },
    /* Resolves true once what is on screen is on the server. */
    save: function () {
        var desk = PosnicPro.registers.desk;
        clearTimeout(desk._timer);
        if (desk._saving) { return desk._saving.then(desk.save); }
        if (!desk._dirty) { return Promise.resolve(true); }
        desk._dirty = false;
        $('#cash_count_state').text(desk.t('lang_cash_saving', 'Saving…'));
        desk._saving = new Promise(function (resolve) {
            var failed = function (xhr) {
                desk._dirty = true;
                $('#cash_count_state').text('');
                desk.fail(xhr || {});
                resolve(false);
            };
            PosnicPro.request({
                method: 'POST',
                url: 'registers/registerDenomsubmit',
                data: JSON.stringify({
                    register_id: desk.data._id,
                    counted: desk.counted,
                    denomination_values: Object.keys(desk.pieces).map(function (value) {
                        return { cash: String(value), value: String(desk.pieces[value]), amount: String(desk.round(value * desk.pieces[value])) };
                    })
                })
            }, function (response) {
                if (response.type !== 'success') { failed({ responseText: JSON.stringify(response) }); return; }
                if (!desk._dirty) { $('#cash_count_state').text(desk.t('lang_cash_saved', 'Saved')); }
                resolve(true);
            }, failed);
        }).then(function (ok) { desk._saving = null; return ok; });
        return desk._saving;
    },

    /* ---- money in and out ---- */
    openMove: function (kind) {
        var desk = PosnicPro.registers.desk;
        $('#cash_move_form').data('kind', kind).show();
        $('#cash_move_title').text(kind === 'out'
            ? desk.t('lang_cash_out_amount', 'How much is taken out?') : desk.t('lang_cash_in_amount', 'How much is put in?'));
        $('[data-cash-move]').each(function () { $(this).toggleClass('active', $(this).attr('data-cash-move') === kind); });
        $('#cash_move_amount').val('').focus();
        $('#cash_move_note').val('');
    },
    closeMove: function () {
        $('#cash_move_form').hide();
        $('[data-cash-move]').removeClass('active');
    },
    saveMove: function () {
        var desk = PosnicPro.registers.desk;
        var out = $('#cash_move_form').data('kind') === 'out';
        var amount = desk.number($('#cash_move_amount').val());
        if (!amount) {
            PosnicPro.alert('error', desk.t('lang_cash_enter_amount', 'Enter an amount.'));
            $('#cash_move_amount').focus();
            return;
        }
        if (out && amount > desk.data.drawer.expected) {
            PosnicPro.alert('error', desk.t('lang_the_cash_till_does_not_have_enough_funds', 'The cash till does not have enough funds.'));
            return;
        }
        var note = $.trim($('#cash_move_note').val());
        $('#cash_move_save').prop('disabled', true);
        PosnicPro.request({
            method: 'POST',
            url: 'registers/registerInDetail',
            data: JSON.stringify({
                cash_register_id: desk.data._id,
                in_amount: out ? 0 : amount,
                out_amount: out ? amount : 0,
                in_description: out ? '' : note,
                out_description: out ? note : ''
            })
        }, function (response) {
            $('#cash_move_save').prop('disabled', false);
            if (response.type !== 'success') { PosnicPro.alert(response.type, response.message); return; }
            PosnicPro.alert('success', desk.t('lang_cash_saved', 'Saved'));
            desk.closeMove();
            desk.load(PosnicPro.local.get('register_id'));
        }, function (xhr) {
            $('#cash_move_save').prop('disabled', false);
            desk.fail(xhr);
        });
    },

    /* ---- the close ---- */
    summary: function (expected, counted) {
        var desk = PosnicPro.registers.desk;
        var state = desk.compare(counted, expected);
        return desk.line(desk.t('lang_cash_should_be', 'Should be in the drawer'), expected) +
            (state.css ? desk.line(desk.t('lang_cash_there_is', 'Actually in the drawer'), counted) +
                desk.line(state.label, Math.abs(state.difference), 'total ' + state.css) : '');
    },
    askClose: function () {
        var desk = PosnicPro.registers.desk;
        var $button = $('#cash_desk_close').prop('disabled', true);
        desk.save().then(function (ok) {
            if (!ok) { $button.prop('disabled', false); return; }
            // Another device may have sold since this page was drawn.
            PosnicPro.get({ url: 'registers/cashRegisterOpenManual', data: { id: PosnicPro.local.get('register_id') } }, function (response) {
                $button.prop('disabled', false);
                if (response.type !== 'success') { PosnicPro.alert(response.type, response.message); return; }
                desk.data = response.data;
                desk.render();
                $('#cash_close_rows').html(desk.summary(desk.data.drawer.expected, desk.counted));
                $('#cash_close_uncounted').toggle(desk.counted === null);
                $('#cash_close_note').val('');
                $('#cash_close_modal').modal('show');
            }, function (xhr) { $button.prop('disabled', false); desk.fail(xhr); });
        });
    },
    close: function () {
        var desk = PosnicPro.registers.desk;
        var $button = $('#cash_close_confirm').prop('disabled', true);
        var note = $.trim($('#cash_close_note').val());
        var failed = function (xhr) { $button.prop('disabled', false); desk.fail(xhr); };
        var finish = function () {
            PosnicPro.request({
                method: 'POST',
                url: 'registers/registerClose',
                data: JSON.stringify({ cash_register_id: desk.data._id })
            }, function (response) {
                $button.prop('disabled', false);
                if (response.type !== 'success') { PosnicPro.alert(response.type, response.message); return; }
                db.currentregister.put({ id: '1', register_id: PosnicPro.local.get('register_id'),
                    register_name: PosnicPro.local.get('register_name'), register_status: 'close' });
                PosnicPro.local.set('Registerstatus', 'Closed');
                PosnicPro.local.set('userRegisterStatus', 'Closed');
                PosnicPro.local.set('cash_register_id', '');
                $('#cash_close_modal').modal('hide');
                $('.register_details_data').hide();
                $('#cash_last_close_rows').html(desk.summary(response.data.closing_expected, response.data.closing_counted));
                $('#cash_last_close').show();
                desk.data = null;
                PosnicPro.registers.renderOverview();
                PosnicPro.alert('success', desk.t('lang_cash_cut_done', 'Register closed out'));
            }, failed);
        };
        if (!note) { finish(); return; }
        PosnicPro.request({
            method: 'POST',
            url: 'registers/registerPaymentNote',
            data: JSON.stringify({ id: desk.data._id, note: note })
        }, finish, failed);
    }
};

$(document).on('input', '.cash-count-input', function () {
    var clean = this.value.replace(/\D/g, '');
    if (clean !== this.value) { this.value = clean; }
    PosnicPro.registers.desk.setPieces(parseFloat($(this).closest('.cash-count-row').attr('data-value')), parseInt(clean, 10) || 0);
}).on('focus', '.cash-count-input, #cash_counted', function () {
    this.select();
}).on('keydown', '.cash-count-input', function (e) {
    if (e.key !== 'Enter') { return; }
    e.preventDefault();
    var boxes = $('.cash-count-input');
    boxes.eq((boxes.index(this) + 1) % boxes.length).focus();
}).on('click', '.cash-count-row [data-step]', function () {
    var $row = $(this).closest('.cash-count-row');
    var value = parseFloat($row.attr('data-value'));
    var count = Math.min(99999, Math.max(0, (PosnicPro.registers.desk.pieces[value] || 0) + Number($(this).attr('data-step'))));
    $row.find('.cash-count-input').val(count || '');
    PosnicPro.registers.desk.setPieces(value, count);
}).on('input', '#cash_counted', function () {
    PosnicPro.registers.desk.setTotal(PosnicPro.registers.desk.number(this.value));
}).on('blur', '#cash_counted', function () {
    var counted = PosnicPro.registers.desk.counted;
    this.value = counted === null ? '' : counted.toFixed(2);
}).on('click', '#cash_count_clear', function () {
    PosnicPro.registers.desk.setTotal(null);
    $('#cash_counted').val('');
}).on('click', '[data-cash-move]', function () {
    PosnicPro.registers.desk.openMove($(this).attr('data-cash-move'));
}).on('click', '#cash_move_cancel', function () {
    PosnicPro.registers.desk.closeMove();
}).on('submit', '#cash_move_form', function (e) {
    e.preventDefault();
    PosnicPro.registers.desk.saveMove();
}).on('click', '#cash_desk_close', function () {
    PosnicPro.registers.desk.askClose();
}).on('click', '#cash_close_confirm', function () {
    PosnicPro.registers.desk.close();
});

// Overview table row action -> open flow (delegated: rows repaint)
$(document).on('click', '.register-open-btn', function () {
    PosnicPro.registers.promptOpen(parseInt($(this).data('idx'), 10));
});

// Delete Cash In/Out functionality - API based
$(document).on('click', '.delete-cashinout-btn', function() {
    var type = $(this).data('type');
    var index = $(this).data('index');
    
    // Set the type text in modal
    $('#cashinout_type_text').text(type === 'in' ? PosnicPro.i18n.t('lang_cash_in_title', 'Cash In') : PosnicPro.i18n.t('lang_cash_out_title', 'Cash Out'));
    
    // Store index and type for confirmation
    $('#confirm_delete_cashinout').data('index', index);
    $('#confirm_delete_cashinout').data('type', type);
    
    // Show modal
    $('#delete_cashinout_modal').modal('show');
});

// Confirm delete Cash In/Out - API based
$('#confirm_delete_cashinout').off('click').on('click', function() {
    var index = $(this).data('index');
    var type = $(this).data('type');
    
    var register_id = PosnicPro.registers.desk.data && PosnicPro.registers.desk.data._id;
    if (!register_id || register_id === 'undefined' || register_id === '') {
        PosnicPro.alert('error', PosnicPro.i18n.t('lang_register_not_found_please_reload_the_page', 'Register not found. Please reload the page.'));
        $('#delete_cashinout_modal').modal('hide');
        return;
    }
    
    var params = {
        method: 'POST',
        url: 'registers/deleteCashInOut',
        data: JSON.stringify({
            register_id: register_id,
            index: index,
            type: type
        })
    };
    
    PosnicPro.request(params, function(response) {
        if (response.type === 'success') {
            $('#delete_cashinout_modal').modal('hide');
            PosnicPro.alert(response.type, response.message);
            
            // Reload register data to refresh all calculations
            PosnicPro.registers.desk.load(PosnicPro.local.get('register_id'));
        } else {
            $('#delete_cashinout_modal').modal('hide');
            PosnicPro.alert(response.type, response.message);
        }
    }, function(xhr) {
        $('#delete_cashinout_modal').modal('hide');
        var response = jQuery.parseJSON(xhr.responseText);
        PosnicPro.alert(response.type, response.message);
    });
});
