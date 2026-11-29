/* =========================================================
   pin.js — PIN opcional de 4 dígitos.
   El PIN nunca se guarda tal cual: se guarda su "huella"
   (hash SHA-256 con sal). Es una barrera contra curiosos,
   no un cifrado de los datos.
   ========================================================= */

import { getSetting, setSetting, del, deleteDatabase } from './db.js';
import { uid } from './utils.js';
import { confirmDialog } from './ui.js';

const LOCK_AFTER_MS = 5 * 60 * 1000; // bloquear tras 5 min en segundo plano
let hiddenAt = null;
let locked = false;

async function hashPin(pin, salt) {
  const data = new TextEncoder().encode(`${salt}:${pin}`);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function isPinEnabled() {
  return !!(await getSetting('pin'));
}

export async function savePin(pin) {
  const salt = uid();
  await setSetting('pin', { salt, hash: await hashPin(pin, salt) });
}

export const removePin = () => del('settings', 'pin');

export async function verifyPin(pin) {
  const p = await getSetting('pin');
  if (!p) return true;
  return (await hashPin(pin, p.salt)) === p.hash;
}

/**
 * Muestra el teclado de PIN a pantalla completa.
 * onComplete(pin) debe devolver true (correcto) o un texto de error.
 */
function showPinPad({ title, subtitle = '', allowCancel = false, showForgot = false, onComplete }) {
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = 'lock';
    el.innerHTML = `
      <div class="logo" aria-hidden="true">🔒</div>
      <h2>${title}</h2>
      <p data-msg>${subtitle}</p>
      <div class="pin-dots" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
      <div class="pin-pad">
        ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-k="${n}">${n}</button>`).join('')}
        ${allowCancel ? '<button class="ghost" data-k="cancel">Cancelar</button>' : '<span></span>'}
        <button data-k="0">0</button>
        <button class="ghost" data-k="back" aria-label="Borrar">⌫</button>
      </div>
      ${showForgot ? '<button class="forgot" data-k="forgot">¿Has olvidado el PIN?</button>' : ''}`;
    document.body.append(el);

    let value = '';
    let busy = false;
    const dots = el.querySelectorAll('.pin-dots i');
    const msg = el.querySelector('[data-msg]');
    const paint = () => dots.forEach((d, i) => d.classList.toggle('on', i < value.length));

    const finish = (result) => { el.remove(); resolve(result); };

    el.addEventListener('click', async (e) => {
      const k = e.target.closest('[data-k]')?.dataset.k;
      if (!k || busy) return;
      if (k === 'cancel') return finish(null);
      if (k === 'back') { value = value.slice(0, -1); return paint(); }
      if (k === 'forgot') return forgotPin();
      if (value.length >= 4) return;
      value += k;
      paint();
      if (value.length === 4) {
        busy = true;
        const result = await onComplete(value);
        if (result === true) return finish(value);
        // PIN incorrecto: vibración visual y volver a empezar
        const box = el.querySelector('.pin-dots');
        box.classList.add('shake');
        msg.textContent = typeof result === 'string' ? result : 'PIN incorrecto';
        setTimeout(() => { box.classList.remove('shake'); value = ''; paint(); busy = false; }, 450);
      }
    });
  });
}

/** Olvidar el PIN obliga a borrar los datos (si no, el PIN no protegería nada) */
async function forgotPin() {
  const ok = await confirmDialog({
    title: 'Restablecer la app',
    message: 'La única forma de quitar un PIN olvidado es borrar TODOS los datos del dispositivo. Después podrás importar una copia de seguridad (archivo JSON) si la tienes.',
    okText: 'Borrar todo y empezar de cero',
    danger: true,
  });
  if (!ok) return;
  await deleteDatabase();
  location.reload();
}

/** Si hay PIN, bloquea la app hasta que se introduzca el correcto */
export async function lockIfNeeded() {
  if (locked || !(await isPinEnabled())) return;
  locked = true;
  await showPinPad({
    title: 'Introduce tu PIN',
    showForgot: true,
    onComplete: async (pin) => (await verifyPin(pin)) || 'PIN incorrecto',
  });
  locked = false;
}

/** Vuelve a bloquear al regresar tras 5 minutos fuera de la app */
export function initAutoLock() {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt > LOCK_AFTER_MS) lockIfNeeded();
  });
}

/** Flujo para crear un PIN nuevo: escribirlo dos veces */
export async function askNewPin() {
  const first = await showPinPad({ title: 'Nuevo PIN', subtitle: 'Elige 4 dígitos', allowCancel: true, onComplete: () => true });
  if (!first) return null;
  const second = await showPinPad({
    title: 'Repite el PIN',
    subtitle: 'Para confirmar',
    allowCancel: true,
    onComplete: (p) => p === first || 'No coincide, inténtalo otra vez',
  });
  if (!second) return null;
  await savePin(first);
  return first;
}

/** Pide el PIN actual (para cambiarlo o quitarlo) */
export async function askCurrentPin() {
  const r = await showPinPad({
    title: 'PIN actual',
    allowCancel: true,
    onComplete: async (pin) => (await verifyPin(pin)) || 'PIN incorrecto',
  });
  return !!r;
}
