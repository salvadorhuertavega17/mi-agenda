/* =========================================================
   views/ajustes.js — Ajustes: objetivo de ahorro, categorías,
   tipos de evento, PIN, copias de seguridad y datos de ejemplo.
   ========================================================= */

import { getSetting, deleteDatabase } from '../db.js';
import { esc, eur0 } from '../utils.js';
import { confirmDialog, toast, switchHTML } from '../ui.js';
import { isPinEnabled, askNewPin, askCurrentPin, removePin } from '../pin.js';
import { exportBackup, importBackup, exportCSV } from '../backup.js';
import { hasSampleData, clearSampleData, loadSampleData } from '../seed.js';
import { openGoalSheet, openCategoriesSheet } from './finanzas.js';
import { openEventTypesSheet } from './calendario.js';

export const APP_VERSION = '1.0.0';

export default {
  async render(root, app) {
    const [goal, pin, lastBackup, sample, persisted] = await Promise.all([
      getSetting('savingsGoal', 100000),
      isPinEnabled(),
      getSetting('lastBackup'),
      hasSampleData(),
      navigator.storage?.persisted?.().catch(() => false) ?? false,
    ]);

    const backupText = lastBackup
      ? `Última: ${new Date(lastBackup).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })}`
      : 'Nunca';

    root.innerHTML = `
      <header class="page-head"><div><div class="eyebrow">Mi Agenda</div><h1>Ajustes</h1></div></header>

      <div class="section-label">Finanzas</div>
      <div class="list">
        <button class="row" data-act="goal"><div class="ico">🎯</div><div class="grow"><div class="title">Objetivo de ahorro</div></div><span class="value">${eur0(goal)}/mes</span><span class="chev"></span></button>
        <button class="row" data-act="cats"><div class="ico">🏷️</div><div class="grow"><div class="title">Categorías y presupuestos</div></div><span class="chev"></span></button>
      </div>

      <div class="section-label">Calendario</div>
      <div class="list">
        <button class="row" data-act="types"><div class="ico">🎨</div><div class="grow"><div class="title">Tipos de evento y avisos</div></div><span class="chev"></span></button>
      </div>

      <div class="section-label">Seguridad</div>
      <div class="list">
        <div class="row"><div class="ico">🔒</div><div class="grow"><div class="title">PIN al abrir</div><div class="sub">También tras 5 min fuera de la app</div></div>${switchHTML('pin', pin)}</div>
        ${pin ? '<button class="row" data-act="change-pin"><div class="ico">🔢</div><div class="grow"><div class="title">Cambiar PIN</div></div><span class="chev"></span></button>' : ''}
      </div>

      <div class="section-label">Copia de seguridad</div>
      <div class="list">
        <button class="row" data-act="export"><div class="ico">📤</div><div class="grow"><div class="title">Exportar todos mis datos</div><div class="sub">Archivo JSON · ${esc(backupText)}</div></div><span class="chev"></span></button>
        <button class="row" data-act="import"><div class="ico">📥</div><div class="grow"><div class="title">Importar copia</div><div class="sub">Sustituye los datos actuales</div></div><span class="chev"></span></button>
        <button class="row" data-act="csv"><div class="ico">📊</div><div class="grow"><div class="title">Exportar movimientos a CSV</div><div class="sub">Para Excel o Numbers</div></div><span class="chev"></span></button>
      </div>
      <p class="form-note" style="margin-top:6px">Tus datos solo están en este iPhone. Haz una copia de vez en cuando y guárdala en Archivos o iCloud Drive.</p>

      <div class="section-label">Datos de ejemplo</div>
      <div class="list">
        ${sample
          ? '<button class="row danger plain" data-act="clear-sample"><div class="grow"><div class="title">Borrar datos de ejemplo</div><div class="sub">Lo que hayas creado tú se queda</div></div></button>'
          : '<button class="row accent plain" data-act="load-sample"><div class="grow"><div class="title">Cargar datos de ejemplo</div></div></button>'}
      </div>

      <div class="section-label">Zona peligrosa</div>
      <div class="list">
        <button class="row danger plain" data-act="wipe"><div class="grow"><div class="title">Borrar todos los datos</div></div></button>
      </div>

      <p class="tiny muted center" style="margin-top:24px">Mi Agenda ${APP_VERSION} · Sin cuentas, sin servidor<br>
      Almacenamiento ${persisted ? 'persistente ✓' : 'estándar'}</p>`;

    root.onclick = async (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      switch (act) {
        case 'goal': return openGoalSheet(app);
        case 'cats': return openCategoriesSheet(app);
        case 'types': return openEventTypesSheet(app);
        case 'change-pin':
          if (await askCurrentPin() && await askNewPin()) toast('PIN cambiado');
          return;
        case 'export': await exportBackup(); return app.refresh();
        case 'import': return importBackup();
        case 'csv': return exportCSV();
        case 'clear-sample': {
          const ok = await confirmDialog({ title: '¿Borrar los datos de ejemplo?', message: 'Se borrarán los movimientos, fijos, eventos y hábitos de ejemplo. Las categorías se mantienen.', okText: 'Borrar ejemplo', danger: true });
          if (!ok) return;
          await clearSampleData();
          toast('Datos de ejemplo borrados');
          return app.refresh();
        }
        case 'load-sample':
          await loadSampleData();
          toast('Datos de ejemplo cargados');
          return app.refresh();
        case 'wipe': {
          const ok = await confirmDialog({ title: '¿Borrar TODO?', message: 'Se eliminarán todos tus datos de este dispositivo. No se puede deshacer. Exporta una copia antes si la necesitas.', okText: 'Borrar todo', danger: true });
          if (!ok) return;
          await deleteDatabase();
          location.reload();
        }
      }
    };

    // Interruptor del PIN
    root.querySelector('[name="pin"]').onchange = async (e) => {
      if (e.target.checked) {
        const p = await askNewPin();
        if (p) toast('PIN activado');
      } else if (await askCurrentPin()) {
        await removePin();
        toast('PIN desactivado');
      }
      app.refresh();
    };
  },
};
