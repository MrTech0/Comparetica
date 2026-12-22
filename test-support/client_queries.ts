import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { connectSqlite } from './sqlite.ts';
import type { Cliente, ClienteResumen } from '../src/js/domain/clients.ts';
import {
  getClienteResumenPorId,
  getClientesForSelect,
  getClientes,
  getClientesPaginated,
  getComparativas,
} from '../src/js/db.ts';

// Medición manual. Comprobar resultados fuera del cronómetro, sin fijar umbrales de tiempo en CI.
const schema = readFileSync(new URL('../src-tauri/src/db/schema.rs', import.meta.url), 'utf8');
const tables = schema.match(/CREATE TABLE IF NOT EXISTS \w+\s*\([\s\S]*?\n\s*\);/g);
const indexes = schema.match(/CREATE INDEX IF NOT EXISTS idx_\w+ ON \w+\(cliente_id\);/g);
assert.ok(tables && tables.length === 9);
assert.ok(indexes && indexes.length === 2);

async function median<T>(query: () => Promise<T>, check: (value: T) => void) {
  check(await query());
  const samples: number[] = [];
  for (let i = 0; i < 5; i++) {
    const start = performance.now();
    const rows = await query();
    samples.push(performance.now() - start);
    check(rows);
  }
  return samples.sort((a, b) => a - b)[2].toFixed(3);
}

test('Consultas de clientes con SQLite en memoria', async t => {
  const sql = connectSqlite(t);
  sql.exec(tables.join('\n') + indexes.join('\n'));
  sql.exec(readFileSync(new URL('../src-tauri/src/db/comparison_links.sql', import.meta.url), 'utf8'));
  const client = sql.prepare(
    "INSERT INTO clientes (id,nombre_empresa,cif,creado_en) VALUES (?,?,?,datetime('now','-60 days'))",
  );
  const point = sql.prepare('INSERT INTO puntos_suministro(cliente_id,cups) VALUES (?,?)');
  const offer = sql.prepare(
    "INSERT INTO comparativas(cliente_nombre,tipo_energia,datos_cliente_json,estado) VALUES (?,'GAS',?,?)",
  );
  t.diagnostic(
    'Node ' + process.version + ' · SQLite ' + sql.prepare('SELECT sqlite_version() AS version').get()?.version,
  );
  // Solo se mide el coste de transportar el texto de una imagen en el JSON. No se renderiza.
  const logo = process.argv.includes('--logo-16k') ? 'data:image/png;base64,' + 'A'.repeat(16384) : null;
  t.diagnostic(logo ? 'Carga simulada de 16 KiB por logotipo' : 'Sin logotipos');
  t.diagnostic('Caso (ms) | Fichas | Lista completa | Selector | Por ID | Primera página | Última página | Historial');
  for (const sample of ['únicos', 'homónimos', 'sin aceptadas']) {
    for (const n of [250, 500, 1000, 2000]) {
      sql.exec('DELETE FROM comparativas;DELETE FROM clientes;BEGIN');
      const ids: number[] = [];
      const accepted = new Set<number>();
      for (let id = 1; id <= n; id++) {
        const duplicate = sample === 'homónimos';
        const name = 'Cliente ' + String(duplicate ? Math.ceil(id / 2) : id).padStart(4, '0');
        const ok = sample === 'únicos' || (duplicate && id % 2 === 0);
        if (ok) accepted.add(id);
        client.run(id, name, 'C' + id);
        point.run(id, 'P' + id);
        offer.run(
          name,
          JSON.stringify({ clientId: id, currentGasCost: 600, companySnapshot: { config: {}, logo } }),
          ok ? 'Aceptada' : 'Rechazada',
        );
        ids.push(id);
      }
      sql.exec('COMMIT');
      const verify = (rows: ClienteResumen[]) => {
        assert.equal(rows.length, n);
        assert.deepEqual(
          rows.map(row => row.id),
          ids,
        );
      };
      const verifyFlags = (rows: Cliente[]) => {
        for (const row of rows) assert.equal(row.tiene_aceptada, Number(accepted.has(row.id)));
      };
      const all = await median(
        () => getClientes({ soloActivos: true }),
        rows => {
          verify(rows);
          verifyFlags(rows);
        },
      );
      const measurePage = (number: number) =>
        median(
          () => getClientesPaginated(number),
          result => {
            assert.equal(result.totalCount, n);
            assert.deepEqual(
              result.clients.map(row => row.id),
              ids.slice((number - 1) * 25, number * 25),
            );
            verifyFlags(result.clients);
          },
        );
      const first = await measurePage(1);
      const last = await measurePage(n / 25);
      const history = await median(
        () => getComparativas(),
        rows => assert.equal(rows.length, n),
      );
      const selector = await median(() => getClientesForSelect('all'), verify);
      const byId = await median(
        () => getClienteResumenPorId(n),
        row => assert.equal(row?.id, n),
      );
      t.diagnostic([sample, n, all, selector, byId, first, last, history].join(' | '));
    }
  }
});
