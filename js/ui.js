/* =========================================================
   ui.js — Componentes de interfaz reutilizables:
   hojas modales, hojas de acciones, avisos y pequeños
   generadores de HTML (anillos, barras, colores…).
   ========================================================= */

import { esc, clamp, COLORES } from './utils.js';

let sheetDepth = 0; // para apilar varias hojas una encima de otra

/**
 * Abre una hoja modal que sube desde abajo.
 * @param {object} o
 * @param {string} o.title        Título central
 * @param {string} o.body         HTML del contenido
 * @param {string} [o.actionText] Texto del botón derecho (p. ej. "Guardar")
 * @param {Function} [o.onAction] Se llama al pulsar el botón derecho. Si devuelve false, la hoja no se cierra.
 * @param {Function} [o.onClose]  Se llama al cerrar
 * @returns {{el, body, close, setAction}}
 */
export function openSheet({ title = '', body = '', actionText = '', onAction, onClose, cancelText = 'Cerrar' }) {
  sheetDepth++;
  const z = 100 + sheetDepth * 2;

  const backdrop = document.createElement('div');
  backdrop.className = 'sheet-backdrop';
  backdrop.style.zIndex = z;

  const el = document.createElement('div');
  el.className = 'sheet';
  el.style.zIndex = z + 1;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', title);
  el.innerHTML = `
    <div class="sheet-grabber"></div>
    <header class="sheet-header">
      <button class="link-btn left" data-sheet-close>${esc(cancelText)}</button>
      <h2>${esc(title)}</h2>
      ${actionText ? `<button class="link-btn bold right" data-sheet-action>${esc(actionText)}</button>` : '<span></span>'}
    </header>
    <div class="sheet-body">${body}</div>`;

  document.body.append(backdrop, el);
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => requestAnimationFrame(() => {
    backdrop.classList.add('open');
    el.classList.add('open');
  }));

  let closed = false;
  const close = () => new Promise((resolve) => {
    if (closed) return resolve();
    closed = true;
    sheetDepth--;
    backdrop.classList.remove('open');
    el.classList.remove('open');
    el.style.transform = '';
    if (sheetDepth === 0) document.body.style.overflow = '';
    setTimeout(() => { backdrop.remove(); el.remove(); onClose?.(); resolve(); }, 380);
  });

  backdrop.addEventListener('click', close);
  el.querySelector('[data-sheet-close]').addEventListener('click', close);
  const actionBtn = el.querySelector('[data-sheet-action]');
  actionBtn?.addEventListener('click', async () => {
    actionBtn.disabled = true;
    try {
      const keepOpen = (await onAction?.()) === false;
      if (!keepOpen) close();
    } finally {
      actionBtn.disabled = false;
    }
  });

  enableDragToClose(el, close);

  return {
    el,
    body: el.querySelector('.sheet-body'),
    close,
    /** Activa o desactiva el botón de acción */
    setAction(enabled) { if (actionBtn) actionBtn.toggleAttribute('disabled', !enabled); },
  };
}

/** Permite cerrar la hoja arrastrándola hacia abajo desde la cabecera */
function enableDragToClose(sheet, close) {
  const handles = [sheet.querySelector('.sheet-grabber'), sheet.querySelector('.sheet-header')];
  let startY = 0, dy = 0, dragging = false;
  handles.forEach((h) => {
    h.addEventListener('touchstart', (e) => {
      if (e.target.closest('button')) return;
      startY = e.touches[0].clientY; dy = 0; dragging = true;
      sheet.classList.add('dragging');
    }, { passive: true });
  });
  sheet.addEventListener('touchmove', (e) => {
    if (!dragging) return;
    dy = Math.max(0, e.touches[0].clientY - startY);
    sheet.style.transform = `translateY(${dy}px)`;
  }, { passive: true });
  sheet.addEventListener('touchend', () => {
    if (!dragging) return;
    dragging = false;
    sheet.classList.remove('dragging');
    if (dy > 110) close();
    else sheet.style.transform = '';
  });
}

/**
 * Hoja de acciones estilo iOS. Devuelve el valor de la opción pulsada o null.
 * @param {{title?, message?, actions: {text, value, danger?}[]}} o
 */
export function actionSheet({ title = '', message = '', actions = [] }) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'sheet-backdrop actionsheet-backdrop';
    const el = document.createElement('div');
    el.className = 'actionsheet';
    el.setAttribute('role', 'dialog');
    el.innerHTML = `
      <div class="group">
        ${title || message ? `<div class="msg">${title ? `<b>${esc(title)}</b>` : ''}${esc(message)}</div>` : ''}
        ${actions.map((a, i) => `<button data-i="${i}" class="${a.danger ? 'danger' : ''}">${esc(a.text)}</button>`).join('')}
      </div>
      <div class="group"><button class="cancel" data-cancel>Cancelar</button></div>`;
    document.body.append(backdrop, el);
    requestAnimationFrame(() => requestAnimationFrame(() => { backdrop.classList.add('open'); el.classList.add('open'); }));

    const finish = (value) => {
      backdrop.classList.remove('open');
      el.classList.remove('open');
      setTimeout(() => { backdrop.remove(); el.remove(); }, 350);
      resolve(value);
    };
    backdrop.addEventListener('click', () => finish(null));
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.hasAttribute('data-cancel')) return finish(null);
      finish(actions[Number(b.dataset.i)].value);
    });
  });
}

/** Confirmación sí/no. Devuelve true si se acepta. */
export async function confirmDialog({ title = '', message = '', okText = 'Aceptar', danger = false }) {
  const r = await actionSheet({ title, message, actions: [{ text: okText, value: true, danger }] });
  return r === true;
}

/** Aviso breve en la parte superior */
let toastTimer;
export function toast(msg, ms = 2200) {
  let t = document.querySelector('.toast');
  if (!t) {
    t = document.createElement('div');
    t.className = 'toast';
    t.setAttribute('role', 'status');
    document.body.append(t);
  }
  t.textContent = msg;
  requestAnimationFrame(() => t.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

/* ---------- Generadores de HTML ---------- */

/** Anillo de progreso (0–1). El relleno se anima con animateRings(). */
export function ringHTML(fraction, label, color) {
  const r = 40;
  const c = +(2 * Math.PI * r).toFixed(2);
  const offset = c * (1 - clamp(fraction, 0, 1));
  return `<div class="ring" role="img" aria-label="${esc(label)}">
    <svg viewBox="0 0 92 92"><circle class="track" cx="46" cy="46" r="${r}"/>
    <circle class="meter" cx="46" cy="46" r="${r}" stroke-dasharray="${c}" stroke-dashoffset="${c}" data-offset="${offset}" ${color ? `style="stroke:${color}"` : ''}/></svg>
    <div class="pct">${esc(label)}</div></div>`;
}

/** Hace que los anillos se rellenen con animación tras pintarse */
export function animateRings(root) {
  requestAnimationFrame(() => requestAnimationFrame(() => {
    root.querySelectorAll('.ring .meter').forEach((m) => { m.style.strokeDashoffset = m.dataset.offset; });
  }));
}

/** Barra de progreso. level: '' | 'warn' | 'over' */
export function barHTML(fraction, level = '', extra = '') {
  return `<div class="bar ${level} ${extra}"><i style="width:${(clamp(fraction, 0, 1) * 100).toFixed(1)}%"></i></div>`;
}

/** Selector de colores (círculos). Guarda el valor en un input oculto. */
export function swatchesHTML(name, selected) {
  return `<div class="swatches" data-swatches="${name}">
    ${COLORES.map((c) => `<button type="button" class="swatch ${c === selected ? 'on' : ''}" style="background:${c}" data-color="${c}" aria-label="Color ${c}"></button>`).join('')}
    <input type="hidden" name="${name}" value="${esc(selected || COLORES[0])}">
  </div>`;
}

/** Activa los selectores de color y las fichas dentro de un contenedor */
export function bindPickers(root) {
  root.addEventListener('click', (e) => {
    const sw = e.target.closest('.swatch');
    if (sw) {
      const box = sw.closest('[data-swatches]');
      box.querySelectorAll('.swatch').forEach((s) => s.classList.toggle('on', s === sw));
      box.querySelector('input').value = sw.dataset.color;
    }
  });
}

/** Interruptor iOS */
export const switchHTML = (name, checked) =>
  `<label class="switch"><input type="checkbox" name="${name}" ${checked ? 'checked' : ''}><span></span></label>`;

/** Lee los valores de los campos con atributo name dentro de un contenedor */
export function readForm(root) {
  const out = {};
  root.querySelectorAll('[name]').forEach((f) => {
    out[f.name] = f.type === 'checkbox' ? f.checked : f.value;
  });
  return out;
}
