/*
 * Nueva venta on the whole screen (owner ask, 2026-12-25): no header, no side
 * menu, and no way to another page until the exit button is pressed.
 *
 * Two layers, because only one of them is ours. The page layer (a class on
 * <html> plus the guard the router asks before every route) works everywhere
 * and survives a reload. The browser's own full screen is asked for on top. A
 * browser always keeps a way out of that one (holding Esc, F11, a print
 * dialog), and some phones do not have it, so losing it never ends the mode:
 * the next tap asks for it again.
 */
PosnicPro.saleFullScreen = (function () {
    var KEY = 'posnic_sale_full_screen';
    var CLASS = 'sale-full-screen';
    /* What selling needs: the sale, a parked sale, adding a customer or a
       category from the sale, and sending or printing a receipt. */
    var ALLOWED = /^sales\/(new|customers\/.+|categories\/.+|[a-f\d]{24}\/(hold|print|pdf|sms|whatsapp|returnprint))$/i;
    var SALE = /^sales\/(new|[a-f\d]{24}\/hold)$/i;
    var on = false;
    var returning = false;

    try { on = sessionStorage.getItem(KEY) === '1'; } catch (e) { /* no storage: not kept on reload */ }
    paint();

    function paint() { document.documentElement.classList.toggle(CLASS, on); }
    function remember() {
        try {
            if (on) { sessionStorage.setItem(KEY, '1'); } else { sessionStorage.removeItem(KEY); }
        } catch (e) { /* the mode still works until the page is reloaded */ }
    }
    function nativeElement() { return document.fullscreenElement || document.webkitFullscreenElement; }

    function requestNative() {
        var root = document.documentElement;
        var ask = root.requestFullscreen || root.webkitRequestFullscreen;
        if (!ask || nativeElement()) { return; }
        try {
            Promise.resolve(ask.call(root, { navigationUI: 'hide' })).then(function () {
                if (!on) { leaveNative(); return; }
                // Chrome and Edge: Esc closes dialogs as usual instead of
                // leaving full screen, and Ctrl+W / T / N reach the page.
                if (navigator.keyboard && navigator.keyboard.lock) {
                    return navigator.keyboard.lock(['Escape', 'KeyW', 'KeyT', 'KeyN']);
                }
            }).catch(function () { /* refused: the page layer is enough */ });
        } catch (e) { /* same */ }
    }
    function leaveNative() {
        if (navigator.keyboard && navigator.keyboard.unlock) { navigator.keyboard.unlock(); }
        var leave = document.exitFullscreen || document.webkitExitFullscreen;
        if (!leave || !nativeElement()) { return; }
        try { Promise.resolve(leave.call(document)).catch(function () { }); } catch (e) { /* already out */ }
    }

    function enter() {
        if (on) { return; }
        on = true;
        remember();
        paint();
        requestNative();
    }
    function exit() {
        if (!on) { return; }
        on = false;
        remember();
        paint();
        leaveNative();
    }

    /*
     * The router asks before opening a route. True means it must not: the
     * address goes back to the sale and the cart stays exactly as it was.
     */
    function guard(route, shown) {
        if (returning) { return true; }
        if (!on || ALLOWED.test(route)) { return false; }
        // A link or the back button has already changed the address; a script
        // has not, and then the address still says which sale is open.
        var address = window.location.hash.replace(/^#\/?/, '');
        var sale = SALE.test(address) ? address : (SALE.test(shown) ? shown : 'sales/new');
        // Nothing on screen yet (reload on another address): open the sale.
        if (!shown) { hasher.setHash(sale); return true; }
        returning = true;
        try { hasher.setHash(sale); } finally { returning = false; }
        PosnicPro.alert('info', PosnicPro.i18n.t('lang_sale_full_screen_locked', 'Exit full screen to open other pages.'));
        return true;
    }

    document.addEventListener('click', function (e) {
        if (!on || nativeElement()) { return; }
        if (e.target.closest && e.target.closest('#sale_full_screen_exit')) { return; }
        requestNative();
    }, true);
    document.addEventListener('keydown', function (e) {
        if (on && (e.ctrlKey || e.metaKey) && !e.altKey && /^Key[WTN]$/.test(e.code)) { e.preventDefault(); }
    }, true);

    return { enter: enter, exit: exit, guard: guard, active: function () { return on; } };
})();
