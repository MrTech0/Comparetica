/**
 * Módulo de validación y normalización de identificadores y suministros en España.
 * Comparetica - Utilidades de validación
 */

/**
 * Normaliza un código CUPS: elimina espacios en blanco intermedios y extremos,
 * y lo convierte a mayúsculas.
 */
export function normalizeCups(cups: unknown): string {
  if (cups === null || cups === undefined) return '';
  return String(cups).replace(/\s+/g, '').toUpperCase();
}

/**
 * Comprueba el formato de un CUPS sin consultar el registro ni recalcular las letras de control:
 * - Prefijo de país 'ES'.
 * - 16 dígitos numéricos (distribuidora + número de suministro).
 * - 2 letras de control (A-Z).
 * - Opcionalmente 2 caracteres alfanuméricos de puntos de medida/frontera (0-9, A-Z).
 * Longitud total permitida: exactamente 20 o 22 caracteres.
 */
export function isValidSpanishCups(cups: unknown): boolean {
  if (typeof cups !== 'string') return false;
  const cleanCups = cups.trim().toUpperCase();
  if (cleanCups.length !== 20 && cleanCups.length !== 22) return false;

  const cupsRegex = /^ES\d{16}[A-Z]{2}([0-9A-Z]{2})?$/;
  return cupsRegex.test(cleanCups);
}

/**
 * Valida un DNI español con su dígito de control correspondiente.
 */
export function validateDNI(dni: unknown): boolean {
  if (typeof dni !== 'string') return false;
  const match = dni.match(/^(\d{8})([A-Z])$/);
  if (!match) return false;
  const num = parseInt(match[1], 10);
  const letter = match[2];
  const letters = 'TRWAGMYFPDXBNJZSQVHLCKE';
  return letters[num % 23] === letter;
}

/**
 * Valida un NIE de residente extranjero en España.
 */
export function validateNIE(nie: unknown): boolean {
  if (typeof nie !== 'string' || !/^[XYZ]/.test(nie)) return false;
  const cleanNie = nie.replace(/^X/, '0').replace(/^Y/, '1').replace(/^Z/, '2');
  return validateDNI(cleanNie);
}

/**
 * Valida un CIF de persona jurídica u organización en España.
 */
export function validateCIF(cif: unknown): boolean {
  if (typeof cif !== 'string') return false;
  const match = cif.match(/^([ABCDEFGHJNPQRSUVW])(\d{7})([0-9A-J])$/);
  if (!match) return false;

  const letter = match[1];
  const digits = match[2];
  const control = match[3];

  let oddSum = 0;
  let evenSum = 0;

  for (let i = 0; i < 7; i++) {
    const d = parseInt(digits.charAt(i), 10);
    if (i % 2 === 0) {
      let temp = d * 2;
      if (temp > 9) temp -= 9;
      oddSum += temp;
    } else {
      evenSum += d;
    }
  }

  const totalSum = oddSum + evenSum;
  const controlDigit = (10 - (totalSum % 10)) % 10;
  const letters = 'JABCDEFGHI';
  const controlLetter = letters.charAt(controlDigit);

  if ('KPQRSNW'.includes(letter)) {
    return control === controlLetter;
  } else if ('ABEHMX'.includes(letter)) {
    return parseInt(control, 10) === controlDigit;
  } else {
    return parseInt(control, 10) === controlDigit || control === controlLetter;
  }
}

export function normalizeDocument(value: string) {
  return value.toUpperCase().replace(/[\s-]/g, '');
}

/**
 * Valida un documento de identidad español (DNI, NIE o CIF).
 */
export function isValidSpanishId(id: unknown): boolean {
  if (typeof id !== 'string' || !id) return false;
  const cleanId = normalizeDocument(id);
  if (/^[XYZ]/.test(cleanId)) return validateNIE(cleanId);
  if (/^[ABCDEFGHJNPQRSUVW]/.test(cleanId)) return validateCIF(cleanId);
  if (/^\d/.test(cleanId)) return validateDNI(cleanId);
  return false;
}
