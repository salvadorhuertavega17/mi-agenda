/* =========================================================
   backup.js — Copia de seguridad (JSON) y exportación CSV.
   ========================================================= */

import { exportAll, replaceAll, setSetting, STORES } from './db.js';
import { saveFile, todayStr } from './utils.js';
import { confirmDialog, toast } from './ui.js';
import { loadFinance, transactionsToCSV } from './data/finanzas.js';

const APP_ID = 'mi-agenda';
const BACKUP_VERSION = 1;

/** Descarga un archivo JSON con TODOS los datos */
export async function exportBackup() {
  const data = await exportAll();
  const payload = { app: APP_ID, version: BACKUP_VERSION, exportedAt: new Date().toISOString(), data };
  const ok = await saveFile(`mi-agenda-copia-${todayStr()}.json`, JSON.stringify(payload, null, 1), 'application/json');
  if (ok) {
    await setSetting('lastBackup', new Date().toISOString());
    toast('Copia de seguridad creada');
  }
}

/** Abre el selector de archivos y restaura una copia JSON */
export function importBackup() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return resolve(false);
      try {
        const payload = JSON.parse(await file.text());
        if (payload.app !== APP_ID || !payload.data) throw new Error('formato');
        const counts = ['transactions', 'events', 'habits'].map((s) => (payload.data[s] || []).length);
        const ok = await confirmDialog({
          title: 'Restaurar copia',
          message: `Copia del ${new Date(payload.exportedAt).toLocaleString('es-ES')}: ${counts[0]} movimientos, ${counts[1]} eventos y ${counts[2]} hábitos. Se sustituirán TODOS los datos actuales.`,
          okText: 'Restaurar',
          danger: true,
        });
        if (!ok) return resolve(false);
        const clean = {};
        STORES.forEach((s) => { clean[s] = Array.isArray(payload.data[s]) ? payload.data[s] : []; });
        await replaceAll(clean);
        toast('Datos restaurados');
        setTimeout(() => location.reload(), 600);
        resolve(true);
      } catch (err) {
        console.error(err);
        toast('Ese archivo no es una copia válida de Mi Agenda');
        resolve(false);
      }
    };
    input.click();
  });
}

/** Exporta todos los movimientos a CSV (se abre en Excel o Numbers) */
export async function exportCSV() {
  const { transactions, catMap } = await loadFinance();
  if (!transactions.length) return toast('No hay movimientos que exportar');
  await saveFile(`mi-agenda-movimientos-${todayStr()}.csv`, transactionsToCSV(transactions, catMap), 'text/csv');
}
