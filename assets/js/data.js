/* ============================================================
   FERIIZ — Data loader.
   Fetches feriiz-data.json (generated dataset) and exposes
   window.FERIIZ_DATA to every page.

   Requests & Calendar are a small curated demo for the original
   Anomali team (12 named employees). Those two pages use the
   ANOMALI_* sets below instead of the large generated dataset.

   Usage from pages:
       FERIIZ_DATA.ready.then(function (data) {
           // render using data.employees, data.projects, etc.
       });
   ============================================================ */
(function (global) {
    'use strict';

    // Fetched with force-cache, so change the query whenever the file changes
    // (2026-11-02: projects got defaultHours; 2026-11-10: taken out again, Default Hours are
    // per occupation on each project's Settings page; 2026-11-17: the demo runs 9 Oct - Sat 14 Nov,
    // a Saturday added and the dates moved two weeks, so This Week is Sunday to Saturday: Arcon
    // asked where Saturday was, the demo's "today" had been a Friday).
    var DATA_URL = 'feriiz-data.json?v=2026-11-17';

    // Transport per employee (Transport / Day, 28-10 to 12-11-2026) is gone: transport is a request
    // template given in the Report. What a browser kept of it is dropped.
    try { localStorage.removeItem('feriiz_employee_transport_v2'); } catch (e) { /* nothing kept */ }

    // A project's Working Time (Project Detail) and its Default Hours per occupation
    // (Settings), as last saved, so the Report on another page uses them. Kept in this
    // browser until the API exists.
    var PROJECT_KEY = 'feriiz_project_settings_v1';
    var projectEdits = {};
    try { projectEdits = JSON.parse(localStorage.getItem(PROJECT_KEY) || '{}') || {}; } catch (e) { projectEdits = {}; }

    // The Default Hours of an occupation never saved on its project's Occupation page: 8/2 every
    // day (Baldy, 10-11-2026); since 18-11-2026 the project's Working Day (projectWorkingDay),
    // which is 8/2 for 08:00-17:00 and an Overtime never set. These are its fallbacks.
    var NEW_OCCUPATION_DAY = { work: 8, ot: 2 };
    var DAY_KEYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    // "08:00" -> minutes, or null.
    function clockMinutes(text) {
        var m = /^(\d{1,2})[:.](\d{2})$/.exec(String(text || '').trim());
        if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
        return Number(m[1]) * 60 + Number(m[2]);
    }

    // Minutes -> "08:00", kept inside the day (23:59 at most).
    function clockOf(minutes) {
        var m = Math.max(0, Math.min(24 * 60 - 1, Math.round(minutes)));
        return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
    }

    // A project's Working Time in minutes: its start and how long it is (08:00-17:00: 480 and 540).
    function workingSpan(project) {
        var a = clockMinutes((project && project.workStart) || '08:00');
        var b = clockMinutes((project && project.workEnd) || '17:00');
        if (a == null) a = 8 * 60;
        if (b == null) b = 17 * 60;
        return { start: a, span: b > a ? b - a : b + 24 * 60 - a };
    }

    function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }

    // The occupations as Employees > Manage Occupations left them (Baldy, 12-11-2026): { list:
    // the names, steps: ['delete', [names]] in the order they were done }. The steps are done
    // again on the employees when the data loads, so each keeps what the page showed (a name
    // deleted and added again stays off the people it was taken from). A ['rename', from, to]
    // step can be there from the morning of 12-11, before rename was taken out; it is still done
    // again, so those employees keep the name they were given. Kept in this browser until the
    // API exists.
    var OCC_KEY = 'feriiz_occupations_v1';
    var occEdits = {};
    try { occEdits = JSON.parse(localStorage.getItem(OCC_KEY) || '{}') || {}; } catch (e) { occEdits = {}; }
    if (!Array.isArray(occEdits.steps)) occEdits = { list: occEdits.list, steps: [] };

    function lower(s) { return String(s || '').trim().toLowerCase(); }

    function byName(a, b) { return a.localeCompare(b); }

    // The occupation on the list with this name, whatever its capitals; '' when there is none.
    function onList(name) {
        var found = '';
        API.occupations.forEach(function (o) { if (lower(o) === lower(name)) found = o; });
        return found;
    }

    // Request quotas: Projects > Activity > an employee > Assigned Requests, the old Feriiz
    // "List Assigned Request" (Baldy, 03-11-2026). The admin gives each person how much of a
    // request type they may use, e.g. Remote Work 20 days a year; employees ask for it in the
    // mobile app and the project's Requests page approves it. type = the group shown in the
    // list, unit = 'day' or 'idr', period = how often the quota starts again. Prototype list
    // until the API gives the real one.
    var REQUEST_TYPES = [
        { name: 'Annual Leave',       type: 'Leave',  unit: 'day', period: 'Yearly' },
        { name: 'Sick Leave',         type: 'Leave',  unit: 'day', period: 'Yearly' },
        { name: 'Permission',         type: 'Leave',  unit: 'day', period: 'Yearly' },
        { name: 'Time in lieu',       type: 'Leave',  unit: 'day', period: 'Yearly' },
        { name: 'Public Holiday',     type: 'Leave',  unit: 'day', period: 'Yearly' },
        { name: 'National Leave',     type: 'Leave',  unit: 'day', period: 'Yearly' },
        { name: 'Long Service Leave', type: 'Leave',  unit: 'day', period: 'Yearly' },
        { name: 'Marriage Leave',     type: 'Leave',  unit: 'day', period: 'Yearly' },
        { name: 'Unpaid Leave',       type: 'Leave',  unit: 'day', period: 'Yearly' },
        { name: 'Remote Work',        type: 'Remote', unit: 'day', period: 'Yearly' },
        { name: 'Meal',               type: 'Claim',  unit: 'idr', period: 'Monthly' },
        { name: 'Transport',          type: 'Claim',  unit: 'idr', period: 'Monthly' },
        { name: 'Medical Claim',      type: 'Claim',  unit: 'idr', period: 'Yearly' },
        { name: 'Others',             type: 'Other',  unit: 'day', period: 'Yearly' }
    ];
    // Demo: until something is assigned to a person in a project, they start with these.
    var DEFAULT_ASSIGNED = [
        { type: 'Annual Leave', amount: 12 },
        { type: 'Sick Leave', amount: 12 },
        { type: 'Remote Work', amount: 20 }
    ];
    var ASSIGNED_KEY = 'feriiz_assigned_requests_v1';
    var assignedEdits = {};
    try { assignedEdits = JSON.parse(localStorage.getItem(ASSIGNED_KEY) || '{}') || {}; } catch (e) { assignedEdits = {}; }

    /* ---- Original Anomali team (12 people) — for Requests & Calendar ---- */
    var ANOMALI_EMPLOYEES = [
        { code: 'ADA27B1B2E650H0X', name: 'Adam Ferial',         occupation: 'Graphic Design',   pin: '3131', photoFile: 'adam-ferial_1689213258972QWGCYFQ_1770362381449KFDCLNS.jpg' },
        { code: 'APR8940K8VB44L8',  name: 'Apriyanto Apriyanto', occupation: 'Teknisi',          pin: '2714', photoFile: 'apriyanto-apriyanto_1621850525850PHJHHMX_1770362419047ZJYLSJN.jpg' },
        { code: 'BILFBY9N8YJ1YDN',  name: 'Baldyas Satrio',      occupation: 'Graphic Design',   pin: '2218', photoFile: 'baldyas-satrio_1719889375870VXHPKRR_1770005188161PFGYCTG.jpg' },
        { code: 'IFAT8WJ2DM',       name: 'Ifan Faizal Adnan',   occupation: 'Sr.Programmer',    pin: '1840', photoFile: 'ifan-faizal-adnan_1620206785015MBCPYVL_1773047618343SVWDDHF.jpg' },
        { code: 'IND693283053999',  name: 'Indra Naftali',       occupation: 'Manager',          pin: '5190', photoFile: 'indra-naftali_1620292947975SJGDKRW_1770362519575KZRDYJQ.jpg' },
        { code: 'MAUNZ1TL5H0Q7GG',  name: 'Mauli Hidayat',       occupation: 'Marketing',        pin: '7402', photoFile: 'mauli-hidayat_1702870246840CSGXRBZ_1770362636360NSDZCPZ.jpg' },
        { code: 'RADVBYR5171FSC6',  name: 'Raden Maulana',       occupation: 'Frontend',         pin: '6629', photoFile: 'raden-maulana_1620291488566YRBPCKR_1770359737806BBDBVNN.jpg' },
        { code: 'STEPRQTY99',       name: 'Steven Febrianto',    occupation: 'Backend',          pin: '8027', photoFile: 'steven-febrianto_1620206785015NDMGHJW_1770362804080TMPZQVJ.jpg' },
        { code: 'VER2FWV8L80S5SX',  name: 'Veronica Nathalia',   occupation: 'Graphic Design',   pin: '4075', photoFile: 'veronica-nathalia_1672729358803HTZMQXL_1770362780009DWBDQYQ.jpg' },
        { code: 'YENX6LH3X9',       name: 'Yenni Tedjakoesoemo', occupation: 'HR Administrator', pin: '9064', photoFile: 'yenni-tedjokoesoemo_1621590860902KTBPYXR_1770362740255MYSGRLH.jpg' },
        { code: 'ZICOJMQN8SQ5RDT',  name: 'Zicky Affan',         occupation: '3D Artist',        pin: '5861', photoFile: 'zicky-affan_1684726717948GTJWVGM_1770362757807BGLXFRL.jpg' },
        { code: 'SAN79P3WFFK4MQM',  name: 'Sandy Santuy',        occupation: 'Graphic Design',   pin: '7903', photoFile: 'Sandy Santuy.jfif' }
    ];

    function req(id, code, project, type, date, status) {
        return {
            id: id, employeeCode: code, projectCode: project, type: type,
            dateStart: date, dateEnd: date, status: status, pic: 'Judith Anastalio',
            submittedAt: date + 'T08:00:00+07:00', reason: ''
        };
    }
    // Sample attachments (assets/attachments/, marked "CONTOH"). With the API,
    // each request carries its own list: [{ name, url, type, size }].
    function file(name, size) {
        return { name: name, url: 'assets/attachments/' + name, type: 'image/svg+xml', size: size };
    }
    var ATTACHMENTS = {
        'REQ-0001': [file('surat-sakit-sandy-santuy.svg', 1793)],
        'REQ-0003': [file('surat-sakit-raden-maulana.svg', 1795)],
        'REQ-0005': [file('surat-sakit-adam-ferial.svg', 1809), file('resep-obat-adam-ferial.svg', 1175)],
        'REQ-0011': [file('surat-sakit-mauli-hidayat.svg', 1810)]
    };

    var ANOMALI_REQUESTS = [
        req('REQ-0001', 'SAN79P3WFFK4MQM', 'ANM001', 'Sick Leave',   '2026-10-12', 'Accepted'),
        req('REQ-0002', 'STEPRQTY99',      'ANM001', 'Annual Leave', '2026-10-13', 'Accepted'),
        req('REQ-0003', 'RADVBYR5171FSC6', 'ANM001', 'Sick Leave',   '2026-10-13', 'Accepted'),
        req('REQ-0004', 'YENX6LH3X9',      'ANM001', 'Remote Work',  '2026-10-14', 'Accepted'),
        req('REQ-0005', 'ADA27B1B2E650H0X','ANM001', 'Sick Leave',   '2026-10-14', 'Accepted'),
        req('REQ-0006', 'ADA27B1B2E650H0X','DCG015', 'Remote Work',  '2026-10-15', 'Accepted'),
        req('REQ-0007', 'MAUNZ1TL5H0Q7GG', 'DCG015', 'Annual Leave', '2026-10-19', 'Accepted'),
        req('REQ-0008', 'IFAT8WJ2DM',      'ANM001', 'Annual Leave', '2026-10-20', 'Accepted'),
        req('REQ-0009', 'RADVBYR5171FSC6', 'ANM001', 'Sick Leave',   '2026-10-12', 'Accepted'),
        req('REQ-0010', 'IFAT8WJ2DM',      'ANM001', 'Remote Work',  '2026-10-21', 'Pending'),
        req('REQ-0011', 'MAUNZ1TL5H0Q7GG', 'DCG015', 'Sick Leave',   '2026-10-21', 'Pending'),
        req('REQ-0012', 'MAUNZ1TL5H0Q7GG', 'ANM001', 'Annual Leave', '2026-10-16', 'Accepted'),
        req('REQ-0013', 'VER2FWV8L80S5SX', 'ANM001', 'Annual Leave', '2026-10-23', 'Accepted'),
        req('REQ-0014', 'STEPRQTY99',      'DGH105', 'Remote Work',  '2026-10-14', 'Accepted'),
        req('REQ-0015', 'ZICOJMQN8SQ5RDT', 'ANM001', 'Remote Work',  '2026-10-15', 'Accepted'),
        req('REQ-0016', 'BILFBY9N8YJ1YDN', 'DCG015', 'Remote Work',  '2026-10-21', 'Accepted'),
        req('REQ-0017', 'IND693283053999', 'ANM001', 'Remote Work',  '2026-10-21', 'Accepted'),
        req('REQ-0018', 'APR8940K8VB44L8', 'DGH105', 'Sick Leave',   '2026-10-21', 'Accepted')
    ];
    ANOMALI_REQUESTS.forEach(function (r) { r.attachments = ATTACHMENTS[r.id] || []; });
    var ANOMALI_HOLIDAYS = [
        { name: 'Hari Buruh Internasional', date: '2026-05-01', type: 'national' },
        { name: 'Kenaikan Isa Al Masih',    date: '2026-05-14', type: 'national' },
        { name: 'Idul Adha (Lebaran Haji)', date: '2026-05-27', type: 'national' },
        { name: 'Idul Adha (Lebaran Haji)', date: '2026-05-28', type: 'national' },
        { name: 'Hari Raya Waisak',         date: '2026-05-31', type: 'national' }
    ];

    // Sample closings: the same rows dev.feriiz.com shows for a project (Oct 2026).
    // With the API each closing lists its own people; here the next few
    // employees of the project stand in for them. What "Others" means is still
    // being confirmed; on dev they are extra people in the details with no status.
    // Inside the demo's days (until 21-12-2026 on 27 Aug and 1 Oct, as dev.feriiz.com), so a closing
    // imported to the Report lands on days it shows. in/out: the times written at closing. Two of them
    // have a whole crew (22-12-2026), so the list has an end to scroll to.
    var SAMPLE_CLOSINGS = [
        { id: 'CLS-0006', closedAt: '2026-11-13T15:55:00+07:00', employees: 0, others: 1, note: '' },
        { id: 'CLS-0005', closedAt: '2026-11-13T15:55:00+07:00', employees: 0, others: 1, note: '' },
        { id: 'CLS-0004', closedAt: '2026-11-13T14:00:00+07:00', employees: 28, others: 1, note: 'Percobaan', in: '07:30', out: '16:00' },
        { id: 'CLS-0003', closedAt: '2026-11-12T13:53:00+07:00', employees: 3, others: 1, note: 'Tambahan', in: '08:00', out: '17:00' },
        { id: 'CLS-0002', closedAt: '2026-11-12T13:49:00+07:00', employees: 3, others: 1, note: 'Tambahan hari ini', in: '08:00', out: '17:00' },
        { id: 'CLS-0001', closedAt: '2026-11-12T13:49:00+07:00', employees: 24, others: 1, note: '', in: '07:45', out: '17:00' }
    ];

    // The closings imported in this browser: { 'project|closing id': { at, by } } (project_closing.html).
    var CLOSING_IMPORTS_KEY = 'feriiz_closing_imports_v1';
    var demoDays = null;   // the attendance per date and per 'project|date', made when it is first asked for

    // The same text always gives the same number, from 0 to 1: a sample that is alike on every load.
    function chance(text) {
        var h = 2166136261;
        for (var i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
        h = Math.imul(h ^ (h >>> 16), 73244475);
        return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    }

    // The day whose attendance a date shows: its own, or for a date the demo has none of (it is 9 Oct - 14 Nov 2026) the
    // same weekday from one of its weeks, another one every week. So the Dashboard shows any day up to today (Baldy,
    // 22-12-2026: "yang bisa di pilih tanggal 22 kebawah"). With the API a date only has its own.
    function demoDay(date) {
        if (!demoDays) {
            demoDays = { of: {}, sameWeekday: [[], [], [], [], [], [], []] };
            API.attendance.forEach(function (rec) {
                [rec.date, rec.projectCode + '|' + rec.date].forEach(function (key) {
                    (demoDays.of[key] || (demoDays.of[key] = [])).push(rec);
                });
            });
            Object.keys(demoDays.of).filter(function (key) { return key.length === 10; }).sort().forEach(function (day) {
                demoDays.sameWeekday[new Date(day).getUTCDay()].push(day);
            });
        }
        if (demoDays.of[date]) return date;
        var at = new Date(date), days = demoDays.sameWeekday[at.getUTCDay()] || [];
        return days.length ? days[Math.abs(Math.floor(at.getTime() / 604800000)) % days.length] : date;
    }

    var API = {
        meta: null,
        occupations: [],
        projects: [],
        employees: [],
        attendance: [],
        requests: [],
        generatedRequests: [],
        holidays: [],
        // The dataset's own holidays: the days its attendance marks 'holiday'
        // (the Calendar keeps the curated Anomali list in `holidays`).
        datasetHolidays: [],
        _empByCode: {},
        _projByCode: {},
        findEmployeeByCode: function (code) { return this._empByCode[code] || null; },
        findProjectByCode: function (code) { return this._projByCode[code] || null; },
        // Newest first: [{ id, projectCode, closedAt, note, employees: [person], others: [person] }],
        // person = { name, code, occupation, status, clockIn, clockOut }.
        closingsForProject: function (projectCode) {
            var team = this.employees.filter(function (e) { return (e.projects || []).indexOf(projectCode) >= 0; });
            var next = 0;
            function person(e, status, c) {
                return { name: e.name, code: e.code, occupation: e.occupation || '', status: status,
                         clockIn: (c && c.in) || '', clockOut: (c && c.out) || '' };
            }
            return SAMPLE_CLOSINGS.map(function (c, i) {
                var people = team.slice(next, next + c.employees);
                next += c.employees;
                var others = [];
                for (var k = 0; k < c.others; k++) others.push(ANOMALI_EMPLOYEES[(3 + i + k) % ANOMALI_EMPLOYEES.length]);
                return {
                    id: c.id, projectCode: projectCode, closedAt: c.closedAt, note: c.note,
                    employees: people.map(function (e) { return person(e, 'manual', c); }),
                    others: others.map(function (e) { return person(e, ''); })
                };
            });
        },
        // Everyone's attendance on a day.
        attendanceOn: function (date) {
            var day = demoDay(date);
            return demoDays.of[day] || [];
        },
        // The workers in a project's imported closings of a day, by code; null when none is imported. The Dashboard's
        // yellow candle counts them (Baldy, 22-12-2026: "tambahin candle kuning nya deh buat simulasi"). On the days
        // of SAMPLE_CLOSINGS it is what was imported in Closing, so importing one there brings its candle. Any other
        // day is a sample as if imported, made from that day's attendance: the foreman left out a few the machine
        // saw and wrote down a few it did not.
        closedWorkers: function (projectCode, date) {
            if (SAMPLE_CLOSINGS.some(function (c) { return c.closedAt.slice(0, 10) === date; })) {
                var imported = {}, codes = {};
                try { imported = JSON.parse(localStorage.getItem(CLOSING_IMPORTS_KEY) || '{}') || {}; } catch (e) { /* none */ }
                var closings = this.closingsForProject(projectCode).filter(function (c) {
                    return c.closedAt.slice(0, 10) === date && imported[projectCode + '|' + c.id];
                });
                closings.forEach(function (c) { c.employees.forEach(function (p) { codes[p.code] = true; }); });
                return closings.length ? Object.keys(codes) : null;
            }
            var missed = chance(projectCode + date) * 0.06, day = demoDay(date);
            var there = (demoDays.of[projectCode + '|' + day] || []).filter(function (rec) {
                var seen = rec.status === 'present' && (rec.inTime || rec.outTime);
                var luck = chance(rec.employeeCode + date);
                return seen ? luck >= missed : rec.status === 'absent' && luck < 0.7;
            });
            return there.length ? there.map(function (rec) { return rec.employeeCode; }) : null;
        },
        requestTypes: REQUEST_TYPES,
        findRequestType: function (name) {
            var key = String(name || '').trim().toLowerCase();
            return REQUEST_TYPES.filter(function (t) { return t.name.toLowerCase() === key; })[0] || null;
        },
        // [{ id, type, amount, notes, at, by }] given to one person in one project (copies).
        assignedRequestsOf: function (projectCode, employeeCode) {
            var key = projectCode + '|' + employeeCode;
            if (Object.prototype.hasOwnProperty.call(assignedEdits, key)) {
                return assignedEdits[key].map(function (a) { return Object.assign({}, a); });
            }
            return DEFAULT_ASSIGNED.map(function (a, i) { return { id: 'AR-DEMO-' + i, type: a.type, amount: a.amount, notes: '', at: '', by: '' }; });
        },
        saveAssignedRequests: function (projectCode, employeeCode, list) {
            assignedEdits[projectCode + '|' + employeeCode] = list;
            try { localStorage.setItem(ASSIGNED_KEY, JSON.stringify(assignedEdits)); } catch (e) { /* kept for this page only */ }
        },
        // settings = { workStart, workEnd, cutOff, defaultWork, defaultOvertime, defaultDays, tolerance, penalty } from the
        // project's Work Hours page (Settings until 24-11-2026; on Project Detail until 18-11), or
        // { defaultHours } from its Occupation page: { occupations: [{ occupation, custom, days: {
        // Sun: { use, in, out }, ... } }] }: a tick per weekday and, when the day has its own, a
        // log in and a log out ("08:00"); a day without them follows the project's Working Day
        // (defaultDayOf reads them, and the rows saved before 07-12-2026: { use, daily, days: {
        // Sun: { work, ot } } } in hours, with defaultHours.useInReport). Or { occupationOverrides:
        // { code: occupation } } (people moved there; occupationHistory is their log,
        // activity-log.js), or { occupations: [names] } from its
        // Manage Occupations.
        saveProjectSettings: function (code, settings) {
            if (!code || !settings) return;
            var edit = projectEdits[code] || (projectEdits[code] = {});
            Object.keys(settings).forEach(function (k) { if (settings[k] != null) edit[k] = settings[k]; });
            var project = this._projByCode[code];
            if (project) Object.keys(edit).forEach(function (k) { project[k] = edit[k]; });
            try { localStorage.setItem(PROJECT_KEY, JSON.stringify(projectEdits)); } catch (e) { /* kept for this page only */ }
        },
        // The working hours of a day from Start to End ("08:00", "17:00"), less the hour of break
        // when there is room for one: 8 of 08:00-17:00, as the Report counts a full working day
        // (Baldy, 13-11-2026). An End before the Start is the next day. 0 when either is not a time.
        workingHours: function (start, end) {
            var a = clockMinutes(start);
            var b = clockMinutes(end);
            if (a == null || b == null) return 0;
            var span = (b > a ? b - a : b + 24 * 60 - a) / 60;
            return Math.round((span > 1 ? span - 1 : span) * 100) / 100;
        },
        // A project's Working Day, { work, ot } in hours (Project Detail, Baldy, 18-11-2026: "di
        // project detail tambahin colom lagi namanya working day, jadi ini tuh buat default nya
        // project itu, cuma cukup 2 coloms aja working hour yang sehari dan overtime nya"). The
        // working hour comes from its Working Time ("working hour nya itu dia bakal otomatis keisi
        // ketika working time nya di isi"), unless it was typed there (defaultWork, since
        // 11-12-2026: "ini boleh bisa di ganti ya, biar selaras sama yang batch update"; it could
        // not be until then); the overtime is set there (defaultOvertime), 2 until it is. The
        // Report's Overwrite Hours gives these hours with Project picked. A day on the project's Occupation
        // page starts at it ("ketika ada occupation baru di sana dia waktu nya lansung mengikuti
        // working day dari project nya") and follows it until it is given its own log in and out.
        // With a weekday ('Sat'), that day's: since 15-12-2026 the project has its hours per weekday,
        // Sunday to Saturday (Baldy: "yang mau project nya itu juga harus ada data dari minggu sampe
        // sabtu nya… di form project detail"), its Default Hours there. Kept as defaultDays { Sat: {
        // work, ot, in, out } }, only the days set; the others follow the Working Day. 0 work is a day
        // without hours (off: true). in / out are its log in and log out (project-week.js); a day kept
        // by v3.7.179 has none.
        projectWorkingDay: function (project, dayName) {
            var day = dayName && project && project.defaultDays && project.defaultDays[dayName];
            if (day) {
                var dayWork = Math.max(0, Number(day.work) || 0);
                return dayWork ? { work: dayWork, ot: Math.max(0, Number(day.ot) || 0) } : { work: 0, ot: 0, off: true };
            }
            var own = project && project.defaultWork != null && project.defaultWork !== '' ? Number(project.defaultWork) : 0;
            var work = own > 0 ? own : API.workingHours((project && project.workStart) || '08:00', (project && project.workEnd) || '17:00');
            var ot = project && project.defaultOvertime != null && project.defaultOvertime !== '' ? Number(project.defaultOvertime) : NEW_OCCUPATION_DAY.ot;
            return { work: work || NEW_OCCUPATION_DAY.work, ot: Math.max(0, ot || 0) };
        },
        // What a log in and a log out count in a project, { work, ot } in hours, as the Report counts
        // any logs (report.js, computeHours; Baldy, 02-12-2026: "8 jam itu di cut sesuai dengan yang
        // di set di project nya… sisa nya jadi overtime"): the hours up to the project's working
        // hours, what is worked beyond its Working Time as overtime in whole hours. 08:00 - 19:00 on
        // a 08:00-17:00 project is 8 and 2. Nothing when either is not a time or the out is not later.
        hoursFromTimes: function (project, inTime, outTime) {
            var i = clockMinutes(inTime);
            var o = clockMinutes(outTime);
            if (i == null || o == null || o <= i) return { work: 0, ot: 0 };
            var period = API.projectWorkingDay(project).work;
            var worked = (o - i) / 60;
            var over = worked - Math.max(period, workingSpan(project).span / 60);
            return { work: round2(Math.min(worked, period)), ot: Math.max(0, Math.floor(round2(over) + 1e-9)) };
        },
        // The log in and log out that make these hours and overtime in a project: its Working
        // Time's start, and as long after it as they take (8 and 2 on 08:00-17:00: 08:00 - 19:00).
        timesFromHours: function (project, work, ot) {
            var time = workingSpan(project);
            var period = API.projectWorkingDay(project).work;
            var hours = Math.max(0, Number(work) || 0);
            var over = Math.max(0, Number(ot) || 0);
            var worked = hours >= period ? time.span / 60 + (hours - period) + over : hours + over;
            return { in: clockOf(time.start), out: clockOf(time.start + worked * 60) };
        },
        // The log in and log out of the project's Working Day: its Working Time, the out later by
        // its Overtime. A ticked day that was never edited has these.
        // With a weekday, that day's: the two set in Project Detail, else the ones its hours make;
        // one without hours has the usual day's.
        projectDefaultTimes: function (project, dayName) {
            var day = API.projectWorkingDay(project, dayName);
            var set = !day.off && dayName && project && project.defaultDays && project.defaultDays[dayName];
            if (set && clockMinutes(set.in) != null && clockMinutes(set.out) != null) return { in: set.in, out: set.out };
            if (day.off) day = API.projectWorkingDay(project);
            return API.timesFromHours(project, day.work, day.ot);
        },
        // The Default Hours of an occupation in a project on one weekday ('Mon'), as its Occupation
        // page shows and saves them (the whiteboard of 07-12-2026: a tick per day and occupation,
        // and in a ticked day its hours / overtime over a log in and a log out, with an edit):
        // { use, in, out, work, ot, custom }.
        // - use: the day has Default Hours (a filled day on the Occupation page; "No hours"
        //   without). The Report takes them only where an admin applies them (Batch Update > Apply
        //   Hours > Occupation, 09-12-2026; until then they counted by themselves, behind the
        //   project's tick). An occupation never saved has none. Saved before 07-12-2026: the
        //   occupation's own tick (24-11) or the project's one tick (useInReport).
        // - in / out: the day's own, else the project's (projectDefaultTimes), which follow its
        //   Working Day when that changes. work / ot come from them (hoursFromTimes), unless the
        //   day was given its own hours as well (saved work / ot beside in / out: own: true), as
        //   the Report's Add Log takes them (07-12-2026).
        // - A day saved in hours before 07-12-2026 ("8/2") keeps those hours; its in / out are the
        //   times that make them. 0 hours there is a day without Default Hours (off: true).
        defaultDayOf: function (project, occupation, dayName) {
            var dh = (project && project.defaultHours) || {};
            var rows = dh.occupations || [];
            var row = null;
            for (var i = 0; i < rows.length; i++) {
                if (rows[i].occupation === occupation) { row = rows[i]; break; }
            }
            var base = API.projectDefaultTimes(project, dayName);
            var std = API.projectWorkingDay(project, dayName);
            // follows: the day has the project's hours of that weekday, not its own.
            var follows = { use: false, in: base.in, out: base.out, work: std.work, ot: std.ot, custom: false, follows: true };
            var oldUse = row && typeof row.use === 'boolean' ? row.use : Boolean(dh.useInReport);
            if (!row) { follows.use = oldUse; return follows; }
            var saved = (row.days || {})[dayName] || row.daily || null;
            var use = saved && typeof saved.use === 'boolean' ? saved.use : oldUse;
            if (saved && clockMinutes(saved.in) != null && clockMinutes(saved.out) != null) {
                if (saved.work != null) {
                    return { use: use, in: saved.in, out: saved.out, work: Math.max(0, Number(saved.work) || 0),
                             ot: Math.max(0, Number(saved.ot) || 0), custom: true, own: true };
                }
                var counted = API.hoursFromTimes(project, saved.in, saved.out);
                return { use: use, in: saved.in, out: saved.out, work: counted.work, ot: counted.ot,
                         custom: saved.in !== base.in || saved.out !== base.out };
            }
            if (saved && saved.work != null) {
                var work = Math.max(0, Number(saved.work) || 0);
                var ot = Math.max(0, Number(saved.ot) || 0);
                if (!work) { follows.work = 0; follows.ot = 0; follows.off = true; follows.follows = false; return follows; }
                if (work === std.work && ot === std.ot) { follows.use = use; return follows; }
                var made = API.timesFromHours(project, work, ot);
                return { use: use, in: made.in, out: made.out, work: work, ot: ot, custom: true, hours: true };
            }
            follows.use = use;
            return follows;
        },
        // The hours of that day, { work, ot }, or null when it has none (a day saved as 0 hours
        // before 07-12-2026): then its real logs count, in the Client print too. The Report, its
        // print and Attendance read it here.
        defaultHoursOf: function (project, occupation, dayName) {
            var day = API.defaultDayOf(project, occupation, dayName);
            return day.work > 0 ? { work: day.work, ot: day.ot } : null;
        },
        // The hours a full day needs on that weekday, where real logs are cut and the rest is
        // overtime (the Report, Attendance): the occupation's own, else the project's usual day. The
        // project's hours of one weekday do not cut the logs: they count only where an admin sets
        // them (Overwrite Hours, 15-12-2026) and in the Client print. Null without hours.
        fullDayOf: function (project, occupation, dayName) {
            var day = API.defaultDayOf(project, occupation, dayName);
            return (day.follows ? API.projectWorkingDay(project).work : day.work) || null;
        },
        // A project's occupations, A to Z: the ones saved on its Settings page (Manage Occupations,
        // Baldy, 17-11-2026: "di project setting tambahin manage occupation, jadi bisa add
        // occupation"), and always those of the employees assigned to it: one its employees have
        // cannot be taken off ("menurutku ga bisa di remove ya, paling take off dulu employee nya,
        // baru occupation nya"). Until it is saved there, only the employees' ones.
        projectOccupations: function (project) {
            if (!project) return [];
            var seen = {};
            var names = [];
            function add(name) {
                var clean = String(name || '').trim();
                if (clean && !seen[lower(clean)]) { seen[lower(clean)] = true; names.push(clean); }
            }
            (Array.isArray(project.occupations) ? project.occupations : []).forEach(add);
            API.employees.forEach(function (e) { if ((e.projects || []).indexOf(project.code) >= 0) add(API.projectOccupationOf(project, e)); });
            return names.sort(byName);
        },
        // The occupation an employee has in a project: the one the project's Work Hours page moved
        // them to (occupationOverrides { code: occupation }), else their own on Employees, which
        // stays as it is (Baldy after Pak Stef, 24-11-2026: "secara master nya dia tetep misal nya
        // sebagai tukang kayu… tapi dia di assign ke tukang baru"). The project's Report, its
        // print, Activity, Attendance and Default Hours all go by it.
        projectOccupationOf: function (project, employee) {
            if (!employee) return '';
            var moved = project && project.occupationOverrides && project.occupationOverrides[employee.code];
            return moved || employee.occupation || '';
        },
        // The project's employees as the project sees them: one moved there is a copy with that
        // occupation (and masterOccupation, their own); the rest are the employees themselves.
        projectEmployees: function (project) {
            if (!project) return [];
            return API.employees.filter(function (e) { return (e.projects || []).indexOf(project.code) >= 0; }).map(function (e) {
                var occupation = API.projectOccupationOf(project, e);
                return occupation !== (e.occupation || '') ? Object.assign({}, e, { occupation: occupation, masterOccupation: e.occupation || '' }) : e;
            });
        },
        // Whether a project's Default Hours count by themselves (usesProjectDefaultHours,
        // usesDefaultHours, anyUsesDefaultHours, behind "Use these hours for the project") was
        // taken out on 09-12-2026: the Report applies them on an admin's word (Overwrite Hours).
        // Settings > Manage Occupations: the project's occupations as ticked there.
        saveProjectOccupations: function (code, names) {
            this.saveProjectSettings(code, { occupations: names.slice().sort(byName) });
        },
        // An employee assigned to a project brings their occupation when the project does not
        // have it yet (Baldy, 17-11-2026: "kalau misal sebuah employee ketika di tambahin di manage
        // employee dan dia itu occupations nya ... tidak ada occupations di project itu, maka nanti
        // di project settings nya bertambah ya occupation baru"). Its Default Hours start at the
        // project's Working Day.
        // The names that were new to the project.
        addProjectOccupations: function (code, names) {
            var project = this._projByCode[code];
            if (!project) return [];
            var list = this.projectOccupations(project);
            var have = {};
            list.forEach(function (n) { have[lower(n)] = true; });
            var added = [];
            (names || []).forEach(function (name) {
                var clean = String(name || '').trim();
                if (!clean || have[lower(clean)]) return;
                have[lower(clean)] = true;
                added.push(clean);
            });
            if (added.length) this.saveProjectOccupations(code, list.concat(added));
            return added;
        },
        // Occupations, A to Z, each with how many employees have it (Employees > Manage
        // Occupations, Baldy, 12-11-2026: "tambahin tombol buat tambah occupation… ada checlist nya
        // terus bisa delete juga"; no rename: "ini edit occupation harusnya tidak ada deh").
        occupationList: function () {
            var count = {};
            API.employees.forEach(function (e) { if (e.occupation) count[lower(e.occupation)] = (count[lower(e.occupation)] || 0) + 1; });
            return API.occupations.slice().sort(byName).map(function (name) { return { name: name, employees: count[lower(name)] || 0 }; });
        },
        // '' when added, else what is wrong.
        addOccupation: function (name) {
            var clean = String(name || '').trim().replace(/\s+/g, ' ');
            if (!clean) return 'Type the occupation\'s name.';
            var same = onList(clean);
            if (same) return same + ' is already on the list.';
            API.occupations.push(clean);
            API.occupations.sort(byName);
            saveOccupations();
            return '';
        },
        // Takes these occupations off the list and off their employees; how many employees lost one.
        deleteOccupations: function (names) {
            var gone = {};
            names.forEach(function (n) { gone[lower(n)] = true; });
            var step = ['delete', API.occupations.filter(function (o) { return gone[lower(o)]; })];
            API.occupations = API.occupations.filter(function (o) { return !gone[lower(o)]; });
            occEdits.steps.push(step);
            var cleared = occupationStep(API.employees, step);
            dropDefaultHours(gone);
            dropProjectOccupations(gone);
            saveOccupations();
            return cleared;
        },
        initialsAvatar: function (name) { return buildInitialsAvatar(name); },
        avatarSrc: function (employee) {
            // Only the Anomali team has photo files (photoFile). The generated employees'
            // `photo` slugs have no file behind them, so they get initials instead of a
            // request that fails (25 404s per list page, backlog A4).
            if (employee && employee.photoFile) {
                return 'assets/images/employees/' + encodeURIComponent(employee.photoFile);
            }
            return buildInitialsAvatar(employee ? employee.name : '');
        }
    };

    function saveOccupations() {
        occEdits.list = API.occupations.slice();
        try { localStorage.setItem(OCC_KEY, JSON.stringify(occEdits)); } catch (e) { /* kept for this page only */ }
    }

    // One step on these people: a deleted occupation leaves them without (an old rename step
    // gives them its new name). How many people it changed.
    function occupationStep(people, step) {
        var n = 0;
        var from = {};
        if (step[0] === 'rename') from[lower(step[1])] = step[2];
        else if (step[0] === 'delete') (step[1] || []).forEach(function (name) { from[lower(name)] = ''; });
        people.forEach(function (e) {
            var k = lower(e.occupation);
            if (!k || !Object.prototype.hasOwnProperty.call(from, k)) return;
            e.occupation = from[k];
            n++;
        });
        return n;
    }

    // At load: the list as it was left, and every step again on the employees, in order.
    function applyOccupationEdits() {
        if (Array.isArray(occEdits.list)) API.occupations = occEdits.list.slice();
        occEdits.steps.forEach(function (step) { occupationStep(API.employees, step); });
    }

    // Each project's Default Hours lose the rows of the deleted occupations (gone: lower-case
    // name -> true).
    function dropDefaultHours(gone) {
        API.projects.forEach(function (p) {
            var rows = p.defaultHours && p.defaultHours.occupations;
            if (!rows || !rows.length) return;
            var next = rows.filter(function (r) { return !gone[lower(r.occupation)]; });
            if (next.length < rows.length) API.saveProjectSettings(p.code, { defaultHours: Object.assign({}, p.defaultHours, { occupations: next }) });
        });
    }

    // ... and the deleted occupations leave each project's own list (Settings > Manage Occupations).
    function dropProjectOccupations(gone) {
        API.projects.forEach(function (p) {
            if (!Array.isArray(p.occupations)) return;
            var next = p.occupations.filter(function (o) { return !gone[lower(o)]; });
            if (next.length < p.occupations.length) API.saveProjectSettings(p.code, { occupations: next });
        });
    }

    function buildInitialsAvatar(name) {
        var parts = (name || '?').trim().split(/\s+/);
        var initials = ((parts[0] || '')[0] || '?') + ((parts[1] || '')[0] || '');
        initials = initials.toUpperCase();
        // Colour derived from name — stable per person
        var hash = 0;
        for (var i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
        var hue = Math.abs(hash) % 360;
        var bg = 'hsl(' + hue + ', 55%, 50%)';
        var svg =
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">' +
                '<rect width="48" height="48" fill="' + bg + '"/>' +
                '<text x="24" y="30" font-family="Poppins,sans-serif" font-size="18" font-weight="700" ' +
                    'fill="#fff" text-anchor="middle">' + initials + '</text>' +
            '</svg>';
        return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
    }

    API.ready = fetch(DATA_URL, { cache: 'force-cache' })
        .then(function (r) {
            if (!r.ok) throw new Error('feriiz-data.json ' + r.status);
            return r.json();
        })
        .then(function (data) {
            API.meta = data.meta || null;
            API.occupations = data.occupations || [];
            API.projects = data.projects || [];
            API.employees = data.employees || [];
            API.attendance = data.attendance || [];
            // A lone tap is the log in: the attendance system has no day with a log out and no log
            // in, it cuts the day off and takes the tap as the log in, even at 16:59 on an
            // 08:00–17:00 project (Baldy, 13-11-2026, from the backend). The generated dataset has
            // 1,460 such days (taps from 16:00 to 19:59); they become a log in without its log out.
            // A log is kept to the minute, its seconds dropped: 08:25:12 is 08:25 (kept as
            // "08:25:00" for the pages that read seconds) (Baldy, 10-12-2026: "log itu ga perlu sampe detik deh, jadi cukup jam dan menit").
            API.attendance.forEach(function (r) {
                if (!r.inTime && r.outTime) {
                    r.inTime = r.outTime;
                    r.outTime = '';
                }
                if (r.inTime) r.inTime = String(r.inTime).slice(0, 5) + ':00';
                if (r.outTime) r.outTime = String(r.outTime).slice(0, 5) + ':00';
            });
            API.employees.forEach(function (e) { API._empByCode[e.code] = e; });
            applyOccupationEdits();
            API.projects.forEach(function (p) {
                var edit = projectEdits[p.code];
                if (edit) Object.keys(edit).forEach(function (k) { p[k] = edit[k]; });
                API._projByCode[p.code] = p;
            });

            // Requests & Calendar use the curated Anomali-12 demo, not the
            // large generated request set. Register the 12 employees so
            // findEmployeeByCode() resolves them (name + photo).
            // The generated set (220 requests, matching the sick/leave/remote
            // days in attendance) stays available for one person's Request page.
            API.generatedRequests = data.requests || [];
            API.datasetHolidays = data.holidays || [];
            API.requests = ANOMALI_REQUESTS;
            API.holidays = ANOMALI_HOLIDAYS;
            ANOMALI_EMPLOYEES.forEach(function (e) {
                if (!API._empByCode[e.code]) API._empByCode[e.code] = e;
            });

            return API;
        })
        .catch(function (err) {
            console.error('[FERIIZ_DATA] failed to load dataset:', err);
            window.setTimeout(function () {
                if (window.FeriizNotify) {
                    window.FeriizNotify.error('The application data could not be loaded. Refresh the page or try again later.', 'Data unavailable');
                }
            }, 0);
            // Even on failure, keep Requests/Calendar working with the demo.
            API.requests = ANOMALI_REQUESTS;
            API.holidays = ANOMALI_HOLIDAYS;
            ANOMALI_EMPLOYEES.forEach(function (e) {
                if (!API._empByCode[e.code]) API._empByCode[e.code] = e;
            });
            return API;
        });

    global.FERIIZ_DATA = API;

})(typeof window !== 'undefined' ? window : this);
