/* =========================================================
   data/habitos.js — Lógica de Hábitos (sin interfaz):
   cumplimiento, rachas, porcentajes y mapa de calor.

   Tipos de hábito:
   - Diario: se marca cada día.
   - Semanal: "X veces por semana" (la semana va de lunes a domingo).
   - Automático: se cumple solo si ese día no hay gastos en una
     categoría (p. ej. "No gastar en caprichos").
   ========================================================= */

import { getAll, put, del } from '../db.js';
import { todayStr, addDays, startOfWeek, MESES_CORTOS, parseDate, DIAS_LETRA, SEMANA } from '../utils.js';

export const logId = (habitId, date) => `${habitId}_${date}`;

/** Carga hábitos, registros y los días con gasto (para los automáticos) */
export async function loadHabits() {
  const [habits, logs, txs] = await Promise.all([getAll('habits'), getAll('habitLogs'), getAll('transactions')]);
  const active = habits.filter((h) => !h.archived).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const logSet = new Set(logs.map((l) => l.id));
  const spendDays = new Map();
  for (const t of txs) {
    if (t.kind !== 'expense') continue;
    if (!spendDays.has(t.categoryId)) spendDays.set(t.categoryId, new Set());
    spendDays.get(t.categoryId).add(t.date);
  }
  return { habits: active, ctx: { logSet, spendDays } };
}

/** ¿Está hecho el hábito ese día? */
export function isDone(h, date, ctx) {
  if (date < h.createdOn || date > todayStr()) return false;
  if (h.auto?.type === 'noSpend') return !ctx.spendDays.get(h.auto.categoryId)?.has(date);
  return ctx.logSet.has(logId(h.id, date));
}

/** Marca o desmarca un hábito un día. Devuelve el nuevo estado. */
export async function toggleHabit(h, date, ctx) {
  const id = logId(h.id, date);
  if (ctx.logSet.has(id)) {
    await del('habitLogs', id);
    ctx.logSet.delete(id);
    return false;
  }
  await put('habitLogs', { id, habitId: h.id, date, isSample: false });
  ctx.logSet.add(id);
  return true;
}

/** Veces hecho en la semana que empieza en weekStart (lunes) */
export function weekCount(h, weekStart, ctx) {
  let n = 0;
  for (let i = 0; i < 7; i++) if (isDone(h, addDays(weekStart, i), ctx)) n++;
  return n;
}

/**
 * Estadísticas de un hábito.
 * - Diario: racha en días (hoy sin marcar no rompe la racha), % de los últimos 30 días.
 * - Semanal: racha en semanas cumplidas, % de las últimas 8 semanas.
 */
export function habitStats(h, ctx, today = todayStr()) {
  const doneToday = isDone(h, today, ctx);

  if (h.frequency === 'weekly') {
    const target = h.weeklyTarget || 1;
    const curW = startOfWeek(today);
    const firstW = startOfWeek(h.createdOn);
    const thisWeek = weekCount(h, curW, ctx);
    const met = (w) => weekCount(h, w, ctx) >= target;

    let streak = 0;
    for (let w = met(curW) ? curW : addDays(curW, -7); w >= firstW && met(w); w = addDays(w, -7)) streak++;

    let best = 0, run = 0;
    for (let w = firstW; w <= curW; w = addDays(w, 7)) {
      if (met(w)) best = Math.max(best, ++run);
      else if (w !== curW) run = 0;
    }

    let ok = 0, total = 0;
    for (let i = 1; i <= 8; i++) {
      const w = addDays(curW, -7 * i);
      if (w < firstW) break;
      total++;
      if (met(w)) ok++;
    }
    if (met(curW)) { ok++; total++; }

    return { streak, best, pct: total ? ok / total : 0, unit: 'sem', thisWeek, target, doneToday };
  }

  let streak = 0;
  for (let d = doneToday ? today : addDays(today, -1); d >= h.createdOn && isDone(h, d, ctx); d = addDays(d, -1)) streak++;

  let best = 0, run = 0;
  for (let d = h.createdOn; d <= today; d = addDays(d, 1)) {
    if (isDone(h, d, ctx)) best = Math.max(best, ++run);
    else if (d !== today) run = 0;
  }

  // Últimos 30 días; hoy solo cuenta si ya está hecho (el día no ha terminado)
  const from = h.createdOn > addDays(today, -29) ? h.createdOn : addDays(today, -29);
  let ok = 0, total = 0;
  for (let d = from; d < today; d = addDays(d, 1)) { total++; if (isDone(h, d, ctx)) ok++; }
  if (doneToday) { ok++; total++; }

  return { streak, best, pct: total ? ok / total : (doneToday ? 1 : 0), unit: 'días', doneToday };
}

/** Nivel 0–4 del mapa de calor general: fracción de hábitos diarios hechos ese día */
export function dayLevel(habits, date, ctx) {
  const daily = habits.filter((h) => h.frequency !== 'weekly' && h.createdOn <= date);
  const weekly = habits.filter((h) => h.frequency === 'weekly' && h.createdOn <= date);
  const doneDaily = daily.filter((h) => isDone(h, date, ctx)).length;
  const doneWeekly = weekly.filter((h) => isDone(h, date, ctx)).length;
  const total = daily.length;
  if (!total) return { level: doneWeekly ? 4 : 0, done: doneWeekly, total: weekly.length };
  const f = doneDaily / total;
  const level = f === 0 ? 0 : f <= 0.25 ? 1 : f <= 0.5 ? 2 : f < 1 ? 3 : 4;
  return { level, done: doneDaily + doneWeekly, total: total + weekly.length };
}

/**
 * HTML del mapa de calor tipo GitHub (columnas = semanas, filas = lunes…domingo).
 * cell(date) debe devolver { level, title } o { color, title }.
 */
export function heatmapHTML(weeks, cell, today = todayStr()) {
  const firstWeek = addDays(startOfWeek(today), -7 * (weeks - 1));
  const cols = `grid-template-columns:repeat(${weeks},minmax(0,1fr))`;

  // Etiquetas de mes encima de la semana donde empieza cada mes
  const monthOf = (w) => parseDate(addDays(firstWeek, w * 7 + 6)).getMonth();
  const labels = [];
  for (let w = 0; w < weeks; w++) labels.push(w === 0 || monthOf(w) !== monthOf(w - 1) ? MESES_CORTOS[monthOf(w)] : '');
  if (labels[1]) labels[0] = ''; // evita que dos etiquetas se solapen al principio
  const months = labels.map((l) => `<span>${l}</span>`).join('');

  let cells = '';
  for (let w = 0; w < weeks; w++) {
    for (let i = 0; i < 7; i++) {
      const date = addDays(firstWeek, w * 7 + i);
      if (date > today) { cells += '<i class="future"></i>'; continue; }
      const c = cell(date);
      const style = c.color ? ` style="background:${c.color}"` : '';
      cells += `<i class="l${c.level || 0}${date === today ? ' today' : ''}"${style} data-heat="${date}" title="${c.title || ''}"></i>`;
    }
  }

  return `
    <div class="heat-months" style="${cols}">${months}</div>
    <div class="heat-wrap">
      <div class="heat-days">${SEMANA.map((d, i) => `<span>${i % 2 === 0 ? DIAS_LETRA[d] : ''}</span>`).join('')}</div>
      <div class="heatmap" style="${cols}">${cells}</div>
    </div>`;
}
