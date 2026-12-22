/* =============================================
   FERIIZ — A project's Activity Log: who changed a rate, an occupation or a request such as
   Transport, for whom and when (meeting 15-12-2026: "record data seperti pergantian rate,
   perpindahan occupation, data transport"; it shows everyone, also who is no longer active, and
   downloads as PDF or Excel). Read by the Activity Log page (project_activity_log.html); the
   Occupation page had a History of its own until 17-12-2026 (Baldy: "mau jadi satu di activity log").
     GET /projects/{code}/activity-log?type=&search=&from=&to=&page=
   The lines are written by the server with each change; here by the pages that make them, one line
   per person. Their types have the names of the live Feriiz (Baldy, 22-12-2026: "sesuikan ya"), with
   what it did not have yet added:
   - Save Project User: a rate or the occupation of someone in the project, by the employee form
     (Employees, Users), Employees > Import XLSX, the Report's Import XLSX and the Occupation page;
   - Transport, or another request by its own name: the Report's Assign Request and Delete Request;
   - Assign Project User, Unassign Project User: Manage Employees on the project's Activity page;
   - Log Create, Log Fix: the Report's Add Log, on a day without a log and on one that has it, and
     Overwrite Hours (Log Fix);
   - Log Import: the Report's Import XLSX and Closing > Import to Report;
   - Log Delete: a log taken off. Nothing here does that, the live Feriiz does: a sample line only.
   A line: { kind, code, name, values, note, at, by, role }. values: what it is now, one or more
   { kind, label, value } (Arcon, via Baldy, 21-12-2026: one Value, "agar jadi lebih universal… bisa
   multiple"); label = which rate, which log. What it was before is not in it (Baldy, 22-12-2026:
   "gausah ada before after nya, jadi lansung after nya"): that is in the person's line before, found
   by searching the name. No values when the type says it all, as Unassign Project User does: the
   page and the files show "-". An id of the database is not a value: "-" too. note = its days.
   The occupation moves of a project's Occupation page stay in its occupationHistory, the others in
   this browser.
   ============================================= */
(function () {
    'use strict';

    var KEY = 'feriiz_activity_log_v1';
    var RATES = [['dailyRate', 'Daily Rate'], ['overtimeRate', 'Overtime Rate / Hour'],
                 ['clientDailyRate', 'Client Daily Rate'], ['clientOvertimeRate', 'Client Overtime Rate / Hour']];
    var SAVE = 'Save Project User';
    var TYPES = { save: SAVE, assign: 'Assign Project User', unassign: 'Unassign Project User',
                  create: 'Log Create', fix: 'Log Fix', 'import': 'Log Import', 'delete': 'Log Delete',
                  rate: SAVE, occupation: SAVE, employee: SAVE };   // these three: lines kept before 22-12-2026
    var CHANGED = { rate: 'Rate', occupation: 'Occupation' };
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

    // ...and what the edit changed, one line in every project they are in. Someone put in another
    // occupation by a project stays in it there, so that project has no occupation in the line.
    function employeeEdited(employee, before) {
        (employee.projects || []).forEach(function (code) {
            var project = D().findProjectByCode(code);
            if (!project) return;
            var value = function (o, key) { return Number(o[key] != null ? o[key] : project[key]) || 0; };
            var values = [];
            var moved = project.occupationOverrides && project.occupationOverrides[employee.code];
            if (!moved && before.occupation && before.occupation !== (employee.occupation || '')) {
                values.push({ kind: 'occupation', label: 'Occupation', value: employee.occupation || 'No Occupation' });
            }
            RATES.forEach(function (r) {
                if (value(before, r[0]) !== value(employee, r[0])) {
                    values.push({ kind: 'rate', label: r[1], value: rupiah(value(employee, r[0])) });
                }
            });
            if (values.length) add(code, [{ kind: 'save', code: employee.code, name: employee.name, values: values }]);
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

    // rows: [{ kind, code, date, values }]. One line per person and value, with its days.
    function addDays(projectCode, rows) {
        var lines = {};
        rows.forEach(function (r) {
            var key = JSON.stringify([r.kind, r.code, r.values]);
            (lines[key] = lines[key] || { kind: r.kind, code: r.code, values: r.values, dates: [] }).dates.push(r.date);
        });
        add(projectCode, Object.keys(lines).map(function (key) {
            var line = lines[key], e = D().findEmployeeByCode(line.code);
            return { kind: line.kind, code: line.code, name: (e && e.name) || line.code, values: line.values, note: daysText(line.dates) };
        }));
    }

    // rows: [{ code, date, amount }] of one request, given or taken off.
    function requests(projectCode, request, rows, given) {
        addDays(projectCode, rows.map(function (r) {
            return { kind: 'request', code: r.code, date: r.date,
                     values: [{ kind: 'request', label: request, value: given ? rupiah(r.amount) + ' / day' : 'Removed' }] };
        }));
    }

    // "08:00 - 17:00"
    function times(r) { return [r.inTime, r.outTime].filter(Boolean).map(function (t) { return t.slice(0, 5); }).join(' - '); }

    // What was set on a day: its log in and log out, or the one of them, and hours of its own ("8h / 2h").
    function logValues(r) {
        var both = r.inTime && r.outTime, values = [];
        if (times(r)) values.push({ kind: 'log', label: !both ? (r.inTime ? 'Log In' : 'Log Out') : r.hours ? 'Log' : '', value: times(r) });
        if (r.hours) values.push({ kind: 'log', label: 'Hours', value: r.hours });
        return values;
    }

    // rows: [{ code, date, had, inTime, outTime, hours }] of days whose log was set; had: it had one before.
    function logs(projectCode, rows) {
        addDays(projectCode, rows.map(function (r) { return { kind: r.had ? 'fix' : 'create', code: r.code, date: r.date, values: logValues(r) }; }));
    }

    // cells: ['code|date'] of the days an import set; from: the file, or "From Closing".
    function imported(projectCode, cells, from) {
        addDays(projectCode, cells.map(function (key) {
            return { kind: 'import', code: key.split('|')[0], date: key.split('|')[1], values: [{ kind: 'log', label: '', value: from }] };
        }));
    }

    // people: [{ code, name }] put in the project, or taken out of it.
    function assigned(projectCode, people, isIn) {
        add(projectCode, people.map(function (p) { return { kind: isIn ? 'assign' : 'unassign', code: p.code, name: p.name, values: [] }; }));
    }

    /* Sample lines, so the demo has something to show: each project's first inactive employees and a
       few active ones, between 12 Oct and 13 Nov 2026 as the rest of the demo. A line has what the
       employee has now, or 'before' what the 11 Nov one changed: searching that name shows both. A
       log has the times of that day in the Report. Gone with the API. */
    var SAMPLES = [
        ['assign', '2026-10-12T07:50:00+07:00', 6], ['rate', '2026-10-12T09:14:00+07:00', 0], ['occupation', '2026-10-14T08:05:00+07:00', 1],
        ['occupation', '2026-10-15T08:12:00+07:00', 3, 'before'], ['request', '2026-10-16T16:30:00+07:00', 2, ['2026-10-12', '2026-10-13', '2026-10-14']],
        ['import', '2026-10-19T08:40:00+07:00', 5, ['2026-10-12', '2026-10-13', '2026-10-14', '2026-10-15', '2026-10-16', '2026-10-17']],
        ['rate', '2026-10-19T10:22:00+07:00', 3, 'before'], ['request', '2026-10-23T16:41:00+07:00', 0, ['2026-10-19', '2026-10-20']],
        ['occupation', '2026-10-27T07:48:00+07:00', 4], ['rate', '2026-11-02T09:03:00+07:00', 5], ['create', '2026-11-05T08:52:00+07:00', 7, '2026-11-03'],
        ['request', '2026-11-06T16:18:00+07:00', 4, ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05']],
        ['occupation', '2026-11-09T08:11:00+07:00', 6], ['fix', '2026-11-10T08:36:00+07:00', 2, '2026-11-06'], ['rate', '2026-11-10T13:27:00+07:00', 7],
        ['save', '2026-11-11T10:05:00+07:00', 3], ['delete', '2026-11-12T08:55:00+07:00', 0, '2026-11-10'], ['unassign', '2026-11-12T14:20:00+07:00', 1],
        ['request', '2026-11-13T16:52:00+07:00', 5, ['2026-11-11', '2026-11-12']]
    ];

    function samples(project) {
        var team = D().employees.filter(function (e) { return (e.projects || []).indexOf(project.code) >= 0; });
        var off = team.filter(function (e) { return e.status === 'Inactive'; });
        var on = team.filter(function (e) { return e.status !== 'Inactive'; });
        var people = off.slice(0, 2).concat(on.slice(0, 6));
        var days = D().attendance.filter(function (a) { return a.projectCode === project.code; });
        // The first day from a date on that has both logs, or has none.
        function dayWith(has, from, code) {
            return days.filter(function (a) {
                return a.date >= from && (!code || a.employeeCode === code) && (has ? a.inTime && a.outTime : a.status === 'absent');
            }).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; })[0];
        }
        return SAMPLES.map(function (s) {
            var kind = s[0], e = people[s[2]], values = [], note = '', day;
            if (!e) return null;
            var before = s[3] === 'before';
            var other = on.filter(function (x) { return x.occupation && x.occupation !== e.occupation; })[s[2]];
            if (kind === 'occupation' || kind === 'save') {
                if (!other || !e.occupation) return null;
                values.push({ kind: 'occupation', label: 'Occupation', value: before ? other.occupation : e.occupation });
            }
            if (kind === 'rate' || kind === 'save') {
                var client = s[2] % 2 === 1;
                values.push({ kind: 'rate', label: client ? 'Client Daily Rate' : 'Daily Rate', value: rupiah((client ? e.clientDailyRate : e.dailyRate) - (before ? 10000 : 0)) });
            } else if (kind === 'request') {
                values.push({ kind: 'request', label: 'Transport', value: rupiah(25000) + ' / day' });
                note = daysText(s[3]);
            } else if (kind === 'import') {
                var file = [s[3][0], s[3][s[3].length - 1]].map(function (d) { return d.slice(2).replace(/-/g, ''); });
                values.push({ kind: 'log', label: '', value: file.join('_') + '_' + project.name.toUpperCase().replace(/\s+/g, '-') + '_FOR_IMPORT.xlsx' });
                note = daysText(s[3]);
            } else if (kind === 'create' || kind === 'fix' || kind === 'delete') {
                // That person's log, or anyone's when they have none; a deleted one is a day without.
                var has = kind !== 'delete';
                day = (has && dayWith(true, s[3], e.code)) || dayWith(has, s[3]);
                e = day && D().findEmployeeByCode(day.employeeCode);
                if (!e) return null;
                if (has) values = logValues(day);
                note = daysText([day.date]);
            }
            return { kind: TYPES[kind] === SAVE ? 'save' : kind, at: s[1], code: e.code, name: e.name, values: values, note: note, by: 'Baldyas Satrio', role: 'Admin' };
        }).filter(Boolean);
    }

    // What a line says: its values. One kept before 22-12-2026 has { from, to } in them, or in the line
    // itself: to is what it is now, without it that was taken off.
    function valuesOf(line) {
        var label = line.kind === 'occupation' ? 'Occupation' : line.what || '';
        return (line.values || [{ kind: line.kind, label: label, from: line.from, to: line.to }]).map(function (v) {
            return { kind: v.kind, label: v.label, value: v.value || v.to || (v.from ? 'Removed' : '') };
        }).filter(function (v) { return v.value; });
    }

    // Every line of a project, newest first, with its type, what a Save Project User changed ("Rate",
    // "Occupation" or both), its values and inactive (the person no longer works there).
    function linesOf(project) {
        if (!project) return [];
        var moves = (project.occupationHistory || []).map(function (m) { return Object.assign({ kind: 'occupation', what: '', note: '' }, m); });
        var kept = store[project.code] || [];
        // Manage Employees does not change the demo's people: who it put in or took out last counts here.
        var isIn = {};
        kept.forEach(function (line) { if (line.kind === 'assign' || line.kind === 'unassign') isIn[line.code] = line.kind === 'assign'; });
        return samples(project).concat(moves, kept).map(function (line, i) {
            var e = D().findEmployeeByCode(line.code);
            var values = valuesOf(line);
            return Object.assign({}, line, {
                order: i,
                values: values,
                changed: values.map(function (v) { return CHANGED[v.kind]; }).filter(function (c, i, all) { return c && all.indexOf(c) === i; }),
                name: (e && e.name) || line.name || line.code,
                type: TYPES[line.kind] || (values[0] || {}).label || '-',
                inactive: Boolean(e && e.status === 'Inactive') || !(line.code in isIn ? isIn[line.code] : e && (e.projects || []).indexOf(project.code) >= 0)
            });
        }).sort(function (a, b) { return new Date(b.at) - new Date(a.at) || b.order - a.order; });
    }

    window.FeriizActivityLog = {
        add: add,
        addOccupations: addOccupations,
        snapshot: snapshot,
        employeeEdited: employeeEdited,
        requests: requests,
        assigned: assigned,
        logs: logs,
        imported: imported,
        linesOf: linesOf,
        rupiah: rupiah
    };
})();
