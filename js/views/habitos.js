/* =========================================================
   views/habitos.js — Pestaña de Hábitos.
   Marcar con un toque, rachas, porcentaje de cumplimiento,
   mapa de calor y edición de hábitos.
   ========================================================= */

import { put, del, getAll, delMany } from '../db.js';
import { uid, esc, todayStr, addDays, parseDate, DIAS_CORTOS, friendlyDate, shortDate, COLORES } from '../utils.js';
import { openSheet, confirmDialog, toast, ringHTML, animateRings, swatchesHTML, bindPickers, switchHTML, readForm } from '../ui.js';
import { loadHabits, isDone, toggleHabit, habitStats, dayLevel, heatmapHTML } from '../data/habitos.js';

const CHECK_SVG = '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';

export default {
  async render(root, app) {
    const st = app.state.habitos;
    const today = todayStr();
    if (!st.day || st.day > today) st.day = today;

    const { habits, ctx } = await loadHabits();
    const day = st.day;
    const done = habits.filter((h) => isDone(h, day, ctx)).length;

    // Tira con los últimos 7 días para poder marcar días pasados
    const strip = [];
    for (let i = 6; i >= 0; i--) {
      const d = addDays(today, -i);
      const full = habits.length > 0 && habits.filter((h) => h.frequency !== 'weekly' && h.createdOn <= d).every((h) => isDone(h, d, ctx));
      strip.push(`<button data-day="${d}" class="${d === day ? 'on' : ''}" aria-label="${friendlyDate(d)}">
        ${DIAS_CORTOS[parseDate(d).getDay()]}<b>${parseDate(d).getDate()}</b><span class="mini ${full ? 'full' : ''}"></span></button>`);
    }

    root.innerHTML = `
      <header class="page-head">
        <div><div class="eyebrow">Constancia</div><h1>Hábitos</h1></div>
        <div class="head-actions"><button class="icon-btn" data-act="new" aria-label="Nuevo hábito">+</button></div>
      </header>
      <div class="week-strip">${strip.join('')}</div>

      ${habits.length ? `
        <section class="card">
          <div class="ring-wrap">
            ${ringHTML(done / habits.length, `${done}/${habits.length}`)}
            <div>
              <div class="card-sub">${esc(friendlyDate(day))}</div>
              <div class="card-title">${done === habits.length ? '¡Todo hecho! 🎉' : `${habits.length - done} pendiente${habits.length - done === 1 ? '' : 's'}`}</div>
              <div class="small muted">Toca el círculo para marcar</div>
            </div>
          </div>
        </section>
        <div data-list>${habits.map((h) => habitCard(h, ctx, day)).join('')}</div>
        <section class="card" style="margin-top:14px">
          <div class="card-head"><h2 class="card-title">Historial</h2><span class="card-sub">20 semanas</span></div>
          ${heatmapHTML(20, (d) => { const r = dayLevel(habits, d, ctx); return { level: r.level, title: `${r.done} de ${r.total}` }; })}
          <div class="heat-legend">Menos ${[0, 1, 2, 3, 4].map((l) => `<i style="background:var(--heat-${l})"></i>`).join('')} Más</div>
        </section>` : `
        <div class="card empty">
          <div class="e">🌱</div>Todavía no tienes hábitos.<br>Empieza por uno pequeño: estirar, leer, dormir 8 h…
          <div style="margin-top:14px"><button class="btn" data-act="new">Crear mi primer hábito</button></div>
        </div>`}`;
    animateRings(root);

    root.onclick = async (e) => {
      const t = e.target.closest('[data-act],[data-day],[data-toggle],[data-habit],[data-heat]');
      if (!t) return;
      if (t.dataset.act === 'new') return openHabitEditor(app, null);
      if (t.dataset.day) { st.day = t.dataset.day; return app.refresh(); }
      if (t.dataset.heat) {
        const r = dayLevel(habits, t.dataset.heat, ctx);
        return toast(`${friendlyDate(t.dataset.heat)}: ${r.done} de ${r.total} hábitos`);
      }
      const h = habits.find((x) => x.id === (t.dataset.toggle || t.dataset.habit));
      if (t.dataset.toggle) return onToggle(app, h, day, ctx, t);
      if (t.dataset.habit) return openHabitDetail(app, h, ctx);
    };

    app.setFab(null);
  },
};

/** Tarjeta de un hábito con su botón de marcar */
export function habitCard(h, ctx, day) {
  const s = habitStats(h, ctx);
  const on = isDone(h, day, ctx);
  const auto = h.auto?.type === 'noSpend';
  const meta = h.frequency === 'weekly'
    ? `${s.thisWeek}/${s.target} esta semana · 🔥 ${s.streak} sem · ${Math.round(s.pct * 100)} %`
    : `🔥 ${s.streak} ${s.streak === 1 ? 'día' : 'días'} · ${Math.round(s.pct * 100)} % (30 d)`;
  return `
    <div class="habit ${on ? 'done' : ''}">
      <div class="ico" style="background:${h.color}26">${esc(h.emoji)}</div>
      <button class="info" data-habit="${h.id}">
        <div class="name">${esc(h.name)}${h.frequency === 'weekly' ? `<span class="badge">${h.weeklyTarget}×/sem</span>` : ''}${auto ? '<span class="badge">auto</span>' : ''}</div>
        <div class="meta">${meta}</div>
      </button>
      <button class="check ${on ? 'on' : ''} ${auto ? 'auto' : ''}" data-toggle="${h.id}" style="--hc:${h.color}"
        aria-label="${on ? 'Desmarcar' : 'Marcar'} ${esc(h.name)}" aria-pressed="${on}">${CHECK_SVG}</button>
    </div>`;
}

/** Marca/desmarca con animación y luego repinta */
export async function onToggle(app, h, day, ctx, btn) {
  if (h.auto) {
    return toast(isDone(h, day, ctx) ? 'Se cumple solo: ese día no hay gastos en esa categoría 👌' : 'Ese día hubo un gasto en esa categoría');
  }
  if (h.createdOn > day) return toast('El hábito aún no existía ese día');
  const now = await toggleHabit(h, day, ctx);
  btn.classList.toggle('on', now);
  btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop');
  if (now && navigator.vibrate) navigator.vibrate(10);
  setTimeout(() => app.refresh(), 380);
}

/* =========================================================
   Detalle: estadísticas + mapa de calor del hábito
   ========================================================= */
function openHabitDetail(app, h, ctx) {
  const s = habitStats(h, ctx);
  const unit = s.unit === 'sem' ? 'semanas' : 'días';
  const totalDone = [...ctx.logSet].filter((id) => id.startsWith(`${h.id}_`)).length;
  const sheet = openSheet({
    title: `${h.emoji} ${h.name}`,
    cancelText: 'Cerrar',
    actionText: 'Editar',
    onAction: () => { openHabitEditor(app, h); },
    body: `
      <div class="stats three" style="margin-top:0">
        <div class="stat"><div class="k">Racha</div><div class="v">🔥 ${s.streak}</div><div class="tiny muted">${unit}</div></div>
        <div class="stat"><div class="k">Mejor racha</div><div class="v">${s.best}</div><div class="tiny muted">${unit}</div></div>
        <div class="stat"><div class="k">Cumplimiento</div><div class="v">${Math.round(s.pct * 100)} %</div><div class="tiny muted">${s.unit === 'sem' ? 'últimas 8 sem' : 'últimos 30 días'}</div></div>
      </div>
      <section class="card" style="margin-top:14px">
        <div class="card-head"><h3 class="card-title" style="font-size:17px">Historial</h3><span class="card-sub">26 semanas</span></div>
        ${heatmapHTML(26, (d) => (isDone(h, d, ctx) ? { color: h.color, title: 'Hecho' } : { level: 0, title: '' }))}
      </section>
      <p class="small muted" style="padding:0 4px 14px">
        ${h.auto ? 'Automático: se cumple los días sin gastos en la categoría elegida.' : `Marcado ${totalDone} veces desde el ${shortDate(h.createdOn)}.`}
        ${h.frequency === 'weekly' ? ` Objetivo: ${h.weeklyTarget} veces por semana (de lunes a domingo).` : ''}
      </p>
      <button class="btn danger block" data-delete>Eliminar hábito</button>`,
  });
  sheet.body.querySelector('[data-delete]').addEventListener('click', async () => {
    const ok = await confirmDialog({ title: `¿Eliminar «${h.name}»?`, message: 'Se borrará también todo su historial.', okText: 'Eliminar', danger: true });
    if (!ok) return;
    const logs = (await getAll('habitLogs')).filter((l) => l.habitId === h.id);
    await delMany('habitLogs', logs.map((l) => l.id));
    await del('habits', h.id);
    await sheet.close();
    toast('Hábito eliminado');
    app.refresh();
  });
}

/* =========================================================
   Crear / editar hábito
   ========================================================= */
export async function openHabitEditor(app, habit) {
  const cats = (await getAll('categories')).filter((c) => c.kind === 'expense' && !c.archived);
  const isNew = !habit;
  const h = habit || { id: uid(), name: '', emoji: '✅', color: COLORES[2], frequency: 'daily', weeklyTarget: 3, auto: null, order: Date.now(), archived: false, createdOn: todayStr(), isSample: false };
  let freq = h.frequency;
  let target = h.weeklyTarget || 3;

  const sheet = openSheet({
    title: isNew ? 'Nuevo hábito' : 'Editar hábito',
    cancelText: 'Cancelar',
    actionText: 'Guardar',
    body: `
      <div class="form">
        <div class="field"><label for="hn">Nombre</label><input id="hn" name="name" value="${esc(h.name)}" placeholder="Ej.: Estirar 10 min" maxlength="40"></div>
        <div class="field"><label for="he">Emoji</label><input id="he" name="emoji" value="${esc(h.emoji)}" maxlength="4"></div>
      </div>
      <div class="section-label">Frecuencia</div>
      <div class="seg" data-freq><button data-f="daily">Diario</button><button data-f="weekly">Semanal</button></div>
      <div class="form" data-weekly>
        <div class="field"><span class="lbl" style="flex:1">Veces por semana</span>
          <div class="stepper"><button type="button" data-step="-1" aria-label="Menos">−</button><output data-target>${target}</output><button type="button" data-step="1" aria-label="Más">+</button></div>
        </div>
      </div>
      <div class="form" data-autobox>
        <div class="field"><span class="lbl" style="flex:1">Automático según mis gastos</span>${switchHTML('auto', !!h.auto)}</div>
        <div class="field" data-autocat><label for="hc">Sin gastar en</label>
          <select id="hc" name="autoCat">${cats.map((c) => `<option value="${c.id}" ${h.auto?.categoryId === c.id || (!h.auto && c.id === 'cat-caprichos') ? 'selected' : ''}>${esc(c.emoji)} ${esc(c.name)}</option>`).join('')}</select>
        </div>
      </div>
      <p class="form-note" data-autonote>Se marcará solo cada día en que no apuntes gastos en esa categoría.</p>
      <div class="section-label">Color</div>
      <div class="card">${swatchesHTML('color', h.color)}</div>`,
    onAction: async () => {
      const f = readForm(sheet.body);
      if (!f.name.trim()) { toast('Ponle un nombre'); return false; }
      await put('habits', {
        ...h,
        name: f.name.trim(),
        emoji: f.emoji.trim() || '✅',
        color: f.color,
        frequency: freq,
        weeklyTarget: freq === 'weekly' ? target : 1,
        auto: freq === 'daily' && f.auto ? { type: 'noSpend', categoryId: f.autoCat } : null,
      });
      toast(isNew ? 'Hábito creado' : 'Hábito guardado');
      app.refresh();
    },
  });
  bindPickers(sheet.body);

  const $ = (s) => sheet.body.querySelector(s);
  const paint = () => {
    sheet.body.querySelectorAll('[data-f]').forEach((b) => b.classList.toggle('on', b.dataset.f === freq));
    $('[data-weekly]').hidden = freq !== 'weekly';
    $('[data-autobox]').hidden = freq !== 'daily';
    const autoOn = $('[name="auto"]').checked;
    $('[data-autocat]').hidden = !autoOn;
    $('[data-autonote]').hidden = freq !== 'daily' || !autoOn;
    $('[data-target]').textContent = target;
  };
  paint();
  sheet.body.addEventListener('click', (e) => {
    const f = e.target.closest('[data-f]')?.dataset.f;
    if (f) { freq = f; paint(); }
    const step = e.target.closest('[data-step]')?.dataset.step;
    if (step) { target = Math.min(7, Math.max(1, target + Number(step))); paint(); }
  });
  $('[name="auto"]').addEventListener('change', paint);
}
