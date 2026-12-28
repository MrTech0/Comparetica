import { importClientesBatch } from './db.ts';
import { refreshRenewals } from './views/renewals.ts';
import { invoke } from './ipc.ts';
import { checkedFileBytes, setupFileDropzone } from './utils/file_drop.ts';
import { showToast } from './ui.ts';
import { autoMatchColumns, mapRecords, type Mapping } from './csv/mapping.ts';
import { decodeCsv, parseCSVText, type CsvData } from './csv/parser.ts';
import { renderMappingUI } from './csv/preview.ts';

const initialized = new WeakSet<HTMLElement>();
export async function initCsvImporter() {
  const get = (id: string) => document.getElementById(id);
  const input = get('csv-file-input') as HTMLInputElement | null;
  const zone = get('csv-dropzone');
  const submit = get('btn-csv-process-import') as HTMLButtonElement | null;
  if (!input || !zone || !submit || initialized.has(zone)) return;
  initialized.add(zone);
  const update = get('csv-duplicate-update') as HTMLInputElement | null;
  const encoding = get('dialog-csv-encoding');
  const invalid = get('dialog-csv-encoding-invalid');
  const progress = get('csv-progress-container');
  const status = get('csv-progress-status');
  const percent = get('csv-progress-percent');
  const bar = get('csv-progress-bar');
  const step1 = get('csv-step-1');
  const step2 = get('csv-step-2');
  const reset = get('btn-csv-reset') as HTMLButtonElement | null;
  let revision = 0;
  let writing = false;
  let pending: { text: string; name: string } | null = null;
  let current: { data: CsvData; mapping: Mapping } | null = null;

  const clear = () => {
    revision++;
    pending = null;
    current = null;
    input.value = '';
    encoding?.classList.remove('active');
    invalid?.classList.remove('active');
    progress?.classList.add('hidden');
    const info = get('csv-file-info');
    if (info) info.textContent = '';
    for (const id of ['csv-mapping-rows', 'csv-preview-thead', 'csv-preview-tbody']) {
      const element = get(id);
      if (element) element.innerHTML = '';
    }
    if (status) status.textContent = 'Procesando importación...';
    if (percent) percent.textContent = '0%';
    if (bar) bar.style.width = '0%';
    if (update) update.checked = false;
    step1?.classList.remove('hidden');
    step2?.classList.add('hidden');
    get('csv-step-3')?.classList.add('hidden');
  };
  const restart = () => {
    if (!writing) clear();
  };
  const preview = (text: string, name: string) => {
    try {
      const data = parseCSVText(text);
      if (!data.headers.length || !data.rows.length)
        throw new Error('El archivo CSV está vacío o no tiene un formato válido.');
      const mapping = autoMatchColumns(data.headers);
      renderMappingUI(data, mapping);
      current = { data, mapping };
      const info = get('csv-file-info');
      if (info)
        info.textContent = '📄 ' + name + ' (' + data.rows.length.toLocaleString('es-ES') + ' filas encontradas)';
      step1?.classList.add('hidden');
      step2?.classList.remove('hidden');
    } catch (error) {
      clear();
      showToast(error instanceof Error ? error.message : String(error), 'error');
    }
  };
  const inspect = (request: number, name: string, bytes: Uint8Array) => {
    if (request !== revision || writing) return;
    const result = decodeCsv(bytes);
    if (!result) {
      input.value = '';
      invalid?.classList.add('active');
      return;
    }
    if (!result.confirm) return preview(result.text, name);
    pending = { text: result.text, name };
    const file = get('dialog-csv-encoding-file');
    if (file) file.textContent = '📄 Archivo: ' + name + ' (' + (bytes.byteLength / 1024).toFixed(1) + ' KB)';
    encoding?.classList.add('active');
  };
  const readError = (request: number) => {
    if (request !== revision) return;
    clear();
    showToast('Error al leer el archivo CSV. Vuelve a seleccionarlo.', 'error');
  };
  const load = (source: File | string): void | Promise<void> => {
    if (writing || current) return;
    const request = ++revision;
    const name = typeof source === 'string' ? source.split(/[/\\]/).pop() || '' : source.name;
    pending = null;
    encoding?.classList.remove('active');
    invalid?.classList.remove('active');
    if (!/\.(csv|txt)$/i.test(name)) {
      input.value = '';
      showToast('Selecciona un archivo en formato CSV o TXT.', 'error');
      return;
    }
    if (typeof source === 'string') {
      return invoke('read_text_file', { path: source })
        .then(bytes => inspect(request, name, checkedFileBytes(bytes)))
        .catch(() => readError(request));
    }
    const reader = new FileReader();
    reader.onload = e => {
      const result = e.target?.result;
      if (!result || typeof result === 'string') return readError(request);
      inspect(request, name, new Uint8Array(result));
    };
    reader.onerror = reader.onabort = () => readError(request);
    reader.readAsArrayBuffer(source);
  };
  get('btn-csv-encoding-cancel')?.addEventListener('click', restart);
  get('btn-csv-encoding-invalid-close')?.addEventListener('click', restart);
  get('btn-csv-encoding-convert')?.addEventListener('click', () => {
    if (!pending || writing) return;
    const { text, name } = pending;
    pending = null;
    encoding?.classList.remove('active');
    preview(text, name);
  });
  reset?.addEventListener('click', restart);
  get('btn-csv-restart')?.addEventListener('click', restart);
  get('btn-select-csv-file')?.addEventListener('click', () => input.click());
  input.addEventListener('change', e => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (file) load(file);
  });
  submit.addEventListener('click', async () => {
    if (!current || writing) return;
    const label = submit.innerHTML;
    writing = true;
    submit.disabled = true;
    if (reset) reset.disabled = true;
    if (update) update.disabled = true;
    const mapping = get('csv-mapping-rows');
    if (mapping) mapping.inert = true;
    let hasContracts = false;
    try {
      const rows = mapRecords(current.data, current.mapping);
      hasContracts = rows.some(row => row.fecha_vencimiento);
      submit.innerHTML = '<span class="spinner-sm"></span> Guardando…';
      progress?.classList.remove('hidden');
      if (status) status.textContent = 'Guardando ' + rows.length.toLocaleString('es-ES') + ' registros…';
      if (percent) percent.textContent = '';
      if (bar) bar.style.width = '0%';
      const summary = await importClientesBatch(rows, update?.checked ?? false);
      clear();
      if (!summary) {
        showToast(
          'No se pudo verificar el recuento de la importación. Revisa los clientes antes de repetirla.',
          'warning',
        );
      } else {
        const { added, updated, skipped } = summary;
        showToast(
          'Importación completada: ' +
            added.toLocaleString('es-ES') +
            ' creados, ' +
            updated.toLocaleString('es-ES') +
            ' actualizados, ' +
            skipped.toLocaleString('es-ES') +
            ' omitidos.',
          'success',
        );
      }
    } catch (error) {
      progress?.classList.add('hidden');
      showToast('Error durante la importación: ' + (error instanceof Error ? error.message : String(error)), 'error');
      return;
    } finally {
      writing = false;
      submit.disabled = false;
      if (reset) reset.disabled = false;
      if (update) update.disabled = false;
      if (mapping) mapping.inert = false;
      submit.innerHTML = label;
    }
    if (hasContracts) await refreshRenewals();
  });
  await setupFileDropzone(zone, { onFile: load, onPaths: paths => load(paths[0]) });
}
