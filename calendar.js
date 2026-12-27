(() => {
  'use strict';

  const fmt = config => new Intl.DateTimeFormat('fa-IR-u-ca-persian', config);
  const dayNumber = fmt({ day: 'numeric', numberingSystem: 'latn' });
  const dayLabel = fmt({ day: 'numeric' });
  const monthLabel = fmt({ month: 'long', year: 'numeric' });
  const fullLabel = fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const weekdayNames = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];
  const pad = n => String(n).padStart(2, '0');
  const iso = d => [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-');
  const read = value => {
    const d = new Date(value + 'T12:00:00');
    return Number.isFinite(d.getTime()) ? d : new Date();
  };
  // Calendar arithmetic uses local noon, so crossing a clock change never skips a date.
  const add = (d, days) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, 12);
  const day = d => Number(dayNumber.format(d));
  const start = d => add(d, 1 - day(d));
  const next = first => start(add(first, 31));
  const prev = first => start(add(first, -1));
  const weekday = date => (date.getDay() + 1) % 7;

  function render(host, selected, onChange, getDots) {
    const calendar = document.createElement('div');
    calendar.className = 'pc-calendar';
    calendar.dir = 'rtl';
    calendar.setAttribute('role', 'group');
    calendar.setAttribute('aria-label', 'تقویم شمسی');
    calendar.innerHTML =
      '<div class="pc-head">' +
        '<button type="button" class="pc-arrow" data-pc="prev" aria-label="ماه قبل" title="ماه قبل">' + window.icon('chevron-right', 19) + '</button>' +
        '<strong class="pc-month" aria-live="polite"></strong>' +
        '<button type="button" class="pc-arrow" data-pc="next" aria-label="ماه بعد" title="ماه بعد">' + window.icon('chevron-left', 19) + '</button>' +
        '<button type="button" class="pc-today" data-pc="today">امروز</button>' +
      '</div>' +
      '<div class="pc-labels">' + weekdayNames.map(name =>
        '<span title="' + name + '"><span class="pc-long">' + name + '</span><span class="pc-short">' + name[0] + '</span></span>'
      ).join('') + '</div><div class="pc-days"></div>';
    host.replaceChildren(calendar);
    const grid = calendar.querySelector('.pc-days');
    const title = calendar.querySelector('.pc-month');
    let chosen = iso(read(selected));
    let first = start(read(chosen));

    function draw(cursor) {
      const today = iso(new Date());
      const after = next(first);
      const inMonth = d => d >= first && d < after;
      const tabStop = cursor || (inMonth(read(chosen)) ? chosen : inMonth(read(today)) ? today : iso(first));
      title.textContent = monthLabel.format(first);
      const beginning = add(first, -weekday(first));
      const cells = [];
      for (let i = 0; i < 42; i++) {
        const date = add(beginning, i);
        const key = iso(date);
        const colors = getDots?.(key);
        const dots = Array.isArray(colors) ? colors.filter(color => /^#(?:[a-f0-9]{3,4}|[a-f0-9]{6}|[a-f0-9]{8})$/i.test(color))
          .slice(0, 3).map(color => '<i style="background:' + color + '"></i>').join('') : '';
        const label = fullLabel.format(date) + (dots ? '، دارای کار' : '');
        cells.push('<button type="button" class="pc-day' + (inMonth(date) ? '' : ' pc-outside') +
          '" data-pc="' + key + '" aria-label="' + label + '" aria-pressed="' + (chosen === key) + '"' +
          (today === key ? ' aria-current="date"' : '') + ' tabindex="' + (key === tabStop ? 0 : -1) + '">' +
          dayLabel.format(date) + '<span class="pc-dots">' + dots + '</span></button>');
      }
      grid.innerHTML = cells.join('');
      if (cursor) grid.querySelector('[tabindex="0"]')?.focus({ preventScroll: true });
    }

    calendar.addEventListener('click', e => {
      const button = e.target.closest('button[data-pc]');
      if (!button) return;
      const value = button.dataset.pc;
      if (value === 'prev' || value === 'next') {
        first = value === 'prev' ? prev(first) : next(first);
        draw();
        return;
      }
      chosen = value === 'today' ? iso(new Date()) : value;
      first = start(read(chosen));
      draw(chosen);
      onChange?.(chosen);
    });

    grid.addEventListener('keydown', e => {
      if (!e.target.matches('.pc-day') || e.altKey || e.ctrlKey || e.metaKey) return;
      const date = read(e.target.dataset.pc);
      const offsets = { ArrowRight: -1, ArrowLeft: 1, ArrowUp: -7, ArrowDown: 7, Home: -weekday(date), End: 6 - weekday(date) };
      let dest;
      if (Object.hasOwn(offsets, e.key)) dest = add(date, offsets[e.key]);
      else if (e.key === 'PageDown' || e.key === 'PageUp') {
        const move = e.key === 'PageUp' ? prev : next;
        let destinationMonth = start(date);
        for (let i = 0; i < (e.shiftKey ? 12 : 1); i++) destinationMonth = move(destinationMonth);
        const lastDay = day(add(next(destinationMonth), -1));
        dest = add(destinationMonth, Math.min(day(date), lastDay) - 1);
      } else return;
      e.preventDefault();
      first = start(dest);
      draw(iso(dest));
    });
    draw();
    return calendar;
  }

  function open(selected, onChange, getDots) {
    const dialog = document.createElement('dialog');
    dialog.className = 'pc-dialog';
    dialog.dir = 'rtl';
    dialog.setAttribute('aria-label', 'انتخاب تاریخ');
    dialog.innerHTML = '<div class="pc-dialog-head"><strong>' + window.icon('calendar-days', 20) +
      'انتخاب تاریخ</strong><button type="button" class="pc-close" aria-label="بستن">' + window.icon('x', 20) + '</button></div><div class="pc-body"></div>';
    dialog.querySelector('.pc-close').onclick = () => dialog.close();
    dialog.addEventListener('click', e => {
      if (e.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) dialog.close();
    });
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    function choose(date) {
      dialog.close();
      onChange?.(date);
    }
    render(dialog.querySelector('.pc-body'), selected, choose, getDots);
    const quick = document.createElement('div');
    quick.className = 'pc-quick';
    const now = new Date();
    for (const [offset, label] of [[1, 'فردا'], [7 - weekday(now), 'شنبهٔ بعد'], [7, 'یک هفته بعد']]) {
      const target = add(now, offset);
      const value = iso(target);
      if (quick.querySelector('[data-date="' + value + '"]')) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.date = value;
      button.textContent = label;
      button.title = fullLabel.format(target);
      button.onclick = () => choose(value);
      quick.append(button);
    }
    dialog.append(quick);
    document.body.append(dialog);
    dialog.showModal();
    dialog.querySelector('.pc-day[tabindex="0"]')?.focus({ preventScroll: true });
    return dialog;
  }

  window.PersianPicker = { open, render };
})();
