/* =========================================================
   views/calendario.js — Pestaña de Calendario.
   Vistas de día (con horas), semana y mes, eventos que se
   repiten, edición y exportación .ics al iPhone.
   ========================================================= */

import { put, del, getAll } from '../db.js';
import {
  uid, esc, todayStr, addDays, parseDate, startOfWeek, monthKey, addMonths, monthLabel, longDate, shortDate,
  friendlyDate, timeToMin, minToTime, DIAS, DIAS_LETRA, SEMANA, MESES_CORTOS, COLORES,
} from '../utils.js';
import { openSheet, actionSheet, confirmDialog, toast, swatchesHTML, bindPickers, switchHTML, readForm } from '../ui.js';
import { loadCalendar, occurrences, eventsOn, repeatLabel, layoutDay } from '../data/calendario.js';
import { buildICS, deliverICS } from '../ics.js';

const MODES = [['dia', 'Día'], ['semana', 'Semana'], ['mes', 'Mes']];
const HOUR_PX = 56; // alto de cada hora en la vista de día

export default {
  async render(root, app) {
    const st = app.state.calendario;
    st.mode ??= 'mes';
    st.date ??= todayStr();
    const today = todayStr();
    const { events, typeMap } = await loadCalendar();

    // Texto del periodo según la vista
    const ws = startOfWeek(st.date);
    const label = st.mode === 'mes' ? monthLabel(monthKey(st.date))
      : st.mode === 'semana' ? weekLabel(ws)
        : friendlyDate(st.date) === longDate(st.date) ? longDate(st.date) : `${friendlyDate(st.date)} · ${shortDate(st.date)}`;

    root.innerHTML = `
      <header class="page-head">
        <div><div class="eyebrow">Agenda</div><h1>Calendario</h1></div>
        <div class="head-actions">${st.date !== today ? '<button class="btn small secondary" data-act="today">Hoy</button>' : ''}</div>
      </header>
      <div class="seg" role="tablist">${MODES.map(([k, l]) => `<button role="tab" data-mode="${k}" class="${st.mode === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="period-nav">
        <button class="arrow" data-act="prev" aria-label="Anterior">‹</button>
        <div class="label">${esc(label)}</div>
        <button class="arrow" data-act="next" aria-label="Siguiente">›</button>
      </div>
      <div data-body></div>`;

    const body = root.querySelector('[data-body]');
    if (st.mode === 'mes') body.innerHTML = monthHTML(events, typeMap, st.date, today);
    if (st.mode === 'semana') body.innerHTML = weekHTML(events, typeMap, ws, today);
    if (st.mode === 'dia') body.innerHTML = dayHTML(events, typeMap, st.date, today);

    // En la vista de día, bajamos hasta la hora actual o el primer evento
    if (st.mode === 'dia') {
      const first = body.querySelector('.timeline .now, .timeline .block');
      if (first) window.scrollTo(0, Math.max(0, first.getBoundingClientRect().top + window.scrollY - 260));
    }

    const step = (dir) => {
      if (st.mode === 'mes') st.date = `${addMonths(monthKey(st.date), dir)}-01`;
      else st.date = addDays(st.date, st.mode === 'semana' ? 7 * dir : dir);
      app.refresh();
    };

    root.onclick = async (e) => {
      const t = e.target.closest('[data-act],[data-mode],[data-date],[data-ev],[data-goday],[data-slot]');
      if (!t) return;
      if (t.dataset.mode) { st.mode = t.dataset.mode; return app.refresh(); }
      if (t.dataset.ev) {
        const ev = events.find((x) => x.id === t.dataset.ev);
        return openEventEditor(app, { ev, date: t.dataset.occ });
      }
      if (t.dataset.goday) { st.date = t.dataset.goday; st.mode = 'dia'; return app.refresh(); }
      if (t.dataset.date) { st.date = t.dataset.date; return app.refresh(); }
      if (t.dataset.slot !== undefined) {
        // Toque en una hora libre de la vista de día → evento nuevo a esa hora
        const rect = t.getBoundingClientRect();
        const mins = Math.floor(((e.clientY - rect.top) / HOUR_PX) * 2) * 30 + Number(t.dataset.slot) * 60;
        return openEventEditor(app, { date: st.date, start: minToTime(mins) });
      }
      switch (t.dataset.act) {
        case 'prev': return step(-1);
        case 'next': return step(1);
        case 'today': st.date = today; return app.refresh();
        case 'export-week': return exportWeek(events, typeMap, ws);
        case 'add-day': return openEventEditor(app, { date: st.date });
      }
    };

    enableSwipe(body, step);
    app.setFab(() => openEventEditor(app, { date: st.date }), 'Nuevo evento');
  },
};

function weekLabel(ws) {
  const we = addDays(ws, 6);
  const a = parseDate(ws), b = parseDate(we);
  return a.getMonth() === b.getMonth()
    ? `${a.getDate()} – ${b.getDate()} ${MESES_CORTOS[b.getMonth()]}`
    : `${a.getDate()} ${MESES_CORTOS[a.getMonth()]} – ${b.getDate()} ${MESES_CORTOS[b.getMonth()]}`;
}

/** Deslizar a izquierda/derecha cambia de mes, semana o día */
function enableSwipe(el, step) {
  let x0 = 0, y0 = 0;
  el.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchend', (e) => {
    const dx = e.changedTouches[0].clientX - x0;
    const dy = e.changedTouches[0].clientY - y0;
    if (Math.abs(dx) > 70 && Math.abs(dy) < 50) step(dx < 0 ? 1 : -1);
  }, { passive: true });
}

/** Fila de evento para listas */
export function eventRow({ ev, date }, typeMap) {
  const type = typeMap.get(ev.typeId) || { color: '#8e8e93', emoji: '📌', name: '' };
  const sub = [ev.location, ev.repeat ? '🔁' : ''].filter(Boolean).join(' · ');
  return `
    <button class="event" data-ev="${ev.id}" data-occ="${date}">
      <div class="stripe" style="background:${type.color}"></div>
      <div class="time">${ev.allDay ? 'Todo el día' : `${esc(ev.start)}<small>${esc(ev.end || '')}</small>`}</div>
      <div class="info"><div class="t">${esc(type.emoji)} ${esc(ev.title)}</div>
        <div class="s">${esc(type.name)}${sub ? ` · ${esc(sub)}` : ''}</div></div>
    </button>`;
}

/* ---------- Vista de mes ---------- */
function monthHTML(events, typeMap, sel, today) {
  const mk = monthKey(sel);
  const first = `${mk}-01`;
  const gridStart = startOfWeek(first);
  const lastDay = addDays(`${addMonths(mk, 1)}-01`, -1);
  const gridEnd = addDays(startOfWeek(lastDay), 6);
  const occ = occurrences(events, gridStart, gridEnd);
  const byDate = new Map();
  occ.forEach((o) => { if (!byDate.has(o.date)) byDate.set(o.date, []); byDate.get(o.date).push(o); });

  let cells = '';
  for (let d = gridStart; d <= gridEnd; d = addDays(d, 1)) {
    const list = byDate.get(d) || [];
    const dots = [...new Set(list.map((o) => typeMap.get(o.ev.typeId)?.color || '#8e8e93'))].slice(0, 4);
    const cls = ['cal-day', monthKey(d) !== mk && 'other', d === today && 'today', d === sel && 'sel'].filter(Boolean).join(' ');
    cells += `<button class="${cls}" data-date="${d}" aria-label="${longDate(d)}: ${list.length} eventos">
      <span class="n">${parseDate(d).getDate()}</span>
      <span class="cal-dots">${dots.map((c) => `<i style="background:${c}"></i>`).join('')}</span></button>`;
  }

  const dayList = byDate.get(sel) || [];
  return `
    <section class="card" style="padding:12px 8px">
      <div class="cal-weekdays">${SEMANA.map((d) => `<span>${DIAS_LETRA[d]}</span>`).join('')}</div>
      <div class="cal-grid">${cells}</div>
    </section>
    <div class="day-group-head"><span>${esc(friendlyDate(sel))}</span><span>${dayList.length ? `${dayList.length} evento${dayList.length > 1 ? 's' : ''}` : ''}</span></div>
    <div class="list">${dayList.length ? dayList.map((o) => eventRow(o, typeMap)).join('')
      : '<button class="row accent plain" data-act="add-day"><div class="grow"><div class="title">+ Añadir evento</div><div class="sub">Día libre</div></div></button>'}</div>
    ${legendHTML(typeMap)}`;
}

function legendHTML(typeMap) {
  return `<div class="legend-inline" style="margin-top:14px;justify-content:center">
    ${[...typeMap.values()].map((t) => `<span><i style="background:${t.color};border-radius:50%"></i>${esc(t.name)}</span>`).join('')}</div>`;
}

/* ---------- Vista de semana ---------- */
function weekHTML(events, typeMap, ws, today) {
  const occ = occurrences(events, ws, addDays(ws, 6));
  let html = `<div style="display:flex;justify-content:flex-end;margin-bottom:4px">
    <button class="btn small secondary" data-act="export-week">📤 Exportar semana (.ics)</button></div>`;
  for (let i = 0; i < 7; i++) {
    const d = addDays(ws, i);
    const list = occ.filter((o) => o.date === d);
    html += `
      <button class="week-day-head ${d === today ? 'today' : ''}" data-goday="${d}">${DIAS[parseDate(d).getDay()]} <small>${shortDate(d)}</small></button>
      <div class="list">${list.length ? list.map((o) => eventRow(o, typeMap)).join('') : '<div class="row plain"><span class="sub">Libre</span></div>'}</div>`;
  }
  return html;
}

/* ---------- Vista de día (con horas) ---------- */
function dayHTML(events, typeMap, date, today) {
  const list = eventsOn(events, date);
  const allDay = list.filter((o) => o.ev.allDay);
  const laid = layoutDay(list);
  const startH = Math.min(7, ...laid.map((i) => Math.floor(i.s / 60)));
  const endH = Math.max(23, ...laid.map((i) => Math.ceil(i.e / 60)));

  let hours = '';
  for (let h = startH; h < endH; h++) hours += `<div class="hour" style="height:${HOUR_PX}px" data-slot="${h}"><span>${String(h).padStart(2, '0')}:00</span></div>`;

  const blocks = laid.map((it) => {
    const type = typeMap.get(it.occ.ev.typeId) || { color: '#8e8e93', emoji: '📌' };
    const top = ((it.s - startH * 60) / 60) * HOUR_PX;
    const height = Math.max(26, ((it.e - it.s) / 60) * HOUR_PX - 2);
    const w = 100 / it.cols;
    return `<button class="block" data-ev="${it.occ.ev.id}" data-occ="${date}"
      style="--c:${type.color};top:${top}px;height:${height}px;left:calc(${w * it.col}% + 2px);width:calc(${w}% - 4px)">
      <b>${esc(type.emoji)} ${esc(it.occ.ev.title)}</b>${esc(it.occ.ev.start)} – ${esc(it.occ.ev.end)}${it.occ.ev.location ? ` · ${esc(it.occ.ev.location)}` : ''}</button>`;
  }).join('');

  let now = '';
  if (date === today) {
    const d = new Date();
    const mins = d.getHours() * 60 + d.getMinutes();
    if (mins >= startH * 60 && mins <= endH * 60) now = `<div class="now" style="top:${((mins - startH * 60) / 60) * HOUR_PX}px"></div>`;
  }

  return `
    ${allDay.length ? `<div class="allday">${allDay.map((o) => {
      const t = typeMap.get(o.ev.typeId) || { color: '#8e8e93' };
      return `<button style="--c:${t.color}" data-ev="${o.ev.id}" data-occ="${date}">${esc(o.ev.title)}</button>`;
    }).join('')}</div>` : ''}
    ${list.length ? '' : '<p class="small muted center" style="margin-bottom:10px">Día libre. Toca una hora para añadir un evento.</p>'}
    <section class="card" style="padding:14px 10px 14px 6px">
      <div class="timeline">${hours}${blocks}${now}</div>
    </section>`;
}

/* =========================================================
   Exportar .ics
   ========================================================= */
async function exportWeek(events, typeMap, ws) {
  const occ = occurrences(events, ws, addDays(ws, 6));
  if (!occ.length) return toast('No hay eventos esta semana');
  const ics = buildICS(occ.map((o) => ({ ev: o.ev, date: o.date, type: typeMap.get(o.ev.typeId) })));
  await deliverICS(`semana-${ws}.ics`, ics);
}

async function exportEvent(ev, type, occDate) {
  let date = occDate || ev.date;
  if (ev.repeat) {
    const choice = await actionSheet({
      title: 'Este evento se repite',
      actions: [
        { text: 'Solo este día', value: 'one' },
        { text: 'Toda la serie (se repetirá en el iPhone)', value: 'all' },
      ],
    });
    if (!choice) return;
    if (choice === 'all') {
      // La serie se exporta desde hoy (no hace falta llenar el iPhone de días pasados)
      date = null;
      if (ev.date < todayStr()) ev = { ...ev, date: todayStr() };
    }
  }
  const name = ev.title.toLowerCase().normalize('NFD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '') || 'evento';
  await deliverICS(`${name}.ics`, buildICS([{ ev, type, date }]));
}

/* =========================================================
   Crear / editar evento
   ========================================================= */
const ALARMS = [[null, 'Según el tipo'], [-1, 'Sin aviso'], [0, 'A la hora'], [5, '5 min antes'], [10, '10 min antes'], [15, '15 min antes'],
  [30, '30 min antes'], [60, '1 h antes'], [120, '2 h antes'], [1440, '1 día antes']];

export async function openEventEditor(app, { ev = null, date = todayStr(), start = null } = {}) {
  const { types, typeMap } = await loadCalendar();
  const isNew = !ev;
  const occDate = date;
  const defStart = start || (date === todayStr() ? minToTime(Math.min(23 * 60, (new Date().getHours() + 1) * 60)) : '10:00');
  const e = ev || {
    id: uid(), title: '', typeId: types[0]?.id, date, allDay: false, start: defStart,
    end: minToTime(timeToMin(defStart) + 60), location: '', notes: '', repeat: null, exceptions: [], alarm: null, isSample: false,
  };
  let typeId = e.typeId;
  let days = new Set(e.repeat?.days || []);

  const sheet = openSheet({
    title: isNew ? 'Nuevo evento' : 'Editar evento',
    cancelText: 'Cancelar',
    actionText: isNew ? 'Añadir' : 'Guardar',
    body: `
      <div class="form">
        <div class="field col"><input name="title" value="${esc(e.title)}" placeholder="Título (p. ej. Entreno)" maxlength="60" aria-label="Título"></div>
        <div class="field col"><input name="location" value="${esc(e.location)}" placeholder="Lugar" maxlength="60" aria-label="Lugar"></div>
      </div>
      <div class="section-label">Tipo</div>
      <div class="chips" data-types style="margin-bottom:16px">
        ${types.map((t) => `<button type="button" class="chip" data-type="${t.id}"><span class="dot" style="background:${t.color}"></span>${esc(t.emoji)} ${esc(t.name)}</button>`).join('')}
      </div>
      <div class="form">
        <div class="field"><span class="lbl">Todo el día</span><span class="spacer"></span>${switchHTML('allDay', e.allDay)}</div>
        <div class="field"><label for="ed">${e.repeat ? 'Día' : 'Fecha'}</label><span class="spacer"></span><input id="ed" type="date" name="date" value="${occDate || e.date}"></div>
        <div class="field" data-times><label for="es">Empieza</label><span class="spacer"></span><input id="es" type="time" name="start" value="${e.start}"></div>
        <div class="field" data-times><label for="ee">Termina</label><span class="spacer"></span><input id="ee" type="time" name="end" value="${e.end}"></div>
      </div>
      <div class="section-label">Repetir cada semana</div>
      <div class="card" style="padding:12px">
        <div class="chips days" data-days>${SEMANA.map((d) => `<button type="button" class="chip" data-day="${d}" aria-label="${DIAS[d]}">${DIAS_LETRA[d]}</button>`).join('')}</div>
        <div class="small muted" data-replabel style="margin-top:8px"></div>
      </div>
      <div class="form" data-until>
        <div class="field"><label for="eu">Hasta</label><span class="spacer"></span><input id="eu" type="date" name="until" value="${e.repeat?.until || ''}"></div>
      </div>
      <p class="form-note" data-until>Deja «Hasta» vacío para que se repita siempre.</p>
      <div class="form">
        <div class="field"><label for="ea">Aviso</label>
          <select id="ea" name="alarm">${ALARMS.map(([v, l]) => `<option value="${v ?? ''}" ${(e.alarm ?? null) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="field col"><textarea name="notes" placeholder="Notas" aria-label="Notas">${esc(e.notes)}</textarea></div>
      </div>
      <p class="form-note">El aviso salta en el iPhone cuando exportas el evento a su Calendario.</p>
      ${isNew ? '' : `
        <button class="btn secondary block" data-export style="margin-bottom:10px">📤 Añadir al Calendario del iPhone</button>
        <button class="btn danger block" data-delete>Eliminar evento</button>`}`,
    onAction: () => save(),
  });

  const $ = (s) => sheet.body.querySelector(s);
  const paint = () => {
    sheet.body.querySelectorAll('[data-type]').forEach((b) => b.classList.toggle('on', b.dataset.type === typeId));
    sheet.body.querySelectorAll('[data-day]').forEach((b) => b.classList.toggle('on', days.has(Number(b.dataset.day))));
    const allDay = $('[name="allDay"]').checked;
    sheet.body.querySelectorAll('[data-times]').forEach((x) => { x.hidden = allDay; });
    sheet.body.querySelectorAll('[data-until]').forEach((x) => { x.hidden = !days.size; });
    $('[data-replabel]').textContent = days.size ? repeatLabel({ repeat: { days: [...days] } }) : 'No se repite';
    const t = typeMap.get(typeId);
    const alarmOpt = $('[name="alarm"] option[value=""]');
    if (t && alarmOpt) alarmOpt.textContent = `Según el tipo (${t.alarm ? `${t.alarm} min` : 'a la hora'})`;
  };
  paint();

  sheet.body.addEventListener('click', async (evt) => {
    const ty = evt.target.closest('[data-type]')?.dataset.type;
    if (ty) { typeId = ty; return paint(); }
    const d = evt.target.closest('[data-day]')?.dataset.day;
    if (d !== undefined) {
      const n = Number(d);
      if (days.has(n)) days.delete(n); else days.add(n);
      return paint();
    }
    if (evt.target.closest('[data-export]')) return exportEvent(e, typeMap.get(e.typeId), ev.repeat ? occDate : null);
    if (evt.target.closest('[data-delete]')) return remove();
  });
  $('[name="allDay"]').addEventListener('change', paint);

  /** Lee el formulario y devuelve los datos del evento */
  function collect() {
    const f = readForm(sheet.body);
    const type = typeMap.get(typeId);
    let end = f.end || f.start;
    if (!f.allDay && timeToMin(end) === timeToMin(f.start)) end = minToTime(timeToMin(f.start) + 60);
    return {
      title: f.title.trim() || type?.name || 'Evento',
      location: f.location.trim(),
      notes: f.notes.trim(),
      typeId,
      allDay: f.allDay,
      start: f.start || '10:00',
      end,
      alarm: f.alarm === '' ? null : Number(f.alarm),
      date: f.date || occDate,
      repeat: days.size ? { days: [...days].sort(), until: f.until || null } : null,
    };
  }

  async function save() {
    const v = collect();
    if (v.repeat?.until && v.repeat.until < v.date && isNew) { toast('«Hasta» es anterior a la fecha'); return false; }

    // Editar una aparición de un evento que se repite: ¿solo este día o toda la serie?
    if (!isNew && ev.repeat) {
      const choice = await actionSheet({
        title: 'Este evento se repite',
        actions: [{ text: 'Guardar solo para este día', value: 'one' }, { text: 'Guardar para toda la serie', value: 'all' }],
      });
      if (!choice) return false;
      if (choice === 'one') {
        await put('events', { ...ev, exceptions: [...new Set([...(ev.exceptions || []), occDate])] });
        await put('events', { ...v, id: uid(), repeat: null, exceptions: [], isSample: false });
      } else {
        // La serie conserva su fecha de inicio original
        await put('events', { ...ev, ...v, date: ev.date, exceptions: ev.exceptions || [] });
      }
    } else {
      await put('events', { ...e, ...v });
    }
    toast(isNew ? 'Evento añadido' : 'Evento guardado');
    app.state.calendario.date = v.repeat && !isNew ? app.state.calendario.date : v.date;
    app.refresh();
    return true;
  }

  async function remove() {
    if (ev.repeat) {
      const choice = await actionSheet({
        title: 'Este evento se repite',
        actions: [
          { text: 'Eliminar solo este día', value: 'one', danger: true },
          { text: 'Eliminar este y los siguientes', value: 'next', danger: true },
          { text: 'Eliminar toda la serie', value: 'all', danger: true },
        ],
      });
      if (!choice) return;
      if (choice === 'one') await put('events', { ...ev, exceptions: [...new Set([...(ev.exceptions || []), occDate])] });
      if (choice === 'next') {
        if (occDate <= ev.date) await del('events', ev.id);
        else await put('events', { ...ev, repeat: { ...ev.repeat, until: addDays(occDate, -1) } });
      }
      if (choice === 'all') await del('events', ev.id);
    } else {
      if (!(await confirmDialog({ title: '¿Eliminar este evento?', okText: 'Eliminar', danger: true }))) return;
      await del('events', ev.id);
    }
    await sheet.close();
    toast('Evento eliminado');
    app.refresh();
  }
}

/* =========================================================
   Tipos de evento (colores y avisos) — desde Ajustes
   ========================================================= */
export async function openEventTypesSheet(app) {
  const sheet = openSheet({ title: 'Tipos de evento', cancelText: 'Listo', body: '' });
  const paint = async () => {
    const { types } = await loadCalendar();
    sheet.body.innerHTML = `
      <p class="small muted" style="padding:0 4px 10px">Cada tipo tiene su color y el aviso que se añade al exportar al iPhone.</p>
      <div class="list">
        ${types.map((t) => `
          <button class="row" data-type="${t.id}">
            <div class="ico" style="background:${t.color}33">${esc(t.emoji)}</div>
            <div class="grow"><div class="title">${esc(t.name)}</div><div class="sub">Aviso: ${t.alarm ? `${t.alarm} min antes` : 'a la hora'}</div></div>
            <span class="chev"></span>
          </button>`).join('')}
        <button class="row accent plain" data-new><div class="grow"><div class="title">+ Nuevo tipo</div></div></button>
      </div>`;
  };
  await paint();
  sheet.body.addEventListener('click', async (e) => {
    const id = e.target.closest('[data-type]')?.dataset.type;
    if (!id && !e.target.closest('[data-new]')) return;
    const { typeMap } = await loadCalendar();
    openTypeEditor(app, id ? typeMap.get(id) : null, paint);
  });
}

function openTypeEditor(app, type, onDone) {
  const isNew = !type;
  const t = type || { id: uid(), name: '', emoji: '📌', color: COLORES[0], alarm: 15, order: Date.now() };
  const sheet = openSheet({
    title: isNew ? 'Nuevo tipo' : 'Editar tipo',
    cancelText: 'Cancelar',
    actionText: 'Guardar',
    body: `
      <div class="form">
        <div class="field"><label for="tn">Nombre</label><input id="tn" name="name" value="${esc(t.name)}" placeholder="Ej.: Fisio" maxlength="20"></div>
        <div class="field"><label for="te">Emoji</label><input id="te" name="emoji" value="${esc(t.emoji)}" maxlength="4"></div>
        <div class="field"><label for="ta">Aviso</label>
          <select id="ta" name="alarm">${ALARMS.filter(([v]) => v !== null && v >= 0).map(([v, l]) => `<option value="${v}" ${t.alarm === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      </div>
      <div class="section-label">Color</div>
      <div class="card">${swatchesHTML('color', t.color)}</div>
      ${isNew ? '' : '<button class="btn danger block" data-delete>Eliminar tipo</button>'}`,
    onAction: async () => {
      const f = readForm(sheet.body);
      if (!f.name.trim()) { toast('Ponle un nombre'); return false; }
      await put('eventTypes', { ...t, name: f.name.trim(), emoji: f.emoji.trim() || '📌', color: f.color, alarm: Number(f.alarm) });
      onDone?.();
      app.refresh();
    },
  });
  bindPickers(sheet.body);
  sheet.body.querySelector('[data-delete]')?.addEventListener('click', async () => {
    const used = (await getAll('events')).some((ev) => ev.typeId === t.id);
    if (used) return toast('Hay eventos de este tipo: cámbialos antes de borrarlo');
    if (!(await confirmDialog({ title: `¿Eliminar «${t.name}»?`, okText: 'Eliminar', danger: true }))) return;
    await del('eventTypes', t.id);
    await sheet.close();
    onDone?.();
  });
}
