/* =========================================================
   ics.js — Genera archivos .ics (formato estándar de
   calendario) para añadir eventos al Calendario del iPhone.
   Incluye el aviso (alarma) de cada tipo de evento.
   ========================================================= */

import { addDays, timeToMin, saveFile, isIOS } from './utils.js';
import { actionSheet } from './ui.js';
import { firstOccurrence } from './data/calendario.js';

const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

/** Escapa texto según el estándar iCalendar */
const txt = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** "2026-11-28" + "19:00" → "20261128T190000" (hora local) */
const dt = (date, time) => date.replace(/-/g, '') + (time ? `T${time.replace(':', '')}00` : '');

/** Las líneas de un .ics no pueden pasar de 75 bytes: se "doblan" */
function fold(line) {
  const enc = new TextEncoder();
  let out = '', cur = '', bytes = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (bytes + b > 75) { out += `${cur}\r\n `; cur = ''; bytes = 1; }
    cur += ch;
    bytes += b;
  }
  return out + cur;
}

/**
 * Un VEVENT.
 * - Con `date`: solo esa aparición (sin repetición).
 * - Sin `date` y con repetición: la serie completa con RRULE.
 */
function vevent(ev, type, date = null) {
  const series = !date && ev.repeat?.days?.length;
  const start = date || (series ? firstOccurrence(ev) : ev.date);
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const L = ['BEGIN:VEVENT', `UID:${ev.id}${date ? `-${date}` : ''}@mi-agenda`, `DTSTAMP:${stamp}`];

  if (ev.allDay) {
    L.push(`DTSTART;VALUE=DATE:${dt(start)}`, `DTEND;VALUE=DATE:${dt(addDays(start, 1))}`);
  } else {
    const end = ev.end || ev.start;
    const endDate = timeToMin(end) <= timeToMin(ev.start) ? addDays(start, 1) : start;
    L.push(`DTSTART:${dt(start, ev.start)}`, `DTEND:${dt(endDate, end)}`);
  }
  L.push(`SUMMARY:${txt(ev.title)}`);
  if (ev.location) L.push(`LOCATION:${txt(ev.location)}`);
  if (ev.notes) L.push(`DESCRIPTION:${txt(ev.notes)}`);
  if (type) L.push(`CATEGORIES:${txt(type.name)}`);

  if (series) {
    let rule = `RRULE:FREQ=WEEKLY;WKST=MO;BYDAY=${ev.repeat.days.map((d) => BYDAY[d]).join(',')}`;
    if (ev.repeat.until) rule += `;UNTIL=${dt(ev.repeat.until)}${ev.allDay ? '' : 'T235959'}`;
    L.push(rule);
    (ev.exceptions || []).forEach((x) => L.push(ev.allDay ? `EXDATE;VALUE=DATE:${dt(x)}` : `EXDATE:${dt(x, ev.start)}`));
  }

  // Aviso: el del evento o, si no tiene, el de su tipo
  const alarm = ev.alarm ?? type?.alarm;
  if (alarm != null && alarm >= 0 && !ev.allDay) {
    L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${txt(ev.title)}`, `TRIGGER:-PT${alarm}M`, 'END:VALARM');
  }
  L.push('END:VEVENT');
  return L;
}

/** Construye el archivo completo. items: [{ ev, type, date? }] */
export function buildICS(items) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mi Agenda//ES', 'CALSCALE:GREGORIAN'];
  items.forEach(({ ev, type, date }) => lines.push(...vevent(ev, type, date)));
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

/** Pregunta cómo entregar el .ics y lo entrega */
export async function deliverICS(filename, content) {
  let mode = 'download';
  if (isIOS()) {
    mode = await actionSheet({
      title: 'Exportar al calendario',
      message: 'Si la primera opción no abre el Calendario, usa la segunda y elige «Guardar en Archivos».',
      actions: [
        { text: 'Añadir al Calendario del iPhone', value: 'download' },
        { text: 'Compartir o guardar archivo', value: 'share' },
      ],
    });
    if (!mode) return;
  }
  await saveFile(filename, content, 'text/calendar', mode);
}
