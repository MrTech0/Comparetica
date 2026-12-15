import { getClientes, getPuntosSuministroByCliente } from '../../db.js';
import { normalizeCups } from '../../utils/validators.ts';
import { hasRegisteredSupply, normalizeSupplyPoints, renewalEnergy } from '../../domain/supplies.ts';
import { showToast } from '../../ui.js';

async function resolveClient(record, data) {
  const clients = await getClientes({ soloActivos: true });
  if (Object.hasOwn(data, 'clientId')) {
    return clients.find(client => client.id === data.clientId);
  }
  // Solo para comparativas antiguas sin identificador. No elegir por el orden de las fichas.
  const name = record.cliente_nombre?.trim().toLowerCase();
  const matches = clients.filter(c => name && c.nombre_empresa?.trim().toLowerCase() === name);
  if (matches.length < 2) return matches[0];
  const cups = normalizeCups(record.cliente_cups);
  const energy = renewalEnergy(record.tipo_energia);
  const checks = await Promise.all(
    matches.map(async client => {
      const points = await getPuntosSuministroByCliente(client.id);
      return energy
        ? hasRegisteredSupply(points, cups, energy)
        : normalizeSupplyPoints(points).some(point => point.cups === cups);
    }),
  );
  const compatible = matches.filter((_, index) => checks[index]);
  if (compatible.length === 1) return compatible[0];
}

export function createSupplySelection(document, energyChanged) {
  let renewalSupplyContext = null;
  function setRenewalSelectDisabled(select, disabled) {
    if (!select) return;
    select.disabled = disabled;
    const wrapper = document.getElementById(`custom-select-for-${select.id}`);
    if (wrapper) {
      wrapper.classList.remove('open');
      wrapper.style.pointerEvents = disabled ? 'none' : '';
      wrapper.setAttribute('aria-disabled', String(disabled));
      wrapper.style.opacity = disabled ? '0.75' : '';
    }
  }

  function setRenewalOptions(select, options, placeholder = '') {
    if (!select) return;
    select.innerHTML = '';
    for (const [value, text] of [...(placeholder ? [['', placeholder]] : []), ...options]) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = text;
      select.appendChild(option);
    }
    select.value = '';
  }

  function renderRenewalSupplyOptions() {
    const context = renewalSupplyContext;
    const energySelect = document.getElementById('manual-ren-tipo');
    const cupsSelect = document.getElementById('manual-ren-cups');
    const help = document.getElementById('manual-ren-supply-help');
    if (!context || !energySelect || !cupsSelect) return;
    const compatible = context.points.filter(
      point =>
        renewalEnergy(point.tipo_energia) === energySelect.value &&
        (!context.locked || point.cups === context.fixedCups),
    );
    setRenewalOptions(
      cupsSelect,
      compatible.map(point => [point.cups, `${point.direccion_alias || 'Principal'} — ${point.cups}`]),
      context.ready
        ? compatible.length
          ? 'Selecciona un punto de suministro'
          : 'Sin puntos de suministro compatibles'
        : 'Selecciona primero un cliente',
    );
    if (compatible.length === 1) cupsSelect.value = compatible[0].cups;
    cupsSelect.title = compatible.find(point => point.cups === cupsSelect.value)?.cups || '';
    cupsSelect.onchange = () => {
      cupsSelect.title = cupsSelect.value;
    };
    setRenewalSelectDisabled(cupsSelect, context.locked || !context.ready || compatible.length === 0);
    if (help) {
      help.textContent = !context.ready
        ? 'Selecciona un cliente para ver sus puntos de suministro registrados.'
        : compatible.length === 0
          ? 'No hay puntos de suministro compatibles. Añádelos o actualízalos en la ficha de Clientes.'
          : context.locked
            ? 'Cliente, tipo y CUPS fijados según el suministro de la comparativa.'
            : 'Elige un punto registrado de este cliente. Para añadir otro CUPS, actualiza su ficha en Clientes.';
    }
  }

  function resetRenewalSupplySelection() {
    renewalSupplyContext = { clientId: null, points: [], ready: false, locked: false };
    const searchInput = document.getElementById('manual-ren-client-search');
    if (searchInput) searchInput.readOnly = false;
    const energySelect = document.getElementById('manual-ren-tipo');
    setRenewalOptions(energySelect, [
      ['Luz', 'Luz'],
      ['Gas', 'Gas'],
    ]);
    if (energySelect) {
      energySelect.value = 'Luz';
      energySelect.onchange = () => {
        if (renewalSupplyContext?.locked) energySelect.value = renewalSupplyContext.fixedEnergy;
        energyChanged();
        renderRenewalSupplyOptions();
      };
    }
    setRenewalSelectDisabled(energySelect, true);
    renderRenewalSupplyOptions();
  }
  async function selectRenewalClient(client, fixedSupply = null) {
    const context = {
      clientId: Number(client.id),
      points: [],
      ready: false,
      locked: Boolean(fixedSupply),
      fixedCups: normalizeCups(fixedSupply?.cups),
    };
    renewalSupplyContext = context;
    const searchInput = document.getElementById('manual-ren-client-search');
    const energySelect = document.getElementById('manual-ren-tipo');
    document.getElementById('manual-ren-client-id').value = String(client.id);
    searchInput.value = client.nombre_empresa;
    searchInput.readOnly = context.locked;
    setRenewalSelectDisabled(energySelect, true);
    renderRenewalSupplyOptions();
    const help = document.getElementById('manual-ren-supply-help');
    if (help) help.textContent = 'Cargando puntos de suministro…';
    try {
      const points = await getPuntosSuministroByCliente(client.id);
      if (renewalSupplyContext !== context) return;
      context.points = normalizeSupplyPoints(Array.isArray(points) ? points : []);
      context.ready = true;
      const energies = ['Luz', 'Gas'].filter(energy =>
        context.points.some(point => renewalEnergy(point.tipo_energia) === energy),
      );
      const previousEnergy = energySelect.value;
      setRenewalOptions(
        energySelect,
        energies.map(energy => [energy, energy]),
      );
      if (context.locked) {
        const point = context.points.find(point => point.cups === context.fixedCups);
        context.fixedEnergy = renewalEnergy(fixedSupply.energy) || renewalEnergy(point?.tipo_energia);
        energySelect.value = context.fixedEnergy || '';
      } else {
        energySelect.value = energies.includes(previousEnergy) ? previousEnergy : energies[0] || '';
      }
      setRenewalSelectDisabled(energySelect, context.locked || energies.length === 0);
      renderRenewalSupplyOptions();
    } catch (err) {
      if (renewalSupplyContext !== context) return;
      if (help) help.textContent = 'No se pudieron cargar los puntos de suministro. Vuelve a seleccionar el cliente.';
      showToast('No se pudieron cargar los puntos de suministro del cliente.', 'error');
      console.error('Error al cargar los puntos de suministro para la renovación:', err);
    }
    return context;
  }

  async function fromHistory(record) {
    const initial = renewalSupplyContext;
    initial.locked = true;
    const input = document.getElementById('manual-ren-client-search');
    const help = document.getElementById('manual-ren-supply-help');
    input.readOnly = true;
    input.value = record.cliente_nombre || '';
    const raw = record.datos_cliente_json;
    const data = typeof raw === 'string' ? JSON.parse(raw) : (raw ?? {});
    const client = await resolveClient(record, data);
    if (initial !== renewalSupplyContext) return;
    if (!client) {
      const message =
        'No se puede identificar una única ficha activa para la comparativa. Revisa el cliente y el CUPS.';
      if (help) help.textContent = message;
      showToast(message, 'error');
      return;
    }
    const selected = await selectRenewalClient(client, { cups: record.cliente_cups, energy: record.tipo_energia });
    if (!selected?.ready || selected !== renewalSupplyContext) return;
    if (!hasRegisteredSupply(selected.points, selected.fixedCups, selected.fixedEnergy)) {
      const message = 'El suministro de la comparativa ya no coincide con los puntos registrados del cliente.';
      if (help) help.textContent = message;
      showToast(message, 'error');
      return;
    }
    const gas = selected.fixedEnergy === 'Gas';
    const snapshot = data.proposedTariffSnapshot;
    const tariffType = snapshot?.tipo_tarifa;
    const offer = tariffType && tariffType.startsWith('RL.') !== gas ? null : snapshot;
    return {
      retailer:
        offer?.comercializadora_nombre ||
        (gas ? record.comercializadora_gas_nombre : record.comercializadora_luz_nombre) ||
        '',
      tariff: offer?.nombre || (gas ? record.tarifa_gas_nombre : record.tarifa_luz_nombre) || '',
    };
  }
  return {
    reset: resetRenewalSupplySelection,
    select: selectRenewalClient,
    fromHistory,
    current: () => renewalSupplyContext,
    clear() {
      renewalSupplyContext = null;
    },
  };
}
