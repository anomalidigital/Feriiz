/* =============================================
   FERIIZ — Print Options (report_print.html, 06-11-2026)
   The Report's Print opens this tab with the sheet it would print (print-report.js,
   FeriizPrintSheet), and the choices in its sidebar decide what prints. It was "Print preview" until
   13-11-2026 (Baldy: "print konfigurasi kali ya namanya jangan print preview"), then "Print
   Configuration" until 16-11-2026 ("print opstions aja kali": configuration sounded like setting
   up the system, not choosing what this printout holds). The paper here
   shows the sheet, not each printed page. The print dialog's paper and Layout decide the pages,
   and the sheet fits itself to them (print-report.js: a wide fit and a narrow fit), so the
   Landscape | Portrait of this page is gone ("ga perlu deh, kita kayanya jangan samain banget
   dengan yang di print").
   Everything to choose is in one sidebar beside the paper (meeting 15-12-2026: "semua menu pindah
   menjadi sidebar", its whiteboard: Rate, Display, Show original hours); Reset went ("tombol reset
   hilangin"). Rate and Display take one answer each, drawn as the tick boxes beside them.
   - Display (explained by the front end, 17-12-2026; a checklist for a day before that): Hours
     prints the hours worked, four columns a date, Time In, Time Out, Period and Overtime;
     Simplified the Daily, 1 for a full working day, and overtime, as it always was. Show Original
     Hours prints the attendance before any edit ("attendance yg belum diedit"), totals and pay with it;
     only with Hours (Baldy, 17-12-2026: with Simplified "ga bisa di pencet"), and only for Internal,
     as Client has the Set Default on every day.
   - Dates, a row each under the choices since 15-12-2026. Before, in the toolbar over the paper,
     going right as on the sheet (Baldy, 16-11-2026: "yang dates itu mungkin pindahin ke atas kali ya dan rapikan", then "navigasi atas
     kosong, jadi date nya taro sana aja"; a panel beside the paper before):
     each date whole, or only its Period (daily) or Overtime (hour) ("bisa hapus daily nya… atau
     overtime nya aja"). A date left out has no column; a field off prints empty under its header
     (meeting 05-11, 1:38: the Sunday header stays). Neither counts in the totals and the pay.
   - Who prints is the Report's: its filters already pick the occupations, so the Occupation
     boxes here (13-11-2026) went on 16-11-2026 ("aku baru inget kalau itu ternyata udah bisa di
     tangani di pages report"); so did the sentence under the title that told what would print.
   The paper here is one table, the rows going right as in the Report and filling the width
   ("di kanan kosong kok isi aja… kita gausah samain dengan ukuran hasil"); on paper the sheet
   fits itself to the print dialog's paper and Layout and may split a long period.
   The columns are the Report's own, from its Columns menu; this page's Columns is gone (Baldy,
   13-11-2026: "colums ini gausah ada gausah ga perlu, ini cuma ada di report project aja").
   For: Internal | Client (meeting 05-11-2026, 0:34:01): Client only changes the data, every day
   with data at the Set Default of the person's occupation (Daily 1 when its hours make a full
   working day, else 0.5), without changing the Report; its columns are the Report's too, the
   Employee ones included (Baldy, 13-11-2026: "fungsi client cuma buat ubah data nya menjadi
   sesuai set default nya, untuk coloms nya itu jangan di ubah"; it left them out before).
   Nothing is remembered: every print starts with every date and field on, in both modes (Baldy,
   16-11-2026: "itu bener jangan sampe mengingat"). Until then a weekday left out on every date
   (a Sunday, say) was kept for the project's next print without a word, so a print could come
   out without its Sundays and nobody knew why.
   ============================================= */
(function () {
    'use strict';

    // What the page kept for each project until v3.7.130; removed from the browser on opening.
    var OLD_PREFS_KEY = 'feriiz_print_prefs_v1';
    var DAY_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    var job = null;
    var state = null;
    var pageTitle = document.title;

    function $(id) { return document.getElementById(id); }

    function esc(v) {
        return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    // mode: 'internal' or 'client'; cut: a date or one of its fields off. Internal prints the
    // Report's newest data: its Data: Latest | System went on 13-11-2026 ("ga di minta deh kayanya
    // apus dulu").
    function freshState(mode) {
        return { mode: mode, hours: true, original: false, cut: {} };
    }

    // screen: the sheet draws its one table for this page (print-report.js screenTable); for
    // paper (screen false) the tables fitted to a wide and a narrow page.
    function view(forPaper) {
        return { hidden: {}, cut: state.cut, client: state.mode === 'client', hours: state.hours, original: state.original, screen: !forPaper };
    }

    /* ---------- the dates ---------- */
    function box(kind, attrs, on, label, disabled) {
        return '<label class="pp-hit' + (disabled ? ' is-disabled' : '') + '"><input type="checkbox" class="form-check-input" data-pp="' + kind + '"' + attrs +
            (on ? ' checked' : '') + (disabled ? ' disabled' : '') + ' aria-label="' + esc(label) + '"></label>';
    }

    function fieldOn(f, date) { return !state.cut[f + ':' + date]; }

    function dayOn(date) { return !state.cut['d:' + date]; }

    // "03 Nov" of "03 Nov 2026": the year is in the period under the title.
    function shortLabel(d) { return String(d.label).replace(/\s+\d{4}$/, ''); }

    /* A row per date. Its own box off, the whole date goes, its column too ("aku kira… ketika di un
       checklist itu bakal mengapus hari nya"). Its hours and its overtime only empty their own cells,
       the column stays (the meeting of 10-11: a Sunday printed empty under its date); with the date
       off they show empty and cannot be ticked. No "All dates" box (13-11-2026: "gausah ada all
       days"). */
    function datesTable() {
        var fields = [['p', 'Period'], ['o', 'Overtime']];
        return '<table class="pp-dates-grid">' +
            '<thead><tr><th scope="col">Dates</th>' + fields.map(function (f) { return '<th scope="col">' + f[1] + '</th>'; }).join('') + '</tr></thead>' +
            '<tbody>' + job.dates.map(function (d) {
                var on = dayOn(d.date);
                var key = ' data-key="' + esc(d.date) + '"';
                return '<tr' + (on ? '' : ' class="is-off"') + '><th scope="row"><label class="pp-date">' +
                    '<input type="checkbox" class="form-check-input" data-pp="date"' + key + (on ? ' checked' : '') + '>' +
                    '<span>' + esc(shortLabel(d)) + (d.dow >= 0 ? ' <small>' + DAY_FULL[d.dow] + '</small>' : '') + '</span></label></th>' +
                    fields.map(function (f) {
                        return '<td>' + box('cell', key + ' data-field="' + f[0] + '"', on && fieldOn(f[0], d.date), f[1] + ', ' + d.label, !on) + '</td>';
                    }).join('') + '</tr>';
            }).join('') + '</tbody></table>';
    }

    function renderDates() { $('ppDates').innerHTML = datesTable(); }

    /* ---------- changes from the dates ---------- */
    function setCut(key, on) { if (on) delete state.cut[key]; else state.cut[key] = true; }

    function onDatesChange(e) {
        var input = e.target.closest('input[data-pp]');
        if (!input) return;
        var key = input.dataset.key;
        var field = input.dataset.field;
        var kind = input.dataset.pp;
        if (kind === 'cell') setCut(field + ':' + key, !fieldOn(field, key));
        else if (kind === 'date') setCut('d:' + key, !dayOn(key));
        render();
        // The same box keeps the keyboard focus after drawing again.
        var again = $('ppDates').querySelector('input[data-pp="' + kind + '"][data-key="' + key + '"]' +
            (field ? '[data-field="' + field + '"]' : ''));
        if (again) again.focus();
    }

    /* ---------- the page ---------- */
    // The table on screen fills the paper; when the paper is wider than the table needs, its type
    // grows with it, at most 1.6 times (Baldy, 19-11-2026: "kecil banget masalah nya buat fild fild
    // nya yang dia harusnya bisa besar karna coloms nya besar"). Figures at 1 fill their columns at
    // the table's own width, so at k times that width k times the type fills them the same.
    var SCREEN_FIT_MAX = 1.6;
    function fitScreen() {
        var section = document.querySelector('#ppSheet .report-print-fit--screen .report-print-section');
        var table = section && section.querySelector('table');
        if (!table) return;
        section.style.setProperty('--fit', '1');
        table.style.setProperty('min-width', '0', 'important');   // over the sheet's min-width: 100% !important
        var own = table.getBoundingClientRect().width;
        table.style.removeProperty('min-width');
        var room = section.getBoundingClientRect().width;
        if (!own || !room) return;
        var fit = Math.max(1, Math.min(SCREEN_FIT_MAX, room / own));
        section.style.setProperty('--fit', fit.toFixed(3));
    }

    function render() {
        $('ppSheet').innerHTML = window.FeriizPrintSheet.render(job, view());
        window.FeriizPrintSheet.pageBoxes(job, view(), 'feriiz-preview');
        fitScreen();
        renderDates();
    }

    // Show Original Hours goes with Internal and Hours; with anything else it cannot be ticked.
    function syncOriginal() {
        var original = $('ppOptions').elements.original;
        original.disabled = state.mode === 'client' || !state.hours;
        if (original.disabled) original.checked = state.original = false;
    }

    // Rate, Display and Show Original Hours. The dates stay as they are: they say what prints,
    // whichever the data.
    function onOptionChange(e) {
        if (e.target.dataset.pp) { onDatesChange(e); return; }
        if (e.target.name === 'rate') {
            state.mode = e.target.value;
            syncOriginal();
        }
        else if (e.target.name === 'display') {
            state.hours = e.target.value === 'hours';
            syncOriginal();
        }
        else if (e.target.name === 'original') state.original = e.target.checked;
        else return;
        render();
    }

    // Back to the Report: the tab was opened by it, so it can close; opened on its own, it goes there.
    function closeTab() {
        window.close();
        setTimeout(function () {
            if (!window.closed) location.href = job ? job.pageUrl : 'projects.html';
        }, 200);
    }

    function fail(message) {
        $('ppState').textContent = message;
        $('ppPrint').hidden = true;
    }

    function init() {
        $('ppClose').addEventListener('click', closeTab);
        var id = new URL(location.href).searchParams.get('job');
        job = id && window.FeriizPrintSheet ? window.FeriizPrintSheet.load(id) : null;
        if (!job) {
            fail('These print options are no longer available. Go back to the Report and press Print again.');
            return;
        }
        if (!job.rows.length) {
            fail('There is nobody to print. Go back to the Report and change its filters.');
            return;
        }
        pageTitle = 'Feriiz - Print Options - ' + (job.project.name || 'Report');
        document.title = pageTitle;
        // The project (and the person, from an employee's Report) over the period: two short lines
        // leave the dates beside them more room.
        $('ppContext').innerHTML = esc((job.employeePage ? job.subtitle.split(' • ')[0] + ' · ' : '') + job.title) +
            '<span class="pp-period">' + esc(job.period) + '</span>';
        try { localStorage.removeItem(OLD_PREFS_KEY); } catch (e) { /* nothing kept */ }
        state = freshState('internal');
        render();
        $('ppState').hidden = true;
        $('ppOptions').hidden = false;
        $('ppPaper').hidden = false;

        $('ppOptions').reset();
        syncOriginal();   // a reloaded tab may keep the last ticks; the sheet starts fresh
        $('ppOptions').addEventListener('change', onOptionChange);
        $('ppOptions').addEventListener('submit', function (e) { e.preventDefault(); });
        $('ppPrint').addEventListener('click', function () { window.print(); });
        // On print: the sheet fitted to the paper (its tables measured now, with Poppins in), the
        // file named after the sheet as the Report's print did, the top of each page saying when it
        // printed. After it, the page's own table again.
        window.addEventListener('beforeprint', function () {
            $('ppSheet').innerHTML = window.FeriizPrintSheet.render(job, view(true));
            document.title = window.FeriizPrintSheet.identifier(job, view(true));
            window.FeriizPrintSheet.pageBoxes(job, view(true), 'feriiz-preview');
        });
        window.addEventListener('afterprint', function () {
            document.title = pageTitle;
            $('ppSheet').innerHTML = window.FeriizPrintSheet.render(job, view());
            fitScreen();
        });
        var resizing = 0;
        window.addEventListener('resize', function () {
            clearTimeout(resizing);
            resizing = setTimeout(fitScreen, 150);
        });
        // Poppins changes the widths once it is in.
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitScreen);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
