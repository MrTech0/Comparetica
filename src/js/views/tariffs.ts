import {
  getComercializadoras,
  addComercializadora,
  deleteComercializadora,
  getTarifasLuz,
  deleteTarifaLuz,
  getTarifasGas,
  deleteTarifaGas,
} from '../db.js';
import type { Comercializadora } from '../data/suppliers.ts';
import { showToast, showConfirm } from '../ui.js';
import { element, input, escapeHtml } from '../utils/forms.ts';
import { setupForms } from './tariffs/forms.ts';
import { setupTable } from './tariffs/table.ts';

const views = new WeakMap<HTMLElement, () => Promise<void>>();

export async function initTariffsView() {
  const root = element('dialog-light-form');
  let load = views.get(root);
  if (!load) {
    setupTabs();
    const light = setupTable('light', getTarifasLuz, deleteTarifaLuz);
    const gas = setupTable('gas', getTarifasGas, deleteTarifaGas);
    setupForms({ light, gas });
    load = async () => {
      await Promise.all([loadSuppliers(), light(), gas()]);
    };
    setupSuppliers(load);
    views.set(root, load);
  }
  await load();
}

function setupTabs() {
  const tabs = ['comercializadoras', 'luz', 'gas'];
  for (const name of tabs)
    element('tab-btn-' + name).addEventListener('click', () => {
      for (const tab of tabs) {
        element('tab-btn-' + tab).classList.toggle('active', name === tab);
        element('panel-' + tab).style.display = name === tab ? 'block' : 'none';
      }
    });
}

function setupSuppliers(reload: () => Promise<void>) {
  const add = element<HTMLButtonElement>('add-comercializadora-btn');
  const name = input('new-comercializadora-name');
  add.addEventListener('click', async event => {
    event.preventDefault();
    if (add.disabled || !name.value.trim()) return;
    add.disabled = true;
    try {
      await addComercializadora(name.value);
      name.value = '';
      await loadSuppliers();
    } catch (error) {
      showToast('Error al guardar la comercializadora. Asegúrese de que el nombre sea único.', 'error');
      console.error(error);
    } finally {
      add.disabled = false;
    }
  });
  const body = document.querySelector<HTMLTableSectionElement>('#table-comercializadoras tbody')!;
  body.addEventListener('click', async event => {
    if (!(event.target instanceof Element)) return;
    const btn = event.target.closest<HTMLButtonElement>('.btn-delete');
    if (
      !btn ||
      btn.disabled ||
      !(await showConfirm(
        '¿Está seguro de eliminar esta comercializadora? Se borrarán todas sus tarifas asociadas.',
        'Eliminar Comercializadora',
      ))
    )
      return;
    btn.disabled = true;
    try {
      await deleteComercializadora(Number(btn.dataset.id));
      await reload();
    } catch (error) {
      btn.disabled = false;
      showToast('No se pudo eliminar la comercializadora.', 'error');
      console.error(error);
    }
  });
}

function selectors(list: Comercializadora[]) {
  const options = list.map(c => `<option value="${c.id}">${escapeHtml(c.nombre)}</option>`).join('');
  for (const kind of ['light', 'gas']) {
    const select = element<HTMLSelectElement>('dialog-' + kind + '-com');
    const before = select.value;
    select.innerHTML = options || '<option value="">-- Sin comercializadoras --</option>';
    if (list.some(c => String(c.id) === before)) select.value = before;
  }
}
export async function updateComercializadorasSelectors() {
  try {
    selectors(await getComercializadoras());
  } catch (error) {
    console.error('Error al actualizar selectores de comercializadoras:', error);
  }
}

async function loadSuppliers() {
  const tbody = document.querySelector<HTMLTableSectionElement>('#table-comercializadoras tbody')!;
  try {
    const list = await getComercializadoras();
    selectors(list);
    tbody.innerHTML = list.length
      ? ''
      : '<tr><td colspan="4" class="text-muted">No hay comercializadoras registradas.</td></tr>';
    list.forEach(c => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${c.id}</td>
        <td><strong>${escapeHtml(c.nombre)}</strong></td>
        <td>${c.creado_en ? new Date(c.creado_en).toLocaleDateString() : '-'}</td>
        <td style="text-align: right;">
          <button class="m3-btn-icon btn-delete" data-id="${c.id}" title="Eliminar comercializadora y sus tarifas">
            <svg viewBox="0 0 24 24"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>
          </button>
        </td>
      `;
      tbody.appendChild(tr);
    });
  } catch (error) {
    tbody.innerHTML = '<tr><td colspan="4" class="text-error">Error al cargar comercializadoras.</td></tr>';
    console.error(error);
  }
}
