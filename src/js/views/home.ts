import { element } from '../utils/forms.ts';
import { readMarketData, type Price } from '../domain/market.ts';

export async function initHomeView() {
  document.getElementById('refresh-market-btn')?.addEventListener('click', loadMarketData);
  await loadMarketData();
}

async function fetchDayData(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const dateStr = `${year}-${month}-${day}`;

  // Añadimos un parámetro de marca de tiempo para evitar respuestas cacheadas de la CDN de REE
  const url = `https://apidatos.ree.es/es/datos/mercados/precios-mercados-tiempo-real?start_date=${dateStr}T00:00&end_date=${dateStr}T23:59&time_trunc=hour&_=${Date.now()}`;

  const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error('Error al consultar los precios de REE.');
  let json: unknown;
  try {
    json = await response.json();
  } catch {
    // El error de lectura puede incluir datos de la respuesta.
    throw new Error('La respuesta de REE no contiene JSON válido.');
  }
  return readMarketData(json, dateStr);
}

async function loadMarketData() {
  const loader = element('market-loader');
  const errorDiv = element('market-error');
  const breakdown = element('market-hourly-breakdown');
  const grid = element('market-hourly-grid');
  const avgKwhEl = element('market-avg-kwh');
  const avgMwhEl = element('market-avg-mwh');
  const dateLabel = element('home-date-label');
  const syncTimeEl = element('market-sync-time');
  const refreshButton = element<HTMLButtonElement>('refresh-market-btn');

  function clearPrices(dateText: string, priceText: string) {
    if (dateLabel) dateLabel.innerText = dateText;
    if (syncTimeEl) syncTimeEl.innerText = '';
    avgKwhEl.innerText = priceText;
    avgMwhEl.innerText = priceText;
    breakdown.hidden = true;
    grid.innerHTML = '';
  }

  if (refreshButton?.disabled) return;
  if (refreshButton) refreshButton.disabled = true;
  clearPrices('Cargando fecha...', 'Cargando...');
  loader.style.display = 'block';
  errorDiv.style.display = 'none';

  const targetDate = new Date();

  try {
    let data;
    let isFallback = false;

    try {
      // Intentamos obtener los datos de hoy
      data = await fetchDayData(targetDate);
    } catch (e) {
      console.warn('No se pudieron obtener los datos de hoy en la API de REE. Intentando con los de ayer...', e);
      targetDate.setDate(targetDate.getDate() - 1);
      data = await fetchDayData(targetDate);
      isFallback = true;
    }

    const { pvpc, spot } = data;
    const avgPvpcKwh = pvpc.averageMwh / 1000;

    avgKwhEl.innerText = `${avgPvpcKwh.toLocaleString('es-ES', { minimumFractionDigits: 5, maximumFractionDigits: 5 })} €/kWh`;

    if (spot) {
      avgMwhEl.innerText = `${spot.averageMwh.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €/MWh`;
    } else {
      avgMwhEl.innerText = 'No disponible';
    }

    // Actualizar etiqueta de fecha
    let friendlyDate = targetDate.toLocaleDateString('es-ES', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

    if (isFallback) {
      friendlyDate += ' (Precios de ayer)';
    }

    if (dateLabel) dateLabel.innerText = friendlyDate;

    // Renderizar rejilla horaria de precios
    renderHourlyGrid(grid, pvpc.values, !isFallback);

    // Actualizar hora de sincronización
    if (syncTimeEl) {
      const now = new Date();
      const h = String(now.getHours()).padStart(2, '0');
      const m = String(now.getMinutes()).padStart(2, '0');
      const s = String(now.getSeconds()).padStart(2, '0');
      syncTimeEl.innerText = `Sincronizado: ${h}:${m}:${s}`;
    }

    breakdown.hidden = false;
  } catch (error) {
    console.error('Error al cargar datos del mercado:', error);
    clearPrices('Precios no disponibles', 'No disponible');
    errorDiv.style.display = 'block';
  } finally {
    loader.style.display = 'none';
    if (refreshButton) refreshButton.disabled = false;
  }
}

function renderHourlyGrid(grid: HTMLElement, values: Price[], today: boolean) {
  // Calcular distribución de precios para asignar tramos (Valle / Llano / Punta) dinámicamente hoy
  const prices = values.map(v => v.value / 1000);
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  const priceRange = maxPrice - minPrice;

  // Límites tramos de precio hoy
  const tValley = minPrice + priceRange / 3;
  const tFlat = minPrice + (2 * priceRange) / 3;

  values.forEach(item => {
    const priceKwh = item.value / 1000;
    const date = new Date(item.datetime);
    const hour = String(date.getHours()).padStart(2, '0');
    const nextHour = String((date.getHours() + 1) % 24).padStart(2, '0');
    const hourLabel = `${hour}:00 - ${nextHour}:00`;

    // Determinar tramo dinámico
    let tramoText;
    let badgeStyle;

    if (priceKwh <= tValley) {
      tramoText = 'Valle';
      badgeStyle = 'background-color: var(--color-tertiary-container); color: var(--color-on-tertiary-container);';
    } else if (priceKwh <= tFlat) {
      tramoText = 'Llano';
      badgeStyle = 'background-color: hsl(35, 90%, 90%); color: hsl(35, 90%, 25%);';
    } else {
      tramoText = 'Punta';
      badgeStyle = 'background-color: var(--color-error-container); color: var(--color-on-error-container);';
    }

    const card = document.createElement('div');
    card.className = 'hour-card';

    // Si la hora es la actual de la máquina, la remarcamos con un borde especial
    const currentHour = new Date().getHours();
    if (today && date.getHours() === currentHour) {
      card.style.borderColor = 'var(--color-primary)';
      card.style.borderWidth = '2px';
      card.style.boxShadow = 'var(--shadow-2)';
    }

    card.innerHTML = `
      <div class="hour-card-time">${hourLabel}</div>
      <div class="hour-card-price">${priceKwh.toFixed(5)} €</div>
      <span class="hour-card-badge" style="${badgeStyle}">${tramoText}</span>
    `;

    grid.appendChild(card);
  });
}
