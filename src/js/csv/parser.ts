export interface CsvData {
  headers: string[];
  rows: string[][];
}

export function decodeCsv(bytes: Uint8Array) {
  // El descodificador de Windows-1252 admite también bytes de ficheros binarios.
  if (bytes.includes(0) || (bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff))
    return null;
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), confirm: false };
  } catch {
    return { text: new TextDecoder('windows-1252').decode(bytes), confirm: true };
  }
}

/**
 * Parsea texto CSV detectando automáticamente el delimitador (;, ,, tab).
 */
export function parseCSVText(text: string): CsvData {
  const source = text.replace(/^\uFEFF/, '');
  if (!source.trim()) return { headers: [], rows: [] };

  // Contar separadores fuera de comillas en la primera fila completa.
  const delimiterCounts: Record<string, number> = { ';': 0, ',': 0, '\t': 0 };
  let inQuotes = false;
  let recordStart = 0;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (char === '"') {
      if (inQuotes && source[i + 1] === '"') i++;
      else inQuotes = !inQuotes;
    } else if (!inQuotes && (char === '\r' || char === '\n')) {
      if (source.slice(recordStart, i).trim()) break;
      for (const candidate of Object.keys(delimiterCounts)) delimiterCounts[candidate] = 0;
      if (char === '\r' && source[i + 1] === '\n') i++;
      recordStart = i + 1;
    } else if (!inQuotes && Object.hasOwn(delimiterCounts, char)) {
      delimiterCounts[char]++;
    }
  }

  let delimiter = ';';
  for (const candidate of [',', '\t']) {
    if (delimiterCounts[candidate] > delimiterCounts[delimiter]) delimiter = candidate;
  }

  const records: string[][] = [];
  let row: string[] = [];
  let current = '';
  inQuotes = false;
  recordStart = 0;
  const finishRecord = (end: number) => {
    row.push(current.trim());
    if (source.slice(recordStart, end).trim()) records.push(row);
    row = [];
    current = '';
  };

  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (char === '"') {
      if (inQuotes && source[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === delimiter && !inQuotes) {
      row.push(current.trim());
      current = '';
    } else if (!inQuotes && (char === '\r' || char === '\n')) {
      finishRecord(i);
      if (char === '\r' && source[i + 1] === '\n') i++;
      recordStart = i + 1;
    } else {
      current += char;
    }
  }

  if (inQuotes) throw new Error('El archivo CSV tiene un campo entre comillas sin cerrar.');
  finishRecord(source.length);
  const [headers = [], ...rows] = records;
  return { headers, rows: rows.filter(record => record.some(value => value.length > 0)) };
}
