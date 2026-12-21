import type { ClienteImportRow } from '../tauri_commands.ts';
import { normalizeCups, normalizeDocument } from '../utils/validators.ts';
import { calendarDay, contractEnd } from '../domain/renewals.ts';
import type { CsvData } from './parser.ts';

export const columns = [
  { name: 'nombre_empresa', type: 'TEXT', notnull: true, label: 'Nombre / Empresa *' },
  { name: 'cif', type: 'TEXT', notnull: true, label: 'CIF / DNI / NIF *' },
  { name: 'agente_nombre', type: 'TEXT', notnull: false, label: 'Agente / Comercial' },
  { name: 'representante', type: 'TEXT', notnull: false, label: 'Representante' },
  { name: 'cups', type: 'TEXT', notnull: false, label: 'CUPS' },
  { name: 'email', type: 'TEXT', notnull: false, label: 'Email de Contacto' },
  { name: 'fecha_firma', type: 'TEXT', notnull: false, label: 'Fecha Firma Contrato (Opcional - Renovación)' },
  {
    name: 'fecha_vencimiento',
    type: 'TEXT',
    notnull: false,
    label: 'Fecha Vencimiento Contrato (Opcional - Renovación)',
  },
] as const;

type Column = (typeof columns)[number]['name'];
export type Mapping = Record<Column, number>;

/**
 * Normaliza cadenas quitando mayúsculas, acentos, diacríticos y signos.
 */
function normalizeHeader(str: string) {
  if (!str) return '';
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Auto-asocia columnas del CSV con columnas de la BD usando sinónimos normalizados.
 */
export function autoMatchColumns(headers: string[]): Mapping {
  const columnMappings = {} as Mapping;

  const synonymsMap = {
    nombre_empresa: [
      'nombre',
      'empresa',
      'razonsocial',
      'cliente',
      'name',
      'company',
      'titular',
      'nombreempresa',
      'clienteempresa',
    ],
    cif: ['cif', 'dni', 'nif', 'documento', 'taxid', 'identificacion', 'cifdni', 'cifnif', 'nifcif'],
    agente_nombre: ['agente', 'comercial', 'agentenombre', 'nombreagente', 'agentecomercial', 'nombrecomercial'],
    representante: ['representante', 'contacto', 'personadecontacto', 'contact', 'representantelegal', 'persona'],
    cups: ['cups', 'codigocups', 'suministro', 'cupsluz', 'cupsgas', 'punto'],
    email: ['email', 'correo', 'emaildecontacto', 'mail', 'correoelectronico', 'contactoemail'],
    fecha_firma: ['fechafirma', 'fechadefirma', 'firma'],
    fecha_vencimiento: ['fechavencimiento', 'fechadevencimiento', 'vencimiento'],
  };
  const normalizedHeaders = headers.map(normalizeHeader);

  columns.forEach(crmCol => {
    const normCrmName = normalizeHeader(crmCol.name);
    const normCrmLabel = normalizeHeader(crmCol.label);
    const knownSynonyms = [...synonymsMap[crmCol.name], normCrmName, normCrmLabel];

    let bestIndex = normalizedHeaders.findIndex(header => header && knownSynonyms.includes(header));
    if (bestIndex === -1) {
      bestIndex = normalizedHeaders.findIndex(header => header && header.includes(normCrmName));
    }

    columnMappings[crmCol.name] = bestIndex;
  });

  return columnMappings;
}

function date(value: string, index: number) {
  const es = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  const day = es ? es[3] + '-' + es[2].padStart(2, '0') + '-' + es[1].padStart(2, '0') : value;
  if (day !== calendarDay(day))
    throw new Error('Fecha inválida en el registro ' + (index + 1) + '. Usa DD/MM/AAAA o AAAA-MM-DD.');
  return day;
}

export function mapRecords(data: CsvData, mapping: Mapping): ClienteImportRow[] {
  const missing = columns.filter(c => c.notnull && !(mapping[c.name] >= 0));
  if (missing.length)
    throw new Error(
      'Debes asociar los campos obligatorios del CRM. Faltan ' + missing.map(c => c.label).join(', ') + '.',
    );
  const used = Object.values(mapping).filter(index => index >= 0);
  if (new Set(used).size !== used.length)
    throw new Error('Una misma columna está asignada a varios campos. Revisa la asociación.');
  const header = normalizeHeader(data.headers[mapping.cups]);
  return data.rows.map((row, index) => {
    const get = (key: Column) => row[mapping[key]]?.trim() || '';
    const item: ClienteImportRow = { nombre_empresa: get('nombre_empresa'), cif: normalizeDocument(get('cif')) };
    if (!item.nombre_empresa || !item.cif) return item;
    for (const key of ['representante', 'email', 'agente_nombre'] as const) if (get(key)) item[key] = get(key);
    if (get('cups')) {
      item.cups = normalizeCups(get('cups'));
      if (header === 'cupsgas') item.tipo_energia = 'GAS';
      if (header === 'cupsluz') item.tipo_energia = 'LUZ';
    }
    const start = get('fecha_firma'),
      end = get('fecha_vencimiento');
    if (start || end) {
      // SQLite exige un texto. La fecha desconocida se muestra como un guion en renovaciones.
      item.fecha_firma = start ? date(start, index) : '';
      item.fecha_vencimiento = end ? date(end, index) : contractEnd(item.fecha_firma, 12);
      if (!item.fecha_vencimiento)
        throw new Error('Vencimiento fuera del intervalo admitido en el registro ' + (index + 1) + '.');
      if (start && item.fecha_vencimiento < item.fecha_firma)
        throw new Error('Vencimiento anterior a la firma en el registro ' + (index + 1) + '.');
    }
    return item;
  });
}
