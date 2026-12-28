import test from 'node:test';
import assert from 'node:assert/strict';
import { readComparison } from '../src/js/domain/comparisons.ts';

test('la lectura conserva totales parciales, ceros y campos desconocidos de una comparativa antigua', () => {
  const original = {
    currentLightCost: 0,
    currentGasCostDetail: { period: { fijo: 0 }, annual: { total: 36.5 } },
    proposedCostDetail: { annual: { total: 0, ajusteAnterior: 5 } },
    proposedTariffSnapshot: { nombre: 'Histórica', potencia_p3: null, etiqueta: 'anterior' },
    companySnapshot: { config: { name: 'Asesoría', extra: 'dato' }, logo: null },
    gasInput: { consumo: 0, valorAnterior: 3 },
    lightInput: null,
    apartadoAnterior: { activo: true },
  };
  const json = JSON.stringify(original);
  assert.deepEqual(readComparison(json), original);
  assert.deepEqual(readComparison(original), JSON.parse(json));
  assert.deepEqual(readComparison({}), {});
});

test('un identificador presente debe identificar inequívocamente una ficha', () => {
  for (const clientId of ['1', null, 0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => readComparison({ clientId }), /comparativa/i, String(clientId));
  }
});

test('se rechazan tipos y cantidades inválidos incluso en datos parciales o anidados', () => {
  const invalid = [
    null,
    [],
    '7',
    'null',
    { lightInput: [] },
    { lightInput: { hasExcedente: 'false' } },
    { lightInput: { p6EnePrice: '0' } },
    { lightInput: { p3Pot: -1 } },
    { gasInput: { dias: 0 } },
    { gasInput: { consumo: '12' } },
    { gasInput: { tariffType: '2.0TD' } },
    { currentGasCost: '35' },
    { currentLightCost: Number.NaN },
    { currentLightCostDetail: { period: { energiaP6: [] } } },
    { currentGasCostDetail: { annual: { hidrocarburos: '0' } } },
    { proposedCostDetail: { annual: { total: Infinity } } },
    { proposedCostDetail: { period: { fijo: true } } },
    { proposedTariffSnapshot: { tipo_tarifa: 42 } },
    { proposedTariffSnapshot: { tipo_tarifa: 'RL.99' } },
    { proposedTariffSnapshot: { potencia_p4: '2' } },
    { proposedTariffSnapshot: { nombre: {} } },
    { companySnapshot: { logo: {} } },
    { companySnapshot: { config: { consultora_nombre: ['texto'] } } },
  ];
  for (const value of invalid) assert.throws(() => readComparison(value), /comparativa/i, JSON.stringify(value));
});

test('los errores no incluyen los datos del JSON ni los valores rechazados', () => {
  for (const value of ['{"dato":"PRIVADO",}', '{"clientId":"PRIVADO"}']) {
    assert.throws(
      () => readComparison(value),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /comparativa/i);
        assert.doesNotMatch(error.message, /PRIVADO/);
        return true;
      },
    );
  }
});
