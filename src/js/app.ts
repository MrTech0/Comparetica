import { initCustomSelects } from './components/custom_select.ts';
import { purgeOldData } from './db.ts';
import { initAuthGuard } from './auth.ts';
import { initStartupUpdateCheck } from './views/updates.ts';
import { initNavigation } from './navigation.ts';
import { element, input } from './utils/forms.ts';
import { initHomeView } from './views/home.ts';
import { initCalculatorView } from './views/calculator_view.ts';
import { initClientsView, loadClientsTable } from './views/clients.ts';
import { initTariffsView, updateComercializadorasSelectors } from './views/tariffs.ts';
import { initHistoryView } from './views/history.ts';
import { initBackupView, loadBackupConfig } from './views/backup.ts';
import { initRenewalsView, refreshRenewals } from './views/renewals.ts';
import { initInitialSetup } from './views/wizard.ts';
import { initSettingsView, refreshCompanySettings } from './views/settings.ts';
import { initAgentsView, loadAgentsTable } from './views/agents.ts';
import { initBlockProtection } from './views/clients/block.ts';
import { emitAppEvent, APP_EVENTS } from './events.ts';

document.addEventListener(
  'DOMContentLoaded',
  () => {
    initBlockProtection();
    initThemeSystem();
    initPrivateMode();
    initSidebarCollapse();
    initNavigation({
      agents: loadAgentsTable,
      clients: () => loadClientsTable(1),
      tariffs: updateComercializadorasSelectors,
      history: () => emitAppEvent(APP_EVENTS.COMPARISON_SAVED),
      renewals: refreshRenewals,
      backup: loadBackupConfig,
      settings: refreshCompanySettings,
    });
    initCustomSelects();
    document.addEventListener('click', () => {
      document
        .querySelectorAll('.m3-custom-select, .m3-custom-status-select, .m3-custom-contract-select')
        .forEach(cs => cs.classList.remove('open'));
    });
    void initStartupUpdateCheck();
    void initAuthGuard(startViews);
  },
  { once: true },
);

async function startViews() {
  try {
    await purgeOldData();
  } catch (error) {
    console.error('Error al ejecutar la purga automática:', error);
  }
  // Cargar datos en las vistas una vez desbloqueada la app
  // La conexión con REE no debe retrasar las vistas que funcionan sin red.
  void initHomeView().catch(error => console.error('Error en el panel de precios:', error));
  await initAgentsView();
  await initClientsView();
  initCalculatorView();
  await initTariffsView();
  await initHistoryView();
  await initRenewalsView();

  initPdfPreviewDialog();
  await initBackupView();
  await initSettingsView();
  await initInitialSetup();
}

// --- PREVISUALIZACIÓN DE PDF GLOBAL ---
function initPdfPreviewDialog() {
  const closeBtn = document.getElementById('dialog-pdf-preview-close');
  const previewDialog = document.getElementById('dialog-pdf-preview');
  const iframe = document.getElementById('pdf-preview-iframe') as HTMLIFrameElement | null;
  if (closeBtn && previewDialog && iframe) {
    iframe.parentElement?.addEventListener('contextmenu', event => event.preventDefault());
    closeBtn.addEventListener('click', () => {
      if (iframe.src.startsWith('blob:')) {
        URL.revokeObjectURL(iframe.src.split('#')[0]);
      }
      iframe.src = '';
      previewDialog.classList.remove('active');
    });
  }
}

// --- SISTEMA DE TEMAS (Claro / Oscuro) ---
function initThemeSystem() {
  const themeToggleBtn = element('theme-toggle');
  const sunIcon = element('theme-icon-sun');
  const moonIcon = element('theme-icon-moon');

  // Determinar tema inicial
  const savedTheme = localStorage.getItem('theme');
  const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;

  let currentTheme = 'light';
  if (savedTheme) {
    currentTheme = savedTheme;
  } else if (systemPrefersDark) {
    currentTheme = 'dark';
  }

  // Aplicar tema
  applyTheme(currentTheme);

  // Evento click
  themeToggleBtn.addEventListener('click', () => {
    const nextTheme = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(nextTheme);
  });

  function applyTheme(theme: string) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);

    if (theme === 'dark') {
      sunIcon.style.display = 'block';
      moonIcon.style.display = 'none';
    } else {
      sunIcon.style.display = 'none';
      moonIcon.style.display = 'block';
    }
  }
}

// --- MODO PRIVADO ---
function initPrivateMode() {
  const checkbox = input('private-mode-checkbox');

  // Cargar estado inicial (por defecto activo)
  checkbox.checked = true;
  document.body.classList.add('private-mode-active');

  checkbox.addEventListener('change', () => {
    if (checkbox.checked) {
      document.body.classList.add('private-mode-active');
    } else {
      document.body.classList.remove('private-mode-active');
    }
  });
}

// --- COLLAPSIBLE SIDEBAR ---
function initSidebarCollapse() {
  const logoToggle = document.getElementById('sidebar-logo-toggle');
  const appContainer = document.getElementById('app-container');
  if (!logoToggle || !appContainer) return;

  // Load initial collapsed state from localStorage
  const isCollapsed = localStorage.getItem('sidebar_collapsed') === 'true';
  if (isCollapsed) {
    appContainer.classList.add('collapsed-sidebar');
    logoToggle.title = 'Expandir Menú';
  } else {
    appContainer.classList.remove('collapsed-sidebar');
    logoToggle.title = 'Contraer Menú';
  }

  logoToggle.addEventListener('click', () => {
    // Only toggle if on desktop (width >= 1024px)
    if (window.innerWidth < 1024) return;

    const currentlyCollapsed = appContainer.classList.toggle('collapsed-sidebar');
    logoToggle.title = currentlyCollapsed ? 'Expandir Menú' : 'Contraer Menú';
    localStorage.setItem('sidebar_collapsed', String(currentlyCollapsed));
  });
}
