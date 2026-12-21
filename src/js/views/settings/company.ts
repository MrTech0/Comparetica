import { getCompanyConfig, saveCompanyConfig, getCompanyLogo, deleteCompanyLogo } from '../../db.ts';
import { createLogoSelection } from '../../utils/logo.ts';
import { checkedFileBytes, setupFileDropzone } from '../../utils/file_drop.ts';
import { invoke } from '../../ipc.ts';
import { showToast, showConfirm } from '../../ui.ts';
import { bindCompanyFields, optionalInput, persistLogo, validContact } from './contact.ts';
import { loadParameters } from './parameters.ts';

const editors = new WeakMap<Document, ReturnType<typeof createCompanyEditor>>();

function companyEditor() {
  let editor = editors.get(document);
  if (!editor) {
    editor = createCompanyEditor();
    editors.set(document, editor);
  }
  return editor;
}

function createCompanyEditor() {
  const form = document.getElementById('settings-company-form');
  const submitBtn = form?.querySelector<HTMLButtonElement>('button[type="submit"]');
  const logoInput = optionalInput('settings-company-logo');
  const clearLogoBtn = document.getElementById('settings-company-logo-clear-btn') as HTMLButtonElement | null;
  const fields = bindCompanyFields();
  let latestLoad = 0;
  let loaded = false;
  let busy = false;

  function updateSubmit() {
    if (submitBtn) submitBtn.disabled = busy || !loaded;
  }

  function setBusy(value: boolean) {
    busy = value;
    if (logoInput) logoInput.disabled = value;
    if (clearLogoBtn) clearLogoBtn.disabled = value;
    updateSubmit();
  }

  async function refresh() {
    const request = ++latestLoad;
    loaded = false;
    updateSubmit();
    const [config, logo] = await Promise.allSettled([getCompanyConfig(), getCompanyLogo()]);

    // Entrar en Ajustes y abrir Consultora pueden lanzar dos lecturas seguidas.
    if (request === latestLoad) {
      if (config.status === 'fulfilled') {
        fields.display(config.value);
        loaded = true;
      } else {
        console.error('Error al cargar company_config:', config.reason);
        showToast('No se pudieron cargar los datos. Vuelve a abrir Consultora antes de guardar.', 'error');
      }
      if (logo.status === 'fulfilled') displayLogo(logo.value);
      else showToast('No se pudo cargar el logotipo. Vuelve a abrir Consultora para reintentar.', 'warning');
      updateSubmit();
    }

    return {
      config: config.status === 'fulfilled' ? config.value : {},
      logo: logo.status === 'fulfilled' ? logo.value : null,
    };
  }

  return { form, submitBtn, fields, logoInput, clearLogoBtn, setBusy, refresh };
}

export async function setupCompanySettings() {
  const { form, submitBtn, fields, logoInput, clearLogoBtn, setBusy } = companyEditor();
  if (!form || !submitBtn) return;
  const logoDropzone = document.getElementById('settings-company-logo-dropzone');

  const logoSelection = createLogoSelection(logoInput, showToast);
  logoInput?.addEventListener('change', () => !logoInput.disabled && logoSelection.select());
  const dropzoneReady = setupFileDropzone(logoDropzone, {
    onFile: file => !logoInput?.disabled && logoSelection.select(file, true),
    onPaths: async paths => {
      if (logoInput?.disabled) return;
      const path = paths[0];
      const name = path.split(/[/\\]/).pop() ?? '';
      if (!logoSelection.validate({ name })) return;
      await logoSelection.select(
        invoke('read_dropped_logo_file', { path })
          .then(bytes => new File([checkedFileBytes(bytes)], name))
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
    if (submitBtn.disabled) return;

    if (!validContact('settings-company')) return;
    const changes = fields.snapshot();
    try {
      setBusy(true);
      submitBtn.innerText = 'Guardando...';

      const { ok, logo } = await logoSelection.ready();
      if (!ok) return;

      await saveCompanyConfig(changes.data);
      if (logo) await persistLogo(logo);

      changes.markSaved();

      showToast('Configuración de la consultora guardada correctamente.', 'success');
      await refreshCompanySettings();
    } catch (error) {
      console.error('Error al guardar la configuración de la consultora:', error);
      showToast('Error al guardar los datos de configuración.', 'error');
    } finally {
      submitBtn.innerText = 'Guardar Datos de Consultora';
      setBusy(false);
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

      setBusy(true);
      logoSelection.clear();
      try {
        await deleteCompanyLogo();
        showToast('Logotipo eliminado con éxito. Ahora se usará el icono por defecto.', 'success');
        await refreshCompanySettings();
      } catch (error) {
        console.error('Error al eliminar el logotipo:', error);
        showToast('Error al eliminar el logotipo personalizado.', 'error');
      } finally {
        setBusy(false);
      }
    });
  }
  await Promise.all([loadSettings(), dropzoneReady]);
}

export function refreshCompanySettings() {
  return companyEditor().refresh();
}

function displayLogo(logoDataUri: string | null) {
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
}

export async function loadSettings() {
  const company = await refreshCompanySettings();
  return { ...company, ...(await loadParameters()) };
}
