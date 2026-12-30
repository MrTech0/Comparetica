import { getAgentes, getClienteResumenPorId, getPuntosSuministroByCliente, saveClienteConPuntos } from '../../db.ts';
import { initCustomSelects } from '../../components/custom_select.ts';
import { showToast } from '../../ui.ts';
import { isValidSpanishId, normalizeCups, normalizeDocument } from '../../utils/validators.ts';
import { element, input, onSave, message, escapeHtml } from '../../utils/forms.ts';
import { getClientSupplyError, isSupplyEnergy, type EntradaSuministro } from '../../domain/supplies.ts';
import type { Cliente } from '../../domain/clients.ts';
function setupCupsManager() {
  const addBtn = document.getElementById('btn-add-cups-row');
  if (addBtn && !addBtn.dataset.listenerAdded) {
    addBtn.addEventListener('click', () => {
      addCupsRow('', '', 'LUZ');
    });
    addBtn.dataset.listenerAdded = 'true';
  }
}

function clearCupsContainer() {
  const container = document.getElementById('client-cups-container');
  if (container) container.innerHTML = '';
}

function addCupsRow(cups = '', alias = '', energy = 'LUZ') {
  const container = document.getElementById('client-cups-container');
  if (!container) return;

  const normalizedVal = normalizeCups(cups);

  const row = document.createElement('div');
  row.className = 'cups-item-row';
  row.style.cssText = 'display: flex; gap: 10px; align-items: center; margin-bottom: 6px;';

  row.innerHTML = `
    <input type="text" class="m3-input client-cups-input" placeholder="CUPS (ES0021...) *" value="${escapeHtml(normalizedVal)}" maxlength="22" required style="flex: 2.2; text-transform: uppercase; font-family: monospace; font-size: 13px; height: 40px;" />
    <input type="text" class="m3-input client-cups-alias" placeholder="Ubicación / Alias (ej. Tienda Centro)" value="${escapeHtml(alias)}" style="flex: 1.8; font-size: 13px; height: 40px;" />
    <select class="m3-input m3-select m3-select-sm client-cups-type" style="width: 110px;">
      <option value="LUZ" ${energy === 'GAS' ? '' : 'selected'}>⚡ Luz</option>
      <option value="GAS" ${energy === 'GAS' ? 'selected' : ''}>🔥 Gas</option>
    </select>
    <button type="button" class="m3-btn-icon btn-remove-cups-row" title="Eliminar este CUPS" style="color: var(--color-error); width: 40px; height: 40px; display: flex; align-items: center; justify-content: center; border-radius: var(--radius-sm); border: 1px solid var(--color-outline-variant); background-color: var(--color-surface); flex-shrink: 0;">
      <svg viewBox="0 0 24 24" style="width: 18px; height: 18px; fill: currentColor;"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
    </button>
  `;

  const cupsInput = row.querySelector<HTMLInputElement>('.client-cups-input')!;
  cupsInput.addEventListener('input', () => {
    cupsInput.value = normalizeCups(cupsInput.value);
  });

  row.querySelector('.btn-remove-cups-row')!.addEventListener('click', () => {
    const totalRows = container.querySelectorAll('.cups-item-row').length;
    if (totalRows > 1) {
      row.remove();
    } else {
      showToast('Un cliente debe tener al menos un punto de suministro (CUPS).', 'warning');
    }
  });

  container.appendChild(row);

  // Inicializar componentes m3-custom-select dinámicos
  initCustomSelects();
}

function getCupsRowsData(notes: Map<string, string>) {
  const container = document.getElementById('client-cups-container');
  if (!container) return [];

  const rows = container.querySelectorAll('.cups-item-row');
  const result: EntradaSuministro[] = [];

  rows.forEach(r => {
    const rawCups = r.querySelector<HTMLInputElement>('.client-cups-input')?.value || '';
    const cups = normalizeCups(rawCups);
    const alias = r.querySelector<HTMLInputElement>('.client-cups-alias')?.value?.trim() || 'Principal';
    const energy = r.querySelector<HTMLSelectElement>('.client-cups-type')?.value || '';

    if (!isSupplyEnergy(energy)) throw new Error('Indica si el suministro es de luz o gas.');
    if (cups !== '') {
      result.push({ cups, direccionAlias: alias, tipoEnergia: energy, notas: notes.get(cups) });
    }
  });

  return result;
}

export function createClientForm(refresh: (first: boolean) => Promise<void>) {
  setupCupsManager();
  const dialog = element('dialog-client');
  const form = element<HTMLFormElement>('dialog-client-form');
  const agent = element<HTMLSelectElement>('dialog-client-agent');
  const status = element<HTMLSelectElement>('dialog-client-estado');
  const notes = new Map<string, string>();
  let editing: Cliente | undefined;
  let revision = 0;
  const close = () => {
    revision++;
    editing = undefined;
    dialog.classList.remove('active');
    notes.clear();
    form.reset();
  };
  async function open(client?: Cliente) {
    if (form.inert) return;
    const request = ++revision;
    try {
      const [agents, points] = await Promise.all([
        getAgentes(),
        client ? getPuntosSuministroByCliente(client.id) : Promise.resolve([]),
      ]);
      if (revision !== request) return;
      if (client && !(await getClienteResumenPorId(client.id, { soloActivos: false }))) {
        throw new Error('La ficha seleccionada ya no está disponible.');
      }
      if (revision !== request) return;
      editing = client;
      form.reset();
      element('dialog-client-title').innerText = client ? 'Editar Cliente' : 'Registrar Cliente';
      input('dialog-client-id').value = client ? String(client.id) : '';
      input('dialog-client-name').value = client?.nombre_empresa ?? '';
      input('dialog-client-cif').value = client?.cif ?? '';
      input('dialog-client-rep').value = client?.representante ?? '';
      input('dialog-client-email').value = client?.email ?? '';
      element('dialog-client-estado-group').style.display = client ? 'block' : 'none';
      status.value = client?.estado ?? 'activo';
      status.dispatchEvent(new Event('change'));
      const options = agents.filter(a => a.activo || a.id === client?.agente_id);
      agent.replaceChildren(new Option('-- Seleccionar Agente Comercial --', ''));
      for (const a of options) agent.add(new Option(a.nombre + (a.activo ? '' : ' (Inactivo)'), String(a.id)));
      agent.value = client?.agente_id ? String(client.agente_id) : options.length === 1 ? String(options[0].id) : '';
      agent.dispatchEvent(new Event('change'));
      clearCupsContainer();
      notes.clear();
      if (!points.length) addCupsRow(client?.cups ?? '', 'Principal');
      for (const point of points) {
        if (point.notas) notes.set(normalizeCups(point.cups), point.notas);
        addCupsRow(point.cups, point.direccion_alias || 'Principal', point.tipo_energia || 'LUZ');
      }
      dialog.classList.add('active');
    } catch (error) {
      if (revision === request)
        showToast('No se pudo cargar la ficha completa con sus suministros. ' + message(error), 'error');
    }
  }
  element('open-client-dialog-btn').addEventListener('click', () => open());
  element('dialog-client-close').addEventListener('click', () => {
    if (!form.inert) close();
  });
  onSave(form, async () => {
    if (!dialog.classList.contains('active')) return;
    const nombre = input('dialog-client-name').value.trim();
    const cif = normalizeDocument(input('dialog-client-cif').value);
    const agenteId = Number(agent.value);
    if (!nombre) return showToast('Escribe el nombre del cliente.', 'error');
    if (!agenteId) return showToast('Selecciona un agente comercial para el cliente.', 'error');
    if (!isValidSpanishId(cif)) return showToast('El DNI / CIF introducido no es válido.', 'error');
    const id = editing?.id;
    try {
      const puntos = getCupsRowsData(notes);
      const problem = getClientSupplyError(puntos);
      if (problem) return showToast(problem, 'error');
      const state = status.value;
      const change = editing && state !== (editing.estado ?? 'activo') && (state === 'activo' || state === 'inactivo');
      await saveClienteConPuntos({
        id,
        nombre,
        cif,
        agenteId,
        puntos,
        representante: input('dialog-client-rep').value.trim(),
        email: input('dialog-client-email').value.trim(),
        estado: change ? state : undefined,
      });
    } catch (error) {
      const reason = message(error);
      showToast(
        reason.includes('UNIQUE constraint failed: clientes.cif')
          ? 'Ya existe un cliente con ese DNI / CIF.'
          : 'Error al guardar cliente. ' + reason,
        'error',
      );
      return;
    }
    close();
    showToast(
      id ? 'Cliente y sus puntos de suministro actualizados.' : 'Cliente y sus puntos de suministro registrados.',
      'success',
    );
    await refresh(!id);
  });
  return open;
}
