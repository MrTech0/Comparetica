import { loadBackupConfig, selectBackupDirectory } from './backup.ts';
import { ensureInitialAgentFlow, loadAgentsTable } from './agents.ts';
import { needsInitialSetup, saveCompanyConfig, crearAgentePrincipal } from '../db.ts';
import { createLogoSelection } from '../utils/logo.ts';
import { showToast } from '../ui.ts';
import { getTauri, invoke } from '../ipc.ts';
import { optionalInput, persistLogo, readCompany, validContact } from './settings/contact.ts';
import { input, element } from '../utils/forms.ts';

export async function initInitialSetup() {
  let firstRun: boolean;
  try {
    firstRun = await needsInitialSetup();
  } catch {
    showToast('No se pudo comprobar la configuración inicial. Vuelve a abrir la aplicación.', 'error');
    return;
  }
  if (firstRun) await initWizard();
  else await ensureInitialAgentFlow();
}

const initialized = new WeakSet<HTMLElement>();
export async function initWizard() {
  const overlay = document.getElementById('dialog-welcome-wizard');
  const form = document.getElementById('wizard-form');
  if (!overlay || !form || initialized.has(form)) return;
  initialized.add(form);
  const logoInput = optionalInput('wizard-company-logo');
  const selection = createLogoSelection(logoInput, showToast);
  logoInput?.addEventListener('change', () => !logoInput.disabled && selection.select());
  const folder = optionalInput('wizard-backup-path-input');
  const browse = document.getElementById('wizard-backup-browse-btn') as HTMLButtonElement | null;
  const submit = element<HTMLButtonElement>('wizard-submit-btn');
  let parentPath: string | null = null;
  if (folder) {
    try {
      folder.value = getTauri()?.core ? await invoke('preview_backup_directory') : 'Sin ruta local';
    } catch (error) {
      console.error('No se pudo obtener la carpeta predeterminada.', error);
    }
  }
  browse?.addEventListener('click', async () => {
    if (!getTauri()?.core) {
      showToast('La selección de carpetas solo está disponible en la versión de escritorio.', 'info');
      return;
    }
    if (browse.disabled) return;
    browse.disabled = true;
    try {
      const chosen = await selectBackupDirectory();
      if (folder) folder.value = await invoke('preview_backup_directory', { parentPath: chosen });
      parentPath = chosen;
    } catch (error) {
      if (error !== 'Cancelado por el usuario') showToast('Error al seleccionar carpeta: ' + error, 'error');
    } finally {
      browse.disabled = false;
    }
  });

  const steps = [1, 2, 3].map(n => document.getElementById('wizard-step-' + n));
  const titles = [
    'Datos de tu Consultora Energética',
    'Ubicación de Copias de Seguridad',
    'Configuración de Comercial Principal',
  ];
  const chip = document.getElementById('wizard-step-chip'),
    title = document.getElementById('wizard-step-title');
  function show(step: 1 | 2 | 3) {
    steps.forEach((section, i) => {
      if (section) section.style.display = i === step - 1 ? 'block' : 'none';
    });
    if (chip) chip.textContent = 'Paso ' + step + ' de 3';
    if (title) title.textContent = titles[step - 1];
    if (step === 3) optionalInput('wizard-agent-name')?.focus();
  }
  const validCompany = () => validContact('wizard-company') && selection.validate(logoInput?.files?.[0]);
  const next = () => {
    if (validCompany()) show(2);
  };
  document.getElementById('wizard-next-step-btn')?.addEventListener('click', next);
  document.getElementById('wizard-back-step-btn')?.addEventListener('click', () => show(1));
  document.getElementById('wizard-step-2-next-btn')?.addEventListener('click', () => show(3));
  document.getElementById('wizard-step-3-back-btn')?.addEventListener('click', () => show(2));
  overlay.classList.add('active');

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled || browse?.disabled) return;
    if (steps[0] && steps[0].style.display !== 'none') {
      next();
      return;
    }
    if (steps[1] && steps[1].style.display !== 'none') {
      show(3);
      return;
    }
    if (!validCompany()) {
      show(1);
      return;
    }
    if (!validContact('wizard-agent')) return;
    const name = input('wizard-agent-name').value.trim();
    const phone = optionalInput('wizard-agent-phone')?.value.trim() || null;
    const email = optionalInput('wizard-agent-email')?.value.trim() || null;
    const company = readCompany('wizard');
    submit.disabled = true;
    form.inert = true;
    submit.innerText = 'Finalizando...';
    if (logoInput) logoInput.disabled = true;
    try {
      const { ok, logo } = await selection.ready();
      if (!ok) {
        show(1);
        return;
      }
      if (getTauri()?.core) {
        try {
          await invoke('setup_backup_directory', { parentPath });
        } catch (error) {
          show(2);
          if (error === 'Cancelado por el usuario') return;
          throw error;
        }
        await loadBackupConfig();
      }
      await saveCompanyConfig(company);
      if (logo) await persistLogo(logo);
      await crearAgentePrincipal(name, phone, email);
      await loadAgentsTable();
      overlay.classList.remove('active');
      showToast('Configuración inicial completada correctamente.', 'success');
    } catch (error) {
      console.error('Error al guardar la configuración inicial:', error);
      showToast('Error al guardar la configuración: ' + error, 'error');
    } finally {
      submit.disabled = false;
      form.inert = false;
      submit.innerText = 'Finalizar';
      if (logoInput) logoInput.disabled = false;
    }
  });
}
