/* =========================================================
   app.js — Punto de arranque de la app.
   - Abre la base de datos y crea los datos iniciales
   - Apunta los gastos fijos que toquen
   - Pide el PIN si está activado
   - Gestiona la barra de pestañas y el botón flotante "+"
   - Registra el service worker (funcionamiento sin conexión)
   ========================================================= */

import { openDB } from './db.js';
import { ensureDefaults } from './seed.js';
import { generateRecurring } from './data/finanzas.js';
import { lockIfNeeded, initAutoLock } from './pin.js';
import { toast } from './ui.js';
import { todayStr } from './utils.js';

import hoy from './views/hoy.js';
import finanzas from './views/finanzas.js';
import calendario from './views/calendario.js';
import habitos from './views/habitos.js';
import ajustes from './views/ajustes.js';

const VIEWS = { hoy, finanzas, calendario, habitos, ajustes };
const root = document.getElementById('view');
const tabs = document.querySelectorAll('.tab');

/** Objeto compartido con todas las vistas */
export const app = {
  tab: 'hoy',
  /** Estado que cada vista quiere conservar entre repintados (mes elegido, pestaña interna…) */
  state: { hoy: {}, finanzas: {}, calendario: {}, habitos: {}, ajustes: {} },
  day: todayStr(),

  /** Cambia de pestaña */
  async go(tab, params = {}) {
    if (!VIEWS[tab]) return;
    VIEWS[this.tab]?.destroy?.();
    this.tab = tab;
    Object.assign(this.state[tab], params);
    tabs.forEach((t) => t.classList.toggle('active', t.dataset.tab === tab));
    this.setFab(null);
    window.scrollTo(0, 0);
    root.classList.remove('enter');
    void root.offsetWidth; // reinicia la animación
    root.classList.add('enter');
    await VIEWS[tab].render(root, this);
  },

  /** Vuelve a pintar la pestaña actual (tras guardar algo) sin perder el scroll */
  async refresh() {
    const y = window.scrollY;
    VIEWS[this.tab]?.destroy?.();
    await VIEWS[this.tab].render(root, this);
    window.scrollTo(0, y);
  },

  /** Muestra (o quita) el botón flotante "+" */
  setFab(onClick, label = 'Añadir') {
    document.querySelector('.fab')?.remove();
    if (!onClick) return;
    const b = document.createElement('button');
    b.className = 'fab';
    b.setAttribute('aria-label', label);
    b.textContent = '+';
    b.addEventListener('click', onClick);
    document.body.append(b);
  },
};

/* ---------- Arranque ---------- */
async function start() {
  try {
    await openDB();
    await ensureDefaults();
    await generateRecurring();
  } catch (err) {
    console.error(err);
    root.innerHTML = `<div class="empty"><div class="e">⚠️</div>No se ha podido abrir la base de datos.<br>
      Si usas Safari en modo privado, ábrela en una pestaña normal.</div>`;
    return;
  }

  await lockIfNeeded();
  initAutoLock();

  tabs.forEach((t) => t.addEventListener('click', () => {
    // Tocar la pestaña activa sube arriba del todo, como en iOS
    if (t.dataset.tab === app.tab) return window.scrollTo({ top: 0, behavior: 'smooth' });
    app.go(t.dataset.tab);
  }));

  // Si el iPhone cambia entre modo claro y oscuro, repintamos (las gráficas leen los colores)
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => app.refresh());

  // Al volver a la app: apuntar fijos nuevos y refrescar si ha cambiado el día
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) return;
    const created = await generateRecurring();
    if (created || app.day !== todayStr()) {
      app.day = todayStr();
      app.refresh();
    }
  });

  await app.go('hoy');
  registerServiceWorker();
  requestPersistentStorage();
}

/** Service worker: guarda la app en caché para que funcione sin conexión */
function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('SW no registrado', err));
}

/** Pide al navegador que no borre nuestros datos aunque falte espacio */
async function requestPersistentStorage() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch { /* no disponible en todos los navegadores */ }
}

// Cualquier error inesperado se muestra en un aviso en vez de fallar en silencio
window.addEventListener('unhandledrejection', (e) => { console.error(e.reason); toast('Ha ocurrido un error inesperado'); });

start();
