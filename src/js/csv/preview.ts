import { columns as crmColumns, type Mapping } from './mapping.ts';
import type { CsvData } from './parser.ts';

export function renderMappingUI(parsedCsvData: CsvData, columnMappings: Mapping) {
  const container = document.getElementById('csv-mapping-rows');
  if (!container) return;

  container.innerHTML = '';

  crmColumns.forEach((crmCol, idx) => {
    const rowDiv = document.createElement('div');
    rowDiv.className = 'm3-field-row';
    const isLast = idx === crmColumns.length - 1;
    rowDiv.style.cssText = `display: flex; align-items: center; justify-content: space-between; padding: 12px 14px; border-bottom: ${isLast ? 'none' : '1px solid var(--color-outline-variant)'}; gap: 24px; transition: background-color var(--transition-fast);`;

    rowDiv.addEventListener('mouseenter', () => {
      rowDiv.style.backgroundColor = 'var(--color-surface-variant)';
    });
    rowDiv.addEventListener('mouseleave', () => {
      rowDiv.style.backgroundColor = 'transparent';
    });

    const cleanLabelText = crmCol.label.replace(/\*/g, '').trim();
    const isRequired = crmCol.notnull;

    const labelDiv = document.createElement('div');
    labelDiv.style.flex = '1';
    labelDiv.innerHTML = `
      <span style="color: var(--color-on-surface); font-size: 14px; font-weight: 600;">${cleanLabelText}</span>
      ${isRequired ? '<span style="color: var(--color-error); font-weight: bold; margin-left: 4px;" title="Campo obligatorio">*</span>' : ''}
    `;

    const selectDiv = document.createElement('div');
    selectDiv.style.flex = '1.2';

    const select = document.createElement('select');
    select.className = 'm3-input';
    select.style.cssText =
      'width: 100%; padding: 8px 12px; border-radius: var(--radius-sm); border: 1px solid var(--color-outline); background-color: var(--color-surface); color: var(--color-on-surface); font-size: 13px; font-weight: 500; cursor: pointer; outline: none; transition: border-color var(--transition-fast);';
    select.dataset.crmColumn = crmCol.name;

    select.addEventListener('focus', () => {
      select.style.borderColor = 'var(--color-primary)';
    });
    select.addEventListener('blur', () => {
      select.style.borderColor = 'var(--color-outline)';
    });

    // Opción no asignar
    const defaultOption = document.createElement('option');
    defaultOption.value = '-1';
    defaultOption.textContent = '-- No importar esta columna --';
    select.appendChild(defaultOption);

    // Opciones del CSV
    parsedCsvData.headers.forEach((headerName, index) => {
      const option = document.createElement('option');
      option.value = index.toString();
      option.textContent = `Columna ${index + 1}: ${headerName}`;

      if (columnMappings[crmCol.name] === index) {
        option.selected = true;
      }
      select.appendChild(option);
    });

    select.addEventListener('change', () => {
      columnMappings[crmCol.name] = parseInt(select.value, 10);
      renderPreviewTable();
    });

    selectDiv.appendChild(select);
    rowDiv.appendChild(labelDiv);
    rowDiv.appendChild(selectDiv);
    container.appendChild(rowDiv);
  });

  renderPreviewTable();

  function renderPreviewTable() {
    const thead = document.getElementById('csv-preview-thead');
    const tbody = document.getElementById('csv-preview-tbody');

    if (!thead || !tbody) return;

    thead.innerHTML = '';
    tbody.innerHTML = '';

    const mappedCrmCols = crmColumns.filter(
      col => columnMappings[col.name] !== undefined && columnMappings[col.name] !== -1,
    );

    if (mappedCrmCols.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align: center; color: var(--color-on-surface-variant); padding: 16px;">Selecciona al menos una columna para ver la vista previa.</td></tr>`;
      return;
    }

    // Header row
    const trHead = document.createElement('tr');
    mappedCrmCols.forEach(col => {
      const th = document.createElement('th');
      th.textContent = col.label.replace(' *', '');
      trHead.appendChild(th);
    });
    thead.appendChild(trHead);

    // Prime 5 preview rows
    const previewRows = parsedCsvData.rows.slice(0, 5);
    previewRows.forEach(rowValues => {
      const trBody = document.createElement('tr');
      mappedCrmCols.forEach(col => {
        const csvIndex = columnMappings[col.name];
        const val = csvIndex >= 0 && csvIndex < rowValues.length ? rowValues[csvIndex] : '';
        const td = document.createElement('td');
        td.textContent = val;
        trBody.appendChild(td);
      });
      tbody.appendChild(trBody);
    });
  }
}
