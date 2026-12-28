/* src/js/components/date_range_picker.ts */

import { element, child } from '../utils/forms.ts';
type RangeChanged = (start: Date | null, end: Date | null) => void;

/** Selección de una fecha o un intervalo. Solo puede abrirse un calendario a la vez. */
export class M3DateRangePicker {
  private static active: M3DateRangePicker | null = null;
  private readonly input: HTMLInputElement;
  private readonly onChangeCallback?: RangeChanged;
  private readonly dropdown = document.createElement('div');
  startDate: Date | null = null;
  endDate: Date | null = null;
  currentMonth: number;
  currentYear: number;
  get isOpen() {
    return M3DateRangePicker.active === this;
  }

  constructor(containerId: string, onChangeCallback?: RangeChanged) {
    const container = element(containerId);
    this.input = child<HTMLInputElement>(container, 'input');
    this.onChangeCallback = onChangeCallback;
    const today = new Date();
    this.currentMonth = today.getMonth();
    this.currentYear = today.getFullYear();
    this.dropdown.className = 'm3-calendar-dropdown';
    this.dropdown.style.display = 'none';

    this.dropdown.innerHTML = `
      <div class="m3-calendar-header">
        <button class="m3-calendar-nav-btn prev-btn" type="button">
          <svg viewBox="0 0 24 24" style="width:16px;height:16px;fill:currentColor;"><path d="M15.41 7.41L14 6l-6 6 6 6 1.41-1.41L10.83 12z"/></svg>
        </button>
        <div class="m3-calendar-selectors">
          <div class="m3-calendar-custom-select month-select-container">
            <button class="m3-calendar-select-trigger month-trigger" type="button">
              <span></span>
              <svg viewBox="0 0 24 24" style="width:12px;height:12px;fill:currentColor;transition: transform var(--transition-fast);"><path d="M7 10l5 5 5-5z"/></svg>
            </button>
            <div class="m3-calendar-select-options month-options"></div>
          </div>
          <div class="m3-calendar-custom-select year-select-container">
            <button class="m3-calendar-select-trigger year-trigger" type="button">
              <span></span>
              <svg viewBox="0 0 24 24" style="width:12px;height:12px;fill:currentColor;transition: transform var(--transition-fast);"><path d="M7 10l5 5 5-5z"/></svg>
            </button>
            <div class="m3-calendar-select-options year-options"></div>
          </div>
        </div>
        <button class="m3-calendar-nav-btn next-btn" type="button">
          <svg viewBox="0 0 24 24" style="width:16px;height:16px;fill:currentColor;"><path d="M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z"/></svg>
        </button>
      </div>
      <div class="m3-calendar-weekdays">
        <span>Lu</span><span>Ma</span><span>Mi</span><span>Ju</span><span>Vi</span><span>Sá</span><span>Do</span>
      </div>
      <div class="m3-calendar-days"></div>
      <div class="m3-calendar-footer">
        <button class="m3-btn m3-btn-text btn-clear" type="button" style="font-size: 12px; height: 28px; padding: 0 12px;">Limpiar</button>
        <button class="m3-btn btn-apply" type="button" style="font-size: 12px; height: 28px; padding: 0 12px;">Aplicar</button>
      </div>
    `;

    container.appendChild(this.dropdown);

    this.monthTrigger = child(this.dropdown, '.month-trigger span');
    this.monthOptions = child(this.dropdown, '.month-options');
    this.monthSelectContainer = child(this.dropdown, '.month-select-container');

    this.yearTrigger = child(this.dropdown, '.year-trigger span');
    this.yearOptions = child(this.dropdown, '.year-options');
    this.yearSelectContainer = child(this.dropdown, '.year-select-container');

    this.daysGrid = child(this.dropdown, '.m3-calendar-days');
    this.prevBtn = child(this.dropdown, '.prev-btn');
    this.nextBtn = child(this.dropdown, '.next-btn');
    this.clearBtn = child(this.dropdown, '.btn-clear');
    this.applyBtn = child(this.dropdown, '.btn-apply');
    this.bindEvents();
    this.render();
  }

  private readonly monthTrigger: HTMLElement;
  private readonly monthOptions: HTMLElement;
  private readonly monthSelectContainer: HTMLElement;
  private readonly yearTrigger: HTMLElement;
  private readonly yearOptions: HTMLElement;
  private readonly yearSelectContainer: HTMLElement;
  private readonly daysGrid: HTMLElement;
  private readonly prevBtn: HTMLElement;
  private readonly nextBtn: HTMLElement;
  private readonly clearBtn: HTMLElement;
  private readonly applyBtn: HTMLElement;

  /**
   * Vincula los controladores de eventos para las interacciones del calendario.
   */
  private bindEvents() {
    // Toggle dropdown
    this.input.addEventListener('click', e => {
      e.stopPropagation();
      this.toggleDropdown();
    });

    // Prev/Next month
    this.prevBtn.addEventListener('click', e => {
      e.stopPropagation();
      this.changeMonth(-1);
    });

    this.nextBtn.addEventListener('click', e => {
      e.stopPropagation();
      this.changeMonth(1);
    });

    // Clear selection
    this.clearBtn.addEventListener('click', e => {
      e.stopPropagation();
      this.clear();
    });

    // Apply selection
    this.applyBtn.addEventListener('click', e => {
      e.stopPropagation();
      this.apply();
    });

    // Custom month/year selectors toggle
    const monthTriggerBtn = child(this.dropdown, '.month-trigger');
    const yearTriggerBtn = child(this.dropdown, '.year-trigger');

    monthTriggerBtn.addEventListener('click', e => {
      e.stopPropagation();
      this.yearSelectContainer.classList.remove('open');
      this.monthSelectContainer.classList.toggle('open');
    });

    yearTriggerBtn.addEventListener('click', e => {
      e.stopPropagation();
      this.monthSelectContainer.classList.remove('open');
      this.yearSelectContainer.classList.toggle('open');
    });

    // Prevent closing dropdown when clicking inside it
    this.dropdown.addEventListener('click', e => {
      e.stopPropagation();
    });

    // Close dropdown on click outside
    document.addEventListener('click', () => {
      this.closeDropdown();
    });
  }

  /**
   * Muestra u oculta el calendario desplegable.
   */
  toggleDropdown() {
    if (this.isOpen) {
      this.closeDropdown();
    } else {
      // Close other instances
      M3DateRangePicker.active?.closeDropdown();
      this.dropdown.style.display = 'block';
      M3DateRangePicker.active = this;
      this.render();
    }
  }

  /**
   * Cierra el calendario desplegable y oculta los menús de selección de mes/año.
   */
  closeDropdown() {
    this.dropdown.style.display = 'none';
    if (this.isOpen) M3DateRangePicker.active = null;
    this.monthSelectContainer.classList.remove('open');
    this.yearSelectContainer.classList.remove('open');
  }

  /**
   * Cambia el mes actual visualizado en el calendario.
   * @param {number} direction - Dirección del cambio: `1` para el mes siguiente, `-1` para el anterior.
   */
  changeMonth(direction: number) {
    this.currentMonth += direction;
    if (this.currentMonth < 0) {
      this.currentMonth = 11;
      this.currentYear--;
    } else if (this.currentMonth > 11) {
      this.currentMonth = 0;
      this.currentYear++;
    }
    this.render();
  }

  /**
   * Limpia el rango de fechas seleccionado, borra el input y cierra el desplegable.
   */
  clear() {
    this.startDate = null;
    this.endDate = null;
    this.input.value = '';
    this.render();
    this.closeDropdown();
    if (this.onChangeCallback) {
      this.onChangeCallback(null, null);
    }
  }

  /**
   * Confirma la selección del rango de fechas. Si solo se seleccionó una fecha,
   * se asume como rango de un solo día.
   */
  apply() {
    if (this.startDate && !this.endDate) {
      this.endDate = new Date(this.startDate);
    }
    this.updateInputText();
    this.closeDropdown();
    if (this.onChangeCallback) {
      this.onChangeCallback(this.startDate, this.endDate);
    }
  }

  /**
   * Actualiza el valor del input de texto de acuerdo con las fechas seleccionadas.
   */
  private updateInputText() {
    if (this.startDate && this.endDate) {
      const format = (d: Date) => {
        const day = String(d.getDate()).padStart(2, '0');
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const year = d.getFullYear();
        return `${day}/${month}/${year}`;
      };
      this.input.value = `${format(this.startDate)} - ${format(this.endDate)}`;
    } else {
      this.input.value = '';
    }
  }

  /**
   * Renderiza dinámicamente los días, meses y años en el calendario.
   */
  private render() {
    // Render month custom options list
    this.monthOptions.innerHTML = '';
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
    monthNames.forEach((m, idx) => {
      const optEl = document.createElement('div');
      optEl.className = 'm3-calendar-select-option';
      if (idx === this.currentMonth) optEl.classList.add('active');
      optEl.textContent = m;
      optEl.addEventListener('click', e => {
        e.stopPropagation();
        this.currentMonth = idx;
        this.monthSelectContainer.classList.remove('open');
        this.render();
      });
      this.monthOptions.appendChild(optEl);
    });
    this.monthTrigger.textContent = monthNames[this.currentMonth];

    // Render year custom options list (from current selection - 5 to current system year)
    this.yearOptions.innerHTML = '';
    const currentYearNum = new Date().getFullYear();
    const years = [];
    const startYear = this.currentYear - 5;
    const endYear = Math.max(this.currentYear, currentYearNum);
    for (let y = startYear; y <= endYear; y++) {
      years.push(y);
    }

    years.forEach(y => {
      const optEl = document.createElement('div');
      optEl.className = 'm3-calendar-select-option';
      if (y === this.currentYear) optEl.classList.add('active');
      optEl.textContent = String(y);
      optEl.addEventListener('click', e => {
        e.stopPropagation();
        this.currentYear = y;
        this.yearSelectContainer.classList.remove('open');
        this.render();
      });
      this.yearOptions.appendChild(optEl);
    });
    this.yearTrigger.textContent = String(this.currentYear);

    this.daysGrid.innerHTML = '';

    // Calculate total days in current month
    const totalDays = new Date(this.currentYear, this.currentMonth + 1, 0).getDate();

    // Calculate starting weekday (Mon = 0, Tue = 1 ... Sun = 6)
    let startDay = new Date(this.currentYear, this.currentMonth, 1).getDay();
    let startDayShifted = startDay === 0 ? 6 : startDay - 1;

    // Render padding cells for first week offset
    for (let i = 0; i < startDayShifted; i++) {
      const emptyCell = document.createElement('div');
      emptyCell.className = 'm3-calendar-day empty';
      this.daysGrid.appendChild(emptyCell);
    }

    // Render active days
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    for (let day = 1; day <= totalDays; day++) {
      const dayEl = document.createElement('div');
      dayEl.className = 'm3-calendar-day';
      dayEl.textContent = String(day);

      const date = new Date(this.currentYear, this.currentMonth, day);
      date.setHours(0, 0, 0, 0);

      // Check states
      const isToday = date.getTime() === today.getTime();
      if (isToday) dayEl.classList.add('is-today');

      const isStart = this.startDate && date.getTime() === this.startDate.getTime();
      const isEnd = this.endDate && date.getTime() === this.endDate.getTime();
      const inRange =
        this.startDate &&
        this.endDate &&
        date.getTime() > this.startDate.getTime() &&
        date.getTime() < this.endDate.getTime();

      if (isStart) {
        dayEl.classList.add('active-start');
        if (this.endDate) dayEl.classList.add('has-range-end');
      }
      if (isEnd) {
        dayEl.classList.add('active-end');
        if (this.startDate) dayEl.classList.add('has-range-start');
      }
      if (inRange) {
        dayEl.classList.add('in-range');
      }

      dayEl.addEventListener('click', e => {
        e.stopPropagation();
        this.selectDate(date);
      });

      this.daysGrid.appendChild(dayEl);
    }
  }

  /**
   * Gestiona la selección interactiva de fechas al hacer clic.
   * @param {Date} date - Objeto de fecha seleccionado.
   */
  selectDate(date: Date) {
    if (!this.startDate || (this.startDate && this.endDate)) {
      this.startDate = date;
      this.endDate = null;
    } else {
      if (date < this.startDate) {
        this.startDate = date;
      } else {
        this.endDate = date;
        // Auto-apply when range is complete
        this.apply();
        return;
      }
    }
    this.render();
  }
}
