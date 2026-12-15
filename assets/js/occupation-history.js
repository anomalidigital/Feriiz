/* =============================================
   FERIIZ — History of who was put in which occupation in a project (Project > Occupation).
   Arcon wants the log of an employee's occupations, with when and by whom (Baldy, 15-12-2026:
   "ada waktu di pindahkan nya, dan siapa yang pindahin"). The button says History, icon and word
   ("gausah ada kata move… kalau icon doang kayanya mereka bakal bingung").
   Each Save Changes of the people window adds a line per person, back to their own occupation
   too. A record only: the Report still counts every date by the occupation they have now.
   Changes from before 15-12-2026 were not kept.
     open      GET /projects/{code}/occupation-history?search={text}&limit=20
     the lines are written by the server with PUT .../occupations/{occ}/employees
   Kept in the project's settings as occupationHistory [{ code, from, to, at, by, role }], oldest first.

   FeriizOccupationHistory.add(project, [{ code, from, to }])
   FeriizOccupationHistory.open(project)
   ============================================= */
(function () {
    'use strict';

    var PAGE = 20;
    var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    var modal = null;
    var rows = [];                         // the project's lines, newest first
    var shown = PAGE;
    var opener = null;

    function esc(v) {
        return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function two(n) { return String(n).padStart(2, '0'); }

    function $(id) { return document.getElementById(id); }

    // Who is signed in, as the Report's History names them.
    function account() {
        var user = {};
        try { user = JSON.parse(localStorage.getItem('feriiz_user') || '{}') || {}; } catch (e) { /* no session */ }
        return { name: user.name || 'Baldyas Satrio', role: user.role || 'Admin' };
    }

    function add(project, changes) {
        if (!project || !changes.length) return;
        var who = account();
        var at = new Date().toISOString();
        window.FERIIZ_DATA.saveProjectSettings(project.code, {
            occupationHistory: (project.occupationHistory || []).concat(changes.map(function (c) {
                return { code: c.code, from: c.from, to: c.to, at: at, by: who.name, role: who.role };
            }))
        });
    }

    function build() {
        var el = document.createElement('div');
        el.className = 'modal fade';
        el.id = 'occHistoryModal';
        el.tabIndex = -1;
        el.setAttribute('aria-labelledby', 'occHistoryTitle');
        el.setAttribute('aria-hidden', 'true');
        el.innerHTML =
            '<div class="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">' +
                '<div class="modal-content">' +
                    '<div class="modal-header">' +
                        '<div>' +
                            '<h2 class="modal-title" id="occHistoryTitle">History</h2>' +
                            '<p class="tpl-subtitle" id="occHistoryContext"></p>' +
                        '</div>' +
                        '<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>' +
                    '</div>' +
                    '<div class="modal-body">' +
                        '<div class="tpl-people-head" id="occHistoryTools">' +
                            '<span class="tpl-people-label" id="occHistoryCount" role="status"></span>' +
                            '<div class="tpl-people-tools">' +
                                '<input type="search" class="form-control form-control-sm" id="occHistorySearch" placeholder="Search employee or occupation" aria-label="Search employee or occupation" autocomplete="off">' +
                            '</div>' +
                        '</div>' +
                        '<div class="import-history-wrap" id="occHistoryWrap"><table class="data-table import-history-table occ-history-table">' +
                            '<thead><tr><th scope="col">Date</th><th scope="col">Employee</th><th scope="col">From</th><th scope="col">To</th><th scope="col">Changed by</th></tr></thead>' +
                            '<tbody id="occHistoryRows"></tbody>' +
                        '</table></div>' +
                        '<div class="occp-more" id="occHistoryMore"><span></span><button type="button" class="occ-more-btn"></button></div>' +
                        '<p class="occp-empty" id="occHistoryEmpty"></p>' +
                    '</div>' +
                '</div>' +
            '</div>';
        document.body.appendChild(el);
        $('occHistorySearch').addEventListener('input', function () { shown = PAGE; render(); });
        $('occHistoryMore').querySelector('button').addEventListener('click', function () { shown += PAGE; render(); });
        // Closed: back to the button that opened it.
        el.addEventListener('hidden.bs.modal', function () { if (opener && document.contains(opener)) opener.focus(); });
        return el;
    }

    function rowHTML(r) {
        var d = new Date(r.at);
        return '<tr>' +
            '<td>' + two(d.getDate()) + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear() + '<small>' + two(d.getHours()) + ':' + two(d.getMinutes()) + '</small></td>' +
            '<td><div class="import-history-name">' + esc(r.name) + '</div><small>' + esc(r.code) + '</small></td>' +
            '<td>' + esc(r.from || '-') + '</td>' +
            '<td class="occ-history-to">' + esc(r.to || '-') + '</td>' +
            '<td>' + esc(r.by) + '<small>' + esc(r.role) + '</small></td>' +
        '</tr>';
    }

    function render() {
        var query = $('occHistorySearch').value.trim();
        var q = query.toLowerCase();
        var list = rows.filter(function (r) { return !q || r.search.indexOf(q) >= 0; });
        var page = list.slice(0, shown);
        var left = list.length - page.length;
        $('occHistoryTools').hidden = !rows.length;
        $('occHistoryCount').textContent = list.length + (list.length === 1 ? ' change' : ' changes');
        $('occHistoryWrap').hidden = !page.length;
        $('occHistoryRows').innerHTML = page.map(rowHTML).join('');
        $('occHistoryMore').hidden = !left;
        $('occHistoryMore').querySelector('span').textContent = page.length + ' of ' + list.length + ' shown';
        $('occHistoryMore').querySelector('button').textContent = 'Show ' + Math.min(PAGE, left) + ' more';
        $('occHistoryEmpty').hidden = page.length > 0;
        $('occHistoryEmpty').textContent = rows.length
            ? 'Nothing matches \u201c' + query + '\u201d.'
            : 'No history yet. When an employee changes occupation in this project, it shows here with the time and who changed it.';
    }

    function open(project) {
        if (!project) return;
        if (!modal) modal = build();
        opener = $('occHistoryBtn');
        var names = {};
        window.FERIIZ_DATA.employees.forEach(function (e) { names[e.code] = e.name; });
        rows = (project.occupationHistory || []).map(function (r) {
            var name = names[r.code] || r.code;
            return Object.assign({ name: name, search: [name, r.code, r.from, r.to].join(' ').toLowerCase() }, r);
        }).reverse();
        shown = PAGE;
        $('occHistoryContext').textContent = project.name;
        $('occHistorySearch').value = '';
        render();
        window.bootstrap.Modal.getOrCreateInstance(modal).show();
    }

    window.FeriizOccupationHistory = { add: add, open: open };
})();
