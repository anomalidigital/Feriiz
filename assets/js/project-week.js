/* ============================================================
   FERIIZ — Project Detail > Working Day: the project's default hours, Sunday to Saturday.

   Each day is drawn as on the project's Occupation page, the hours / overtime over a log in and a
   log out, with a pen that opens its hours (Baldy, 15-12-2026: "ini samain kaya yang kaya di
   project occupation", then "jangan sama banget deh, kayanya kita cukup kasih icon pen edit aja":
   the ticks and Batch Update of v3.7.181 are gone). A click anywhere on the day opens it too. The
   window: Log In and Log Out, which fill Working Hour and Overtime (typed, those are the day's
   own), and Delete Hours, which leaves the day with "No hours".

   This is a form, so the days wait for its Save Changes, and Cancel leaves them as they were.

   A day nobody set follows the Working Time above it: a Start or End Hour changed gives it new
   hours and times. A day set here keeps its own.

   FeriizProjectWeek.open(project)     the form opened; null for Add Project
   FeriizProjectWeek.timesChanged()    Start Hour or End Hour typed
   FeriizProjectWeek.toSave()          { defaultWork, defaultOvertime, defaultDays }
   ============================================================ */
(function () {
    'use strict';

    var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    var DAY_NAMES = { Sun: 'Sunday', Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday' };
    var current = null;          // the project in the form, null for a new one
    var week = {};               // { Sun: { work, ot, in, out, follows } }, or null for a day without hours
    var editing = null;          // 'Sun': the day the window sets
    var hoursTyped = false;      // Working Hour or Overtime typed since the times changed

    function $(id) { return document.getElementById(id); }

    function data() { return window.FERIIZ_DATA; }

    function warn(text) { if (window.FeriizNotify) FeriizNotify.warning(text, 'Not set'); }

    // "8h", "7.5h": as the Report and the Occupation page write hours.
    function hourText(h) { return String(Math.round((Number(h) || 0) * 100) / 100) + 'h'; }

    // A Start or End Hour as typed; an empty one is the project's, else the field's example. Null
    // while it is not a time yet.
    function timeIn(id, kept) {
        var el = $(id);
        var text = el.value.trim();
        return text ? window.FeriizTime.clock(text) : kept || el.placeholder;
    }

    // The project's Working Time as the form has it now, or null.
    function workingTime() {
        var start = timeIn('projStartHour', current && current.workStart);
        var end = timeIn('projEndHour', current && current.workEnd);
        return start && end ? { workStart: start, workEnd: end } : null;
    }

    /* ---------- drawing ---------- */

    function clockLine(kind, time) {
        return '<div class="feriiz-u-141"><span>' +
            '<i class="fa-solid ' + (kind === 'in' ? 'fa-arrow-right-to-bracket feriiz-u-142' : 'fa-arrow-right-from-bracket feriiz-u-144') + '" aria-hidden="true"></i>' +
            '<span class="visually-hidden">' + (kind === 'in' ? 'Log in ' : 'Log out ') + '</span>' + time + '</span></div>';
    }

    // A weekday: its head and its day with a pen. (On a narrow screen a row.)
    function dayHTML(d) {
        var day = week[d];
        var pen = '<button type="button" class="project-week-edit" title="Edit" aria-label="Edit ' + DAY_NAMES[d] + '">' +
            '<i class="fa-solid fa-pen-to-square" aria-hidden="true"></i></button>';
        return '<div class="project-week-day" data-day="' + d + '" role="group" aria-label="' + DAY_NAMES[d] + '">' +
            '<div class="occ-day-head">' + d + '</div>' +
            (day
                ? '<div class="occ-cell is-on">' +
                    '<div class="occ-cell-top"><span class="occ-cell-hours" title="Hours / overtime">' + hourText(day.work) + ' / ' + hourText(day.ot) + '</span>' + pen + '</div>' +
                    '<div class="feriiz-u-140 occ-cell-logs">' + clockLine('in', day.in) + clockLine('out', day.out) + '</div>' +
                '</div>'
                : '<div class="occ-cell">' + pen + '<span class="occ-cell-empty">No hours</span></div>') +
        '</div>';
    }

    function render() { $('projWeekGrid').innerHTML = DAYS.map(dayHTML).join(''); }

    function cellOf(d) { return document.querySelector('#projWeekGrid [data-day="' + d + '"] .occ-cell'); }

    function focusPen(d) { cellOf(d).querySelector('.project-week-edit').focus({ preventScroll: true }); }

    // The day changed pulses once and its pen takes the cursor.
    function changed(d) {
        render();
        var cell = cellOf(d);
        cell.classList.add('is-added');
        setTimeout(function () { cell.classList.remove('is-added'); }, 1000);
        focusPen(d);
    }

    /* ---------- the week, read and kept ---------- */

    function open(project) {
        current = project || null;
        week = {};
        DAYS.forEach(function (d) {
            var day = data().projectWorkingDay(current, d);
            var times = data().projectDefaultTimes(current, d);
            week[d] = day.off ? null : {
                work: day.work, ot: day.ot, in: times.in, out: times.out,
                follows: !(current && current.defaultDays && current.defaultDays[d])
            };
        });
        render();
    }

    // Start or End Hour typed: the days nobody set take the hours it gives (less the hour of
    // break), from its start, their overtime as it is.
    function timesChanged() {
        var time = workingTime();
        var hours = time && data().workingHours(time.workStart, time.workEnd);
        if (!hours) return;
        DAYS.forEach(function (d) {
            if (!week[d] || !week[d].follows) return;
            var times = data().timesFromHours(time, hours, week[d].ot);
            week[d] = { work: hours, ot: week[d].ot, in: times.in, out: times.out, follows: true };
        });
        render();
    }

    // The value most days have (the week from Monday, so a tie goes to the working days).
    function usualOf(values) {
        var best = null, most = 0;
        values.slice(1).concat(values[0]).forEach(function (v, i, list) {
            var n = list.filter(function (x) { return x === v; }).length;
            if (v && n > most) { best = v; most = n; }
        });
        return best;
    }

    // As it is kept: the usual day (defaultWork '' while it is what the Working Time gives, so it
    // follows it) and the days that differ from it, in their hours or in their log in and log out.
    function toSave() {
        var time = workingTime() || { workStart: current && current.workStart, workEnd: current && current.workEnd };
        var full = data().workingHours(time.workStart || '08:00', time.workEnd || '17:00') || 8;
        var key = function (d) { return week[d] ? week[d].work + '|' + week[d].ot : ''; };
        var usual = usualOf(DAYS.map(key));
        var work = usual ? Number(usual.split('|')[0]) : 0;
        var kept = {
            defaultWork: !work || Math.round(work * 100) === Math.round(full * 100) ? '' : work,
            defaultOvertime: usual ? Number(usual.split('|')[1]) : 2,
            defaultDays: {}
        };
        var project = { workStart: time.workStart, workEnd: time.workEnd, defaultWork: kept.defaultWork };
        DAYS.forEach(function (d) {
            var day = week[d];
            if (!day) { kept.defaultDays[d] = { work: 0, ot: 0 }; return; }
            var usualTimes = data().timesFromHours(project, day.work, day.ot);
            if (key(d) === usual && day.in === usualTimes.in && day.out === usualTimes.out) return;
            kept.defaultDays[d] = { work: day.work, ot: day.ot, in: day.in, out: day.out };
        });
        return kept;
    }

    /* ---------- a day's hours: the window of the Occupation page ---------- */

    function typedTime(id) { return window.FeriizTime.clock($(id).value.trim()) || ''; }

    // '' for an empty field, a number, or null for one that is not a number.
    function numberIn(el) {
        var text = el.value.trim().replace(',', '.');
        if (!text) return '';
        return /^\d+(\.\d+)?$/.test(text) ? Number(text) : null;
    }

    // What two times count in this project: up to the hours of its Working Time, the rest overtime.
    function counted(i, o) { return data().hoursFromTimes(workingTime() || current, i, o); }

    // The two times fill Working Hour and Overtime; typed, those stay until a time changes.
    function timesTyped() {
        var i = typedTime('projHoursIn');
        var o = typedTime('projHoursOut');
        if (i && o && o > i) {
            var h = counted(i, o);
            $('projHoursWork').value = String(h.work);
            $('projHoursOt').value = String(h.ot);
            hoursTyped = false;
        } else if (!hoursTyped) {
            $('projHoursWork').value = '';
            $('projHoursOt').value = '';
        }
        $('projHoursWork').classList.remove('is-invalid');
        $('projHoursOt').classList.remove('is-invalid');
    }

    // A day as the window starts it: one without hours at the project's usual day.
    function startOf(d) {
        if (week[d]) return week[d];
        var time = workingTime();
        var usual = usualOf(DAYS.map(function (x) { return week[x] ? week[x].work + '|' + week[x].ot : ''; }));
        var work = usual ? Number(usual.split('|')[0]) : (time && data().workingHours(time.workStart, time.workEnd)) || 8;
        var ot = usual ? Number(usual.split('|')[1]) : 2;
        var times = data().timesFromHours(Object.assign({ defaultWork: work }, time), work, ot);
        return { work: work, ot: ot, in: times.in, out: times.out };
    }

    function openHours(d) {
        editing = d;
        var day = startOf(d);
        $('projHoursProject').textContent = $('projNameInput').value.trim() || 'New project';
        $('projHoursDay').textContent = DAY_NAMES[d];
        $('projHoursIn').value = day.in;
        $('projHoursOut').value = day.out;
        $('projHoursWork').value = String(day.work);
        $('projHoursOt').value = String(day.ot);
        ['projHoursIn', 'projHoursOut', 'projHoursWork', 'projHoursOt'].forEach(function (id) { $(id).classList.remove('is-invalid'); });
        hoursTyped = false;
        $('projHoursDelete').hidden = !week[d];
        $('projHoursModal').classList.add('show');
        $('projHoursIn').focus();
        $('projHoursIn').select();
    }

    // The form stays open behind it, so the page stays locked.
    function closeHours() {
        editing = null;
        $('projHoursModal').classList.remove('show');
    }

    function cancelHours() {
        var d = editing;
        closeHours();
        if (d) focusPen(d);
    }

    function refuse(el, text) {
        el.classList.add('is-invalid');
        el.focus();
        warn(text);
    }

    function applyHours() {
        if (!editing) return;
        var inEl = $('projHoursIn'), outEl = $('projHoursOut'), workEl = $('projHoursWork'), otEl = $('projHoursOt');
        var i = typedTime('projHoursIn');
        var o = typedTime('projHoursOut');
        if (!i || !o) { refuse(!i ? inEl : outEl, 'Write the time as hours:minutes, like 08:00.'); return; }
        if (o <= i) { refuse(outEl, 'The log out must be after the log in.'); return; }
        var work = numberIn(workEl);
        var ot = numberIn(otEl) === '' ? 0 : numberIn(otEl);
        if (!(typeof work === 'number' && work > 0 && work <= 24)) { refuse(workEl, 'Fill in the Working Hour, up to 24. A day without hours: Delete Hours.'); return; }
        if (!(typeof ot === 'number' && Math.floor(ot) === ot && work + ot <= 24)) { refuse(otEl, 'Overtime is whole hours, like 1 or 2, and the day stays within 24 hours.'); return; }
        var d = editing;
        week[d] = { work: work, ot: ot, in: i, out: o, follows: false };
        closeHours();
        changed(d);
    }

    function deleteHours() {
        var d = editing;
        if (!d) return;
        week[d] = null;
        closeHours();
        changed(d);
    }

    document.addEventListener('DOMContentLoaded', function () {
        var grid = $('projWeekGrid');
        if (!grid) return;
        // The pen, or a click anywhere on the day.
        grid.addEventListener('click', function (e) {
            var cell = e.target.closest('.occ-cell');
            if (cell) openHours(cell.closest('[data-day]').dataset.day);
        });

        $('projHoursClose').addEventListener('click', cancelHours);
        $('projHoursCancel').addEventListener('click', cancelHours);
        $('projHoursApply').addEventListener('click', applyHours);
        $('projHoursDelete').addEventListener('click', deleteHours);
        $('projHoursModal').addEventListener('click', function (e) { if (e.target === this) cancelHours(); });
        $('projHoursModal').addEventListener('keydown', function (e) { if (e.key === 'Escape') cancelHours(); });
        ['projHoursIn', 'projHoursOut', 'projHoursWork', 'projHoursOt'].forEach(function (id) {
            var isTime = id === 'projHoursIn' || id === 'projHoursOut';
            $(id).addEventListener('input', function () {
                this.classList.remove('is-invalid');
                if (isTime) timesTyped();
                else hoursTyped = true;
            });
            $(id).addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); applyHours(); } });
        });
    });

    window.FeriizProjectWeek = { open: open, timesChanged: timesChanged, toSave: toSave };
})();
