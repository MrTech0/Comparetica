// Los controles obligatorios viven en index.html. Si falta uno, fallar al abrir la vista.
export function element<T extends HTMLElement = HTMLElement>(id: string, root: Document = document): T {
  const el = root.getElementById(id);
  if (!el) throw new Error('Falta el control ' + id);
  return el as T;
}
export function child<T extends HTMLElement = HTMLElement>(parent: HTMLElement, selector: string) {
  const control = parent.querySelector<T>(selector);
  if (!control) throw new Error('Falta el control ' + selector);
  return control;
}
export function input(id: string) {
  return element<HTMLInputElement>(id);
}
export function message(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export function onSave(form: HTMLFormElement, save: () => Promise<void>) {
  let writing = false;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (writing) return;
    writing = true;
    const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    const label = submit?.innerText;
    form.inert = true;
    if (submit) {
      submit.disabled = true;
      submit.innerText = 'Guardando…';
    }
    try {
      await save();
    } finally {
      if (submit) {
        submit.disabled = false;
        submit.innerText = label ?? '';
      }
      form.inert = false;
      writing = false;
    }
  });
}

export function escapeHtml(str: string | null | undefined) {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
