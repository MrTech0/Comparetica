import test from 'node:test';
import assert from 'node:assert/strict';
import { tier, tiersFromJson } from '../src/js/domain/commissions.ts';
import { compareGas } from '../src/js/views/calculator/offers.ts';
import type { TarifaGas } from '../src/js/domain/tariffs.ts';

test('los tramos antiguos sin tipo ni unidad y los actuales conservan ceros, decimales y campos adicionales', () => {
  for (const empty of [null, '', '[]']) assert.deepEqual(tiersFromJson(empty), []);
  const raw = [
    { hasta: '0', comision: 0 },
    { tipo: 'rango', desde: ' 0 ', hasta: '4.625', unidad: 'kW', comision: '21.55', extra: { id: 2 } },
    { tipo: 'desde', desde: 4.625, comision: 35.01 },
  ];
  assert.deepEqual(tiersFromJson(JSON.stringify(raw)), [
    { tipo: 'hasta', hasta: 0, comision: 0 },
    { tipo: 'rango', desde: 0, hasta: 4.625, unidad: 'kW', comision: 21.55, extra: { id: 2 } },
    { tipo: 'desde', desde: 4.625, comision: 35.01 },
  ]);
});

test('solo un tipo ausente permite interpretar un tramo antiguo como «hasta»', () => {
  for (const tipo of [false, null, '', 0, 'otro']) {
    assert.throws(() => tier({ tipo, hasta: 4, comision: 1 }), /tramo/i, String(tipo));
  }
  for (const invalid of [
    { comision: 4, desde: 2 },
    { comision: 4, hasta: 3, desde: 1 },
    { tipo: 'desde', desde: 0, hasta: 1, comision: 4 },
    { tipo: 'rango', desde: 0, comision: 4 },
    { tipo: 'rango', desde: 2, hasta: 1, comision: 4 },
    { hasta: 100, unidad: 'MW', comision: 2 },
  ])
    assert.throws(() => tier(invalid), /tramo/i);
});

test('ni los importes ni los límites aceptan valores ambiguos, no finitos o negativos', () => {
  for (const invalid of ['0x20', '0b10', '', '  ', '20 €', -1, '-1', null, false, [], {}, Infinity, NaN, '1e500']) {
    for (const field of ['comision', 'desde', 'hasta']) {
      const row = { tipo: 'rango', desde: 0, hasta: 100, comision: 20, [field]: invalid };
      assert.throws(() => tier(row), /tramo/i, field + ' = ' + String(invalid));
    }
  }
});

test('el grupo se rechaza completo y sus errores no revelan el contenido del JSON', () => {
  for (const raw of ['PRIVADO', '{"dato":"PRIVADO"}', 'null', '[{"hasta":5,"comision":2},{"comision":"PRIVADO"}]']) {
    assert.throws(
      () => tiersFromJson(raw),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /comisión/i);
        assert.doesNotMatch(error.message, /PRIVADO/);
        return true;
      },
    );
  }
});

const gas: TarifaGas = {
  id: 1,
  nombre: 'Gas',
  comercializadora_id: 1,
  comercializadora_nombre: 'Demo',
  tipo_tarifa: 'RL.1',
  termino_fijo: 10,
  termino_variable: 0.1,
  comision_tramos_consumo: null,
  activo: 1,
  notas: null,
  creado_en: null,
};

function offer(consumo: number, sources: string[]) {
  const tariffs = sources.map((source, i) => ({ ...gas, id: i + 1, comision_tramos_consumo: source }));
  const input = {
    tariffType: gas.tipo_tarifa,
    consumo,
    dias: 365,
    fixedPrice: 15,
    variablePrice: 0.2,
    impuestoHidrocarburos: 0,
    alquiler: 0,
    iva: 21,
  };
  return compareGas(input, tariffs).results.map(row => row.tariff.resolvedComision);
}

test('el cálculo conserva los límites inclusivos, la última coincidencia y la regla para huecos', () => {
  const ranges = JSON.stringify([
    { tipo: 'rango', desde: 10, hasta: 20.25, comision: 11 },
    { tipo: 'rango', desde: 20.25, hasta: 20.25, comision: 0 },
    { tipo: 'desde', desde: 30, comision: 19.99 },
  ]);
  const legacy = '[{"hasta":20.25,"comision":7}]';
  for (const [kwh, expected] of [
    [9, 0],
    [10, 11],
    [20.24, 11],
    [20.25, 0],
    [21, 19.99],
    [30, 19.99],
  ]) {
    assert.deepEqual(offer(kwh, [ranges, legacy]), [expected, 7], String(kwh));
  }
});

test('una comisión de potencia no se aplica al consumo de gas ni afecta a las demás ofertas', t => {
  t.mock.method(console, 'error', () => {});
  const wrong = '[{"tipo":"desde","desde":0,"unidad":"kW","comision":75}]';
  const damaged = '[{"hasta":50,"comision":99},{"tipo":"desde","desde":30,"comision":false}]';
  const valid = '[{"tipo":"desde","desde":30,"unidad":"kWh","comision":5.25}]';
  assert.deepEqual(offer(30, [wrong, damaged, valid]), [0, 0, 5.25]);
});
