import assert from 'node:assert/strict';
import test from 'node:test';

test('los esquemas de objetos validan sin intentar generar código bloqueado por la CSP de Tauri', async t => {
  // Aunque Zod capture el error, el mero intento de construir una función dispara un aviso de CSP.
  const constructor = t.mock.method(globalThis, 'Function', function () {
    throw new EvalError('La política de la aplicación prohíbe generar código desde texto.');
  });
  const { z } = await import('../src/js/validation.ts');
  const schema = z.object({ amount: z.number() });

  assert.deepEqual(schema.parse({ amount: 0 }), { amount: 0 });
  const invalid = schema.safeParse({ amount: '0' });
  assert.equal(invalid.success, false);
  assert.deepEqual(invalid.error.issues[0].path, ['amount']);
  assert.equal(constructor.mock.callCount(), 0, 'Se intentó ejecutar Function en el entorno de la interfaz');
});
