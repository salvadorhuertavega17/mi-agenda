/* =========================================================
   data/calendario.js — Lógica del Calendario (sin interfaz).
   Los eventos que se repiten NO se guardan copiados día a día:
   se guarda la regla (días de la semana + fecha fin opcional)
   y aquí se calcula en qué fechas caen.
   ========================================================= */

import { getAll } from '../db.js';
import { addDays, weekday, timeToMin, DIAS, SEMANA } from '../utils.js';

export async function loadCalendar() {
  const [events, types] = await Promise.all([getAll('events'), getAll('eventTypes')]);
  types.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const typeMap = new Map(types.map((t) => [t.id, t]));
  return { events, types, typeMap };
}

/** ¿Cae el evento en esta fecha? */
export function occursOn(ev, date) {
  if (!ev.repeat) return ev.date === date;
  if (date < ev.date) return false;
  if (ev.repeat.until && date > ev.repeat.until) return false;
  if (ev.exceptions?.includes(date)) return false;
  return ev.repeat.days.includes(weekday(date));
}

/** Orden dentro de un día: primero "todo el día", luego por hora */
const byTime = (a, b) => a.date.localeCompare(b.date)
  || (b.ev.allDay - a.ev.allDay)
  || timeToMin(a.ev.start) - timeToMin(b.ev.start);

/** Todas las apariciones de los eventos entre dos fechas (incluidas) */
export function occurrences(events, from, to) {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    for (const ev of events) if (occursOn(ev, d)) out.push({ ev, date: d });
  }
  return out.sort(byTime);
}

export const eventsOn = (events, date) => occurrences(events, date, date);

/** Primera fecha real de una serie (por si la fecha de inicio no coincide con sus días) */
export function firstOccurrence(ev) {
  if (!ev.repeat) return ev.date;
  for (let d = ev.date, i = 0; i < 14; d = addDays(d, 1), i++) if (occursOn(ev, d)) return d;
  return ev.date;
}

/** Texto de la repetición: "Cada lunes, martes y jueves" */
export function repeatLabel(ev) {
  if (!ev.repeat?.days?.length) return '';
  const days = SEMANA.filter((d) => ev.repeat.days.includes(d));
  let txt;
  if (days.length === 7) txt = 'Todos los días';
  else if (days.length === 5 && !days.includes(0) && !days.includes(6)) txt = 'De lunes a viernes';
  else {
    const names = days.map((d) => DIAS[d]);
    txt = 'Cada ' + (names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}` : names[0]);
  }
  return txt;
}

/**
 * Coloca los eventos de un día en columnas para que no se pisen
 * en la vista con horas. Devuelve [{occ, col, cols}].
 */
export function layoutDay(occs) {
  const items = occs.filter((o) => !o.ev.allDay).map((o) => {
    const s = timeToMin(o.ev.start);
    let e = timeToMin(o.ev.end);
    if (e <= s) e = Math.min(s + 60, 24 * 60);
    return { occ: o, s, e, col: 0, cols: 1 };
  }).sort((a, b) => a.s - b.s || b.e - a.e);

  let cluster = [];
  let clusterEnd = -1;
  const flush = () => {
    const cols = Math.max(1, ...cluster.map((i) => i.col + 1));
    cluster.forEach((i) => { i.cols = cols; });
    cluster = [];
  };
  for (const it of items) {
    if (it.s >= clusterEnd) { flush(); clusterEnd = -1; }
    const used = new Set(cluster.filter((c) => c.e > it.s).map((c) => c.col));
    let col = 0;
    while (used.has(col)) col++;
    it.col = col;
    cluster.push(it);
    clusterEnd = Math.max(clusterEnd, it.e);
  }
  flush();
  return items;
}
