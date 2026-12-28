import { element } from '../../utils/forms.ts';
import type { createSupplySelection } from './supplies.ts';
import { searchClientes, getComercializadoras, getTarifasLuz, getTarifasGas } from '../../db.ts';

type Suggestion = { nombre_empresa: string; cif: string } | { nombre: string; comercializadora_nombre?: string | null };

function itemFor(document: Document, name: string, detail?: string | null) {
  const item = document.createElement('div');
  item.className = 'renewal-suggestion';
  const label = document.createElement('strong');
  label.textContent = name;
  item.appendChild(label);
  if (detail) {
    const description = document.createElement('small');
    description.textContent = detail;
    item.appendChild(description);
  }
  return item;
}

export function createSuggestions(document: Document, supplies: ReturnType<typeof createSupplySelection>) {
  const get = <T extends HTMLElement = HTMLInputElement>(key: string) => element<T>('manual-ren-' + key, document);
  const company = get('comercializadora');
  const tariff = get('tarifa');
  const energy = get<HTMLSelectElement>('tipo');
  const fields: { input: HTMLInputElement; list: HTMLElement; hide: () => void }[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;

  function connect<T extends Suggestion>(
    key: string,
    search: (text: string) => Promise<T[]>,
    choose: (result: T) => void,
    client = false,
  ) {
    const input = get(key);
    const list = get<HTMLElement>(client ? 'client-suggestions' : key + '-suggestions');
    let revision = 0;
    const hide = () => {
      revision++;
      list.style.display = 'none';
      list.innerHTML = '';
    };
    fields.push({ input, list, hide });
    input.oninput = (): void | Promise<void> => {
      if (input.readOnly) return;
      hide();
      if (client) {
        clearTimeout(timer);
        get('client-id').value = '';
        supplies.reset();
        hideOffers();
      } else if (input === company) hideTariffs();
      const text = input.value.trim();
      if (!text) return;
      const request = revision;
      const context = supplies.current();
      const valid = () =>
        request === revision && context === supplies.current() && !input.readOnly && input.value.trim() === text;
      const load = async () => {
        if (!valid()) return;
        try {
          const results = await search(text);
          if (!valid()) return;
          for (const result of results) {
            const item = itemFor(
              document,
              'nombre_empresa' in result ? result.nombre_empresa : result.nombre,
              'nombre_empresa' in result ? result.cif : result.comercializadora_nombre,
            );
            item.onclick = () => {
              if (!valid()) return;
              hide();
              return choose(result);
            };
            list.appendChild(item);
          }
          if (!results.length && client) {
            const empty = document.createElement('div');
            empty.className = 'renewal-suggestion text-muted';
            empty.textContent = 'Sin clientes coincidentes. Registra el cliente previamente en el apartado Clientes.';
            list.appendChild(empty);
          }
          if (list.children.length) list.style.display = 'block';
        } catch (error) {
          if (valid()) console.error('Error al buscar sugerencias de renovación:', error);
        }
      };
      if (client) timer = setTimeout(load, 150);
      else return load();
    };
    return hide;
  }
  async function tariffs(text: string) {
    const name = company.value.trim().toLowerCase();
    const term = text.toLowerCase();
    const rows = await (energy.value === 'Gas' ? getTarifasGas() : getTarifasLuz());
    const matches = new Map<string, (typeof rows)[number]>();
    for (const row of rows) {
      const retailer = (row.comercializadora_nombre || '').toLowerCase();
      if (name && name !== retailer) continue;
      if (!row.nombre.toLowerCase().includes(term) && !retailer.includes(term)) continue;
      matches.set(JSON.stringify([row.nombre, retailer]), row);
      if (matches.size === 15) break;
    }
    return [...matches.values()];
  }
  connect(
    'client-search',
    text => searchClientes(text, 10),
    client => supplies.select(client),
    true,
  );
  const hideCompanies = connect(
    'comercializadora',
    async text => (await getComercializadoras()).filter(c => c.nombre.toLowerCase().includes(text.toLowerCase())),
    c => {
      company.value = c.nombre;
      hideTariffs();
    },
  );
  const hideTariffs = connect('tarifa', tariffs, t => {
    tariff.value = t.nombre;
    if (t.comercializadora_nombre) company.value = t.comercializadora_nombre;
  });

  function hideOffers() {
    hideCompanies();
    hideTariffs();
  }
  function clear() {
    clearTimeout(timer);
    for (const field of fields) field.hide();
  }
  document.addEventListener('click', event => {
    if (!(event.target instanceof Node)) return;
    for (const { input, list, hide } of fields) {
      if (!input.contains(event.target) && !list.contains(event.target)) hide();
    }
  });
  return { clear, hideTariffs };
}
