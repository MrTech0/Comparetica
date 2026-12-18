import { getSqliteVersion } from '../db.js';
import { showToast } from '../ui.js';
import { getTauri, invoke } from '../ipc.ts';
import { pdfConstructor } from '../pdf/model.ts';
import { initCsvImporter } from '../csv_importer.ts';
import { setupUpdates } from './updates.ts';
import { setupSecuritySettings } from './settings/security.ts';
import { setupCleanup } from './settings/cleanup.ts';
import { setupCompanySettings, loadSettings, refreshCompanySettings } from './settings/company.ts';
import { setupParameters, loadParameters } from './settings/parameters.ts';

export { loadSettings, refreshCompanySettings };
const initialized = new WeakSet<Document>();
export async function initSettingsView() {
  if (initialized.has(document)) return;
  initialized.add(document);
  setupTabs();
  setupAppearance();
  setupSecuritySettings();
  setupCleanup();
  setupUpdates();
  setupParameters();
  await setupCompanySettings();
  await initCsvImporter();
}

// --- Pestañas de Configuración ---
function setupTabs() {
  const tabs = [
    { btn: 'tab-btn-settings-appearance', panel: 'panel-settings-appearance' },
    { btn: 'tab-btn-settings-company', panel: 'panel-settings-company' },
    { btn: 'tab-btn-settings-import', panel: 'panel-settings-import' },
    { btn: 'tab-btn-settings-security', panel: 'panel-settings-security' },
    { btn: 'tab-btn-settings-updates', panel: 'panel-settings-updates' },
    { btn: 'tab-btn-settings-cleanup', panel: 'panel-settings-cleanup' },
    { btn: 'tab-btn-settings-params', panel: 'panel-settings-params' },
    { btn: 'tab-btn-settings-legal', panel: 'panel-settings-legal' },
    { btn: 'tab-btn-settings-about', panel: 'panel-settings-about' },
  ];

  tabs.forEach(item => {
    const button = document.getElementById(item.btn);
    const panel = document.getElementById(item.panel);

    if (!button || !panel) return;

    button.addEventListener('click', async () => {
      // Desactivar todos
      tabs.forEach(t => {
        const b = document.getElementById(t.btn);
        const p = document.getElementById(t.panel);
        if (b) b.classList.remove('active');
        if (p) {
          p.classList.remove('active');
          p.style.display = 'none';
        }
      });

      // Activar actual
      button.classList.add('active');
      panel.classList.add('active');
      panel.style.display = 'block';

      // Recargar datos si corresponde
      if (item.btn === 'tab-btn-settings-company') {
        await refreshCompanySettings();
      } else if (item.btn === 'tab-btn-settings-params') {
        await loadParameters();
      } else if (item.btn === 'tab-btn-settings-about') {
        await loadAboutInfo();
      }
    });
  });
}

// --- Control de Apariencia ---
function setupAppearance() {
  // Cargar color inicial guardado
  const savedColor = localStorage.getItem('color_theme') || 'blue';
  document.documentElement.setAttribute('data-color-theme', savedColor);

  // Escuchar botones de color
  const colorButtons = document.querySelectorAll<HTMLElement>('.color-theme-btn');
  colorButtons.forEach(btn => {
    // Resaltar el seleccionado
    const colorCode = btn.getAttribute('data-theme-color');
    if (colorCode === savedColor) {
      btn.style.boxShadow = '0 0 0 3px var(--color-outline)';
    }

    btn.addEventListener('click', () => {
      const selectedColor = btn.getAttribute('data-theme-color');
      if (!selectedColor) return;

      // Aplicar tema de color en HTML
      document.documentElement.setAttribute('data-color-theme', selectedColor);
      localStorage.setItem('color_theme', selectedColor);

      // Actualizar bordes de selección
      colorButtons.forEach(b => {
        if (b.getAttribute('data-theme-color') === selectedColor) {
          b.style.boxShadow = '0 0 0 3px var(--color-outline)';
        } else {
          b.style.boxShadow = 'none';
        }
      });

      showToast(`Paleta de color cambiada a: ${btn.innerText.trim()}`, 'success');
    });
  });
}

async function loadAboutInfo() {
  const appVersionEl = document.getElementById('about-app-version');
  const nodeVersionEl = document.getElementById('about-node-version');
  const rustVersionEl = document.getElementById('about-rust-version');
  const tauriVersionEl = document.getElementById('about-tauri-version');
  const sqliteVersionEl = document.getElementById('about-sqlite-version');
  const jspdfVersionEl = document.getElementById('about-jspdf-version');

  // Obtener versión de jsPDF de forma dinámica
  const jsPDFClass = pdfConstructor();
  const jspdfVersion = jsPDFClass ? jsPDFClass.version || 'Desconocida' : 'No cargado';
  if (jspdfVersionEl) jspdfVersionEl.textContent = jspdfVersion;

  // Obtener versión de SQLite de forma dinámica
  const sqliteVersion = await getSqliteVersion();
  if (sqliteVersionEl) sqliteVersionEl.textContent = sqliteVersion;

  if (getTauri()?.core) {
    try {
      const info = await invoke('get_about_info');
      if (appVersionEl) appVersionEl.textContent = info.app_version || 'Desconocida';
      if (nodeVersionEl) nodeVersionEl.textContent = info.node_version || 'No disponible';
      if (rustVersionEl) rustVersionEl.textContent = info.rust_version || 'No disponible';
      if (tauriVersionEl) tauriVersionEl.textContent = info.tauri_version || 'Desconocida';
    } catch (err) {
      console.error('Error al obtener información de Acerca de:', err);
      if (appVersionEl) appVersionEl.textContent = 'Error';
      if (nodeVersionEl) nodeVersionEl.textContent = 'Error';
      if (rustVersionEl) rustVersionEl.textContent = 'Error';
      if (tauriVersionEl) tauriVersionEl.textContent = 'Error';
    }
  } else {
    for (const element of [appVersionEl, nodeVersionEl, rustVersionEl, tauriVersionEl]) {
      if (element) element.textContent = 'No disponible';
    }
  }
}
