(() => {
  'use strict';

  const storageKey = 'mindmaps.v1';
  const palette = ['#8258dc', '#119b87', '#e28a2c', '#4383db', '#d35481', '#839e3a'];
  const colors = ['بنفش', 'سبز', 'نارنجی', 'آبی', 'صورتی', 'زیتونی'];
  const digits = new Intl.NumberFormat('fa-IR', { useGrouping: false });
  const limit = (v, min, max) => Math.min(max, Math.max(min, v));
  const escape = text => String(text).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
  let cache;
  let dispose;

  function examples() {
    const nodes = [{ id: 0, parent: null, label: 'رشد فردی', x: 0, y: 0, color: 0 }];
    const branches = [
      ['یادگیری', 'مطالعهٔ روزانه', 'زبان انگلیسی', 1, -1],
      ['سلامتی', 'ورزش منظم', 'خواب کافی', -1, -1],
      ['مسیر شغلی', 'تقویت مهارت‌ها', 'ساخت نمونه‌کار', 1, 1],
      ['زندگی شخصی', 'وقت با خانواده', 'سفر و تفریح', -1, 1]
    ];
    branches.forEach(([label, a, b, dx, dy], color) => {
      const parent = nodes.length;
      nodes.push({ id: parent, parent: 0, label, x: 184 * dx, y: 102 * dy, color,
        compact: { x: 82 * dx, y: 72 * dy } });
      [a, b].forEach((text, i) => nodes.push({
        id: nodes.length, parent, label: text, x: 365 * dx, y: 102 * dy + (i ? 39 : -39), color,
        compact: { x: 90 * dx, y: 134 * dy + (dy < 0 ? 1 - i : i) * 59 * dy }
      }));
    });
    return { active: 'growth', maps: [{ id: 'growth', nodes }] };
  }

  function data() {
    if (!cache) {
      try {
        const stored = JSON.parse(localStorage.getItem(storageKey));
        if (stored?.maps?.length && stored.maps.every(item => item.nodes?.[0]?.id === 0)) cache = stored;
      } catch { /* Keep the editor usable when storage is unavailable. */ }
    }
    return cache ||= examples();
  }

  window.getMindMaps = () => data().maps.map(map => ({
    id: map.id, name: map.nodes[0].label, count: map.nodes.length, active: map.id === data().active
  }));

  window.renderMindMap = (host, mapId) => {
    dispose?.();
    const db = data();
    const svg = (name, size = 18) => window.icon(name, size);
    const button = (action, icon, title, label = '', cls = '') =>
      '<button type="button" class="mm-btn ' + cls + '" data-mm="' + action + '" title="' + title +
      '" aria-label="' + title + '">' + svg(icon) + (label ? '<span>' + label + '</span>' : '') + '</button>';
    const app = document.createElement('section');
    app.className = 'mm-editor';
    app.dir = 'rtl';
    app.setAttribute('aria-label', 'ویرایشگر نقشهٔ ذهنی');
    app.innerHTML = 
      '<div class="mm-toolbar">' +
        '<label class="mm-select">' + svg('network', 20) + '<select aria-label="انتخاب نقشه"></select>' + svg('chevron-down', 16) + '</label>' +
        button('rename', 'pencil', 'تغییر نام نقشه') + button('remove', 'trash-2', 'حذف نقشه', '', 'mm-danger') +
        button('export', 'download', 'دانلود فهرست شاخه‌ها') +
        '<span class="mm-space"></span>' + button('new', 'plus', 'نقشهٔ جدید', 'نقشهٔ جدید', 'mm-new') +
      '</div>' +
      '<div class="mm-stage">' +
        '<div class="mm-view" tabindex="0" aria-label="برای جابه‌جایی، نقشه یا شاخه‌ها را بکشید">' +
          '<div class="mm-world"><svg class="mm-lines" width="1" height="1" aria-hidden="true"></svg><div class="mm-nodes"></div></div>' +
        '</div>' +
        '<div class="mm-zoom">' + button('out', 'minus', 'کوچک‌نمایی') +
          '<button class="mm-btn mm-percent" data-mm="reset" type="button" title="اندازهٔ واقعی"></button>' +
          button('in', 'plus', 'بزرگ‌نمایی') + '<i></i>' + button('fit', 'maximize', 'نمایش کل نقشه') +
        '</div>' + button('tree', 'list-tree', 'فهرست شاخه‌ها', '', 'mm-tree') +
      '</div>' +
      '<div class="mm-toolbar mm-actions">' + button('add', 'plus', 'افزودن شاخه', 'افزودن شاخه', 'mm-primary') +
        button('edit', 'pencil', 'ویرایش موضوع') + button('delete', 'trash-2', 'حذف شاخه', '', 'mm-danger') +
        button('task','list-checks','تبدیل موضوع به کار','ساخت کار','mm-task') +
        '<span class="mm-space"></span><span class="mm-save" aria-live="polite"></span>' +
        button('undo', 'undo-2', 'واگردانی') + button('redo', 'redo-2', 'انجام دوباره') +
      '</div><dialog class="mm-dialog" dir="rtl" aria-labelledby="mm-dialog-title"></dialog>';
    host.replaceChildren(app);

    const find = selector => app.querySelector(selector);
    const control = action => find('[data-mm="' + action + '"]');
    const view = find('.mm-view');
    const world = find('.mm-world');
    const nodes = find('.mm-nodes');
    const lines = find('.mm-lines');
    const select = find('select');
    const dialog = find('dialog');
    const undo = [], redo = [];
    let map, selected = 0, scale = 1, tx = 0, ty = 0;
    let moved = false, gesture = null, pinch = null;
    const pointers = new Map();
    const get = id => map.nodes.find(node => node.id === id);
    const element = id => nodes.querySelector('[data-node="' + id + '"]');
    const children = id => map.nodes.filter(node => node.parent === id);
    let compact = view.clientWidth < 620;
    const point = (node, small = compact) => small ? (node.compact ||= { x: node.x, y: node.y }) : node;

    function subtree(id) {
      const descendants = [get(id)];
      for (let n = 0; n < descendants.length; n++) descendants.push(...children(descendants[n].id));
      return descendants;
    }

    function save() {
      try {
        localStorage.setItem(storageKey, JSON.stringify(db));
        window.Cloud?.changed();
        find('.mm-save').innerHTML = svg('check', 15) + 'ذخیره شد';
      } catch { find('.mm-save').textContent = 'ذخیره در مرورگر ممکن نیست'; }
    }

    function snapshot() { return JSON.stringify({ nodes: map.nodes, selected }); }
    function remember() {
      undo.push(snapshot());
      if (undo.length > 40) undo.shift();
      redo.length = 0;
    }

    function historyStep(from, to) {
      if (!from.length) return;
      to.push(snapshot());
      const state = JSON.parse(from.pop());
      map.nodes = state.nodes;
      selected = state.selected;
      draw();
      save();
      reveal(get(selected));
    }

    function focusNode(id) {
      selected = id;
      nodes.querySelectorAll('.mm-node').forEach(el => {
        const active = Number(el.dataset.node) === id;
        el.setAttribute('aria-pressed', String(active));
        el.classList.toggle('mm-selected', active);
      });
      control('delete').disabled = id === 0;
      const task=get(id).ref && linkedTask(get(id).ref);
      const label=task?(task.done?'کار انجام‌شده':'مشاهدهٔ کار'):'ساخت کار';
      control('task').title=label;
      control('task').setAttribute('aria-label',label);
      control('task').querySelector('span').textContent=label;
      control('undo').disabled = !undo.length;
      control('redo').disabled = !redo.length;
    }

    function position() {
      let paths = '';
      for (const node of map.nodes) {
        const el = element(node.id);
        const pos = point(node);
        el.style.left = pos.x + 'px';
        el.style.top = pos.y + 'px';
        if (node.parent === null) continue;
        const p = point(get(node.parent));
        const x = (p.x + pos.x) / 2;
        const y = (p.y + pos.y) / 2;
        const bend = Math.abs(p.x - pos.x) > 90 ? [x, p.y, x, pos.y] : [p.x, y, pos.x, y];
        let path = 'M' + p.x + ' ' + p.y;
        if (compact && node.parent && Math.abs(p.x - pos.x) < 40 && Math.abs(p.y - pos.y) > 44) {
          const dx = p.x > point(get(0)).x ? 1 : -1, dy = Math.sign(pos.y - p.y);
          const line = p.x - dx * 71;
          path += ' H' + (line + dx * 16) + ' Q' + [line, p.y, line, p.y + 16 * dy].join(' ') +
            ' V' + (pos.y - 16 * dy) + ' Q' + [line, pos.y, line + 16 * dx, pos.y].join(' ') + ' H' + pos.x;
        } else path += ' C' + bend.join(' ') + ' ' + pos.x + ' ' + pos.y;
        paths += '<path d="' + path + '" stroke="' + palette[node.color] + '" stroke-width="' + (node.parent === 0 ? 3.4 : 2.25) + '"/>';
      }
      lines.innerHTML = paths;
    }

    function draw() {
      select.replaceChildren(...db.maps.map(item => new Option(item.nodes[0].label, item.id, false, item.id === map.id)));
      nodes.innerHTML = map.nodes.map(node => {
        const style = node.id === 0 ? 'mm-root' : node.parent === 0 ? 'mm-branch' : 'mm-leaf';
        return '<button type="button" class="mm-node ' + style + '" style="--mm-color:' + palette[node.color] +
          '" data-node="' + node.id + '"><span dir="auto">' + escape(node.label) + '</span></button>';
      }).join('');
      position();
      focusNode(selected);
    }

    function transform() {
      world.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + scale + ')';
      view.style.backgroundPosition = tx + 'px ' + ty + 'px';
      control('reset').textContent = digits.format(Math.round(scale * 100)) + '٪';
      control('in').disabled = scale >= 2.5;
      control('out').disabled = scale <= 0.08;
    }

    function zoom(next, x = view.clientWidth / 2, y = view.clientHeight / 2) {
      moved = true;
      next = limit(next, 0.08, 2.5);
      tx = x + (tx - x) * next / scale;
      ty = y + (ty - y) * next / scale;
      scale = next;
      transform();
    }

    function fit(initial = false) {
      if (!view.clientWidth) return;
      let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
      for (const node of map.nodes) {
        const el = element(node.id);
        const pos = point(node);
        left = Math.min(left, pos.x - el.offsetWidth / 2);
        right = Math.max(right, pos.x + el.offsetWidth / 2);
        top = Math.min(top, pos.y - el.offsetHeight / 2);
        bottom = Math.max(bottom, pos.y + el.offsetHeight / 2);
      }
      scale = limit(Math.min((view.clientWidth - (compact ? 24 : 44)) / (right - left), (view.clientHeight - 87) / (bottom - top)), 0.08, 1.13);
      if (initial && scale < 0.65) {
        scale = 0.86;
        left = right = point(get(0)).x;
        top = bottom = point(get(0)).y;
      }
      tx = (view.clientWidth - (left + right) * scale) / 2;
      ty = (view.clientHeight - 44 - (top + bottom) * scale) / 2;
      moved = !initial;
      transform();
    }

    function reveal(node, center = false) {
      const el = element(node.id);
      const pos = point(node);
      const x = pos.x * scale + tx, y = pos.y * scale + ty;
      if (center || x - el.offsetWidth * scale / 2 < 10 || x + el.offsetWidth * scale / 2 > view.clientWidth - 10 ||
          y - el.offsetHeight * scale / 2 < 10 || y + el.offsetHeight * scale / 2 > view.clientHeight - 60) {
        if (center) scale = Math.max(1, scale);
        tx = view.clientWidth / 2 - pos.x * scale;
        ty = (view.clientHeight - 44) / 2 - pos.y * scale;
        moved = true;
        transform();
      }
    }

    function openMap(id) {
      map = db.maps.find(item => item.id === id) || db.maps[0];
      db.active = map.id;
      selected = 0;
      undo.length = redo.length = 0;
      draw();
      fit(true);
      save();
    }

    function addBranch(label, color) {
      const parent = get(selected);
      const siblings = children(parent.id);
      const right = siblings.filter(node => node.x > parent.x).length;
      const direction = parent.id === 0 ? (right <= siblings.length - right ? 1 : -1) : (parent.x >= get(0).x ? 1 : -1);
      const x = Math.round(parent.x + direction * (Math.max(90, element(parent.id).offsetWidth / 2) + 122));
      let y = parent.y;
      for (let i = 1; map.nodes.some(n => Math.abs(n.x - x) < 182 && Math.abs(n.y - y) < 70); i++) {
        y = parent.y + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 84;
      }
      const id = Math.max(...map.nodes.map(node => node.id)) + 1;
      const p = point(parent, true), root = point(get(0), true);
      const dx = parent.id === 0 ? direction : Math.sign(p.x - root.x) || 1;
      const dy = parent.id === 0 ? (siblings.length % 4 < 2 ? -1 : 1) : Math.sign(p.y - root.y) || 1;
      const mobile = { x: parent.id === 0 ? root.x + 82 * dx : p.x + (parent.parent === 0 ? dx * 8 : 0), y: p.y + dy * 76 };
      const positions = map.nodes.map(node => point(node, true));
      while (positions.some(other => Math.abs(other.x - mobile.x) < 153 && Math.abs(other.y - mobile.y) < 59)) mobile.y += dy * 76;
      map.nodes.push({ id, parent: parent.id, label, color, x, y, compact: mobile });
      selected = id;
    }

    function present(title, body, onSubmit, submit, danger = false) {
      dialog.innerHTML = '<form><header><h3 id="mm-dialog-title">' + title + '</h3>' +
        button('close', 'x', 'بستن') + '</header>' + body + (submit ?
          '<footer><button type="submit" class="mm-btn mm-primary' + (danger ? ' mm-remove' : '') + '">' + submit +
          '</button><button type="button" class="mm-btn" data-mm="close">انصراف</button></footer>' : '') + '</form>';
      dialog.querySelector('form').onsubmit = event => {
        event.preventDefault();
        if (onSubmit?.(new FormData(event.currentTarget)) !== false) dialog.close();
      };
      dialog.showModal();
      dialog.querySelector('input[type="text"]')?.select();
    }

    function edit(action) {
      const create = action === 'new', adding = action === 'add';
      const isMap = create || action === 'rename' || (!adding && selected === 0);
      const node = get(isMap ? 0 : selected);
      const color = adding && selected === 0 ? children(0).length % palette.length : node.color;
      const title = create ? 'نقشهٔ جدید' : adding ? 'افزودن شاخه' : isMap ? 'تغییر نام نقشه' : 'ویرایش شاخه';
      const prompt = isMap ? 'نام نقشه' : 'عنوان شاخه';
      const swatches = palette.map((hex, i) => '<label title="' + colors[i] + '"><input type="radio" name="color" value="' + i +
        '" aria-label="' + colors[i] + '"' + (color === i ? ' checked' : '') + '><span style="--mm-color:' + hex + '">' + svg('check', 16) + '</span></label>').join('');
      let parentSelect='';
      if(!adding && !isMap){
        const excluded=new Set(subtree(node.id));
        parentSelect='<label class="mm-field">شاخهٔ بالاتر<select name="parent">'+map.nodes.filter(n=>!excluded.has(n)).map(n=>
          '<option value="'+n.id+'" '+(node.parent===n.id?'selected':'')+'>'+escape(n.label)+'</option>').join('')+'</select></label>';
      }
      present(title, (adding ? '<p>زیرمجموعهٔ «' + escape(node.label) + '»</p>' : '') +
        '<label class="mm-field">' + prompt + '<input type="text" name="label" dir="auto" maxlength="60" autofocus required pattern=".*\\S.*" value="' +
        (adding || create ? '' : escape(node.label)) + '"></label>' + parentSelect + (isMap ? '' : '<div class="mm-palette">' + swatches + '</div>'), values => {
          const label = values.get('label').trim();
          if (!label) return false;
          if (create) {
            const id = 'map-' + Date.now();
            db.maps.unshift({ id, nodes: [{ id: 0, label, x: 0, y: 0, parent: null, color: 0 }] });
            openMap(id);
            return;
          }
          remember();
          if (adding) addBranch(label, Number(values.get('color')));
          else {
            node.label = label;
            if(!isMap && Number(values.get('parent'))!==node.parent){
              const original=node.id;
              selected=Number(values.get('parent'));
              node.parent=selected;
              addBranch('',node.color);
              const anchor=map.nodes.pop();
              for(const small of [true,false]){
                const a=point(anchor,small),p=point(node,small),dx=a.x-p.x,dy=a.y-p.y;
                for(const n of subtree(original)){
                  const v=point(n,small);v.x+=dx;v.y+=dy;
                }
              }
              selected=original;
            }
            if (!isMap && color !== Number(values.get('color'))) subtree(node.id).forEach(n => n.color = Number(values.get('color')));
          }
          draw();
          save();
          reveal(get(selected));
        }, create ? 'ساخت نقشه' : adding ? 'افزودن' : 'ذخیره');
    }

    function remove(whole) {
      if (!whole && !selected) return;
      const node = get(whole ? 0 : selected);
      const group = new Set(subtree(node.id));
      const message = whole ? 'نقشهٔ «' + escape(node.label) + '» با همهٔ شاخه‌هایش حذف شود؟' :
        'شاخهٔ «' + escape(node.label) + '»' + (group.size > 1 ? ' و ' + digits.format(group.size - 1) + ' زیرشاخهٔ آن' : '') + ' حذف شود؟';
      present(whole ? 'حذف نقشه' : 'حذف شاخه', '<p>' + message + '</p>', () => {
        if (whole) {
          db.maps = db.maps.filter(item => item !== map);
          if (!db.maps.length) db.maps.push({ id: 'blank', nodes: [{ id: 0, label: 'نقشهٔ من', x: 0, y: 0, parent: null, color: 0 }] });
          openMap(db.maps[0].id);
        } else {
          remember();
          map.nodes = map.nodes.filter(n => !group.has(n));
          selected = node.parent;
          draw();
          reveal(get(selected));
          save();
        }
      }, 'حذف', true);
    }

    function browse() {
      let rows = '';
      const stack = [[0, 0]];
      while (stack.length) {
        const [id, level] = stack.pop();
        const node = get(id);
        rows += '<button type="button" data-jump="' + id + '" style="--mm-color:' + palette[node.color] +
          ';padding-inline-start:' + (10 + Math.min(6, level) * 19) + 'px">' + escape(node.label) + '</button>';
        children(id).reverse().forEach(c => stack.push([c.id, level + 1]));
      }
      present('فهرست شاخه‌ها', '<div class="mm-list">' + rows + '</div>');
    }

    select.addEventListener('change', () => openMap(select.value));
    app.addEventListener('click', event => {
      const el = event.target.closest('button');
      if (!el) return;
      if (el.hasAttribute('data-jump')) {
        dialog.close();
        focusNode(Number(el.dataset.jump));
        reveal(get(selected), true);
      } else if (el.hasAttribute('data-node') && !event.detail) {
        focusNode(Number(el.dataset.node));
        reveal(get(selected));
      } else {
        const action = el.dataset.mm;
        if (['new', 'rename', 'edit', 'add'].includes(action)) edit(action);
        if (action === 'remove' || action === 'delete') remove(action === 'remove');
        if (action === 'close') dialog.close();
        if (action === 'undo') historyStep(undo, redo);
        if (action === 'redo') historyStep(redo, undo);
        if (action === 'fit') fit();
        if (action === 'tree') browse();
        if (action === 'task') {
          const node=get(selected);
          if(!node.ref){node.ref=createId();save();}
          editBranchTask(node.ref,node.label,get(0).label);
        }
        if (action === 'export') {
          const outline=[], stack=[[0,0]];
          while(stack.length){
            const [id,depth]=stack.pop(), node=get(id), task=node.ref && linkedTask(node.ref);
            const mark=task?(task.done?'[x] ':'[ ] '):'';
            outline.push(depth?'  '.repeat(depth-1)+'- '+mark+node.label:'# '+node.label);
            children(id).reverse().forEach(n=>stack.push([n.id,depth+1]));
          }
          const link=document.createElement('a');
          link.href=URL.createObjectURL(new Blob([outline.join('\n')],{type:'text/markdown;charset=utf-8'}));
          link.download='mindmap.md';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
        }
        if (action === 'in') zoom(scale * 1.22);
        if (action === 'out') zoom(scale / 1.22);
        if (action === 'reset') zoom(1);
      }
    });
    app.addEventListener('keydown', event => {
      if (dialog.open || event.target === select) return;
      if ((event.ctrlKey || event.metaKey) && event.code === 'KeyZ') {
        event.preventDefault();
        if (event.shiftKey) historyStep(redo, undo);
        else historyStep(undo, redo);
      } else if (event.key === 'Delete') remove(false);
      else if (event.key === 'F2') edit('edit');
      else if (event.key === 'Insert') edit('add');
    });

    view.addEventListener('dblclick', event => {
      const el = event.target.closest('.mm-node');
      if (el) { focusNode(Number(el.dataset.node)); edit('edit'); }
    });
    view.addEventListener('wheel', event => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const rect = view.getBoundingClientRect();
      zoom(scale * Math.exp(-event.deltaY * 0.003), event.clientX - rect.left, event.clientY - rect.top);
    }, { passive: false });

    function fingers() {
      const [a, b] = pointers.values();
      const rect = view.getBoundingClientRect();
      return { x: (a.x + b.x) / 2 - rect.left, y: (a.y + b.y) / 2 - rect.top, distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
    }
    view.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      const { clientX: x, clientY: y, pointerId } = event;
      pointers.set(pointerId, { x, y });
      const el = event.target.closest('.mm-node');
      (el || view).setPointerCapture(pointerId);
      if (pointers.size > 1) {
        if (gesture?.dragging && gesture.group.length) save();
        gesture = null;
        pinch = fingers();
        return;
      }
      const id = el ? Number(el.dataset.node) : null;
      if (el) focusNode(id);
      const group = el ? subtree(id).map(node => {
        const pos = point(node);
        return { node: pos, x: pos.x, y: pos.y };
      }) : [];
      gesture = { x, y, tx, ty, group, dragging: false };
    });
    view.addEventListener('pointermove', event => {
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size > 1 && pinch) {
        const next = fingers();
        tx += next.x - pinch.x;
        ty += next.y - pinch.y;
        zoom(scale * next.distance / pinch.distance, next.x, next.y);
        pinch = next;
        return;
      }
      if (!gesture) return;
      const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
      if (!gesture.dragging) {
        if (Math.hypot(dx, dy) < 5) return;
        if (gesture.group.length) remember();
        gesture.dragging = moved = true;
        view.classList.add('mm-dragging');
      }
      if (gesture.group.length) {
        for (const start of gesture.group) {
          start.node.x = Math.round(start.x + dx / scale);
          start.node.y = Math.round(start.y + dy / scale);
        }
        position();
      } else {
        tx = gesture.tx + dx;
        ty = gesture.ty + dy;
        transform();
      }
    });
    function finishDrag(event) {
      if (!pointers.delete(event.pointerId)) return;
      if (pointers.size < 2) pinch = null;
      if (gesture?.dragging && gesture.group.length) save();
      view.classList.remove('mm-dragging');
      gesture = null;
      focusNode(selected);
    }
    view.addEventListener('pointerup', finishDrag);
    view.addEventListener('pointercancel', finishDrag);
    view.addEventListener('lostpointercapture', finishDrag);
    openMap(mapId || db.active);
    let width = view.clientWidth, height = view.clientHeight;
    const observer = new ResizeObserver(() => {
      if (!app.isConnected) { observer.disconnect(); return; }
      if (!view.clientWidth) return;
      if (compact !== (view.clientWidth < 620)) {
        compact = !compact;
        position();
        fit(true);
      } else if (moved) {
        tx += (view.clientWidth - width) / 2;
        ty += (view.clientHeight - height) / 2;
        transform();
      } else fit(true);
      width = view.clientWidth;
      height = view.clientHeight;
    });
    observer.observe(view);
    document.fonts?.ready.then(() => { if (app.isConnected && !moved) fit(true); });
    dispose = () => { observer.disconnect(); if (dialog.open) dialog.close(); };
  };
})();
