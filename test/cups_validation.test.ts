import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { html } from '../test-support/page.ts';
import {
  type EntradaSuministro,
  type RegistroSuministro,
  getClientSupplyError,
  hasRegisteredSupply,
  normalizeSupplyPoints,
  renewalEnergy,
} from '../src/js/domain/supplies.ts';
import {
  isValidSpanishCups,
  normalizeCups,
  isValidSpanishId,
  validateDNI,
  validateNIE,
  validateCIF,
} from '../src/js/utils/validators.ts';

describe('Validación y Normalización de CUPS (src/js/utils/validators.ts)', () => {
  describe('normalizeCups()', () => {
    test('elimina espacios en blanco internos y extremos', () => {
      assert.strictEqual(normalizeCups('  ES0021 0000 1234 5678 AB  '), 'ES0021000012345678AB');
    });

    test('convierte caracteres a mayúsculas', () => {
      assert.strictEqual(normalizeCups('es0021000012345678ab'), 'ES0021000012345678AB');
      assert.strictEqual(normalizeCups('es0021000012345678ab0f'), 'ES0021000012345678AB0F');
    });

    test('maneja valores nulos, undefined o no strings defensivamente', () => {
      assert.strictEqual(normalizeCups(null), '');
      assert.strictEqual(normalizeCups(undefined), '');
      assert.strictEqual(normalizeCups(''), '');
      assert.strictEqual(normalizeCups(12345), '12345');
    });
  });

  describe('isValidSpanishCups()', () => {
    test('acepta CUPS válidos de 20 caracteres', () => {
      assert.strictEqual(isValidSpanishCups('ES0021000000000000AB'), true);
      assert.strictEqual(isValidSpanishCups('ES0031123456789012CD'), true);
      assert.strictEqual(isValidSpanishCups('ES9999999999999999ZZ'), true);
    });

    test('acepta CUPS válidos de 22 caracteres (con puntos de frontera/medida)', () => {
      assert.strictEqual(isValidSpanishCups('ES0021000000000000AB0F'), true);
      assert.strictEqual(isValidSpanishCups('ES0031123456789012CD1P'), true);
      assert.strictEqual(isValidSpanishCups('ES0031123456789012CD2A'), true);
    });

    test('acepta CUPS con minúsculas o espacios si se normaliza previamente', () => {
      const raw = ' es 0021 0000 0000 0000 ab 0f ';
      assert.strictEqual(isValidSpanishCups(normalizeCups(raw)), true);
    });

    test('rechaza cadenas vacías, nulas o no string', () => {
      assert.strictEqual(isValidSpanishCups(''), false);
      assert.strictEqual(isValidSpanishCups(null), false);
      assert.strictEqual(isValidSpanishCups(undefined), false);
      assert.strictEqual(isValidSpanishCups(12345), false);
    });

    test('rechaza CUPS que no comiencen por ES', () => {
      assert.strictEqual(isValidSpanishCups('FR0021000000000000AB'), false);
      assert.strictEqual(isValidSpanishCups('PT0021000000000000AB'), false);
      assert.strictEqual(isValidSpanishCups('002100000000000000AB'), false);
    });

    test('rechaza CUPS con longitud diferente de 20 o 22 caracteres', () => {
      // 19 caracteres
      assert.strictEqual(isValidSpanishCups('ES002100000000000AB'), false);
      // 21 caracteres
      assert.strictEqual(isValidSpanishCups('ES0021000000000000AB0'), false);
      // 23 caracteres
      assert.strictEqual(isValidSpanishCups('ES0021000000000000AB0F1'), false);
    });

    test('rechaza CUPS con caracteres no numéricos en los 16 dígitos centrales', () => {
      assert.strictEqual(isValidSpanishCups('ES00210000A0000000AB'), false);
      assert.strictEqual(isValidSpanishCups('ES00210000-0000000AB'), false);
    });

    test('rechaza CUPS con dígitos en las letras de control de posición 19-20', () => {
      assert.strictEqual(isValidSpanishCups('ES002100000000000012'), false);
      assert.strictEqual(isValidSpanishCups('ES0021000000000000A1'), false);
    });
  });

  describe('isValidSpanishId()', () => {
    test('valida DNI correctamente', () => {
      // DNI válido conocido (ej. 12345678Z)
      assert.strictEqual(isValidSpanishId('12345678Z'), true);
      assert.strictEqual(isValidSpanishId('12345678A'), false); // Letra errónea
    });

    test('valida CIF de empresa correctamente', () => {
      assert.strictEqual(isValidSpanishId('B12345674'), true);
      assert.strictEqual(isValidSpanishId('B12345670'), false); // Control erróneo
    });

    test('valida NIE de extranjero correctamente', () => {
      assert.strictEqual(isValidSpanishId('X1234567L'), true);
      assert.strictEqual(isValidSpanishId('X1234567A'), false); // Letra errónea
    });

    test('rechaza valores no válidos o vacíos', () => {
      assert.strictEqual(isValidSpanishId(''), false);
      assert.strictEqual(isValidSpanishId(null), false);
      assert.strictEqual(isValidSpanishId('INVALID123'), false);
    });
  });

  describe('Validadores de documentos', () => {
    test('el validador específico de NIE no acepta un DNI válido', () => {
      assert.equal(validateDNI('12345678Z'), true);
      assert.equal(validateNIE('12345678Z'), false);
      assert.equal(isValidSpanishId('12345678Z'), true);
    });

    test('los tres prefijos de NIE y los controles numéricos y alfabéticos de CIF conservan su resultado', () => {
      for (const id of ['X1234567L', 'Y1234567X', 'Z1234567R']) {
        assert.equal(validateNIE(id), true);
        assert.equal(validateNIE(id.slice(0, -1) + 'A'), false);
      }
      assert.equal(validateCIF('B12345674'), true);
      assert.equal(validateCIF('B1234567D'), false);
      assert.equal(validateCIF('Q0000000J'), true);
      assert.equal(validateCIF('Q00000000'), false);
    });

    test('la validación general normaliza minúsculas, guiones y espacios', () => {
      for (const id of [' 12 345 678-z ', ' x-1234567-l ', 'b-12345674']) {
        assert.equal(isValidSpanishId(id), true);
      }
    });

    test('los validadores rechazan entradas vacías, incompletas o de otro tipo', () => {
      for (const validate of [validateDNI, validateNIE, validateCIF, isValidSpanishId, isValidSpanishCups]) {
        for (const input of ['', '   ', null, undefined, 123, false, {}, [], 'XYZ', '12345678']) {
          assert.equal(validate(input), false);
        }
      }
    });
  });

  describe('Reglas de Negocio: Suministros y Comparador', () => {
    const luz: EntradaSuministro = { direccionAlias: '', cups: 'ES0021000000000000AB', tipoEnergia: 'LUZ' };
    const gas: EntradaSuministro = { direccionAlias: '', cups: 'ES0031000000000000CD0F', tipoEnergia: 'GAS' };

    test('el alta requiere al menos un punto y valida todos los CUPS', () => {
      assert.match(getClientSupplyError([]) ?? '', /al menos un código CUPS/);
      assert.match(getClientSupplyError([luz, { ...gas, cups: 'ES123' }]) ?? '', /ES123/);
      assert.equal(getClientSupplyError([luz]), null);
      assert.equal(getClientSupplyError([luz, gas]), null);
    });

    test('cada punto nuevo debe indicar LUZ o GAS', () => {
      for (const tipoEnergia of ['DUAL', '', null, undefined, 'OTRO']) {
        // Comprobar la validación en tiempo de ejecución antes de disponer de una energía válida.
        const validate = getClientSupplyError as (
          inputs: readonly (Omit<EntradaSuministro, 'tipoEnergia'> & { tipoEnergia: unknown })[],
        ) => string | null;
        assert.match(validate([{ ...luz, tipoEnergia }]) ?? '', /luz o gas/i);
      }
    });
    function supply(
      cups: string,
      tipo_energia: string | null,
      direccion_alias: string | null = null,
    ): RegistroSuministro {
      return { id: 1, cliente_id: 1, cups, tipo_energia, direccion_alias, notas: null, creado_en: null };
    }
    test('los puntos registrados se normalizan sin modificar las filas originales', () => {
      const row = Object.freeze(supply(' es0021 000000000000ab ', ' Luz ', 'Local'));
      const points = normalizeSupplyPoints([
        row,
        supply(gas.cups, 'gas'),
        supply('   ', 'LUZ'),
        supply(luz.cups, 'DUAL'),
        supply(gas.cups, null),
      ]);
      assert.deepEqual(points, [{ ...row, cups: luz.cups, tipo_energia: 'LUZ' }, supply(gas.cups, 'GAS')]);
    });

    test('la comprobación del registro exige la misma energía y el mismo CUPS', () => {
      const points = [supply(gas.cups.toLowerCase(), ' Gas ')];
      assert.equal(hasRegisteredSupply(points, gas.cups, 'GAS'), true);
      assert.equal(hasRegisteredSupply(points, gas.cups, 'Luz'), false);
      assert.equal(hasRegisteredSupply(points, luz.cups, 'Gas'), false);
      assert.equal(hasRegisteredSupply([supply(gas.cups, 'DUAL')], gas.cups, 'DUAL'), false);
      assert.equal(hasRegisteredSupply([supply('', 'LUZ')], '', 'LUZ'), false);
    });

    test('el selector del comparador en index.html solo contiene LUZ y GAS, excluyendo DUAL', () => {
      const selectMatch = html.match(/<select id="calc-energy-type"[\s\S]*?<\/select>/);
      assert.ok(selectMatch, 'El elemento select #calc-energy-type debe existir en src/index.html');
      const selectHtml = selectMatch[0];
      assert.ok(selectHtml.includes('value="LUZ"'), 'Debe incluir la opción LUZ');
      assert.ok(selectHtml.includes('value="GAS"'), 'Debe incluir la opción GAS');
      assert.strictEqual(selectHtml.includes('DUAL'), false, 'No debe contener la opción DUAL');
    });

    test('el selector de renovaciones en index.html solo contiene Luz y Gas, excluyendo Dual', () => {
      const selectMatch = html.match(/<select id="manual-ren-tipo"[\s\S]*?<\/select>/);
      assert.ok(selectMatch, 'El elemento select #manual-ren-tipo debe existir en src/index.html');
      const selectHtml = selectMatch[0];
      assert.ok(selectHtml.includes('value="Luz"'), 'Debe incluir la opción Luz');
      assert.ok(selectHtml.includes('value="Gas"'), 'Debe incluir la opción Gas');
      assert.strictEqual(selectHtml.toLowerCase().includes('dual'), false, 'No debe contener la opción Dual');
    });

    test('las renovaciones distinguen ambas energías y dejan sin asignar un tipo desconocido', () => {
      assert.equal(renewalEnergy('LUZ'), 'Luz');
      assert.equal(renewalEnergy(' Luz '), 'Luz');
      assert.equal(renewalEnergy('GAS'), 'Gas');
      assert.equal(renewalEnergy('gas'), 'Gas');
      for (const value of ['DUAL', 'GASOLINA', '', null]) assert.equal(renewalEnergy(value), null);
    });
  });
});
