/* The dashboard and timer page share one clock, including while both are unmounted. */
(() => {
  'use strict';
  const key = 'planner.focus.v1';
  const modes = {
    focus: ['پومودورو', 'زمان تمرکز', 'شروع تمرکز'],
    short: ['استراحت کوتاه', 'استراحت کوتاه', 'شروع استراحت'],
    long:  ['استراحت بلند', 'استراحت بلند', 'شروع استراحت'],
    timer: ['تایمر', 'شمارش معکوس', 'شروع تایمر'],
    watch: ['کرنومتر', 'کرنومتر', 'شروع کرنومتر']
  };
  const defaultOptions = {focus: 25, short: 5, long: 15, timer: 600, goal: 4, sound: true};
  const views = new Map();
  const fa = n => n.toLocaleString('fa-IR', {useGrouping: false});
  const day = time => new Date(time).toDateString();
  const pad = n => String(n).padStart(2, '0');
  function format(ms, watch = false) {
    const s = Math.max(0, watch ? Math.floor(ms / 1000) : Math.ceil(ms / 1000));
    const h = Math.floor(s / 3600);
    return (h ? pad(h) + ':' : '') + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60);
  }
  function read() {
    let saved;
    try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
    if (saved && Object.hasOwn(modes, saved.mode) && saved.options && Array.isArray(saved.log)) return saved;
    return {mode: 'focus', options: {...defaultOptions}, started: null, elapsed: 0,
      duration: defaultOptions.focus * 60000, log: [], laps: []};
  }
  let state = read(), interval = null, audio = null, bell = null, notice = null, dialog = null;
  function save() {
    try { localStorage.setItem(key, JSON.stringify(state)); window.Cloud?.changed(); } catch {}
  }
  const running = () => state.started !== null;
  const stopwatch = () => state.mode === 'watch';
  const elapsed = () => state.elapsed + (running() ? Math.max(0, Date.now() - state.started) : 0);
  const today = () => {
    const now = day(Date.now());
    return state.log.filter(session => day(session.time) === now);
  };
  const minutesToday = () => today().reduce((minutes, row) => minutes + row.minutes, 0);
  const sessionsToday = () => today().length;
  const icon = (name, size = 18) => window.icon(name, size);

  function prepareSound() {
    if (!state.options.sound) return;
    try {
      audio ||= new AudioContext();
      if (audio.state === 'suspended') audio.resume().catch(() => {});
    } catch {}
  }
  function stopSound() {
    if (bell) bell.disconnect();
    bell = null;
  }
  function chime() {
    if (!state.options.sound || !audio || audio.state !== 'running') return;
    stopSound();
    bell = audio.createGain();
    bell.connect(audio.destination);
    [523.25, 659.25, 783.99].forEach((frequency, i) => {
      const tone = audio.createOscillator(), envelope = audio.createGain();
      const start = audio.currentTime + 0.2 * i;
      tone.frequency.value = frequency;
      envelope.gain.setValueAtTime(0, start);
      envelope.gain.linearRampToValueAtTime(.13, start + .03);
      envelope.gain.exponentialRampToValueAtTime(.0001, start + 1.1);
      tone.connect(envelope).connect(bell);
      tone.start(start);
      tone.stop(start + 1.15);
    });
  }
  function announce(message) {
    notice?.remove();
    const el = document.createElement('button');
    el.className = 'ft-notice';
    el.type = 'button';
    el.dir = 'rtl';
    el.setAttribute('aria-live', 'polite');
    el.textContent = message;
    el.onclick = () => { stopSound(); el.remove(); };
    document.body.append(el);
    notice = el;
    setTimeout(() => el.remove(), 6000);
  }
  function reset(mode = state.mode) {
    state.mode = mode;
    state.duration = mode === 'watch' ? 0 : state.options[mode] * (mode === 'timer' ? 1000 : 60000);
    state.elapsed = 0;
    state.started = null;
    state.laps = [];
  }
  function refresh() {
    clearInterval(interval);
    interval = running() ? setInterval(tick, 200) : null;
    views.forEach((full, root) => {
      if (!root.isConnected) views.delete(root);
      else draw(root, full);
    });
    tick();
  }
  function commit() { save(); refresh(); }
  function tick() {
    const passed = elapsed();
    if (!stopwatch() && running() && passed >= state.duration) {
      const mode = state.mode;
      const finishTime = state.started + state.duration - state.elapsed;
      if (mode === 'focus') {
        state.log.unshift({time: finishTime, minutes: state.duration / 60000});
        state.log.length = Math.min(state.log.length, 2500);
        const count = state.log.filter(item => day(item.time) === day(finishTime)).length;
        reset(count % 4 === 0 ? 'long' : 'short');
      } else reset(mode === 'timer' ? 'timer' : 'focus');
      commit();
      if (Date.now() - finishTime < 60000) {
        chime();
        announce(mode === 'focus' ? 'جلسهٔ تمرکز تموم شد. وقت استراحته!' : mode === 'timer' ? 'زمان تایمر به پایان رسید.' : 'استراحت تموم شد. آمادهٔ تمرکزی؟');
      }
      if (mode === 'focus') window.dispatchEvent(new CustomEvent('focuschange'));
      return;
    }
    const time = format(stopwatch() ? passed : state.duration - passed, stopwatch());
    const steps = stopwatch() ? Math.floor(passed / 1000) % 60 : Math.ceil(60 * (1 - passed / state.duration));
    views.forEach((full, root) => {
      if (!root.isConnected) { views.delete(root); return; }
      const clock = root.querySelector('.ft-digits');
      if (clock.textContent !== time) {
        clock.textContent = time;
        clock.classList.toggle('ft-hours', time.length > 5);
      }
      const ring = root.querySelector('.ft-ring');
      if (Number(ring.dataset.steps) !== steps) {
        ring.dataset.steps = steps;
        [...ring.children].forEach((line, i) => line.classList.toggle('ft-dim', i >= steps));
      }
    });
  }
  function playPause() {
    stopSound();
    if (running()) {
      if (!stopwatch() && elapsed() >= state.duration) { tick(); return; }
      state.elapsed = elapsed();
      state.started = null;
    } else {
      prepareSound();
      state.started = Date.now();
    }
    commit();
  }
  function lap() {
    if (!stopwatch() || !running()) return;
    state.laps.unshift(elapsed());
    commit();
  }
  function action(name, label, sym, cls = '', size = 18) {
    return `<button type="button" class="ft-btn ${cls}" data-ft="${name}" title="${label}" aria-label="${label}">${icon(sym, size)}</button>`;
  }
  const spokes = Array.from({length: 60}, (_, i) =>
    `<line x1="94" x2="94" y1="5" y2="15" transform="rotate(${6 * i} 94 94)" opacity="${0.66 + 0.34 * Math.cos(i / 60 * Math.PI * 2)}"/>`
  ).join('');
  function face(full) {
    const buttonText = running() ? 'مکث' : state.elapsed ? 'ادامه' : modes[state.mode][2];
    return `<div class="ft-face">
      <div class="ft-dial">
        <svg viewBox="0 0 188 188" class="ft-ring" aria-hidden="true">${spokes}</svg>
        <div class="ft-digits" dir="ltr" role="timer"></div>
        <span class="ft-label">${modes[state.mode][1]}</span>
      </div>
      <div class="ft-controls">
        <button type="button" class="ft-btn ft-primary ft-play" data-ft="play">${icon(running() ? 'pause' : 'play', 17)}<span>${buttonText}</span></button>
        ${action('reset', 'شروع از اول', 'rotate-ccw', 'ft-reset', 19)}
        ${full && stopwatch() && running() ? action('lap', 'ثبت دور', 'flag') : ''}
      </div>
    </div>`;
  }
  function sidebar() {
    if (stopwatch()) {
      const stamp=ms=>format(ms,true)+'.'+Math.floor((ms%1000)/100);
      return `<section class="ft-card ft-info"><h3>${icon('flag')} دورها</h3>
        ${state.laps.length?'<div class="ft-lap-head"><span>دور</span><span>مدت دور</span><span>زمان کل</span></div>':''}
        <div class="ft-list">${state.laps.length ? state.laps.map((time, i) =>
          `<div class="ft-row ft-lap"><span>${fa(state.laps.length - i)}</span><b dir="ltr">${stamp(time-(state.laps[i+1]||0))}</b><span dir="ltr">${stamp(time)}</span></div>`
        ).join('') : '<p>پس از شروع کرنومتر، با دکمهٔ پرچم زمان هر دور را ثبت کن.</p>'}</div></section>`;
    }
    if (state.mode === 'timer') {
      return `<section class="ft-card ft-info"><h3>${icon('timer')} زمان‌های آماده</h3>
        <div class="ft-presets">${[1, 3, 5, 10, 15, 30].map(n =>
          `<button type="button" class="ft-btn" data-ft="duration" data-min="${n}" aria-pressed="${state.duration === n * 60000}">${fa(n)} دقیقه</button>`
        ).join('')}</div>
        <button type="button" class="ft-btn ft-edit" data-ft="custom">${icon('pencil', 16)} تنظیم زمان دلخواه</button></section>`;
    }
    const log = today(), goal = state.options.goal;
    return `<section class="ft-card ft-info"><h3>${icon('timer')} تمرکز امروز</h3>
      <div class="ft-total"><strong>${fa(minutesToday())}</strong> دقیقه</div>
      <div class="ft-row"><span>هدف روزانه</span><span>${fa(log.length)} از ${fa(goal)} جلسه</span></div>
      <div class="ft-goal"><i style="width:${Math.min(log.length / goal * 100, 100)}%"></i></div>
      </section>
      <section class="ft-card ft-info"><h3>${icon('clock-3')} جلسات امروز</h3>
        <div class="ft-list">${log.length ? log.map(item =>
          `<div class="ft-row"><span>${fa(item.minutes)} دقیقه تمرکز</span><b dir="ltr">${new Date(item.time).toLocaleTimeString('fa-IR', {hour:'2-digit', minute:'2-digit',hour12:false})}</b></div>`
        ).join('') : '<p>با پایان اولین جلسه، زمان تمرکزت اینجا ثبت می‌شه.</p>'}</div>
      </section>`;
  }
  function draw(root, full) {
    if (!full) { root.innerHTML = face(false); return; }
    const finish = running() && !stopwatch() ? new Date(state.started+state.duration-state.elapsed) : null;
    const timeLimit = state.mode==='timer' ? 35999000 : ({focus:180,short:60,long:120}[state.mode]||0)*60000;
    const tabs = Object.entries(modes).map(([id, labels]) =>
      `<button type="button" data-ft="mode" data-mode="${id}" aria-pressed="${id === state.mode}">${labels[0]}</button>`
    ).join('');
    root.innerHTML = `<section class="ft-card ft-main">
      <div class="ft-bar">
        <div class="ft-tabs" role="group" aria-label="نوع زمان‌سنج">${tabs}</div>
        ${action('settings', 'تنظیمات زمان‌سنج', 'settings-2')}
      </div>
      ${face(true)}
      ${finish?`<div class="ft-finish" role="status"><span>${icon('clock-3',16)}پایان ${day(finish)===day(Date.now())?'':'فردا '}ساعت <bdi dir="ltr">${finish.toLocaleTimeString('fa-IR',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'})}</bdi></span>
        ${[1,5].filter(n=>state.duration+n*60000<=timeLimit).map(n=>`<button type="button" class="ft-btn" data-ft="extend" data-min="${n}" aria-label="افزودن ${fa(n)} دقیقه به زمان فعلی">${icon('plus',14)}${fa(n)} دقیقه</button>`).join('')}</div>`:''}
      ${state.mode === 'timer' ? '<button class="ft-text" type="button" data-ft="custom">تغییر زمان</button>' : ''}
      ${['focus','short','long'].includes(state.mode) ? '<p class="ft-hint">بعد از هر چهار جلسهٔ تمرکز، نوبت استراحت بلنده.</p>' : ''}
    </section>
    <div class="ft-aside">${sidebar()}</div>`;
  }
  function mount(host, full) {
    const root = document.createElement('div');
    root.className = full ? 'ft-page' : 'ft-widget';
    root.dir = 'rtl';
    host.replaceChildren(root);
    views.set(root, full);
    root.addEventListener('click', e => {
      const btn = e.target.closest('button[data-ft]');
      if (!btn) return;
      const data = btn.dataset;
      switch (data.ft) {
        case 'play': playPause(); break;
        case 'reset':
          if (stopwatch() && state.laps.length) changeClock('با شروع دوباره، زمان دورهای ثبت‌شده پاک می‌شه.', 'شروع دوباره', () => reset());
          else { reset(); commit(); }
          break;
        case 'lap': lap(); break;
        case 'extend': {
          if (!running() || stopwatch()) break;
          if (elapsed() >= state.duration) { tick(); break; }
          state.duration += Number(data.min) * 60000;
          commit();
          break;
        }
        case 'mode':
          if (data.mode !== state.mode) changeClock('با تغییر حالت، زمان فعلی از اول شروع می‌شه.', 'تغییر حالت', () => reset(data.mode));
          break;
        case 'duration': changeClock('زمان فعلی با زمان انتخاب‌شده جایگزین می‌شه.', 'تغییر زمان', () => {
          state.options.timer = Number(data.min) * 60; reset('timer');
        }); break;
        case 'settings': settings(); break;
        case 'custom': custom(); break;
      }
    });
    refresh();
  }

  function promptForm(title, contents, submitLabel, onSubmit) {
    dialog?.close();
    const el = document.createElement('dialog');
    dialog = el;
    el.className = 'ft-modal';
    el.dir = 'rtl';
    el.setAttribute('aria-labelledby', 'ft-title');
    el.innerHTML = `<form>
      <div class="ft-modal-head"><h3 id="ft-title">${title}</h3>${action('close','بستن','x')}</div>
      ${contents}
      <p class="ft-error" role="alert"></p>
      <div class="ft-modal-actions"><button class="ft-btn ft-primary" type="submit">${submitLabel}</button><button class="ft-btn" type="button" data-ft="close">انصراف</button></div>
    </form>`;
    el.addEventListener('close', () => { el.remove(); if (dialog === el) dialog = null; }, {once: true});
    el.addEventListener('click', e => {
      if (e.target === el || e.target.closest('[data-ft="close"]')) el.close();
    });
    el.querySelector('form').onsubmit = e => {
      e.preventDefault();
      const data = {};
      for (const input of e.target.querySelectorAll('input')) {
        if (input.type === 'checkbox') { data[input.name] = input.checked; continue; }
        const value = input.value.trim().replace(/[۰-۹٠-٩]/g, ch => String(ch.charCodeAt(0) & 15));
        if (!/^[0-9]+$/.test(value) || +value < +input.dataset.min || +value > +input.dataset.max) {
          el.querySelector('.ft-error').textContent = 'برای «' + input.getAttribute('aria-label') + '» عددی بین ' + fa(+input.dataset.min) + ' و ' + fa(+input.dataset.max) + ' وارد کن.';
          input.focus();
          return;
        }
        data[input.name] = Number(value);
      }
      const error = onSubmit(data);
      if (error) el.querySelector('.ft-error').textContent = error;
      else el.close();
    };
    document.body.append(el);
    el.showModal();
  }
  function changeClock(message, button, apply) {
    const change = () => { apply(); commit(); };
    if (running() || state.elapsed || state.laps.length) {
      promptForm('تغییر زمان‌سنج', `<p>${message}</p>`, button, change);
    } else change();
  }
  function field(name, label, value, min, max, unit = '') {
    return `<label class="ft-field"><span>${label}</span><span><input type="text" inputmode="numeric" aria-label="${label}" name="${name}" value="${fa(value)}" data-min="${min}" data-max="${max}" maxlength="${String(max).length}" autocomplete="off">${unit}</span></label>`;
  }
  function custom() {
    const duration = state.options.timer;
    promptForm('تنظیم تایمر',
      field('minutes', 'دقیقه', Math.floor(duration / 60), 0, 599) + field('seconds', 'ثانیه', duration % 60, 0, 59) +
      (running() || state.elapsed ? '<p>با ذخیره، تایمر فعلی از اول شروع می‌شه.</p>' : ''), 'تنظیم زمان', data => {
        if (!data.minutes && !data.seconds) return 'زمان باید حداقل یک ثانیه باشه.';
        state.options.timer = data.minutes * 60 + data.seconds;
        reset('timer');
        commit();
      });
  }
  function settings() {
    const options = state.options;
    promptForm('تنظیمات زمان‌سنج',
      field('focus', 'تمرکز', options.focus, 1, 180, 'دقیقه') +
      field('short', 'استراحت کوتاه', options.short, 1, 60, 'دقیقه') +
      field('long', 'استراحت بلند', options.long, 1, 120, 'دقیقه') +
      field('goal', 'هدف روزانه', options.goal, 1, 40, 'جلسه') +
      `<label class="ft-field"><span>صدای پایان زمان</span><input type="checkbox" name="sound" ${options.sound ? 'checked' : ''}></label>` +
      ((running() || state.elapsed) && !stopwatch() && state.mode !== 'timer' ? '<p>مدت‌های جدید از جلسهٔ بعد اعمال می‌شن.</p>' : ''),
      'ذخیرهٔ تنظیمات', data => {
        Object.assign(state.options, data);
        if (!running() && !state.elapsed && !stopwatch()) reset();
        if (!data.sound) stopSound();
        else if (running()) prepareSound();
        commit();
      });
  }
  window.addEventListener('storage', e => {
    if (e.key === key || e.key === null) { state = read(); refresh(); }
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  window.Focus = {renderWidget: host => mount(host, false), renderPage: host => mount(host, true),
    settings, stopSound, sessionsToday, minutesToday, focusLength:()=>state.options.focus};
  refresh();
})();
