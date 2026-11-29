/* =========================================================
   utils.js — Utilidades generales: fechas, dinero, ids,
   escape de HTML y descarga de archivos.
   Las fechas se manejan como texto "AAAA-MM-DD" (hora local)
   para evitar líos con zonas horarias.
   ========================================================= */

/** Identificador único para cada registro */
export const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

/** Añade un cero a la izquierda: 5 → "05" */
export const pad = (n) => String(n).padStart(2, '0');

/* ---------- Fechas ---------- */

export const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
export const DIAS_CORTOS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
export const DIAS_LETRA = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];
/** Orden de la semana empezando en lunes (índices de Date.getDay) */
export const SEMANA = [1, 2, 3, 4, 5, 6, 0];

/** Date → "AAAA-MM-DD" */
export function toDateStr(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "AAAA-MM-DD" → Date (a las 00:00 hora local) */
export function parseDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export const todayStr = () => toDateStr(new Date());

/** Suma (o resta) días a una fecha en texto */
export function addDays(s, n) {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return toDateStr(d);
}

/** Día de la semana: 0 = domingo … 6 = sábado */
export const weekday = (s) => parseDate(s).getDay();

/** Lunes de la semana de esa fecha */
export function startOfWeek(s) {
  return addDays(s, -((weekday(s) + 6) % 7));
}

/** Días entre dos fechas (b − a) */
export function diffDays(a, b) {
  return Math.round((parseDate(b) - parseDate(a)) / 86400000);
}

/** "AAAA-MM-DD" → "AAAA-MM" */
export const monthKey = (s) => s.slice(0, 7);

/** Suma meses a una clave "AAAA-MM" */
export function addMonths(mk, n) {
  let [y, m] = mk.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  y = Math.floor(total / 12);
  m = (total % 12) + 1;
  return `${y}-${pad(m)}`;
}

export function daysInMonth(mk) {
  const [y, m] = mk.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

/** "2026-11" → "noviembre 2026" */
export function monthLabel(mk) {
  const [y, m] = mk.split('-').map(Number);
  return `${MESES[m - 1]} ${y}`;
}

/** "2026-11-28" → "sábado, 28 de noviembre" */
export function longDate(s) {
  const d = parseDate(s);
  return `${DIAS[d.getDay()]}, ${d.getDate()} de ${MESES[d.getMonth()]}`;
}

/** "2026-11-28" → "28 nov" */
export function shortDate(s) {
  const d = parseDate(s);
  return `${d.getDate()} ${MESES_CORTOS[d.getMonth()]}`;
}

/** Etiqueta amigable: Hoy, Ayer, Mañana o la fecha */
export function friendlyDate(s) {
  const diff = diffDays(todayStr(), s);
  if (diff === 0) return 'Hoy';
  if (diff === -1) return 'Ayer';
  if (diff === 1) return 'Mañana';
  return longDate(s);
}

/** "18:30" → 1110 minutos */
export function timeToMin(t) {
  if (!t) return 0;
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

/** 1110 → "18:30" */
export function minToTime(m) {
  m = Math.max(0, Math.min(24 * 60 - 1, m));
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

/* ---------- Dinero (siempre en céntimos) ---------- */

const fmtEur = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
const fmtEur0 = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

/** 123456 → "1234,56 €" */
export const eur = (cents) => fmtEur.format((cents || 0) / 100);
/** 123456 → "1235 €" (sin decimales, para cifras grandes) */
export const eur0 = (cents) => fmtEur0.format(Math.round((cents || 0) / 100));

/** Convierte "12,50" o "12.50" en céntimos (1250) */
export function parseEuros(str) {
  const clean = String(str ?? '').trim().replace(/\s/g, '').replace(',', '.');
  const n = parseFloat(clean);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

/** Céntimos → texto editable "12,50" */
export const centsToInput = (c) => (c ? (c / 100).toFixed(2).replace('.', ',').replace(',00', '') : '');

/* ---------- Varios ---------- */

/** Escapa texto para insertarlo en HTML sin riesgos */
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Agrupa una lista por una clave */
export function groupBy(list, fn) {
  const map = new Map();
  for (const item of list) {
    const k = fn(item);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(item);
  }
  return map;
}

export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/**
 * Guarda un archivo en el dispositivo.
 * - mode 'share': en iPhone abre la hoja de Compartir (Guardar en Archivos, AirDrop, Calendario…)
 * - mode 'download': descarga clásica (en iPhone, un .ics abre la vista de "Añadir al calendario")
 */
export async function saveFile(filename, content, mime, mode = 'share') {
  const blob = new Blob([content], { type: mime });
  if (mode === 'share' && isIOS() && navigator.canShare) {
    const file = new File([blob], filename, { type: mime });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: filename });
        return true;
      } catch (err) {
        if (err.name === 'AbortError') return false; // el usuario cerró la hoja
      }
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}

/** Generador pseudoaleatorio con semilla (para datos de ejemplo repetibles) */
export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Paleta de colores para categorías, hábitos y tipos de evento */
export const COLORES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647', '#1b64be', '#8e8e93'];
