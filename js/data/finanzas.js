/* =========================================================
   data/finanzas.js — Lógica de Finanzas (sin interfaz):
   cálculos del mes, presupuestos, ahorro y gastos fijos.
   Todos los importes están en céntimos.
   ========================================================= */

import { getAll, put, putMany, getSetting } from '../db.js';
import { uid, pad, todayStr, monthKey, addMonths, daysInMonth } from '../utils.js';

/** Umbrales del aviso de presupuesto */
export const WARN_AT = 0.8;   // naranja a partir del 80 %
export const OVER_AT = 1.0;   // rojo al pasar del 100 %

/** Carga todo lo necesario para la pestaña de Finanzas */
export async function loadFinance() {
  const [categories, transactions, recurring, goal] = await Promise.all([
    getAll('categories'),
    getAll('transactions'),
    getAll('recurring'),
    getSetting('savingsGoal', 100000),
  ]);
  categories.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const catMap = new Map(categories.map((c) => [c.id, c]));
  return { categories, catMap, transactions, recurring, goal };
}

/** Totales de un mes: ingresos, gastos, ahorro y gasto por categoría */
export function monthTotals(transactions, mk) {
  let income = 0, expense = 0;
  const byCat = new Map();
  for (const t of transactions) {
    if (monthKey(t.date) !== mk) continue;
    if (t.kind === 'income') income += t.amount;
    else {
      expense += t.amount;
      byCat.set(t.categoryId, (byCat.get(t.categoryId) || 0) + t.amount);
    }
  }
  return { income, expense, balance: income - expense, byCat };
}

/** Estado de un presupuesto: fracción gastada y nivel de aviso */
export function budgetStatus(spent, budget) {
  if (!budget) return { pct: 0, level: '' };
  const pct = spent / budget;
  return { pct, level: pct > OVER_AT ? 'over' : pct >= WARN_AT ? 'warn' : '' };
}

/** Categorías de gasto con presupuesto que están cerca o por encima del límite */
export function budgetAlerts(categories, byCat) {
  return categories
    .filter((c) => c.kind === 'expense' && c.budget && !c.archived)
    .map((c) => ({ cat: c, spent: byCat.get(c.id) || 0, ...budgetStatus(byCat.get(c.id) || 0, c.budget) }))
    .filter((x) => x.level)
    .sort((a, b) => b.pct - a.pct);
}

/** Serie mensual (ingresos, gastos, ahorro) de los últimos n meses hasta mk */
export function monthlySeries(transactions, mk, n) {
  const months = [];
  for (let i = n - 1; i >= 0; i--) months.push(addMonths(mk, -i));
  const map = new Map(months.map((m) => [m, { month: m, income: 0, expense: 0 }]));
  for (const t of transactions) {
    const row = map.get(monthKey(t.date));
    if (!row) continue;
    if (t.kind === 'income') row.income += t.amount; else row.expense += t.amount;
  }
  return months.map((m) => {
    const r = map.get(m);
    return { ...r, balance: r.income - r.expense };
  });
}

/** Ahorro acumulado desde el primer movimiento hasta cada mes */
export function cumulativeSavings(transactions, mk, n) {
  const series = monthlySeries(transactions, mk, n);
  // Lo ahorrado antes del primer mes de la serie también cuenta
  const first = series[0].month;
  let acc = 0;
  for (const t of transactions) {
    if (monthKey(t.date) < first) acc += t.kind === 'income' ? t.amount : -t.amount;
  }
  return series.map((r) => { acc += r.balance; return { month: r.month, total: acc }; });
}

/** Uso de cada categoría en los últimos 60 días (para ordenar el registro rápido) */
export function categoryUsage(transactions) {
  const since = addMonths(monthKey(todayStr()), -2) + '-01';
  const count = new Map();
  for (const t of transactions) if (t.date >= since) count.set(t.categoryId, (count.get(t.categoryId) || 0) + 1);
  return count;
}

/**
 * Apunta automáticamente los gastos/ingresos fijos que tocan.
 * Recorre cada fijo desde el último mes generado hasta hoy y crea
 * los movimientos que falten. Es seguro llamarlo muchas veces:
 * nunca duplica gracias a `lastGenerated`.
 * @returns {number} cuántos movimientos se han creado
 */
export async function generateRecurring(today = todayStr()) {
  const recs = await getAll('recurring');
  const current = monthKey(today);
  const dayToday = Number(today.slice(8, 10));
  let created = 0;

  for (const rec of recs) {
    if (!rec.active) continue;
    let mk = rec.lastGenerated ? addMonths(rec.lastGenerated, 1) : rec.startMonth;
    const fresh = [];
    while (mk <= current) {
      if (rec.endMonth && mk > rec.endMonth) break;
      const day = Math.min(rec.dayOfMonth, daysInMonth(mk));
      if (mk === current && dayToday < day) break; // aún no ha llegado el día este mes
      fresh.push({
        id: uid(),
        kind: rec.kind,
        amount: rec.amount,
        categoryId: rec.categoryId,
        date: `${mk}-${pad(day)}`,
        note: rec.note,
        recurringId: rec.id,
        isSample: !!rec.isSample,
        createdAt: Date.now(),
      });
      rec.lastGenerated = mk;
      mk = addMonths(mk, 1);
    }
    if (fresh.length) {
      await putMany('transactions', fresh);
      await put('recurring', rec);
      created += fresh.length;
    }
  }
  return created;
}

/** Convierte los movimientos a CSV (separador ";" y coma decimal, como le gusta a Excel en español) */
export function transactionsToCSV(transactions, catMap) {
  const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const rows = [['Fecha', 'Tipo', 'Categoría', 'Importe (€)', 'Nota', 'Fijo'].join(';')];
  [...transactions].sort((a, b) => a.date.localeCompare(b.date)).forEach((t) => {
    const signed = (t.kind === 'income' ? t.amount : -t.amount) / 100;
    rows.push([
      t.date,
      t.kind === 'income' ? 'Ingreso' : 'Gasto',
      q(catMap.get(t.categoryId)?.name || 'Sin categoría'),
      signed.toFixed(2).replace('.', ','),
      q(t.note),
      t.recurringId ? 'Sí' : 'No',
    ].join(';'));
  });
  return '﻿' + rows.join('\r\n'); // BOM para que Excel lea bien las tildes
}
