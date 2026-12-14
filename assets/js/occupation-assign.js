/* =============================================
   FERIIZ — Who works in which occupation in a project (Project > Occupation).
   A person keeps their own occupation on Employees; in a project they can be put in another
   one (occupationOverrides, read by FERIIZ_DATA.projectOccupationOf).

   Baldy, 01-12-2026: "kita buat dia itu jadi pop aja deh secara tampilan kaya manage employee…
   nanti ada list dari pop nya yang ada di occupation itu, nah misal nya ada yang di pindahkan ke
   occupation itu… bisa sekaligus atau satu aja". Since the whiteboard of 07-12-2026 it opens from
   the count beside the occupation's name ("tampilin tukang2 sama bisa assign tukang tp nggak bisa
   add baru": it shows the occupation's people and assigns others to it; a new employee is not
   made here but on Activity > Manage Employees or on Employees). One window laid out as Manage
   Employee on Activity:
   - All / In <occupation> / Other occupations, and a search (name or code). All shows the
     occupation's people first, under their own heading, then the others;
   - the list with a tick per person: ticked = in this occupation. Tick several from other
     occupations to move them all here at once; untick one who was moved here to send them back
     to their own occupation. Someone whose own occupation is this one cannot be sent nowhere:
     Save Changes says so and keeps them (OK), as Manage Occupations does;
   - Selected, Cancel, Save Changes. Save Changes keeps the moves at once (the page's own Save is
     for the hours and the tick) and leaves the window open (Baldy, 14-12-2026: "jangan close pop
     nya biar keliatan… takutnya user lupa yang mana yang di ganti"): who was just moved is
     marked green, "Moved here from …" or "Back to …", and the footer says what was saved, until
     the window is closed; Cancel reads Close while nothing is waiting to be saved.
   Light on a real database: the window asks only for this occupation's list, 20 at a time
   ("Show N more"), and a search asks after a pause in typing; nothing else is loaded.
     open window   GET /projects/{code}/employees?occupation={occ}&filter={all|here|others}&limit=20
     search        the same with &search={text}
     Save Changes  PUT /projects/{code}/occupations/{occ}/employees  { moves: [{ employeeId, from, to }] }

   FeriizOccupationAssign.init({ people(), savedOccupationOf(employee), save(moves: [{ code, to }]) })
   FeriizOccupationAssign.open(occupation, { filter: 'all' | 'here' | 'others', search: true })
   ============================================= */
(function () {
    'use strict';

    var ctx = null;
    var PAGE = 20;                         // people per request
    var WAIT = 250;                        // the simulated server's answer time, in ms
    var state = null;                      // { name, ticked: { code: bool }, done: { code: { inn, from } }, shown, asking, timer, asked }
    var modal = null;
    var lastFocus = null;

    function D() { return window.FERIIZ_DATA; }

    function esc(v) {
        return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function lower(s) { return String(s || '').trim().toLowerCase(); }

    function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

    function $(id) { return document.getElementById(id); }

    function own(e) { return e.occupation || ''; }

    function saved(e) { return ctx.savedOccupationOf(e) || ''; }

    function isHere(e) { return lower(saved(e)) === lower(state.name); }

    function ticked(e) { return Object.prototype.hasOwnProperty.call(state.ticked, e.code) ? state.ticked[e.code] : isHere(e); }

    function changed(e) { return ticked(e) !== isHere(e); }

    function byCode(code) {
        var found = null;
        ctx.people().forEach(function (e) { if (e.code === code) found = e; });
        return found;
    }

    // In this occupation first, then the others; in each, who was just saved first, then A to Z.
    function everyone() {
        return ctx.people().slice().sort(function (a, b) {
            var x = isHere(a) ? 0 : 1;
            var y = isHere(b) ? 0 : 1;
            var dx = state.done[a.code] ? 0 : 1;
            var dy = state.done[b.code] ? 0 : 1;
            return x - y || dx - dy || a.name.localeCompare(b.name);
        });
    }

    /* ---------- the window ---------- */
    function build() {
        if (modal) return modal;
        modal = document.createElement('div');
        modal.className = 'modal-overlay occp-modal';
        modal.id = 'occPeopleModal';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-labelledby', 'occPeopleTitle');
        modal.innerHTML =
            '<div class="modal-card feriiz-u-267 occp-card">' +
                '<div class="modal-header feriiz-u-268">' +
                    '<div class="occp-head"><h2 class="feriiz-u-035" id="occPeopleTitle"></h2>' +
                    '<p class="occp-sub" id="occPeopleSub"></p></div>' +
                    '<button class="modal-close feriiz-u-195" type="button" data-close aria-label="Close">&times;</button>' +
                '</div>' +
                '<div class="modal-body feriiz-u-269">' +
                    '<div class="feriiz-u-270 occp-tools">' +
                        '<select id="occPeopleFilter" class="feriiz-u-271" aria-label="Show">' +
                            '<option value="all">All</option>' +
                            '<option value="here" id="occPeopleFilterHere">In this occupation</option>' +
                            '<option value="others">Other occupations</option>' +
                        '</select>' +
                        '<div class="feriiz-u-272">' +
                            '<i class="fa-solid fa-magnifying-glass feriiz-u-273" aria-hidden="true"></i>' +
                            '<input type="text" id="occPeopleSearch" class="feriiz-u-274" placeholder="Search name or code" aria-label="Search name or code" autocomplete="off">' +
                        '</div>' +
                    '</div>' +
                    '<div class="feriiz-u-277">' +
                        '<div class="feriiz-u-278">' +
                            '<div class="feriiz-u-279">List Employee</div>' +
                            '<div class="feriiz-u-280"><span class="feriiz-u-281" id="occPeopleTotal"></span></div>' +
                        '</div>' +
                        '<div id="occPeopleList" class="feriiz-u-283 occp-list" aria-live="polite"></div>' +
                    '</div>' +
                '</div>' +
                '<div class="feriiz-u-292 manage-occ-foot">' +
                    '<span class="feriiz-u-293" id="occPeopleSelected"></span>' +
                    '<span class="manage-occ-ask" id="occPeopleAsk" role="alert" hidden></span>' +
                    '<div class="feriiz-u-296">' +
                        '<button class="btn btn-outline feriiz-u-297" type="button" id="occPeopleCancel" data-close>Cancel</button>' +
                        '<button class="btn btn-primary feriiz-u-298 manage-occ-save" type="button" id="occPeopleSave" disabled>Save Changes</button>' +
                        '<button class="btn btn-outline feriiz-u-297" type="button" id="occPeopleKeep" hidden>OK</button>' +
                    '</div>' +
                '</div>' +
            '</div>';
        document.body.appendChild(modal);

        modal.addEventListener('click', function (e) {
            if (e.target === modal || e.target.closest('[data-close]')) { close(); return; }
            var more = e.target.closest('[data-more]');
            if (more && !more.disabled) showMore(more);
        });
        modal.addEventListener('keydown', function (e) {
            if (e.key === 'Escape') { e.stopPropagation(); close(); }
        });
        $('occPeopleFilter').addEventListener('change', fetchList);
        $('occPeopleSearch').addEventListener('input', function () {
            clearTimeout(state.timer);
            state.timer = setTimeout(fetchList, 250);
        });
        $('occPeopleList').addEventListener('change', function (e) {
            var cb = e.target.closest('.occp-cb');
            if (!cb) return;
            state.ticked[cb.dataset.code] = cb.checked;
            if (state.asking.length) showAsk([]);
            var row = cb.closest('.occp-row');
            var wrap = document.createElement('div');
            wrap.innerHTML = rowHTML(byCode(cb.dataset.code));
            var fresh = wrap.firstChild;
            row.parentNode.replaceChild(fresh, row);
            fresh.querySelector('.occp-cb').focus();
            refreshFoot();
        });
        $('occPeopleSave').addEventListener('click', onSave);
        $('occPeopleKeep').addEventListener('click', keepAsked);
        return modal;
    }

    function open(name, opts) {
        opts = opts || {};
        build();
        state = { name: name, ticked: {}, done: {}, shown: PAGE, asking: [], timer: null, asked: 0 };
        lastFocus = document.activeElement;
        $('occPeopleTitle').textContent = name;
        $('occPeopleFilterHere').textContent = 'In ' + name;
        $('occPeopleFilter').value = opts.filter || 'all';
        $('occPeopleSearch').value = '';
        showAsk([]);
        modal.classList.add('show');
        document.body.style.overflow = 'hidden';
        fetchList();
        (opts.search ? $('occPeopleSearch') : $('occPeopleFilter')).focus();
    }

    function close() {
        if (!modal || !modal.classList.contains('show')) return;
        modal.classList.remove('show');
        document.body.style.overflow = '';
        clearTimeout(state.timer);
        state.asked++;
        if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
    }

    /* ---------- the list ---------- */
    // Those the filter and the search leave, as the server would answer them.
    function matching() {
        var filter = $('occPeopleFilter').value;
        var q = lower($('occPeopleSearch').value);
        return everyone().filter(function (e) {
            if (filter === 'here' && !isHere(e)) return false;
            if (filter === 'others' && isHere(e)) return false;
            return !q || lower(e.name).indexOf(q) >= 0 || lower(e.code).indexOf(q) >= 0;
        });
    }

    function skeletonRows(n) { return new Array(n + 1).join('<div class="occp-skeleton"><span></span><span></span></div>'); }

    // A new filter or search: the first page, after the (simulated) server answers.
    function fetchList() {
        var mine = ++state.asked;
        state.shown = PAGE;
        $('occPeopleList').innerHTML = skeletonRows(4);
        $('occPeopleList').setAttribute('aria-busy', 'true');
        setTimeout(function () {
            if (!state || mine !== state.asked) return;
            renderList();
        }, WAIT);
    }

    function whereText(e) {
        var now = saved(e);
        var done = state.done[e.code];
        if (done && !changed(e)) {
            return '<span class="occp-where is-done"><i class="fa-solid fa-check" aria-hidden="true"></i>' +
                (done.inn ? 'Moved here from ' + esc(done.from || 'no occupation') : 'Back to ' + esc(now || own(e))) + '</span>';
        }
        if (changed(e)) {
            if (ticked(e)) return '<span class="occp-where is-in">Moves here from ' + esc(now || 'no occupation') + '</span>';
            if (lower(own(e)) === lower(state.name)) return '<span class="occp-where is-held">Own occupation, stays</span>';
            return '<span class="occp-where is-out">Goes back to ' + esc(own(e)) + '</span>';
        }
        if (isHere(e)) {
            return lower(own(e)) !== lower(state.name)
                ? '<span class="occp-where is-moved">Own: ' + esc(own(e)) + '</span>' : '';
        }
        return '<span class="occp-where">' + esc(now || 'No occupation') + '</span>';
    }

    // In All, the list is in two parts: who is in the occupation, then who can be assigned to it.
    function groupHTML(here, count) {
        return '<div class="occp-group"><span>' + (here ? 'In ' + esc(state.name) : 'Other occupations in this project') + '</span>' +
            '<span class="occp-group-count">' + count + '</span></div>';
    }

    function rowHTML(e) {
        var cls = changed(e) ? ' is-changed' : state.done[e.code] ? ' is-done' : '';
        return '<label class="feriiz-u-284 occp-row' + cls + '">' +
            '<input type="checkbox" class="feriiz-u-285 occp-cb" data-code="' + esc(e.code) + '"' + (ticked(e) ? ' checked' : '') + '>' +
            '<img class="occp-avatar" src="' + D().initialsAvatar(e.name) + '" alt="">' +
            '<span class="occp-name"><span>' + esc(e.name) + '</span><small>' + esc(e.code) + '</small></span>' +
            whereText(e) +
        '</label>';
    }

    function renderList() {
        var list = matching();
        var page = list.slice(0, state.shown);
        var left = list.length - page.length;
        var query = $('occPeopleSearch').value.trim();
        var box = $('occPeopleList');
        var grouped = $('occPeopleFilter').value === 'all';
        var inside = list.filter(isHere).length;
        var rows = '';
        var part = '';
        // No one in the occupation yet: its heading says so, over the people to assign.
        if (grouped && !inside && page.length && !query) {
            rows += groupHTML(true, 0) + '<p class="occp-none">No one yet. Tick people below to put them in ' + esc(state.name) + '.</p>';
        }
        page.forEach(function (e) {
            var now = isHere(e) ? 'here' : 'others';
            if (grouped && now !== part) {
                rows += groupHTML(now === 'here', now === 'here' ? inside : list.length - inside);
                part = now;
            }
            rows += rowHTML(e);
        });
        box.removeAttribute('aria-busy');
        box.innerHTML = page.length
            ? rows +
              (left ? '<div class="occp-more"><span>' + page.length + ' of ' + list.length + ' shown</span>' +
                  '<button type="button" class="occ-more-btn" data-more>Show ' + Math.min(PAGE, left) + ' more</button></div>' : '')
            : '<p class="occp-empty">' + (query
                ? 'No one in this project matches “' + esc(query) + '”.'
                : 'No one here yet. Choose Other occupations to find people to move in.') + '</p>';
        $('occPeopleTotal').textContent = 'Total: ' + list.length;
        refreshFoot();
    }

    function showMore(btn) {
        btn.disabled = true;
        btn.textContent = 'Loading…';
        var mine = state.asked;
        setTimeout(function () {
            if (!state || mine !== state.asked) return;
            var first = state.shown;
            state.shown += PAGE;
            renderList();
            var next = $('occPeopleList').querySelectorAll('.occp-cb')[first];
            if (next) next.focus();
        }, WAIT);
    }

    /* ---------- the footer, Save Changes ---------- */
    function counts() {
        var c = { here: 0, inn: 0, out: 0 };
        ctx.people().forEach(function (e) {
            if (ticked(e)) c.here++;
            if (changed(e)) { if (ticked(e)) c.inn++; else c.out++; }
        });
        return c;
    }

    function refreshFoot() {
        var c = counts();
        var parts = [];
        if (c.inn) parts.push(c.inn + ' moving in');
        if (c.out) parts.push(c.out + ' going back');
        $('occPeopleSub').textContent = 'Tick the employees who work as ' + state.name + ' in this project. Tick several to move them in at once.';
        // Nothing waiting: what was saved since the window opened, if anything.
        var done = { inn: 0, out: 0 };
        Object.keys(state.done).forEach(function (code) { if (state.done[code].inn) done.inn++; else done.out++; });
        var savedParts = [];
        if (done.inn) savedParts.push(done.inn + ' moved in');
        if (done.out) savedParts.push(done.out + ' went back');
        $('occPeopleSelected').innerHTML = 'Selected: <span class="feriiz-u-294">' + c.here + '</span> Employees' +
            (parts.length ? '<span class="occp-changes">' + parts.join(', ') + '</span>'
                : savedParts.length ? '<span class="occp-changes is-done"><i class="fa-solid fa-check" aria-hidden="true"></i>Saved: ' + savedParts.join(', ') + '</span>' : '');
        $('occPeopleSave').disabled = !(c.inn || c.out);
        $('occPeopleCancel').textContent = c.inn || c.out ? 'Cancel' : 'Close';
    }

    function showAsk(names) {
        state.asking = names;
        var on = names.length > 0;
        if (on) {
            $('occPeopleAsk').textContent = names.join(', ') + (names.length === 1 ? ' has ' : ' have ') + state.name +
                ' as their own occupation, so they stay. To move them, tick them in the occupation they go to.';
        }
        $('occPeopleAsk').hidden = !on;
        $('occPeopleSelected').hidden = on;
        $('occPeopleCancel').hidden = on;
        $('occPeopleSave').hidden = on;
        $('occPeopleKeep').hidden = !on;
    }

    // OK: they are ticked again; Save Changes then keeps the rest.
    function keepAsked() {
        ctx.people().forEach(function (e) {
            if (state.asking.indexOf(e.name) >= 0) delete state.ticked[e.code];
        });
        showAsk([]);
        renderList();
        $('occPeopleSave').focus();
    }

    function onSave() {
        var moves = [];
        var held = [];
        ctx.people().forEach(function (e) {
            if (!changed(e)) return;
            if (ticked(e)) moves.push({ code: e.code, to: state.name });
            else if (lower(own(e)) === lower(state.name)) held.push(e.name);
            else moves.push({ code: e.code, to: own(e) });
        });
        if (held.length) { showAsk(held); $('occPeopleKeep').focus(); return; }
        if (!moves.length) return;
        var c = counts();
        var name = state.name;
        // Who moves, and from where, kept to mark them once the window shows them saved. One moved
        // back again in the same window is no longer marked.
        ctx.people().forEach(function (e) {
            if (!changed(e)) return;
            if (state.done[e.code]) { delete state.done[e.code]; return; }
            state.done[e.code] = { inn: ticked(e), from: saved(e) };
        });
        ctx.save(moves);
        // The window stays open, showing them where they are now: the list goes to the first of them.
        state.ticked = {};
        renderList();
        var first = $('occPeopleList').querySelector('.occp-row.is-done');
        if (first) first.scrollIntoView({ block: 'nearest' });
        $('occPeopleSave').blur();
        $('occPeopleCancel').focus();
        if (window.FeriizNotify) {
            var parts = [];
            if (c.inn) parts.push(plural(c.inn, 'employee', 'employees') + ' moved to ' + name);
            if (c.out) parts.push(plural(c.out, 'employee', 'employees') + ' back in their own occupation');
            FeriizNotify.success(parts.join('; ') + '. On Employees they keep their own.', 'Saved');
        }
    }

    window.FeriizOccupationAssign = {
        init: function (c) { ctx = c; },
        open: open
    };
})();
