/* =============================================
   FERIIZ — A project's Activity Log: who changed a rate, an occupation or a request such as
   Transport, for whom and when (meeting 15-12-2026: "record data seperti pergantian rate,
   perpindahan occupation, data transport"; it shows everyone, also who is no longer active, and
   downloads as PDF or Excel). Read by the Activity Log page (project_activity_log.html); the
   Occupation page had a History of its own until 17-12-2026 (Baldy: "mau jadi satu di activity log").
     GET /projects/{code}/activity-log?type=&search=&from=&to=&page=
     The lines are written by the server with each change; here by the pages that make them:
   - rate: the employee form (Employees, Users), Employees > Import XLSX, the Report's Import XLSX;
   - occupation: the Occupation page's people window, the employee form and Employees > Import XLSX;
   - request: the Report's Assign Request and Delete Request, one line per person.
   A line: { kind, code, name, what, from, to, note, at, by, role }, what = which rate or which
   request. Occupation lines stay in the project's occupationHistory, the others in this browser.
   ============================================= */
(function () {
    'use strict';

    var KEY = 'feriiz_activity_log_v1';
    var RATES = [['dailyRate', 'Daily Rate'], ['overtimeRate', 'Overtime Rate / Hour'],
                 ['clientDailyRate', 'Client Daily Rate'], ['clientOvertimeRate', 'Client Overtime Rate / Hour']];
    var store = {};
    try { store = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { store = {}; }

    function D() { return window.FERIIZ_DATA; }

    // Who is signed in, as the Report's History names them.
    function account() {
        var user = {};
        try { user = JSON.parse(localStorage.getItem('feriiz_user') || '{}') || {}; } catch (e) { /* no session */ }
        return { name: user.name || 'Baldyas Satrio', role: user.role || 'Admin' };
    }

    function rupiah(n) { return 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID'); }

    function stamped(line) {
        var who = account();
        return Object.assign({ at: new Date().toISOString(), by: who.name, role: who.role }, line);
    }

    function add(projectCode, lines) {
        if (!projectCode || !lines.length) return;
        store[projectCode] = (store[projectCode] || []).concat(lines.map(stamped));
        try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* kept for this page only */ }
    }

    // [{ code, from, to }]
    function addOccupations(project, changes) {
        if (!project || !changes.length) return;
        D().saveProjectSettings(project.code, {
            occupationHistory: (project.occupationHistory || []).concat(changes.map(stamped))
        });
    }

    // An employee's rates and occupation before an edit...
    function snapshot(employee) {
        var s = { occupation: employee.occupation || '' };
        RATES.forEach(function (r) { s[r[0]] = employee[r[0]]; });
        return s;
    }

    // ...and what the edit changed, in every project they are in. Someone put in another occupation
    // by a project stays in it there, so that project has no line for it.
    function employeeEdited(employee, before) {
        (employee.projects || []).forEach(function (code) {
            var project = D().findProjectByCode(code);
            if (!project) return;
            var value = function (o, key) { return Number(o[key] != null ? o[key] : project[key]) || 0; };
            add(code, RATES.filter(function (r) { return value(before, r[0]) !== value(employee, r[0]); }).map(function (r) {
                return { kind: 'rate', code: employee.code, name: employee.name, what: r[1],
                         from: rupiah(value(before, r[0])), to: rupiah(value(employee, r[0])) };
            }));
            var moved = project.occupationOverrides && project.occupationOverrides[employee.code];
            if (!moved && before.occupation && before.occupation !== (employee.occupation || '')) {
                addOccupations(project, [{ code: employee.code, from: before.occupation, to: employee.occupation || '' }]);
            }
        });
    }

    var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    function dateText(iso) { var p = iso.split('-'); return p[2] + ' ' + MONTHS[p[1] - 1] + ' ' + p[0]; }

    // "09 Nov 2026 - 11 Nov 2026 (3 days)"
    function daysText(dates) {
        var list = dates.slice().sort();
        if (list.length === 1) return dateText(list[0]);
        return dateText(list[0]) + ' - ' + dateText(list[list.length - 1]) + ' (' + list.length + ' days)';
    }

    // rows: [{ code, name, date, amount }] of one request, given or taken off.
    function requests(projectCode, request, rows, given) {
        var byPerson = {};
        rows.forEach(function (r) {
            var key = r.code + '|' + r.amount;
            (byPerson[key] || (byPerson[key] = { code: r.code, name: r.name, amount: r.amount, dates: [] })).dates.push(r.date);
        });
        add(projectCode, Object.keys(byPerson).map(function (key) {
            var p = byPerson[key];
            var text = rupiah(p.amount) + ' / day';
            return { kind: 'request', code: p.code, name: p.name, what: request, from: given ? '' : text, to: given ? text : '', note: daysText(p.dates) };
        }));
    }

    /* Sample lines, so the demo has something to show: each project's first inactive employees and a
       few active ones, between 12 Oct and 13 Nov 2026 as the rest of the demo. What a line ends at
       is what the employee has now. Gone with the API. */
    var SAMPLES = [
        ['rate', '2026-10-12T09:14:00+07:00', 0, 15000], ['occupation', '2026-10-14T08:05:00+07:00', 1],
        ['request', '2026-10-16T16:30:00+07:00', 2, ['2026-10-12', '2026-10-13', '2026-10-14']],
        ['rate', '2026-10-19T10:22:00+07:00', 3, 10000], ['request', '2026-10-23T16:41:00+07:00', 0, ['2026-10-19', '2026-10-20']],
        ['occupation', '2026-10-27T07:48:00+07:00', 4], ['rate', '2026-11-02T09:03:00+07:00', 5, 20000],
        ['request', '2026-11-06T16:18:00+07:00', 4, ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05']],
        ['occupation', '2026-11-09T08:11:00+07:00', 6], ['rate', '2026-11-10T13:27:00+07:00', 7, 15000],
        ['request', '2026-11-13T16:52:00+07:00', 5, ['2026-11-11', '2026-11-12']]
    ];

    function samples(project) {
        var team = D().employees.filter(function (e) { return (e.projects || []).indexOf(project.code) >= 0; });
        var off = team.filter(function (e) { return e.status === 'Inactive'; });
        var on = team.filter(function (e) { return e.status !== 'Inactive'; });
        var people = off.slice(0, 2).concat(on.slice(0, 6));
        var who = { by: 'Baldyas Satrio', role: 'Admin' };
        return SAMPLES.map(function (s) {
            var e = people[s[2]];
            if (!e) return null;
            var line = { kind: s[0], at: s[1], code: e.code, name: e.name, what: '', note: '' };
            if (s[0] === 'rate') {
                var client = s[2] % 2 === 1;
                var now = client ? e.clientDailyRate : e.dailyRate;
                line.what = client ? 'Client Daily Rate' : 'Daily Rate';
                line.from = rupiah(now - s[3]);
                line.to = rupiah(now);
            } else if (s[0] === 'occupation') {
                var other = on.filter(function (x) { return x.occupation && x.occupation !== e.occupation; })[s[2]];
                if (!other || !e.occupation) return null;
                line.from = other.occupation;
                line.to = e.occupation;
            } else {
                line.what = 'Transport';
                line.from = '';
                line.to = rupiah(25000) + ' / day';
                line.note = daysText(s[3]);
            }
            return Object.assign(line, who);
        }).filter(Boolean);
    }

    // Every line of a project, newest first, with type ("Rate", "Occupation", "Transport"…) and
    // inactive (the person no longer works there).
    function linesOf(project) {
        if (!project) return [];
        var moves = (project.occupationHistory || []).map(function (m) { return Object.assign({ kind: 'occupation', what: '', note: '' }, m); });
        return samples(project).concat(moves, store[project.code] || []).map(function (line, i) {
            var e = D().findEmployeeByCode(line.code);
            return Object.assign({}, line, {
                order: i,
                name: (e && e.name) || line.name || line.code,
                type: line.kind === 'rate' ? 'Rate' : line.kind === 'occupation' ? 'Occupation' : line.what,
                inactive: !e || e.status === 'Inactive' || (e.projects || []).indexOf(project.code) < 0
            });
        }).sort(function (a, b) { return new Date(b.at) - new Date(a.at) || b.order - a.order; });
    }

    window.FeriizActivityLog = {
        add: add,
        addOccupations: addOccupations,
        snapshot: snapshot,
        employeeEdited: employeeEdited,
        requests: requests,
        linesOf: linesOf,
        rupiah: rupiah
    };
})();
