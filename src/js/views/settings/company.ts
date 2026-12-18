import { getCompanyConfig, saveCompanyConfig, getCompanyLogo, deleteCompanyLogo } from '../../db.js';
import { createLogoSelection } from '../../utils/logo.ts';
import { setupFileDropzone } from '../../utils/file_drop.ts';
import { invoke } from '../../ipc.ts';
import { showToast, showConfirm } from '../../ui.js';
import { displayCompany, optionalInput, persistLogo, readCompany, validContact } from './contact.ts';
import { loadParameters } from './parameters.ts';
import type { Company } from '../../domain/company.ts';

export async function setupCompanySettings() {
  const form = document.getElementById('settings-company-form');
  const logoInput = optionalInput('settings-company-logo');
  const logoDropzone = document.getElementById('settings-company-logo-dropzone');
  const clearLogoBtn = document.getElementById('settings-company-logo-clear-btn') as HTMLButtonElement | null;

  if (!form) return;

  const submitBtn = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (!submitBtn) return;
  const setLogoBusy = (busy: boolean) => {
    if (logoInput) logoInput.disabled = busy;
    if (clearLogoBtn) clearLogoBtn.disabled = busy;
    if (submitBtn) submitBtn.disabled = busy;
  };

  // Cargar datos actuales
  await loadSettings();

  const logoSelection = createLogoSelection(logoInput, showToast);
  logoInput?.addEventListener('change', () => !logoInput.disabled && logoSelection.select());
  await setupFileDropzone(logoDropzone, {
    onFile: file => !logoInput?.disabled && logoSelection.select(file, true),
    onPaths: async paths => {
      if (logoInput?.disabled) return;
      const path = paths[0];
      const name = path.split(/[/\\]/).pop() ?? '';
      if (!logoSelection.validate({ name })) return;
      await logoSelection.select(
        invoke('read_dropped_logo_file', { path })
          .then(bytes => new File([new Uint8Array(bytes)], name))
          .catch(() => {
            throw new Error('Error al leer el logotipo arrastrado. El archivo se ha retirado del campo.');
          }),
        true,
      );
    },
  });

  // Escuchar envío del formulario
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (submitBtn?.disabled) return;

    if (!validContact('settings-company')) return;
    const configData = readCompany('settings');
    try {
      setLogoBusy(true);
      submitBtn.innerText = 'Guardando...';

      const { ok, logo } = await logoSelection.ready();
      if (!ok) return;

      // 1. Guardar Configuración de Texto
      await saveCompanyConfig(configData);

      if (logo) await persistLogo(logo);

      showToast('Configuración de la consultora guardada correctamente.', 'success');
      await refreshCompanySettings();
    } catch (error) {
      console.error('Error al guardar la configuración de la consultora:', error);
      showToast('Error al guardar los datos de configuración.', 'error');
    } finally {
      if (submitBtn) {
        submitBtn.innerText = 'Guardar Datos de Consultora';
      }
      setLogoBusy(false);
    }
  });

  // Limpiar logotipo personalizado
  if (clearLogoBtn) {
    clearLogoBtn.addEventListener('click', async () => {
      if (clearLogoBtn.disabled) return;
      if (
        !(await showConfirm(
          '¿Estás seguro de que deseas eliminar tu logotipo personalizado y usar la bombilla por defecto?',
          'Borrar Logotipo Personalizado',
        ))
      ) {
        return;
      }
      if (clearLogoBtn.disabled) return;

      setLogoBusy(true);
      logoSelection.clear();
      try {
        await deleteCompanyLogo();
        showToast('Logotipo eliminado con éxito. Ahora se usará el icono por defecto.', 'success');
        await refreshCompanySettings();
      } catch (error) {
        console.error('Error al eliminar el logotipo:', error);
        showToast('Error al eliminar el logotipo personalizado.', 'error');
      } finally {
        setLogoBusy(false);
      }
    });
  }
}

export async function refreshCompanySettings() {
  let config: Company = {};
  let logoDataUri: string | null = null;
  try {
    config = await getCompanyConfig();
  } catch (e) {
    console.error('Error al cargar company_config:', e);
  }

  try {
    logoDataUri = await getCompanyLogo();
  } catch (e) {
    console.error('Error al cargar company_logo:', e);
  }

  displayCompany(config);
  // Pintar preview de logo
  const logoPreview = document.getElementById('settings-company-logo-preview');
  if (logoPreview) {
    if (logoDataUri) {
      const image = document.createElement('img');
      image.src = logoDataUri;
      image.style.width = '100%';
      image.style.height = '100%';
      image.style.objectFit = 'contain';
      logoPreview.replaceChildren(image);
    } else {
      logoPreview.innerHTML = `<span class="text-muted" style="font-size: 9px; text-align: center; padding: 4px;">Bombilla (Defecto)</span>`;
    }
  }

  return { config, logo: logoDataUri };
}

export async function loadSettings() {
  const company = await refreshCompanySettings();
  return { ...company, ...(await loadParameters()) };
}
