/* =========================================================
   seed.js — Datos iniciales y datos de ejemplo.
   - Datos iniciales: categorías, tipos de evento y ajustes.
     Se crean una sola vez y son tuyos (puedes editarlos).
   - Datos de ejemplo: movimientos, fijos, eventos y hábitos
     marcados con isSample: true para poder borrarlos de golpe.
   ========================================================= */

import { getAll, putMany, delMany, getSetting, setSetting } from './db.js';
import { todayStr, addDays, monthKey, addMonths, weekday, startOfWeek, seededRandom } from './utils.js';
import { generateRecurring } from './data/finanzas.js';

/* ---------- Datos iniciales ---------- */

const c = (id, kind, name, emoji, color, budgetEuros, order) =>
  ({ id, kind, name, emoji, color, budget: budgetEuros ? budgetEuros * 100 : null, order, archived: false });

export const DEFAULT_CATEGORIES = [
  // Gastos (presupuesto mensual en euros)
  c('cat-super', 'expense', 'Supermercado', '🛒', '#00b894', 300, 1),
  c('cat-comida', 'expense', 'Comida fuera', '🍔', '#f47230', 120, 2),
  c('cat-transporte', 'expense', 'Transporte', '🚗', '#257de0', 60, 3),
  c('cat-ocio', 'expense', 'Ocio', '🎉', '#6a4ce2', 100, 4),
  c('cat-caprichos', 'expense', 'Caprichos', '🍫', '#ee7fac', 50, 5),
  c('cat-suscripciones', 'expense', 'Suscripciones', '📺', '#ec4647', 40, 6),
  c('cat-gym', 'expense', 'Gimnasio', '🏋️', '#008a17', 40, 7),
  c('cat-material', 'expense', 'Material deportivo', '⚽', '#f2a600', 50, 8),
  c('cat-formacion', 'expense', 'Formación / Trading', '📈', '#1b64be', 60, 9),
  c('cat-salud', 'expense', 'Salud', '💊', '#00b894', 30, 10),
  c('cat-ropa', 'expense', 'Ropa', '👕', '#6a4ce2', 60, 11),
  c('cat-otros', 'expense', 'Otros', '📦', '#8e8e93', 50, 12),
  // Ingresos
  c('cat-club', 'income', 'Club', '⚽', '#008a17', null, 20),
  c('cat-trading-ing', 'income', 'Proyecto trading', '📈', '#257de0', null, 21),
  c('cat-primas', 'income', 'Primas', '🏆', '#f2a600', null, 22),
  c('cat-otros-ing', 'income', 'Otros ingresos', '💶', '#8e8e93', null, 23),
];

/** Tipos de evento. alarm = minutos de aviso antes (en el .ics exportado) */
export const DEFAULT_EVENT_TYPES = [
  { id: 'entreno', name: 'Entreno', emoji: '🏃', color: '#34c759', alarm: 30, order: 1 },
  { id: 'partido', name: 'Partido', emoji: '⚽', color: '#ff3b30', alarm: 60, order: 2 },
  { id: 'clase', name: 'Clase', emoji: '🎓', color: '#007aff', alarm: 15, order: 3 },
  { id: 'gym', name: 'Gym', emoji: '🏋️', color: '#ff9500', alarm: 15, order: 4 },
  { id: 'trabajo', name: 'Trabajo', emoji: '💼', color: '#af52de', alarm: 15, order: 5 },
  { id: 'personal', name: 'Personal', emoji: '🙂', color: '#5ac8fa', alarm: 15, order: 6 },
];

/** Primera vez que se abre la app: crea lo básico y carga el ejemplo */
export async function ensureDefaults() {
  if (await getSetting('initialized')) return false;
  await putMany('categories', DEFAULT_CATEGORIES);
  await putMany('eventTypes', DEFAULT_EVENT_TYPES);
  await setSetting('savingsGoal', 100000); // 1000 € en céntimos
  await loadSampleData();
  await setSetting('initialized', true);
  return true;
}

/* ---------- Datos de ejemplo ---------- */

const NOTAS = {
  'cat-super': ['Mercadona', 'Lidl', 'Carrefour', 'Fruta y verdura'],
  'cat-comida': ['Menú del día', 'Cena con el equipo', 'Hamburguesa', 'Sushi', 'Café y tostada'],
  'cat-transporte': ['Gasolina', 'Parking', 'Bus'],
  'cat-ocio': ['Cine', 'Pádel con amigos', 'Concierto', 'Bolera'],
  'cat-caprichos': ['Chuches', 'Café para llevar', 'Helado', 'Batido'],
  'cat-material': ['Botas nuevas', 'Espinilleras', 'Medias', 'Guantes'],
  'cat-formacion': ['Curso de análisis técnico', 'Libro de trading'],
  'cat-salud': ['Fisio', 'Farmacia', 'Proteína'],
  'cat-ropa': ['Sudadera', 'Zapatillas', 'Camiseta'],
  'cat-otros': ['Regalo', 'Corte de pelo', 'Lavandería'],
  'cat-trading-ing': ['Alumno nuevo', 'Mentoría 1 a 1', 'Venta del curso'],
  'cat-primas': ['Prima por victoria'],
};

/** Probabilidad diaria y rango de importe (€) de cada categoría en el ejemplo */
const PATRONES = [
  ['cat-comida', 'expense', 0.3, 7, 16],
  ['cat-transporte', 'expense', 0.06, 28, 40],
  ['cat-ocio', 'expense', 0.08, 12, 32],
  ['cat-caprichos', 'expense', 0.18, 2.5, 7],
  ['cat-material', 'expense', 0.02, 20, 70],
  ['cat-formacion', 'expense', 0.02, 20, 45],
  ['cat-salud', 'expense', 0.02, 8, 25],
  ['cat-ropa', 'expense', 0.025, 20, 50],
  ['cat-otros', 'expense', 0.04, 5, 20],
  ['cat-trading-ing', 'income', 0.07, 50, 180],
];

export async function loadSampleData() {
  const rnd = seededRandom(20261128);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const money = (min, max) => Math.round((min + rnd() * (max - min)) * 100);
  const today = todayStr();
  const current = monthKey(today);
  const firstMonth = addMonths(current, -3);
  const now = Date.now();
  let n = 0;
  const id = (p) => `sample-${p}-${n++}`;

  /* Movimientos de los últimos 3 meses + el actual */
  const transactions = [];
  const addTx = (kind, categoryId, amount, date, note) =>
    transactions.push({ id: id('tx'), kind, categoryId, amount, date, note, recurringId: null, isSample: true, createdAt: now });

  for (let d = `${firstMonth}-01`; d <= today; d = addDays(d, 1)) {
    const wd = weekday(d);
    if (wd === 6) addTx('expense', 'cat-super', money(42, 62), d, pick(NOTAS['cat-super']));
    else if (rnd() < 0.1) addTx('expense', 'cat-super', money(6, 15), d, pick(NOTAS['cat-super']));
    if (wd === 0 && rnd() < 0.45) addTx('income', 'cat-primas', 5000, d, 'Prima por victoria');
    for (const [cat, kind, p, min, max] of PATRONES) {
      if (rnd() < p) addTx(kind, cat, money(min, max), d, pick(NOTAS[cat]));
    }
  }

  /* Gastos e ingresos fijos (se apuntan solos cada mes) */
  const rec = (key, kind, categoryId, euros, day, note) => ({
    id: `sample-rec-${key}`, kind, categoryId, amount: Math.round(euros * 100), dayOfMonth: day, note,
    startMonth: firstMonth, endMonth: null, lastGenerated: null, active: true, isSample: true,
  });
  const recurring = [
    rec('nomina', 'income', 'cat-club', 900, 5, 'Nómina del club'),
    rec('gym', 'expense', 'cat-gym', 29.9, 1, 'Cuota del gimnasio'),
    rec('spotify', 'expense', 'cat-suscripciones', 10.99, 5, 'Spotify'),
    rec('tradingview', 'expense', 'cat-suscripciones', 14.95, 12, 'TradingView'),
    rec('icloud', 'expense', 'cat-suscripciones', 2.99, 20, 'iCloud'),
  ];

  /* Eventos que se repiten cada semana (y un par sueltos) */
  const start = addDays(startOfWeek(today), -56);
  const ev = (key, title, typeId, days, s, e, location = '', notes = '') => ({
    id: `sample-ev-${key}`, title, typeId, date: start, allDay: false, start: s, end: e, location, notes,
    repeat: days ? { days, until: null } : null, exceptions: [], alarm: null, isSample: true,
  });
  const events = [
    ev('entreno', 'Entreno con el equipo', 'entreno', [1, 2, 4], '19:00', '20:45', 'Campo municipal'),
    ev('gym', 'Gym: fuerza y core', 'gym', [3, 5], '10:00', '11:15', 'Gimnasio'),
    ev('partido', 'Partido de liga', 'partido', [0], '12:00', '14:00', 'Estadio', 'Llegar 1 h antes para calentar'),
    ev('clase', 'Clase de trading en directo', 'clase', [2], '21:30', '22:30', 'Online'),
    ev('contenido', 'Grabar contenido del proyecto', 'trabajo', [6], '10:00', '13:00'),
    { ...ev('finanzas', 'Revisar finanzas de la semana', 'personal', null, '21:00', '21:30'), date: today },
    { ...ev('fisio', 'Fisio', 'personal', null, '17:00', '18:00', 'Clínica'), date: addDays(today, 2) },
  ];

  /* Hábitos con su historial */
  const created = addDays(today, -120);
  const habits = [
    { id: 'sample-h-dormir', name: 'Dormir 8 h', emoji: '😴', color: '#6a4ce2', frequency: 'daily', weeklyTarget: 1, auto: null, order: 1, archived: false, createdOn: created, isSample: true },
    { id: 'sample-h-estirar', name: 'Estirar 10 min', emoji: '🧘', color: '#00b894', frequency: 'daily', weeklyTarget: 1, auto: null, order: 2, archived: false, createdOn: created, isSample: true },
    { id: 'sample-h-leer', name: 'Leer 20 min', emoji: '📚', color: '#f47230', frequency: 'daily', weeklyTarget: 1, auto: null, order: 3, archived: false, createdOn: created, isSample: true },
    { id: 'sample-h-caprichos', name: 'No gastar en caprichos', emoji: '🚫', color: '#ee7fac', frequency: 'daily', weeklyTarget: 1, auto: { type: 'noSpend', categoryId: 'cat-caprichos' }, order: 4, archived: false, createdOn: created, isSample: true },
    { id: 'sample-h-fuerza', name: 'Fuerza / gym', emoji: '💪', color: '#257de0', frequency: 'weekly', weeklyTarget: 3, auto: null, order: 5, archived: false, createdOn: created, isSample: true },
  ];
  const odds = { 'sample-h-dormir': 0.78, 'sample-h-estirar': 0.62, 'sample-h-leer': 0.55, 'sample-h-fuerza': 0.45 };
  const habitLogs = [];
  for (let d = created; d < today; d = addDays(d, 1)) {
    const recent = d >= addDays(today, -6); // racha reciente para que se vea el contador
    for (const [hid, p] of Object.entries(odds)) {
      if (rnd() < p || (recent && hid === 'sample-h-dormir')) {
        habitLogs.push({ id: `${hid}_${d}`, habitId: hid, date: d, isSample: true });
      }
    }
  }
  habitLogs.push({ id: `sample-h-dormir_${today}`, habitId: 'sample-h-dormir', date: today, isSample: true });

  await putMany('transactions', transactions);
  await putMany('recurring', recurring);
  await putMany('events', events);
  await putMany('habits', habits);
  await putMany('habitLogs', habitLogs);
  await generateRecurring();
}

/** ¿Hay datos de ejemplo guardados? */
export async function hasSampleData() {
  for (const s of ['transactions', 'events', 'habits']) {
    if ((await getAll(s)).some((r) => r.isSample)) return true;
  }
  return false;
}

/** Borra solo los datos de ejemplo (lo que tú hayas creado se queda) */
export async function clearSampleData() {
  const habits = await getAll('habits');
  const sampleHabitIds = new Set(habits.filter((h) => h.isSample).map((h) => h.id));
  for (const s of ['transactions', 'recurring', 'events', 'habits']) {
    const rows = await getAll(s);
    await delMany(s, rows.filter((r) => r.isSample).map((r) => r.id));
  }
  const logs = await getAll('habitLogs');
  await delMany('habitLogs', logs.filter((l) => l.isSample || sampleHabitIds.has(l.habitId)).map((l) => l.id));
}
