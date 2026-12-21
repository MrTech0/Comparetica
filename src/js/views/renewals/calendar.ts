import { calendarStatus } from '../../domain/renewals.ts';
import { renderRows, type RenewalRow, type RenewalActions } from './rows.ts';

export function createRenewalCalendar(document: Document, actions: RenewalActions, refresh: () => void) {
  let currentCalendarDate = new Date();
  const get = (id: string) => document.getElementById(id);
  function move(months: number) {
    currentCalendarDate = new Date(currentCalendarDate.getFullYear(), currentCalendarDate.getMonth() + months, 1);
    refresh();
  }
  get('btn-calendar-prev-month')?.addEventListener('click', () => move(-1));
  get('btn-calendar-next-month')?.addEventListener('click', () => move(1));
  get('btn-calendar-today')?.addEventListener('click', () => {
    currentCalendarDate = new Date();
    refresh();
  });
  const btnCloseDayDialog = document.getElementById('btn-close-calendar-day-dialog');
  const btnCloseDayDialogX = document.getElementById('btn-close-calendar-day-dialog-x');
  const dayDialog = document.getElementById('dialog-calendar-day-renewals');

  if (dayDialog) {
    if (btnCloseDayDialog) {
      btnCloseDayDialog.onclick = () => dayDialog.classList.remove('active');
    }
    if (btnCloseDayDialogX) {
      btnCloseDayDialogX.onclick = () => dayDialog.classList.remove('active');
    }
    dayDialog.onclick = e => {
      if (e.target === dayDialog) dayDialog.classList.remove('active');
    };
  }

  function render(rows: RenewalRow[]) {
    const events = new Map<string, RenewalRow[]>();
    for (const row of rows) {
      if (!row.date) continue;
      const group = events.get(row.date);
      if (group) group.push(row);
      else events.set(row.date, [row]);
    }
    const grid = document.getElementById('renewals-calendar-grid');
    const titleEl = document.getElementById('calendar-month-year-title');
    if (!grid || !titleEl) return;

    grid.innerHTML = '';

    const year = currentCalendarDate.getFullYear();
    const month = currentCalendarDate.getMonth();

    const monthNames = [
      'Enero',
      'Febrero',
      'Marzo',
      'Abril',
      'Mayo',
      'Junio',
      'Julio',
      'Agosto',
      'Septiembre',
      'Octubre',
      'Noviembre',
      'Diciembre',
    ];
    titleEl.textContent = `${monthNames[month]} ${year}`;

    const dayHeaders = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
    dayHeaders.forEach(dh => {
      const div = document.createElement('div');
      div.className = 'calendar-day-header';
      div.textContent = dh;
      grid.appendChild(div);
    });

    const firstDayIndex = new Date(year, month, 1).getDay();
    // La semana empieza en lunes.
    const startOffset = (firstDayIndex + 6) % 7;

    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevMonthDays = new Date(year, month, 0).getDate();

    for (let i = startOffset - 1; i >= 0; i--) {
      const cell = document.createElement('div');
      cell.className = 'calendar-day-cell other-month';
      cell.innerHTML = `<span class="calendar-day-num">${prevMonthDays - i}</span>`;
      grid.appendChild(cell);
    }

    const today = new Date();

    for (let day = 1; day <= daysInMonth; day++) {
      const cell = document.createElement('div');
      const isToday = today.getFullYear() === year && today.getMonth() === month && today.getDate() === day;
      const cellDateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const dayEvents = events.get(cellDateStr) ?? [];
      const hasEvents = dayEvents.length > 0;
      cell.className = `calendar-day-cell${isToday ? ' today' : ''}${hasEvents ? ' has-events' : ''}`;

      let countHtml = '';
      if (hasEvents) {
        const badgeClass = calendarStatus(dayEvents);
        const labelText = dayEvents.length === 1 ? '1 renovación' : `${dayEvents.length} renovaciones`;
        countHtml = `<div class="calendar-count-badge ${badgeClass}" title="${dayEvents.length} vencimientos el ${day}/${month + 1}/${year}">
        <span>${labelText}</span>
      </div>`;

        cell.addEventListener('click', () => openCalendarDayModal(day, monthNames[month], year, dayEvents));
      }

      cell.innerHTML = `
      <span class="calendar-day-num">${day}</span>
      ${countHtml}
    `;
      grid.appendChild(cell);
    }

    const totalCells = startOffset + daysInMonth;
    const remainingCells = (7 - (totalCells % 7)) % 7;
    for (let i = 1; i <= remainingCells; i++) {
      const cell = document.createElement('div');
      cell.className = 'calendar-day-cell other-month';
      cell.innerHTML = `<span class="calendar-day-num">${i}</span>`;
      grid.appendChild(cell);
    }
  }
  function openCalendarDayModal(day: number, monthName: string, year: number, dayEvents: RenewalRow[]) {
    const dialog = document.getElementById('dialog-calendar-day-renewals');
    const titleEl = document.getElementById('dialog-calendar-day-title');
    const subtitleEl = document.getElementById('dialog-calendar-day-subtitle');
    const tbody = document.getElementById('calendar-day-renewals-tbody');

    if (!dialog || !tbody) return;

    if (titleEl) {
      titleEl.textContent = `Renovaciones del ${day} de ${monthName} de ${year}`;
    }
    if (subtitleEl) {
      subtitleEl.textContent = `${dayEvents.length} ${dayEvents.length === 1 ? 'contrato con vencimiento' : 'contratos con vencimiento'} en esta fecha`;
    }

    tbody.innerHTML = '';
    renderRows(document, tbody, dayEvents, actions, dialog);
    dialog.classList.add('active');
  }
  return { render };
}
