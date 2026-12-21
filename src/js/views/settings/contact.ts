import type { Company } from '../../domain/company.ts';
import { saveCompanyLogo } from '../../db.ts';
import { getTauri, invoke } from '../../ipc.ts';
import type { optimizeSvgLogo } from '../../utils/logo.ts';
import { showToast } from '../../ui.ts';

const fields = {
  name: 'consultora_nombre',
  street: 'consultora_calle',
  number: 'consultora_numero',
  cp: 'consultora_cp',
  city: 'consultora_ciudad',
  province: 'consultora_provincia',
  web: 'consultora_web',
  email: 'consultora_email',
  phone: 'consultora_telefono',
} as const satisfies Record<string, keyof Company>;

const previousContact: Partial<Record<keyof Company, keyof Company>> = {
  consultora_nombre: 'name',
  consultora_telefono: 'phone',
  consultora_email: 'email',
};

export function optionalInput(id: string) {
  return document.getElementById(id) as HTMLInputElement | null;
}

// El evento input también registra un borrado que deja un campo inicialmente vacío.
export function bindCompanyFields() {
  const edited = new Set<HTMLInputElement>();
  let loaded: Company = {};
  const inputs = Object.entries(fields).map(([suffix, key]) => {
    const input = optionalInput('settings-company-' + suffix);
    if (input) input.addEventListener('input', () => edited.add(input));
    return { input, key, previous: previousContact[key] };
  });

  function display(data: Company) {
    loaded = data;
    for (const { input, key, previous } of inputs) {
      if (input && !edited.has(input)) input.value = data[key] ?? (previous && data[previous]) ?? '';
    }
  }

  function snapshot() {
    const submitted = Array.from(edited, input => ({ input, value: input.value }));
    const data = readCompany('settings');
    // Evitar que el certificado recupere un contacto borrado por su clave anterior.
    for (const { key, previous } of inputs) {
      if (previous && Object.hasOwn(loaded, previous)) data[previous] = data[key];
    }
    return {
      data,
      markSaved() {
        // Durante la escritura en SQLite el usuario puede seguir editando.
        for (const { input, value } of submitted) {
          if (input.value === value) edited.delete(input);
        }
      },
    };
  }

  return { display, snapshot };
}

export function readCompany(view: 'wizard' | 'settings') {
  const data: Company = {};
  for (const [suffix, key] of Object.entries(fields)) {
    data[key] = optionalInput(view + '-company-' + suffix)?.value.trim() ?? '';
  }
  return data;
}

export function validContact(prefix: 'wizard-agent' | 'wizard-company' | 'settings-company') {
  const agent = prefix === 'wizard-agent';
  const name = optionalInput(prefix + '-name');
  const phone = optionalInput(prefix + '-phone');
  const email = optionalInput(prefix + '-email');
  function invalid(field: HTMLInputElement | null, message: string) {
    showToast(message, 'error');
    field?.focus();
    return false;
  }
  if (!name?.value.trim())
    return invalid(
      name,
      agent
        ? 'El Nombre y Apellidos del Comercial Principal es obligatorio.'
        : 'El Nombre de la Consultora es obligatorio.',
    );
  if (email?.value.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim()))
    return invalid(email, 'El formato del correo electrónico no es válido.');
  if (phone?.value.trim() && !/^\+?[0-9\s-]{9,15}$/.test(phone.value.trim()))
    return invalid(phone, 'El formato del teléfono no es válido (debe tener entre 9 y 15 dígitos).');
  return true;
}

export async function persistLogo(logo: Awaited<ReturnType<typeof optimizeSvgLogo>>) {
  if (getTauri()?.core) await invoke('save_company_logo', { base64Data: logo.base64Data, extension: logo.extension });
  await saveCompanyLogo(logo.dataUri);
}
