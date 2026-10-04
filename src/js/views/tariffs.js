/* src/js/views/tariffs.js */

import {
  getComercializadoras,
  addComercializadora,
  deleteComercializadora,
  getTarifasLuz,
  addTarifaLuz,
  updateTarifaLuz,
  deleteTarifaLuz,
  getTarifasGas,
  addTarifaGas,
  updateTarifaGas,
  deleteTarifaGas,
} from '../db.js';
import { formatPriceDecimals } from '../calculator.js';
import { M3DateRangePicker } from '../components/date_range_picker.js';
import { showToast, showConfirm } from '../ui.js';

let lightDatePicker = null;
let gasDatePicker = null;
const TARIFFS_PAGE_SIZE = 25;
const tariffPagination = {
  luz: { page: 1, totalPages: 1, loading: false },
  gas: { page: 1, totalPages: 1, loading: false },
  comercializadoras: { page: 1, totalPages: 1, loading: false }
};

// ==========================================
// INICIALIZACIÓN DE LA VISTA
// ==========================================
export async function initTariffsView() {
  tariffPagination.luz.page = 1;
  tariffPagination.gas.page = 1;
  tariffPagination.comercializadoras.page = 1;
  setupTabs();
  setupComercializadoras();
  setupTarifasLuz();
  setupTarifasGas();
  setupTariffPagination('luz', loadTarifasLuz);
  setupTariffPagination('gas', loadTarifasGas);
  setupTariffPagination('comercializadoras', loadComercializadoras);

  // Inicializar constructores de tramos
  setupComisionTramosBuilder('dialog-light-tramos-consumo-container', 'dialog-light-add-tramo-consumo-btn', 'kWh');
  setupComisionTramosBuilder('dialog-light-tramos-potencia-container', 'dialog-light-add-tramo-potencia-btn', 'kW');
  setupComisionTramosBuilder('dialog-gas-tramos-consumo-container', 'dialog-gas-add-tramo-consumo-btn', 'kWh');

  // Cargar datos iniciales
  await loadComercializadoras();
  await loadTarifasLuz();
  await loadTarifasGas();
}

function setupTariffPagination(listType, loadTable) {
  for (const [direction, offset] of [['prev', -1], ['next', 1]]) {
    const button = document.getElementById(`btn-${direction}-page-${listType}`);
    if (button.dataset.listenerAdded) continue;
    button.dataset.listenerAdded = 'true';
    button.addEventListener('click', async () => {
      const state = tariffPagination[listType];
      const nextPage = state.page + offset;
      if (state.loading || nextPage < 1 || nextPage > state.totalPages) return;
      state.page = nextPage;
      await loadTable();
    });
  }
}

function setTariffPaginationLoading(listType) {
  tariffPagination[listType].loading = true;
  document.getElementById(`btn-prev-page-${listType}`).disabled = true;
  document.getElementById(`btn-next-page-${listType}`).disabled = true;
}

function paginateTariffs(listType, records) {
  const state = tariffPagination[listType];
  state.totalPages = Math.max(1, Math.ceil(records.length / TARIFFS_PAGE_SIZE));
  state.page = Math.min(state.page, state.totalPages);
  state.loading = false;
  const start = (state.page - 1) * TARIFFS_PAGE_SIZE;
  const end = Math.min(start + TARIFFS_PAGE_SIZE, records.length);
  const label = listType === 'comercializadoras' ? 'comercializadoras' : 'tarifas';
  document.getElementById(`${listType}-pagination-info`).textContent =
    `Mostrando ${records.length ? start + 1 : 0} - ${end} de ${records.length} ${label}`;
  document.getElementById(`${listType}-page-indicator`).textContent = `Página ${state.page} de ${state.totalPages}`;
  document.getElementById(`btn-prev-page-${listType}`).disabled = state.page <= 1;
  document.getElementById(`btn-next-page-${listType}`).disabled = state.page >= state.totalPages;
  return records.slice(start, end);
}

// --- Tabs Management ---
function setupTabs() {
  const tabs = [
    { btn: 'tab-btn-comercializadoras', panel: 'panel-comercializadoras' },
    { btn: 'tab-btn-luz', panel: 'panel-luz' },
    { btn: 'tab-btn-gas', panel: 'panel-gas' }
  ];

  tabs.forEach(tab => {
    document.getElementById(tab.btn).addEventListener('click', () => {
      // Remover active de todos los botones y ocultar todos los paneles
      tabs.forEach(t => {
        document.getElementById(t.btn).classList.remove('active');
        document.getElementById(t.panel).style.display = 'none';
      });

      // Activar el seleccionado
      document.getElementById(tab.btn).classList.add('active');
      document.getElementById(tab.panel).style.display = 'block';
    });
  });
}

// ==========================================
// COMERCIALIZADORAS
// ==========================================
function setupComercializadoras() {
  const addBtn = document.getElementById('add-comercializadora-btn');
  const input = document.getElementById('new-comercializadora-name');

  addBtn.addEventListener('click', async (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name) return;

    try {
      await addComercializadora(name);
      input.value = '';
      await loadComercializadoras();
      // Actualizar selectores en diálogos
      await updateComercializadorasSelectors();
    } catch (error) {
      showToast("Error al guardar la comercializadora. Asegúrese de que el nombre sea único.", "error");
      console.error(error);
    }
  });
}

async function loadComercializadoras() {
  setTariffPaginationLoading('comercializadoras');
  const tbody = document.querySelector('#table-comercializadoras tbody');
  tbody.innerHTML = '<tr><td colspan="4" class="text-muted">Cargando...</td></tr>';

  try {
    const list = await getComercializadoras();
    const pageRecords = paginateTariffs('comercializadoras', list);
    tbody.innerHTML = '';

    if (list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="4" class="text-muted">No hay comercializadoras registradas.</td></tr>';
      return;
    }

    pageRecords.forEach(c => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${c.id}</td>
        <td><strong>${escapeHtml(c.nombre)}</strong></td>
        <td>${new Date(c.creado_en).toLocaleDateString()}</td>
        <td style="text-align: right;">
          <button class="m3-btn-icon btn-delete" data-id="${c.id}" title="Eliminar comercializadora y sus tarifas">
            <svg viewBox="0 0 24 24"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>
          </button>
        </td>
      `;
      tbody.appendChild(tr);
    });

    // Eventos de borrado
    tbody.querySelectorAll('.btn-delete').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = parseInt(btn.dataset.id);
        if (await showConfirm("¿Está seguro de eliminar esta comercializadora? Se borrarán todas sus tarifas asociadas.", "Eliminar Comercializadora")) {
          await deleteComercializadora(id);
          await loadComercializadoras();
          await loadTarifasLuz();
          await loadTarifasGas();
          await updateComercializadorasSelectors();
        }
      });
    });
  } catch (error) {
    paginateTariffs('comercializadoras', []);
    tbody.innerHTML = '<tr><td colspan="4" class="text-error">Error al cargar comercializadoras.</td></tr>';
    console.error(error);
  }
}

// ==========================================
// TARIFAS LUZ
// ==========================================
function setupTarifasLuz() {
  const dialog = document.getElementById('dialog-light');
  const openBtn = document.getElementById('open-light-dialog-btn');
  const closeBtn = document.getElementById('dialog-light-close');
  const form = document.getElementById('dialog-light-form');
  const typeSelect = document.getElementById('dialog-light-tariff-type');
  const extraPotRow = document.getElementById('dialog-light-30td-pot-row');
  const extraEneRow = document.getElementById('dialog-light-30td-ene-row');

  if (typeSelect) {
    typeSelect.addEventListener('change', () => {
      const is30td = typeSelect.value === '3.0TD';
      if (extraPotRow) extraPotRow.style.display = is30td ? 'grid' : 'none';
      if (extraEneRow) extraEneRow.style.display = is30td ? 'grid' : 'none';

      // Configurar campos requeridos
      const extraInputs = [
        'dialog-light-p3-pot', 'dialog-light-p4-pot', 'dialog-light-p5-pot', 'dialog-light-p6-pot',
        'dialog-light-p4-ene', 'dialog-light-p5-ene', 'dialog-light-p6-ene'
      ];
      extraInputs.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
          if (is30td) {
            el.setAttribute('required', 'required');
          } else {
            el.removeAttribute('required');
            el.value = "";
          }
        }
      });
    });
  }

  openBtn.addEventListener('click', async () => {
    const coms = await getComercializadoras();
    if (!coms || coms.length === 0) {
      showToast("No se puede registrar una tarifa porque no hay ninguna comercializadora creada. Por favor, cree una comercializadora primero.", "warning");
      return;
    }
    document.getElementById('dialog-light-title').innerText = "Registrar Tarifa Luz";
    document.getElementById('dialog-light-id').value = "";
    form.reset();
    if (typeSelect) {
      typeSelect.value = '2.0TD';
      typeSelect.dispatchEvent(new Event('change'));
    }

    const trConsumo = document.getElementById('dialog-light-tramos-consumo-container');
    if (trConsumo) trConsumo.innerHTML = '';
    const trPotencia = document.getElementById('dialog-light-tramos-potencia-container');
    if (trPotencia) trPotencia.innerHTML = '';
    dialog.classList.add('active');
  });

  closeBtn.addEventListener('click', () => {
    dialog.classList.remove('active');
  });

  const filterType = document.getElementById('filter-light-type');
  if (filterType) {
    filterType.addEventListener('change', () => loadTarifasLuz(true));
  }

  lightDatePicker = new M3DateRangePicker('filter-light-date-range-container', () => {
    return loadTarifasLuz(true);
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('dialog-light-id').value;
    const comercializadoraId = parseInt(document.getElementById('dialog-light-com').value);
    if (isNaN(comercializadoraId) || !comercializadoraId) {
      showToast("No se puede guardar la tarifa porque no hay ninguna comercializadora seleccionada.", "error");
      return;
    }
    const nombre = document.getElementById('dialog-light-name').value.trim();
    const tipoTarifa = typeSelect ? typeSelect.value : '2.0TD';

    // UI potencies are daily (€/kW/day). Multiply by 365 for annual database storage.
    const potenciaP1 = parseFloat(document.getElementById('dialog-light-p1-pot').value) * 365;
    const potenciaP2 = parseFloat(document.getElementById('dialog-light-p2-pot').value) * 365;
    const potenciaP3 = parseFloat(document.getElementById('dialog-light-p3-pot').value || 0) * 365;
    const potenciaP4 = parseFloat(document.getElementById('dialog-light-p4-pot').value || 0) * 365;
    const potenciaP5 = parseFloat(document.getElementById('dialog-light-p5-pot').value || 0) * 365;
    const potenciaP6 = parseFloat(document.getElementById('dialog-light-p6-pot').value || 0) * 365;

    const energiaP1 = parseFloat(document.getElementById('dialog-light-p1-ene').value);
    const energiaP2 = parseFloat(document.getElementById('dialog-light-p2-ene').value);
    const energiaP3 = parseFloat(document.getElementById('dialog-light-p3-ene').value);
    const energiaP4 = parseFloat(document.getElementById('dialog-light-p4-ene').value || 0);
    const energiaP5 = parseFloat(document.getElementById('dialog-light-p5-ene').value || 0);
    const energiaP6 = parseFloat(document.getElementById('dialog-light-p6-ene').value || 0);

    const excedente = parseFloat(document.getElementById('dialog-light-excedente').value || 0);

    const comisionTramosConsumo = parseTramosFromContainer('#dialog-light-tramos-consumo-container');
    const comisionTramosPotencia = parseTramosFromContainer('#dialog-light-tramos-potencia-container');
    const notas = document.getElementById('dialog-light-notes').value.trim();

    try {
      if (id) {
        await updateTarifaLuz(
          parseInt(id), nombre, tipoTarifa,
          potenciaP1, potenciaP2, potenciaP3, potenciaP4, potenciaP5, potenciaP6,
          energiaP1, energiaP2, energiaP3, energiaP4, energiaP5, energiaP6,
          excedente, comisionTramosConsumo, comisionTramosPotencia, notas
        );
      } else {
        await addTarifaLuz(
          comercializadoraId, nombre, tipoTarifa,
          potenciaP1, potenciaP2, potenciaP3, potenciaP4, potenciaP5, potenciaP6,
          energiaP1, energiaP2, energiaP3, energiaP4, energiaP5, energiaP6,
          excedente, comisionTramosConsumo, comisionTramosPotencia, notas
        );
      }
      dialog.classList.remove('active');
      await loadTarifasLuz();
    } catch (error) {
      showToast("Error al guardar la tarifa. Verifique que no exista una con el mismo nombre para esa comercializadora.", "error");
      console.error(error);
    }
  });
}

async function loadTarifasLuz(resetPage = false) {
  if (resetPage) tariffPagination.luz.page = 1;
  setTariffPaginationLoading('luz');
  const tbody = document.querySelector('#table-luz tbody');
  tbody.innerHTML = '<tr><td colspan="8" class="text-muted">Cargando...</td></tr>';

  try {
    const list = await getTarifasLuz();
    tbody.innerHTML = '';

    if (list.length === 0) {
      paginateTariffs('luz', []);
      tbody.innerHTML = '<tr><td colspan="8" class="text-muted">No hay tarifas de luz registradas.</td></tr>';
      return;
    }

    let filteredList = list;

    // Filtrar por Tipo de Tarifa
    const filterType = document.getElementById('filter-light-type')?.value || 'ALL';
    if (filterType !== 'ALL') {
      filteredList = filteredList.filter(t => t.tipo_tarifa === filterType);
    }

    // Filtrar por Rango de Fechas
    if (lightDatePicker && lightDatePicker.startDate) {
      const startBoundary = new Date(lightDatePicker.startDate);
      startBoundary.setHours(0, 0, 0, 0);

      const endBoundary = lightDatePicker.endDate ? new Date(lightDatePicker.endDate) : new Date(startBoundary);
      endBoundary.setHours(0, 0, 0, 0);

      filteredList = filteredList.filter(t => {
        if (!t.creado_en) return false;
        const itemDate = new Date(t.creado_en.replace(' ', 'T'));
        itemDate.setHours(0, 0, 0, 0);
        return itemDate >= startBoundary && itemDate <= endBoundary;
      });
    }

    const pageRecords = paginateTariffs('luz', filteredList);
    if (filteredList.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" class="text-muted">No hay tarifas de luz que coincidan con los filtros.</td></tr>';
      return;
    }

    pageRecords.forEach(t => {
      const tr = document.createElement('tr');

      const dailyP1 = t.potencia_p1 / 365;
      const dailyP2 = t.potencia_p2 / 365;
      let potHtml = `P1: ${formatPriceDecimals(dailyP1)} &euro;/d&iacute;a (${formatPriceDecimals(t.potencia_p1)} &euro;/a&ntilde;o)<br>P2: ${formatPriceDecimals(dailyP2)} &euro;/d&iacute;a (${formatPriceDecimals(t.potencia_p2)} &euro;/a&ntilde;o)`;
      if (t.tipo_tarifa === '3.0TD') {
        const dailyP3 = (t.potencia_p3 || 0) / 365;
        const dailyP4 = (t.potencia_p4 || 0) / 365;
        const dailyP5 = (t.potencia_p5 || 0) / 365;
        const dailyP6 = (t.potencia_p6 || 0) / 365;
        potHtml += `<br>P3: ${formatPriceDecimals(dailyP3)} &euro;/d&iacute;a (${formatPriceDecimals(t.potencia_p3 || 0)} &euro;/a&ntilde;o)<br>P4: ${formatPriceDecimals(dailyP4)} &euro;/d&iacute;a (${formatPriceDecimals(t.potencia_p4 || 0)} &euro;/a&ntilde;o)<br>P5: ${formatPriceDecimals(dailyP5)} &euro;/d&iacute;a (${formatPriceDecimals(t.potencia_p5 || 0)} &euro;/a&ntilde;o)<br>P6: ${formatPriceDecimals(dailyP6)} &euro;/d&iacute;a (${formatPriceDecimals(t.potencia_p6 || 0)} &euro;/a&ntilde;o)`;
      }

      let eneHtml = `P1: ${formatPriceDecimals(t.energia_p1)} &euro;/kWh<br>P2: ${formatPriceDecimals(t.energia_p2)} &euro;/kWh<br>P3: ${formatPriceDecimals(t.energia_p3)} &euro;/kWh`;
      if (t.tipo_tarifa === '3.0TD') {
        eneHtml += `<br>P4: ${formatPriceDecimals(t.energia_p4 || 0)} &euro;/kWh<br>P5: ${formatPriceDecimals(t.energia_p5 || 0)} &euro;/kWh<br>P6: ${formatPriceDecimals(t.energia_p6 || 0)} &euro;/kWh`;
      }
      if (t.excedente) {
        eneHtml += `<br><span class="text-success" style="font-weight: 500;">Exc: ${formatPriceDecimals(t.excedente)} &euro;/kWh</span>`;
      }

      let comHtmlParts = [];
      if (t.comision_tramos_consumo) {
        try {
          const tramos = JSON.parse(t.comision_tramos_consumo);
          if (Array.isArray(tramos) && tramos.length > 0) {
            const trLines = tramos.map(tr => {
              if (tr.tipo === 'hasta' || !tr.tipo) {
                return `&le; ${tr.hasta} kWh: ${tr.comision.toFixed(2)} &euro;`;
              } else if (tr.tipo === 'rango') {
                return `${tr.desde} - ${tr.hasta} kWh: ${tr.comision.toFixed(2)} &euro;`;
              } else if (tr.tipo === 'desde') {
                return `&gt; ${tr.desde} kWh: ${tr.comision.toFixed(2)} &euro;`;
              }
              return `${tr.comision.toFixed(2)} &euro;`;
            }).join(', ');
            comHtmlParts.push(`Consumo: <span style="font-size: 11px;">${trLines}</span>`);
          }
        } catch (e) {
          console.error(e);
        }
      }
      if (t.comision_tramos_potencia) {
        try {
          const tramos = JSON.parse(t.comision_tramos_potencia);
          if (Array.isArray(tramos) && tramos.length > 0) {
            const trLines = tramos.map(tr => {
              if (tr.tipo === 'hasta' || !tr.tipo) {
                return `&le; ${tr.hasta} kW: ${tr.comision.toFixed(2)} &euro;`;
              } else if (tr.tipo === 'rango') {
                return `${tr.desde} - ${tr.hasta} kW: ${tr.comision.toFixed(2)} &euro;`;
              } else if (tr.tipo === 'desde') {
                return `&gt; ${tr.desde} kW: ${tr.comision.toFixed(2)} &euro;`;
              }
              return `${tr.comision.toFixed(2)} &euro;`;
            }).join(', ');
            comHtmlParts.push(`Potencia: <span style="font-size: 11px;">${trLines}</span>`);
          }
        } catch (e) {
          console.error(e);
        }
      }
      let comisionHtml = comHtmlParts.join('<div style="border-top: 1px solid var(--color-outline-variant); margin: 4px 0; padding-top: 4px;"></div>');
      if (!comisionHtml) {
        comisionHtml = '0.00 &euro;';
      }

      tr.innerHTML = `
        <td><strong>${escapeHtml(t.comercializadora_nombre)}</strong></td>
        <td>${escapeHtml(t.nombre)}</td>
        <td><span class="m3-chip" style="font-size: 9px; height: 18px; padding: 0 6px;">${t.tipo_tarifa || '2.0TD'}</span></td>
        <td>${potHtml}</td>
        <td>${eneHtml}</td>
        <td class="private-value">${comisionHtml}</td>
        <td><small class="text-muted">${escapeHtml(t.notas || t.notes || '-')}</small></td>
        <td style="text-align: right; white-space: nowrap;">
          <button class="m3-btn-icon btn-edit" data-id="${t.id}" title="Editar tarifa">
            <svg viewBox="0 0 24 24"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>
          </button>
          <button class="m3-btn-icon btn-delete" data-id="${t.id}" title="Eliminar tarifa">
            <svg viewBox="0 0 24 24"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>
          </button>
        </td>
      `;
      tbody.appendChild(tr);
    });

    // Acciones de edición
    tbody.querySelectorAll('.btn-edit').forEach(btn => {
      btn.addEventListener('click', () => {
        const t = list.find(item => item.id === parseInt(btn.dataset.id));
        if (!t) return;

        document.getElementById('dialog-light-title').innerText = "Editar Tarifa Luz";
        document.getElementById('dialog-light-id').value = t.id;
        document.getElementById('dialog-light-com').value = t.comercializadora_id;
        document.getElementById('dialog-light-name').value = t.nombre;

        const typeSelect = document.getElementById('dialog-light-tariff-type');
        if (typeSelect) {
          typeSelect.value = t.tipo_tarifa || '2.0TD';
          typeSelect.dispatchEvent(new Event('change'));
        }

        document.getElementById('dialog-light-p1-pot').value = formatPriceDecimals(t.potencia_p1 / 365);
        document.getElementById('dialog-light-p2-pot').value = formatPriceDecimals(t.potencia_p2 / 365);
        document.getElementById('dialog-light-p3-pot').value = formatPriceDecimals(t.potencia_p3 ? (t.potencia_p3 / 365) : 0);
        document.getElementById('dialog-light-p4-pot').value = formatPriceDecimals(t.potencia_p4 ? (t.potencia_p4 / 365) : 0);
        document.getElementById('dialog-light-p5-pot').value = formatPriceDecimals(t.potencia_p5 ? (t.potencia_p5 / 365) : 0);
        document.getElementById('dialog-light-p6-pot').value = formatPriceDecimals(t.potencia_p6 ? (t.potencia_p6 / 365) : 0);

        document.getElementById('dialog-light-p1-ene').value = formatPriceDecimals(t.energia_p1);
        document.getElementById('dialog-light-p2-ene').value = formatPriceDecimals(t.energia_p2);
        document.getElementById('dialog-light-p3-ene').value = formatPriceDecimals(t.energia_p3);
        document.getElementById('dialog-light-p4-ene').value = formatPriceDecimals(t.energia_p4 || 0);
        document.getElementById('dialog-light-p5-ene').value = formatPriceDecimals(t.energia_p5 || 0);
        document.getElementById('dialog-light-p6-ene').value = formatPriceDecimals(t.energia_p6 || 0);

        document.getElementById('dialog-light-excedente').value = formatPriceDecimals(t.excedente || 0);

        const tramosConsumoContainer = document.getElementById('dialog-light-tramos-consumo-container');
        const tramosPotenciaContainer = document.getElementById('dialog-light-tramos-potencia-container');
        tramosConsumoContainer.innerHTML = '';
        tramosPotenciaContainer.innerHTML = '';
        if (t.comision_tramos_consumo) {
          try {
            const tramos = JSON.parse(t.comision_tramos_consumo);
            if (Array.isArray(tramos)) {
              tramos.forEach(tr => {
                addTramoRow('dialog-light-tramos-consumo-container', tr, 'kWh');
              });
            }
          } catch(e) {
            console.error(e);
          }
        }
        if (t.comision_tramos_potencia) {
          try {
            const tramos = JSON.parse(t.comision_tramos_potencia);
            if (Array.isArray(tramos)) {
              tramos.forEach(tr => {
                addTramoRow('dialog-light-tramos-potencia-container', tr, 'kW');
              });
            }
          } catch(e) {
            console.error(e);
          }
        }

        document.getElementById('dialog-light-notes').value = t.notas || t.notes || "";
        document.getElementById('dialog-light').classList.add('active');
      });
    });

    // Acciones de borrado
    tbody.querySelectorAll('.btn-delete').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = parseInt(btn.dataset.id);
        if (await showConfirm("¿Está seguro de eliminar esta tarifa de luz?", "Eliminar Tarifa de Luz")) {
          await deleteTarifaLuz(id);
          await loadTarifasLuz();
        }
      });
    });

  } catch (error) {
    paginateTariffs('luz', []);
    tbody.innerHTML = '<tr><td colspan="8" class="text-error">Error al cargar tarifas de luz.</td></tr>';
    console.error(error);
  }
}

// ==========================================
// TARIFAS GAS
// ==========================================
function setupTarifasGas() {
  const dialog = document.getElementById('dialog-gas');
  const openBtn = document.getElementById('open-gas-dialog-btn');
  const closeBtn = document.getElementById('dialog-gas-close');
  const form = document.getElementById('dialog-gas-form');

  openBtn.addEventListener('click', async () => {
    const coms = await getComercializadoras();
    if (!coms || coms.length === 0) {
      showToast("No se puede registrar una tarifa porque no hay ninguna comercializadora creada. Por favor, cree una comercializadora primero.", "warning");
      return;
    }
    document.getElementById('dialog-gas-title').innerText = "Registrar Tarifa Gas";
    document.getElementById('dialog-gas-id').value = "";
    form.reset();

    const trConsumo = document.getElementById('dialog-gas-tramos-consumo-container');
    if (trConsumo) trConsumo.innerHTML = '';
    dialog.classList.add('active');
  });

  closeBtn.addEventListener('click', () => {
    dialog.classList.remove('active');
  });

  const filterType = document.getElementById('filter-gas-type');
  if (filterType) {
    filterType.addEventListener('change', () => loadTarifasGas(true));
  }

  gasDatePicker = new M3DateRangePicker('filter-gas-date-range-container', () => {
    return loadTarifasGas(true);
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('dialog-gas-id').value;
    const comercializadoraId = parseInt(document.getElementById('dialog-gas-com').value);
    if (isNaN(comercializadoraId) || !comercializadoraId) {
      showToast("No se puede guardar la tarifa porque no hay ninguna comercializadora seleccionada.", "error");
      return;
    }
    const nombre = document.getElementById('dialog-gas-name').value.trim();
    const tipoTarifa = document.getElementById('dialog-gas-tariff-type').value;
    const terminoFijo = parseFloat(document.getElementById('dialog-gas-fixed').value);
    const terminoVariable = parseFloat(document.getElementById('dialog-gas-var').value);

    const comisionTramosConsumo = parseTramosFromContainer('#dialog-gas-tramos-consumo-container');
    const notas = document.getElementById('dialog-gas-notes').value.trim();

    try {
      if (id) {
        await updateTarifaGas(parseInt(id), nombre, tipoTarifa, terminoFijo, terminoVariable, comisionTramosConsumo, notas);
      } else {
        await addTarifaGas(comercializadoraId, nombre, tipoTarifa, terminoFijo, terminoVariable, comisionTramosConsumo, notas);
      }
      dialog.classList.remove('active');
      await loadTarifasGas();
    } catch (error) {
      showToast("Error al guardar la tarifa. Verifique que no exista una con el mismo nombre para esa comercializadora.", "error");
      console.error(error);
    }
  });
}

async function loadTarifasGas(resetPage = false) {
  if (resetPage) tariffPagination.gas.page = 1;
  setTariffPaginationLoading('gas');
  const tbody = document.querySelector('#table-gas tbody');
  tbody.innerHTML = '<tr><td colspan="8" class="text-muted">Cargando...</td></tr>';

  try {
    const list = await getTarifasGas();
    tbody.innerHTML = '';

    if (list.length === 0) {
      paginateTariffs('gas', []);
      tbody.innerHTML = '<tr><td colspan="8" class="text-muted">No hay tarifas de gas registradas.</td></tr>';
      return;
    }

    let filteredList = list;

    // Filtrar por Tipo de Tarifa
    const filterType = document.getElementById('filter-gas-type')?.value || 'ALL';
    if (filterType !== 'ALL') {
      filteredList = filteredList.filter(t => t.tipo_tarifa === filterType);
    }

    // Filtrar por Rango de Fechas
    if (gasDatePicker && gasDatePicker.startDate) {
      const startBoundary = new Date(gasDatePicker.startDate);
      startBoundary.setHours(0, 0, 0, 0);

      const endBoundary = gasDatePicker.endDate ? new Date(gasDatePicker.endDate) : new Date(startBoundary);
      endBoundary.setHours(0, 0, 0, 0);

      filteredList = filteredList.filter(t => {
        if (!t.creado_en) return false;
        const itemDate = new Date(t.creado_en.replace(' ', 'T'));
        itemDate.setHours(0, 0, 0, 0);
        return itemDate >= startBoundary && itemDate <= endBoundary;
      });
    }

    const pageRecords = paginateTariffs('gas', filteredList);
    if (filteredList.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" class="text-muted">No hay tarifas de gas que coincidan con los filtros.</td></tr>';
      return;
    }

    pageRecords.forEach(t => {
      const tr = document.createElement('tr');
      
      let comHtmlParts = [];
      if (t.comision_tramos_consumo) {
        try {
          const tramos = JSON.parse(t.comision_tramos_consumo);
          if (Array.isArray(tramos) && tramos.length > 0) {
            const trLines = tramos.map(tr => {
              if (tr.tipo === 'hasta' || !tr.tipo) {
                return `&le; ${tr.hasta} kWh: ${tr.comision.toFixed(2)} &euro;`;
              } else if (tr.tipo === 'rango') {
                return `${tr.desde} - ${tr.hasta} kWh: ${tr.comision.toFixed(2)} &euro;`;
              } else if (tr.tipo === 'desde') {
                return `&gt; ${tr.desde} kWh: ${tr.comision.toFixed(2)} &euro;`;
              }
              return `${tr.comision.toFixed(2)} &euro;`;
            }).join(', ');
            comHtmlParts.push(`Consumo: <span style="font-size: 11px;">${trLines}</span>`);
          }
        } catch (e) {
          console.error(e);
        }
      }
      let comisionHtml = comHtmlParts.join('<div style="border-top: 1px solid var(--color-outline-variant); margin: 4px 0; padding-top: 4px;"></div>');
      if (!comisionHtml) {
        comisionHtml = '0.00 &euro;';
      }

      tr.innerHTML = `
        <td><strong>${escapeHtml(t.comercializadora_nombre)}</strong></td>
        <td>${escapeHtml(t.nombre)}</td>
        <td><span class="m3-chip" style="font-size: 9px; height: 18px; padding: 0 6px;">${t.tipo_tarifa || 'RL.1'}</span></td>
        <td>${formatPriceDecimals(t.termino_fijo)} €/mes</td>
        <td>${formatPriceDecimals(t.termino_variable)} €/kWh</td>
        <td class="private-value">${comisionHtml}</td>
        <td><small class="text-muted">${escapeHtml(t.notes || t.notas || '-')}</small></td>
        <td style="text-align: right; white-space: nowrap;">
          <button class="m3-btn-icon btn-edit" data-id="${t.id}" title="Editar tarifa">
            <svg viewBox="0 0 24 24"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>
          </button>
          <button class="m3-btn-icon btn-delete" data-id="${t.id}" title="Eliminar tarifa">
            <svg viewBox="0 0 24 24"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>
          </button>
        </td>
      `;
      tbody.appendChild(tr);
    });

    tbody.querySelectorAll('.btn-edit').forEach(btn => {
      btn.addEventListener('click', () => {
        const t = list.find(item => item.id === parseInt(btn.dataset.id));
        if (!t) return;

        document.getElementById('dialog-gas-title').innerText = "Editar Tarifa Gas";
        document.getElementById('dialog-gas-id').value = t.id;
        document.getElementById('dialog-gas-com').value = t.comercializadora_id;
        document.getElementById('dialog-gas-name').value = t.nombre;
        document.getElementById('dialog-gas-tariff-type').value = t.tipo_tarifa || "RL.1";
        document.getElementById('dialog-gas-fixed').value = formatPriceDecimals(t.termino_fijo);
        document.getElementById('dialog-gas-var').value = formatPriceDecimals(t.termino_variable);

        const tramosConsumoContainer = document.getElementById('dialog-gas-tramos-consumo-container');
        tramosConsumoContainer.innerHTML = '';
        if (t.comision_tramos_consumo) {
          try {
            const tramos = JSON.parse(t.comision_tramos_consumo);
            if (Array.isArray(tramos)) {
              tramos.forEach(tr => {
                addTramoRow('dialog-gas-tramos-consumo-container', tr, 'kWh');
              });
            }
          } catch(e) {
            console.error(e);
          }
        }

        document.getElementById('dialog-gas-notes').value = t.notes || t.notas || "";
        document.getElementById('dialog-gas').classList.add('active');
      });
    });

    tbody.querySelectorAll('.btn-delete').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = parseInt(btn.dataset.id);
        if (await showConfirm("¿Está seguro de eliminar esta tarifa de gas?", "Eliminar Tarifa de Gas")) {
          await deleteTarifaGas(id);
          await loadTarifasGas();
        }
      });
    });

  } catch (error) {
    paginateTariffs('gas', []);
    tbody.innerHTML = '<tr><td colspan="8" class="text-error">Error al cargar tarifas de gas.</td></tr>';
    console.error(error);
  }
}

// ==========================================
// SELECTORES DE DIÁLOGOS
// ==========================================
export async function updateComercializadorasSelectors() {
  try {
    const list = await getComercializadoras();
    const selectLuz = document.getElementById('dialog-light-com');
    const selectGas = document.getElementById('dialog-gas-com');

    const optionsHtml = list.map(c => `<option value="${c.id}">${escapeHtml(c.nombre)}</option>`).join('');
    
    selectLuz.innerHTML = optionsHtml || '<option value="">-- Sin comercializadoras --</option>';
    selectGas.innerHTML = optionsHtml || '<option value="">-- Sin comercializadoras --</option>';
  } catch (error) {
    console.error("Error al actualizar selectores de comercializadoras:", error);
  }
}

// ==========================================
// AUXILIAR FUNCTIONS
// ==========================================
function escapeHtml(str) {
  if (!str) return '';
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function parseTramosFromContainer(containerId) {
  const container = document.querySelector(containerId);
  if (!container) return null;
  const rows = container.querySelectorAll('.comision-tramo-row');
  if (rows.length === 0) return null;
  const tramos = [];
  rows.forEach(r => {
    const tipo = r.querySelector('.tramo-tipo').value;
    const unidad = r.querySelector('.tramo-unidad').value;
    const valCom = parseFloat(r.querySelector('.tramo-comision').value);
    if (isNaN(valCom)) return;

    if (tipo === 'hasta') {
      const hasta = parseInt(r.querySelector('.tramo-hasta').value);
      if (!isNaN(hasta)) {
        tramos.push({ tipo, hasta, unidad, comision: valCom });
      }
    } else if (tipo === 'rango') {
      const desde = parseInt(r.querySelector('.tramo-desde').value);
      const hasta = parseInt(r.querySelector('.tramo-hasta').value);
      if (!isNaN(desde) && !isNaN(hasta)) {
        tramos.push({ tipo, desde, hasta, unidad, comision: valCom });
      }
    } else if (tipo === 'desde') {
      const desde = parseInt(r.querySelector('.tramo-desde').value);
      if (!isNaN(desde)) {
        tramos.push({ tipo, desde, unidad, comision: valCom });
      }
    }
  });
  if (tramos.length === 0) return null;
  tramos.sort((a, b) => {
    const minA = a.tipo === 'hasta' ? 0 : a.desde;
    const minB = b.tipo === 'hasta' ? 0 : b.desde;
    return minA - minB;
  });
  return JSON.stringify(tramos);
}

function setupComisionTramosBuilder(containerId, addBtnId, defaultUnidad = 'kWh') {
  const addBtn = document.getElementById(addBtnId);
  if (!addBtn) return;

  addBtn.addEventListener('click', () => {
    addTramoRow(containerId, null, defaultUnidad);
  });
}

function addTramoRow(containerId, tr = null, defaultUnidad = 'kWh') {
  const container = document.getElementById(containerId);
  if (!container) return;

  const row = document.createElement('div');
  row.className = 'comision-tramo-row';
  
  const tipo = tr && tr.tipo ? tr.tipo : 'hasta';
  const unidad = tr && tr.unidad ? tr.unidad : defaultUnidad;
  const valDesde = tr && tr.desde !== undefined && tr.desde !== null ? tr.desde : '';
  const valHasta = tr && tr.hasta !== undefined && tr.hasta !== null ? tr.hasta : '';
  const valComision = tr && tr.comision !== undefined && tr.comision !== null ? tr.comision : '';

  row.innerHTML = `
    <div style="width: 95px; flex-shrink: 0;">
      <select class="m3-select tramo-tipo m3-select-sm">
        <option value="hasta" ${tipo === 'hasta' ? 'selected' : ''}>Hasta</option>
        <option value="rango" ${tipo === 'rango' ? 'selected' : ''}>Rango</option>
        <option value="desde" ${tipo === 'desde' ? 'selected' : ''}>Desde</option>
      </select>
    </div>
    <div class="tramo-inputs-wrapper" style="display: flex; align-items: center; gap: 4px; flex: 1.5; min-width: 90px;">
      <!-- Rellenado dinámicamente -->
    </div>
    <div style="width: 50px; flex-shrink: 0; text-align: center; font-size: 13px; font-weight: 500; color: var(--color-on-surface-variant); display: flex; align-items: center; justify-content: center;">
      ${unidad}
      <input type="hidden" class="tramo-unidad" value="${unidad}" />
    </div>
    <div style="flex: 1; min-width: 90px;">
      <input type="number" class="m3-input tramo-comision" placeholder="Comisión" value="${valComision}" min="0" step="0.01" style="width: 100%;" required />
    </div>
    <button type="button" class="m3-btn-icon comision-tramo-remove-btn" title="Eliminar tramo" style="flex-shrink: 0; width: 36px; height: 36px;">
      <svg viewBox="0 0 24 24" style="width: 18px; height: 18px; fill: currentColor;"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>
    </button>
  `;

  const tipoSelect = row.querySelector('.tramo-tipo');
  const wrapper = row.querySelector('.tramo-inputs-wrapper');

  const updateInputs = () => {
    const currentTipo = tipoSelect.value;
    if (currentTipo === 'hasta') {
      wrapper.innerHTML = `<input type="number" class="m3-input tramo-hasta" placeholder="Hasta" value="${tipoSelect.dataset.lastHasta || valHasta}" min="0" step="1" style="width: 100%; min-width: 0;" required />`;
    } else if (currentTipo === 'rango') {
      wrapper.innerHTML = `
        <input type="number" class="m3-input tramo-desde" placeholder="Desde" value="${tipoSelect.dataset.lastDesde || valDesde}" min="0" step="1" style="width: 50%; min-width: 0;" required />
        <span style="flex-shrink: 0; color: var(--color-on-surface-variant); font-size: 11px;">-</span>
        <input type="number" class="m3-input tramo-hasta" placeholder="Hasta" value="${tipoSelect.dataset.lastHasta || valHasta}" min="0" step="1" style="width: 50%; min-width: 0;" required />
      `;
    } else if (currentTipo === 'desde') {
      wrapper.innerHTML = `<input type="number" class="m3-input tramo-desde" placeholder="Desde" value="${tipoSelect.dataset.lastDesde || valDesde}" min="0" step="1" style="width: 100%; min-width: 0;" required />`;
    }
  };

  tipoSelect.addEventListener('change', () => {
    const hastaInput = row.querySelector('.tramo-hasta');
    const desdeInput = row.querySelector('.tramo-desde');
    if (hastaInput) tipoSelect.dataset.lastHasta = hastaInput.value;
    if (desdeInput) tipoSelect.dataset.lastDesde = desdeInput.value;
    updateInputs();
  });

  updateInputs();

  row.querySelector('.comision-tramo-remove-btn').addEventListener('click', () => {
    row.remove();
  });

  container.appendChild(row);

  if (window.initCustomSelects) {
    window.initCustomSelects();
  }
}
