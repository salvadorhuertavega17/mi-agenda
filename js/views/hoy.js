/* =========================================================
   views/hoy.js — Pantalla de inicio "Hoy".
   Resumen del día: eventos, hábitos pendientes, gasto del
   mes y progreso del ahorro, con accesos rápidos.
   ========================================================= */

import { esc, eur, eur0, todayStr, longDate, monthKey, daysInMonth, timeToMin } from '../utils.js';
import { ringHTML, animateRings, barHTML } from '../ui.js';
import { loadFinance, monthTotals, budgetAlerts, budgetStatus } from '../data/finanzas.js';
import { loadCalendar, eventsOn } from '../data/calendario.js';
import { loadHabits, isDone, habitStats } from '../data/habitos.js';
import { openTxSheet, alertsHTML } from './finanzas.js';
import { openEventEditor, eventRow } from './calendario.js';
import { habitCard, onToggle } from './habitos.js';

function greeting() {
  const h = new Date().getHours();
  if (h < 6) return 'Buenas noches';
  if (h < 13) return 'Buenos días';
  if (h < 21) return 'Buenas tardes';
  return 'Buenas noches';
}

/** "en 2 h 15 min" */
function inTime(mins) {
  if (mins < 60) return `en ${mins} min`;
  const h = Math.floor(mins / 60), m = mins % 60;
  return `en ${h} h${m ? ` ${m} min` : ''}`;
}

export default {
  async render(root, app) {
    const today = todayStr();
    const mk = monthKey(today);
    const [fin, cal, hab] = await Promise.all([loadFinance(), loadCalendar(), loadHabits()]);

    /* ---- Agenda de hoy ---- */
    const todays = eventsOn(cal.events, today);
    const now = new Date().getHours() * 60 + new Date().getMinutes();
    const endOf = (ev) => (ev.allDay ? 24 * 60 : (timeToMin(ev.end) > timeToMin(ev.start) ? timeToMin(ev.end) : 24 * 60));
    const current = todays.find((o) => !o.ev.allDay && timeToMin(o.ev.start) <= now && endOf(o.ev) > now);
    const next = todays.find((o) => !o.ev.allDay && timeToMin(o.ev.start) > now);
    let headline = '';
    if (current) headline = `Ahora: <b>${esc(current.ev.title)}</b> hasta las ${esc(current.ev.end)}`;
    else if (next) headline = `Próximo: <b>${esc(next.ev.title)}</b> a las ${esc(next.ev.start)} (${inTime(timeToMin(next.ev.start) - now)})`;
    else if (todays.length) headline = 'No te queda nada más por hoy 😌';

    /* ---- Hábitos ---- */
    // Un hábito semanal con el objetivo de la semana ya cumplido no está pendiente
    const finished = (h) => isDone(h, today, hab.ctx)
      || (h.frequency === 'weekly' && habitStats(h, hab.ctx, today).thisWeek >= h.weeklyTarget);
    const pending = hab.habits.filter((h) => !finished(h));
    const doneList = hab.habits.filter(finished);

    /* ---- Finanzas ---- */
    const totals = monthTotals(fin.transactions, mk);
    const budgetCats = fin.categories.filter((c) => c.kind === 'expense' && c.budget && !c.archived);
    const totalBudget = budgetCats.reduce((s, c) => s + c.budget, 0);
    const spentBudget = budgetCats.reduce((s, c) => s + (totals.byCat.get(c.id) || 0), 0);
    const overall = budgetStatus(spentBudget, totalBudget);
    const alerts = budgetAlerts(fin.categories, totals.byCat);

    /* ---- Ahorro ---- */
    const goal = fin.goal;
    const frac = goal ? Math.max(0, totals.balance) / goal : 0;
    const daysLeft = daysInMonth(mk) - Number(today.slice(8)) + 1;
    const margin = totals.balance - goal; // > 0: lo que aún podrías gastar y cumplir
    const savingsTip = margin >= 0
      ? `Puedes gastar hasta <b>${eur0(margin)}</b> más este mes y seguirás cumpliendo (${eur0(margin / daysLeft)}/día).`
      : `Te faltan <b>${eur0(-margin)}</b> para tu objetivo. Quedan ${daysLeft} día${daysLeft === 1 ? '' : 's'} de mes.`;

    root.innerHTML = `
      <header class="page-head">
        <div><div class="eyebrow">${esc(longDate(today))}</div><h1>${greeting()}</h1></div>
      </header>

      <div class="quick">
        <button data-quick="expense"><span>💸</span>Gasto</button>
        <button data-quick="income"><span>💰</span>Ingreso</button>
        <button data-quick="event"><span>📅</span>Evento</button>
      </div>

      <!-- Agenda de hoy -->
      <div class="card-head" style="padding:4px 4px 0">
        <h2 class="card-title">Agenda</h2>
        <button class="link-btn" data-go="calendario">Calendario ›</button>
      </div>
      ${headline ? `<p class="small muted" style="padding:0 4px 8px">${headline}</p>` : ''}
      <div class="list" style="margin-bottom:18px">
        ${todays.length
          ? todays.map((o) => `<div style="${!o.ev.allDay && endOf(o.ev) <= now ? 'opacity:.45' : ''}">${eventRow(o, cal.typeMap)}</div>`).join('')
          : '<button class="row accent plain" data-quick="event"><div class="grow"><div class="title">+ Añadir evento</div><div class="sub">Hoy no tienes nada en el calendario</div></div></button>'}
      </div>

      <!-- Hábitos pendientes -->
      <div class="card-head" style="padding:4px 4px 0">
        <h2 class="card-title">Hábitos</h2>
        <span class="card-sub">${doneList.length}/${hab.habits.length} hechos</span>
      </div>
      ${hab.habits.length === 0
        ? '<div class="list" style="margin-bottom:18px"><button class="row accent plain" data-go="habitos"><div class="grow"><div class="title">+ Crear un hábito</div></div></button></div>'
        : `${pending.length ? pending.map((h) => habitCard(h, hab.ctx, today)).join('') : '<div class="card center" style="margin-bottom:8px">🎉 <b>¡Todos los hábitos hechos!</b></div>'}
           ${doneList.length ? `<p class="small muted" style="padding:2px 4px 18px">✓ ${doneList.map((h) => esc(h.name)).join(' · ')}</p>` : '<div style="height:10px"></div>'}`}

      <!-- Gasto del mes -->
      <section class="card" data-go="finanzas" role="button" aria-label="Ver finanzas">
        <div class="card-head" style="margin-bottom:6px"><h2 class="card-title">Este mes</h2><span class="link-btn">Finanzas ›</span></div>
        <div class="card-sub">Llevas gastado</div>
        <div class="big-number">${eur(totals.expense)}</div>
        ${totalBudget ? `
          <div style="margin:10px 0 6px">${barHTML(overall.pct, overall.level, 'thick')}</div>
          <div class="small muted num">${eur0(spentBudget)} de ${eur0(totalBudget)} presupuestados (${Math.round(overall.pct * 100)} %)</div>` : ''}
        <div class="stats">
          <div class="stat"><div class="k">Ingresos</div><div class="v pos">+${eur0(totals.income)}</div></div>
          <div class="stat"><div class="k">Balance</div><div class="v">${eur0(totals.balance)}</div></div>
        </div>
      </section>
      ${alertsHTML(alerts, 3)}

      <!-- Ahorro -->
      <section class="card" data-go="finanzas" role="button" aria-label="Ver ahorro">
        <div class="ring-wrap">
          ${ringHTML(frac, `${Math.round(frac * 100)} %`)}
          <div>
            <div class="card-sub">Ahorro del mes</div>
            <div class="card-title num">${eur(totals.balance)} <span class="card-sub">/ ${eur0(goal)}</span></div>
            <p class="small muted" style="margin-top:4px">${margin >= 0 ? '🎉 ' : ''}${savingsTip}</p>
          </div>
        </div>
      </section>`;
    animateRings(root);

    root.onclick = async (e) => {
      const t = e.target.closest('[data-quick],[data-go],[data-ev],[data-toggle],[data-habit]');
      if (!t) return;
      if (t.dataset.quick === 'expense' || t.dataset.quick === 'income') return openTxSheet(app, { kind: t.dataset.quick });
      if (t.dataset.quick === 'event') return openEventEditor(app, { date: today });
      if (t.dataset.go) return app.go(t.dataset.go);
      if (t.dataset.ev) return openEventEditor(app, { ev: cal.events.find((x) => x.id === t.dataset.ev), date: t.dataset.occ });
      if (t.dataset.toggle) return onToggle(app, hab.habits.find((h) => h.id === t.dataset.toggle), today, hab.ctx, t);
      if (t.dataset.habit) return app.go('habitos');
    };

    app.setFab(() => openTxSheet(app, {}), 'Apuntar gasto');
  },
};
