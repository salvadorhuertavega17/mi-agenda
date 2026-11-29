/* =========================================================
   views/finanzas.js — Pestaña de Finanzas.
   Secciones: Resumen (ahorro + presupuestos), Movimientos,
   Gráficas y Fijos. Incluye el registro rápido de gastos.
   ========================================================= */

import { put, del, getAll, setSetting, getSetting } from '../db.js';
import {
  uid, esc, eur, eur0, todayStr, monthKey, addMonths, monthLabel, friendlyDate, groupBy,
  centsToInput, parseEuros, MESES_CORTOS, COLORES, saveFile,
} from '../utils.js';
import {
  openSheet, confirmDialog, toast, ringHTML, animateRings, barHTML, swatchesHTML, bindPickers, switchHTML, readForm,
} from '../ui.js';
import {
  loadFinance, monthTotals, budgetStatus, budgetAlerts, monthlySeries, cumulativeSavings, categoryUsage,
  transactionsToCSV, generateRecurring,
} from '../data/finanzas.js';

const SEGS = [['resumen', 'Resumen'], ['movs', 'Movimientos'], ['graficas', 'Gráficas'], ['fijos', 'Fijos']];
let charts = []; // gráficas activas (hay que destruirlas antes de repintar)

export default {
  async render(root, app) {
    const st = app.state.finanzas;
    st.month ??= monthKey(todayStr());
    st.seg ??= 'resumen';

    const data = await loadFinance();
    const totals = monthTotals(data.transactions, st.month);

    root.innerHTML = `
      <header class="page-head">
        <div><div class="eyebrow">Mis cuentas</div><h1>Finanzas</h1></div>
        <div class="head-actions">
          <button class="icon-btn" data-act="cats" aria-label="Editar categorías">
            <svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h10"/></svg>
          </button>
        </div>
      </header>
      <div class="period-nav">
        <button class="arrow" data-act="prev" aria-label="Mes anterior">‹</button>
        <div class="label">${monthLabel(st.month)}</div>
        <button class="arrow" data-act="next" aria-label="Mes siguiente">›</button>
      </div>
      <div class="seg" role="tablist">
        ${SEGS.map(([k, l]) => `<button role="tab" data-seg="${k}" class="${st.seg === k ? 'on' : ''}">${l}</button>`).join('')}
      </div>
      <div data-body></div>`;

    const body = root.querySelector('[data-body]');
    if (st.seg === 'resumen') body.innerHTML = resumenHTML(data, totals);
    if (st.seg === 'movs') body.innerHTML = movsHTML(data, st.month);
    if (st.seg === 'graficas') { body.innerHTML = chartsHTML(); drawCharts(body, data, st.month, totals); }
    if (st.seg === 'fijos') body.innerHTML = fijosHTML(data);
    animateRings(root);

    // Un único manejador de toques para toda la vista
    root.onclick = async (e) => {
      const t = e.target.closest('[data-act],[data-seg],[data-tx],[data-cat],[data-rec]');
      if (!t) return;
      if (t.dataset.seg) { st.seg = t.dataset.seg; return app.refresh(); }
      if (t.dataset.tx) {
        const tx = data.transactions.find((x) => x.id === t.dataset.tx);
        return openTxSheet(app, { tx });
      }
      if (t.dataset.cat) return openCategoryEdit(app, data.catMap.get(t.dataset.cat));
      if (t.dataset.rec) return openRecurringSheet(app, data.recurring.find((r) => r.id === t.dataset.rec));
      switch (t.dataset.act) {
        case 'prev': st.month = addMonths(st.month, -1); return app.refresh();
        case 'next': st.month = addMonths(st.month, 1); return app.refresh();
        case 'cats': return openCategoriesSheet(app);
        case 'goal': return openGoalSheet(app);
        case 'csv': return exportMonthCSV(data, st.month);
        case 'add-rec': return openRecurringSheet(app, null);
      }
    };

    app.setFab(() => openTxSheet(app, {}), 'Añadir movimiento');
  },

  destroy() {
    charts.forEach((c) => c.destroy());
    charts = [];
  },
};

/* =========================================================
   Resumen: ahorro del mes + presupuestos por categoría
   ========================================================= */
function resumenHTML(data, totals) {
  const { goal, categories } = data;
  const frac = goal ? Math.max(0, totals.balance) / goal : 0;
  const remaining = goal - totals.balance;
  const alerts = budgetAlerts(categories, totals.byCat);

  const expenseCats = categories.filter((c) => c.kind === 'expense' && !c.archived);
  const withBudget = expenseCats.filter((c) => c.budget);
  const withoutBudget = expenseCats.filter((c) => !c.budget && totals.byCat.get(c.id));
  const totalBudget = withBudget.reduce((s, c) => s + c.budget, 0);
  // Gastos de categorías archivadas también cuentan en el total
  const spentInBudgeted = withBudget.reduce((s, c) => s + (totals.byCat.get(c.id) || 0), 0);

  return `
    <section class="card" data-act="goal" role="button" aria-label="Cambiar objetivo de ahorro">
      <div class="ring-wrap">
        ${ringHTML(frac, `${Math.round(frac * 100)} %`)}
        <div>
          <div class="card-sub">Ahorro del mes</div>
          <div class="big-number ${totals.balance < 0 ? '' : ''}">${eur(totals.balance)}</div>
          <div class="small muted">${remaining <= 0 ? '¡Objetivo cumplido! 🎉' : `Faltan ${eur0(remaining)} para ${eur0(goal)}`}</div>
        </div>
      </div>
      <div class="stats">
        <div class="stat"><div class="k">Ingresos</div><div class="v pos">+${eur(totals.income)}</div></div>
        <div class="stat"><div class="k">Gastos</div><div class="v">−${eur(totals.expense)}</div></div>
      </div>
    </section>

    ${alertsHTML(alerts)}

    <div class="card-head" style="padding:4px 4px 0">
      <h2 class="card-title">Presupuestos</h2>
      <span class="card-sub num">${eur0(spentInBudgeted)} de ${eur0(totalBudget)}</span>
    </div>
    <div class="list">
      ${withBudget.length ? withBudget.map((c) => budgetRow(c, totals.byCat.get(c.id) || 0)).join('')
        : '<div class="empty">Aún no tienes presupuestos. Toca el icono ☰ para ponerlos.</div>'}
    </div>
    ${withoutBudget.length ? `
      <div class="section-label">Sin presupuesto</div>
      <div class="list">${withoutBudget.map((c) => budgetRow(c, totals.byCat.get(c.id))).join('')}</div>` : ''}
  `;
}

/** Un solo aviso con todas las categorías cerca del límite o pasadas (también se usa en Hoy) */
export function alertsHTML(alerts, max = 99) {
  if (!alerts.length) return '';
  const over = alerts.some((a) => a.level === 'over');
  const shown = alerts.slice(0, max);
  return `
    <div class="alert ${over ? 'over' : ''}" role="alert">
      <span aria-hidden="true">${over ? '⛔' : '⚠️'}</span>
      <div><b>Presupuestos en riesgo</b>
        <ul>${shown.map((a) => `<li>${a.level === 'over' ? '⛔' : '⚠️'} ${esc(a.cat.name)}: ${eur0(a.spent)} de ${eur0(a.cat.budget)} (${Math.round(a.pct * 100)} %)</li>`).join('')}</ul>
        ${alerts.length > shown.length ? `<span class="small muted">y ${alerts.length - shown.length} más</span>` : ''}
      </div>
    </div>`;
}

function budgetRow(c, spent) {
  const { pct, level } = budgetStatus(spent, c.budget);
  const left = c.budget ? c.budget - spent : 0;
  return `
    <button class="row" data-cat="${c.id}">
      <div class="ico" style="background:${c.color}26">${esc(c.emoji)}</div>
      <div class="grow">
        <div style="display:flex;justify-content:space-between;gap:8px;align-items:center">
          <span class="title">${esc(c.name)}</span>
          ${level ? `<span class="status ${level}">${level === 'over' ? '⛔' : '⚠️'} ${Math.round(pct * 100)} %</span>` : ''}
        </div>
        ${c.budget ? `<div style="margin:6px 0 4px">${barHTML(pct, level)}</div>` : ''}
        <div class="sub num">${eur(spent)}${c.budget ? ` de ${eur0(c.budget)} · ${left >= 0 ? `quedan ${eur(left)}` : `te pasas ${eur(-left)}`}` : ''}</div>
      </div>
    </button>`;
}

/* =========================================================
   Movimientos del mes, agrupados por día
   ========================================================= */
function movsHTML(data, mk) {
  const list = data.transactions
    .filter((t) => monthKey(t.date) === mk)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));

  if (!list.length) {
    return `<div class="card empty"><div class="e">🧾</div>No hay movimientos en ${monthLabel(mk)}.<br>Toca + para apuntar el primero.</div>`;
  }

  const groups = groupBy(list, (t) => t.date);
  return `
    <div style="display:flex;justify-content:space-between;align-items:center;padding:0 4px">
      <span class="card-sub">${list.length} movimientos</span>
      <button class="btn small secondary" data-act="csv">Exportar CSV</button>
    </div>
    ${[...groups].map(([date, txs]) => {
      const dayTotal = txs.reduce((s, t) => s + (t.kind === 'income' ? t.amount : -t.amount), 0);
      return `
        <div class="day-group-head"><span>${esc(friendlyDate(date))}</span><span class="num">${dayTotal >= 0 ? '+' : '−'}${eur(Math.abs(dayTotal))}</span></div>
        <div class="list">${txs.map((t) => txRow(t, data.catMap)).join('')}</div>`;
    }).join('')}`;
}

export function txRow(t, catMap) {
  const c = catMap.get(t.categoryId) || { name: 'Sin categoría', emoji: '❔', color: '#8e8e93' };
  const income = t.kind === 'income';
  return `
    <button class="row" data-tx="${t.id}">
      <div class="ico round" style="background:${c.color}26">${esc(c.emoji)}</div>
      <div class="grow">
        <div class="title">${esc(t.note || c.name)}</div>
        <div class="sub">${esc(c.name)}${t.recurringId ? ' · 🔁 Fijo' : ''}</div>
      </div>
      <div class="value num ${income ? 'pos' : 'neg'}">${income ? '+' : '−'}${eur(t.amount)}</div>
    </button>`;
}

async function exportMonthCSV(data, mk) {
  const list = data.transactions.filter((t) => monthKey(t.date) === mk);
  await saveFile(`movimientos-${mk}.csv`, transactionsToCSV(list, data.catMap), 'text/csv');
}

/* =========================================================
   Gráficas (Chart.js)
   ========================================================= */
function chartsHTML() {
  return `
    <section class="card">
      <h2 class="card-title">Gasto por categoría</h2>
      <p class="card-sub" style="margin-bottom:10px">Este mes</p>
      <div class="chart-box" data-empty-donut><canvas id="ch-donut" aria-label="Gasto por categoría"></canvas></div>
      <div class="legend" data-legend></div>
    </section>
    <section class="card">
      <h2 class="card-title">Evolución mensual</h2>
      <p class="card-sub" style="margin-bottom:10px">Últimos 6 meses</p>
      <div class="legend-inline"><span><i style="background:var(--series-1)"></i>Ingresos</span><span><i style="background:var(--series-2)"></i>Gastos</span></div>
      <div class="chart-box"><canvas id="ch-bars" aria-label="Ingresos y gastos por mes"></canvas></div>
    </section>
    <section class="card">
      <h2 class="card-title">Ahorro acumulado</h2>
      <p class="card-sub" style="margin-bottom:10px">Últimos 12 meses</p>
      <div class="legend-inline"><span><i style="background:var(--series-1)"></i>Ahorro acumulado</span><span><i class="dash"></i>Objetivo acumulado</span></div>
      <div class="chart-box"><canvas id="ch-line" aria-label="Ahorro acumulado"></canvas></div>
    </section>`;
}

/** Lee los colores actuales (claro u oscuro) de las variables CSS */
function theme() {
  const s = getComputedStyle(document.documentElement);
  const v = (n) => s.getPropertyValue(n).trim();
  return { text: v('--text-2'), grid: v('--chart-grid'), card: v('--card'), s1: v('--series-1'), s2: v('--series-2'), muted: v('--text-3') };
}

function drawCharts(body, data, mk, totals) {
  if (!window.Chart) {
    body.insertAdjacentHTML('afterbegin', '<div class="alert">No se han podido cargar las gráficas.</div>');
    return;
  }
  const th = theme();
  Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
  Chart.defaults.color = th.text;
  const money = (v) => eur(Math.round(v * 100));
  const tooltip = { backgroundColor: 'rgba(30,30,32,0.92)', padding: 10, cornerRadius: 10, titleColor: '#fff', bodyColor: '#fff' };

  /* 1. Rosco: gasto por categoría (las 6 mayores + "Otras") */
  const entries = [...totals.byCat].map(([id, amount]) => ({ cat: data.catMap.get(id), amount })).filter((e) => e.cat)
    .sort((a, b) => b.amount - a.amount);
  const top = entries.slice(0, 6);
  const rest = entries.slice(6).reduce((s, e) => s + e.amount, 0);
  const slices = top.map((e) => ({ label: `${e.cat.emoji} ${e.cat.name}`, amount: e.amount, color: e.cat.color }));
  if (rest) slices.push({ label: '➕ Otras', amount: rest, color: '#8e8e93' });
  const total = slices.reduce((s, x) => s + x.amount, 0);

  const legend = body.querySelector('[data-legend]');
  if (!total) {
    body.querySelector('[data-empty-donut]').innerHTML = '<div class="empty"><div class="e">🍩</div>Sin gastos este mes</div>';
  } else {
    charts.push(new Chart(body.querySelector('#ch-donut'), {
      type: 'doughnut',
      data: {
        labels: slices.map((s) => s.label),
        datasets: [{ data: slices.map((s) => s.amount / 100), backgroundColor: slices.map((s) => s.color), borderColor: th.card, borderWidth: 2, hoverOffset: 6 }],
      },
      options: {
        maintainAspectRatio: false,
        cutout: '64%',
        plugins: {
          legend: { display: false },
          tooltip: { ...tooltip, callbacks: { label: (c) => ` ${money(c.raw)} (${Math.round((c.raw * 100 / total) * 100)} %)` } },
        },
      },
    }));
    // Leyenda como tabla: nombre, importe y porcentaje (también sirve de vista accesible)
    legend.innerHTML = slices.map((s) => `
      <div class="legend-row"><span class="sw" style="background:${s.color}"></span>
      <span class="name">${esc(s.label)}</span><span class="num">${eur(s.amount)}</span>
      <span class="num muted" style="width:44px;text-align:right">${Math.round((s.amount / total) * 100)} %</span></div>`).join('');
  }

  /* 2. Barras: ingresos y gastos de los últimos 6 meses */
  const series = monthlySeries(data.transactions, mk, 6);
  const label = (m) => MESES_CORTOS[Number(m.slice(5)) - 1];
  const axis = {
    grid: { color: th.grid, drawTicks: false },
    border: { display: false },
    ticks: { callback: (v) => eur0(v * 100), maxTicksLimit: 5, padding: 6 },
  };
  charts.push(new Chart(body.querySelector('#ch-bars'), {
    type: 'bar',
    data: {
      labels: series.map((r) => label(r.month)),
      datasets: [
        { label: 'Ingresos', data: series.map((r) => r.income / 100), backgroundColor: th.s1, borderRadius: 4, maxBarThickness: 16, borderSkipped: 'start' },
        { label: 'Gastos', data: series.map((r) => r.expense / 100), backgroundColor: th.s2, borderRadius: 4, maxBarThickness: 16, borderSkipped: 'start' },
      ],
    },
    options: {
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      scales: { x: { grid: { display: false }, border: { display: false } }, y: axis },
      plugins: { legend: { display: false }, tooltip: { ...tooltip, callbacks: { label: (c) => ` ${c.dataset.label}: ${money(c.raw)}` } } },
    },
  }));

  /* 3. Línea: ahorro acumulado frente al objetivo acumulado */
  const cum = cumulativeSavings(data.transactions, mk, 12);
  const firstMonth = data.transactions.reduce((m, t) => (monthKey(t.date) < m ? monthKey(t.date) : m), mk);
  const monthsSince = (m) => {
    const [y1, m1] = firstMonth.split('-').map(Number); const [y2, m2] = m.split('-').map(Number);
    return (y2 - y1) * 12 + (m2 - m1) + 1;
  };
  charts.push(new Chart(body.querySelector('#ch-line'), {
    type: 'line',
    data: {
      labels: cum.map((r) => label(r.month)),
      datasets: [
        { label: 'Ahorro acumulado', data: cum.map((r) => r.total / 100), borderColor: th.s1, backgroundColor: th.s1, borderWidth: 2, pointRadius: 3, pointHoverRadius: 6, tension: 0.25 },
        { label: 'Objetivo acumulado', data: cum.map((r) => Math.max(0, monthsSince(r.month)) * data.goal / 100), borderColor: th.text, borderDash: [5, 4], borderWidth: 1.5, pointRadius: 0, pointHoverRadius: 0 },
      ],
    },
    options: {
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      scales: { x: { grid: { display: false }, border: { display: false } }, y: axis },
      plugins: { legend: { display: false }, tooltip: { ...tooltip, callbacks: { label: (c) => ` ${c.dataset.label}: ${money(c.raw)}` } } },
    },
  }));
}

/* =========================================================
   Fijos (recurrentes)
   ========================================================= */
function fijosHTML(data) {
  const recs = [...data.recurring].sort((a, b) => a.dayOfMonth - b.dayOfMonth);
  const sum = (kind) => recs.filter((r) => r.active && r.kind === kind).reduce((s, r) => s + r.amount, 0);
  return `
    <p class="small muted" style="padding:0 4px 10px">Se apuntan solos cada mes el día indicado (suscripciones, gimnasio, nómina…).</p>
    <div class="list">
      ${recs.length ? recs.map((r) => {
        const c = data.catMap.get(r.categoryId) || { emoji: '❔', color: '#8e8e93', name: 'Sin categoría' };
        return `
          <button class="row" data-rec="${r.id}" style="${r.active ? '' : 'opacity:.5'}">
            <div class="ico round" style="background:${c.color}26">${esc(c.emoji)}</div>
            <div class="grow"><div class="title">${esc(r.note || c.name)}</div>
            <div class="sub">Día ${r.dayOfMonth} de cada mes · ${esc(c.name)}${r.active ? '' : ' · En pausa'}</div></div>
            <div class="value num ${r.kind === 'income' ? 'pos' : ''}">${r.kind === 'income' ? '+' : '−'}${eur(r.amount)}</div>
          </button>`;
      }).join('') : '<div class="empty"><div class="e">🔁</div>Sin gastos fijos todavía</div>'}
    </div>
    <div class="stats" style="margin-bottom:14px">
      <div class="stat"><div class="k">Gastos fijos / mes</div><div class="v">${eur(sum('expense'))}</div></div>
      <div class="stat"><div class="k">Ingresos fijos / mes</div><div class="v pos">${eur(sum('income'))}</div></div>
    </div>
    <button class="btn secondary block" data-act="add-rec">+ Añadir fijo</button>`;
}

/* =========================================================
   Registro rápido de movimientos (también se usa desde Hoy)
   Flujo: tocar "+" → escribir el importe → tocar la categoría
   (al tocarla se guarda solo).
   ========================================================= */
export async function openTxSheet(app, { tx = null, kind = 'expense' } = {}) {
  const data = await loadFinance();
  const editing = !!tx;
  let state = {
    kind: tx?.kind || kind,
    amount: tx ? centsToInput(tx.amount) : '',
    categoryId: tx?.categoryId || null,
    date: tx?.date || todayStr(),
    note: tx?.note || '',
  };
  const usage = categoryUsage(data.transactions);

  const sheet = openSheet({
    title: editing ? 'Editar movimiento' : 'Nuevo movimiento',
    cancelText: 'Cancelar',
    actionText: 'Guardar',
    onAction: () => save(),
    body: `
      <div class="seg" data-kind>
        <button data-k="expense">Gasto</button><button data-k="income">Ingreso</button>
      </div>
      <div class="amount-display" data-amount aria-live="polite"></div>
      <div class="qa-meta">
        <input type="date" data-date value="${state.date}" aria-label="Fecha">
        <input type="text" data-note placeholder="Nota (opcional)" value="${esc(state.note)}" maxlength="60" aria-label="Nota">
      </div>
      <div class="qa-hint" data-hint>${editing ? 'Toca una categoría para cambiarla' : 'Escribe el importe y toca una categoría: se guarda solo'}</div>
      <div class="cat-grid" data-cats></div>
      <div class="numpad" data-pad>
        ${['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', '⌫'].map((k) => `<button data-key="${k}" aria-label="${k === '⌫' ? 'Borrar' : k}">${k}</button>`).join('')}
      </div>
      ${editing ? `
        ${tx.recurringId ? '<p class="small muted center" style="margin-top:14px">🔁 Apuntado automáticamente por un gasto fijo</p>' : ''}
        <button class="btn danger block" style="margin-top:16px" data-delete>Eliminar movimiento</button>` : ''}`,
  });

  const $ = (s) => sheet.body.querySelector(s);

  const paintAmount = () => {
    const el = $('[data-amount]');
    el.textContent = `${state.amount || '0'} €`;
    el.classList.toggle('zero', !parseEuros(state.amount));
  };
  const paintKind = () => {
    sheet.body.querySelectorAll('[data-kind] button').forEach((b) => b.classList.toggle('on', b.dataset.k === state.kind));
  };
  const paintCats = () => {
    const cats = data.categories
      .filter((c) => c.kind === state.kind && (!c.archived || c.id === state.categoryId))
      .sort((a, b) => (usage.get(b.id) || 0) - (usage.get(a.id) || 0) || a.order - b.order);
    $('[data-cats]').innerHTML = cats.map((c) => `
      <button class="cat-btn ${c.id === state.categoryId ? 'on' : ''}" data-cat="${c.id}" style="${c.id === state.categoryId ? `border-color:${c.color}` : ''}">
        <span class="e">${esc(c.emoji)}</span>${esc(c.name)}
      </button>`).join('');
  };
  paintAmount(); paintKind(); paintCats();

  sheet.body.addEventListener('click', async (e) => {
    const key = e.target.closest('[data-key]')?.dataset.key;
    if (key) return pressKey(key);
    const k = e.target.closest('[data-k]')?.dataset.k;
    if (k && k !== state.kind) { state.kind = k; state.categoryId = null; paintKind(); paintCats(); return; }
    const cat = e.target.closest('[data-cat]')?.dataset.cat;
    if (cat) {
      state.categoryId = cat;
      paintCats();
      if (!editing) {
        if (parseEuros(state.amount) > 0) { if (await save()) sheet.close(); }
        else { shake(); $('[data-hint]').textContent = 'Ahora escribe el importe y pulsa Guardar'; }
      }
      return;
    }
    if (e.target.closest('[data-delete]')) {
      const ok = await confirmDialog({ title: '¿Eliminar este movimiento?', okText: 'Eliminar', danger: true });
      if (!ok) return;
      await del('transactions', tx.id);
      await sheet.close();
      toast('Movimiento eliminado');
      app.refresh();
    }
  });
  $('[data-date]').addEventListener('change', (e) => { state.date = e.target.value || todayStr(); });
  $('[data-note]').addEventListener('input', (e) => { state.note = e.target.value; });

  function pressKey(k) {
    let a = state.amount;
    if (k === '⌫') a = a.slice(0, -1);
    else if (k === ',') { if (!a.includes(',')) a = (a || '0') + ','; }
    else {
      const [int, dec] = a.split(',');
      if (dec !== undefined && dec.length >= 2) return;
      if (dec === undefined && int.length >= 6) return;
      a = a === '0' ? k : a + k;
    }
    state.amount = a;
    paintAmount();
  }

  function shake() {
    const el = $('[data-amount]');
    el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
  }

  async function save() {
    const cents = parseEuros(state.amount);
    if (!cents) { shake(); toast('Escribe un importe'); return false; }
    if (!state.categoryId) { toast('Elige una categoría'); return false; }
    const record = {
      ...(tx || { id: uid(), createdAt: Date.now(), recurringId: null, isSample: false }),
      kind: state.kind, amount: cents, categoryId: state.categoryId, date: state.date, note: state.note.trim(),
    };
    await put('transactions', record);

    // Aviso si con este gasto la categoría se acerca o pasa del presupuesto
    const cat = data.catMap.get(record.categoryId);
    let msg = `${record.kind === 'income' ? 'Ingreso' : 'Gasto'} guardado · ${eur(cents)}`;
    if (record.kind === 'expense' && cat?.budget) {
      const all = await getAll('transactions');
      const spent = monthTotals(all, monthKey(record.date)).byCat.get(cat.id) || 0;
      const { pct, level } = budgetStatus(spent, cat.budget);
      if (level) msg = `${level === 'over' ? '⛔' : '⚠️'} ${cat.name} al ${Math.round(pct * 100)} % del presupuesto`;
    }
    toast(msg, 2800);
    app.refresh();
    return true;
  }
}

/* =========================================================
   Objetivo de ahorro
   ========================================================= */
export async function openGoalSheet(app) {
  const goal = await getSetting('savingsGoal', 100000);
  const sheet = openSheet({
    title: 'Objetivo de ahorro',
    cancelText: 'Cancelar',
    actionText: 'Guardar',
    body: `
      <div class="form"><div class="field"><label for="g">Cada mes</label>
        <input id="g" name="goal" inputmode="decimal" value="${centsToInput(goal)}" placeholder="1000"><span>€</span></div></div>
      <p class="form-note">El ahorro del mes es lo que ingresas menos lo que gastas.</p>`,
    onAction: async () => {
      const cents = parseEuros(readForm(sheet.body).goal);
      if (!cents) { toast('Escribe una cantidad'); return false; }
      await setSetting('savingsGoal', cents);
      toast('Objetivo actualizado');
      app.refresh();
    },
  });
}

/* =========================================================
   Categorías: lista y edición
   ========================================================= */
export async function openCategoriesSheet(app) {
  const sheet = openSheet({ title: 'Categorías', cancelText: 'Listo', body: '' });
  const paint = async () => {
    const { categories } = await loadFinance();
    const block = (kind, label) => {
      const list = categories.filter((c) => c.kind === kind && !c.archived);
      return `
        <div class="section-label">${label}</div>
        <div class="list">
          ${list.map((c) => `
            <button class="row" data-cat="${c.id}">
              <div class="ico" style="background:${c.color}26">${esc(c.emoji)}</div>
              <div class="grow"><div class="title">${esc(c.name)}</div></div>
              ${kind === 'expense' ? `<span class="value">${c.budget ? eur0(c.budget) : 'Sin límite'}</span>` : ''}
              <span class="chev"></span>
            </button>`).join('')}
          <button class="row accent plain" data-new="${kind}"><div class="grow"><div class="title">+ Nueva categoría</div></div></button>
        </div>`;
    };
    sheet.body.innerHTML = block('expense', 'Gastos (presupuesto mensual)') + block('income', 'Ingresos');
  };
  await paint();
  sheet.body.addEventListener('click', async (e) => {
    const id = e.target.closest('[data-cat]')?.dataset.cat;
    const kind = e.target.closest('[data-new]')?.dataset.new;
    if (!id && !kind) return;
    const { catMap } = await loadFinance();
    openCategoryEdit(app, id ? catMap.get(id) : null, kind, paint);
  });
}

export function openCategoryEdit(app, cat, kind = 'expense', onDone) {
  const isNew = !cat;
  const c = cat || { id: uid(), kind, name: '', emoji: kind === 'income' ? '💶' : '🏷️', color: COLORES[0], budget: null, order: 99, archived: false };
  const sheet = openSheet({
    title: isNew ? 'Nueva categoría' : 'Editar categoría',
    cancelText: 'Cancelar',
    actionText: 'Guardar',
    body: `
      <div class="form">
        <div class="field"><label for="cn">Nombre</label><input id="cn" name="name" value="${esc(c.name)}" placeholder="Ej.: Fisio" maxlength="24"></div>
        <div class="field"><label for="ce">Emoji</label><input id="ce" name="emoji" value="${esc(c.emoji)}" maxlength="4"></div>
        ${c.kind === 'expense' ? `<div class="field"><label for="cb">Presupuesto</label>
          <input id="cb" name="budget" inputmode="decimal" placeholder="Sin límite" value="${centsToInput(c.budget)}"><span>€/mes</span></div>` : ''}
      </div>
      <div class="section-label">Color</div>
      <div class="card">${swatchesHTML('color', c.color)}</div>
      ${isNew ? '' : '<button class="btn danger block" data-delete>Eliminar categoría</button>'}`,
    onAction: async () => {
      const f = readForm(sheet.body);
      if (!f.name.trim()) { toast('Ponle un nombre'); return false; }
      await put('categories', { ...c, name: f.name.trim(), emoji: f.emoji.trim() || '🏷️', color: f.color, budget: f.budget !== undefined ? parseEuros(f.budget) || null : c.budget });
      toast('Categoría guardada');
      onDone?.();
      app.refresh();
    },
  });
  bindPickers(sheet.body);
  sheet.body.querySelector('[data-delete]')?.addEventListener('click', async () => {
    const used = (await getAll('transactions')).some((t) => t.categoryId === c.id);
    const ok = await confirmDialog({
      title: `¿Eliminar «${c.name}»?`,
      message: used ? 'Tiene movimientos: se ocultará de la lista, pero tu historial se conserva.' : '',
      okText: 'Eliminar', danger: true,
    });
    if (!ok) return;
    if (used) await put('categories', { ...c, archived: true });
    else await del('categories', c.id);
    await sheet.close();
    onDone?.();
    app.refresh();
  });
}

/* =========================================================
   Gastos / ingresos fijos: crear y editar
   ========================================================= */
export async function openRecurringSheet(app, rec) {
  const { categories } = await loadFinance();
  const isNew = !rec;
  const r = rec || { id: uid(), kind: 'expense', amount: 0, categoryId: 'cat-suscripciones', dayOfMonth: Number(todayStr().slice(8)), note: '', startMonth: monthKey(todayStr()), endMonth: null, lastGenerated: null, active: true, isSample: false };
  let kind = r.kind;

  const catOptions = () => categories.filter((c) => c.kind === kind && (!c.archived || c.id === r.categoryId))
    .map((c) => `<option value="${c.id}" ${c.id === r.categoryId ? 'selected' : ''}>${esc(c.emoji)} ${esc(c.name)}</option>`).join('');

  const sheet = openSheet({
    title: isNew ? 'Nuevo fijo' : 'Editar fijo',
    cancelText: 'Cancelar',
    actionText: 'Guardar',
    body: `
      <div class="seg" data-kind><button data-k="expense" class="${kind === 'expense' ? 'on' : ''}">Gasto</button><button data-k="income" class="${kind === 'income' ? 'on' : ''}">Ingreso</button></div>
      <div class="form">
        <div class="field"><label for="rn">Concepto</label><input id="rn" name="note" value="${esc(r.note)}" placeholder="Ej.: Netflix" maxlength="40"></div>
        <div class="field"><label for="ra">Importe</label><input id="ra" name="amount" inputmode="decimal" value="${centsToInput(r.amount)}" placeholder="0,00"><span>€</span></div>
        <div class="field"><label for="rc">Categoría</label><select id="rc" name="categoryId" data-catsel>${catOptions()}</select></div>
        <div class="field"><label for="rd">Día del mes</label><input id="rd" name="day" type="number" inputmode="numeric" min="1" max="31" value="${r.dayOfMonth}"></div>
        <div class="field"><span class="lbl">Activo</span><span class="spacer"></span>${switchHTML('active', r.active)}</div>
        ${isNew ? `<div class="field"><span class="lbl" style="flex:1">Apuntar también el de este mes</span>${switchHTML('thisMonth', true)}</div>` : ''}
      </div>
      <p class="form-note">Si el mes tiene menos días (p. ej. día 31 en febrero), se apunta el último día del mes.</p>
      ${isNew ? '' : '<button class="btn danger block" data-delete>Eliminar fijo</button><p class="form-note" style="margin-top:8px">Los movimientos ya apuntados se conservan.</p>'}`,
    onAction: async () => {
      const f = readForm(sheet.body);
      const amount = parseEuros(f.amount);
      const day = Math.min(31, Math.max(1, parseInt(f.day, 10) || 1));
      if (!amount) { toast('Escribe un importe'); return false; }
      const out = { ...r, kind, amount, categoryId: f.categoryId, dayOfMonth: day, note: f.note.trim(), active: f.active };
      if (isNew && !f.thisMonth) out.startMonth = addMonths(monthKey(todayStr()), 1);
      await put('recurring', out);
      const n = await generateRecurring();
      toast(n ? `Fijo guardado · ${n} movimiento apuntado` : 'Fijo guardado');
      app.refresh();
    },
  });

  sheet.body.addEventListener('click', async (e) => {
    const k = e.target.closest('[data-k]')?.dataset.k;
    if (k) {
      kind = k;
      sheet.body.querySelectorAll('[data-k]').forEach((b) => b.classList.toggle('on', b.dataset.k === k));
      sheet.body.querySelector('[data-catsel]').innerHTML = catOptions();
    }
    if (e.target.closest('[data-delete]')) {
      const ok = await confirmDialog({ title: '¿Eliminar este fijo?', message: 'Dejará de apuntarse cada mes.', okText: 'Eliminar', danger: true });
      if (!ok) return;
      await del('recurring', r.id);
      await sheet.close();
      toast('Fijo eliminado');
      app.refresh();
    }
  });
}
