import { connectSqlite } from '../test-support/sqlite.ts';
import { getTauri } from '../src/js/ipc.ts';
import { mockGlobals, type Invocation } from '../test-support/environment.ts';
import type { EstadoCliente } from '../src/js/domain/clients.ts';
import test, { describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  getClientInactivityParams,
  saveClientInactivityParams,
  updateClienteEstado,
  syncClientesEstadoAutomatico,
  getClientesForSelect,
  searchClientes,
} from '../src/js/db.ts';
import { generateLopdCertificatePdf } from '../src/js/pdf/certificate.ts';

describe('Ciclo de Vida de Clientes y Bloqueo LOPD (src/js/db.ts)', () => {
  let sql: ReturnType<typeof connectSqlite>;
  interface ClientRow {
    id: number;
    nombre_empresa: string;
    estado: EstadoCliente;
    creado_en?: string | null;
    bloqueado_en?: string | null;
    bloqueado_hasta?: string | null;
  }
  const addClient = ({
    id,
    nombre_empresa,
    estado,
    creado_en = null,
    bloqueado_en = null,
    bloqueado_hasta = null,
  }: ClientRow) => {
    sql
      .prepare(
        'INSERT INTO clientes (id,nombre_empresa,estado,creado_en,bloqueado_en,bloqueado_hasta) VALUES (?,?,?,?,?,?)',
      )
      .run(id, nombre_empresa, estado, creado_en, bloqueado_en, bloqueado_hasta);
  };
  const addContracts = (...rows: { id: number; cliente_id: number; cups: string; fecha_vencimiento: string }[]) => {
    const insert = sql.prepare('INSERT INTO renovaciones(id,cliente_id,cups,fecha_vencimiento) VALUES (?,?,?,?)');
    for (const row of rows) insert.run(row.id, row.cliente_id, row.cups, row.fecha_vencimiento);
  };
  const firstClient = () => {
    const row = sql.prepare('SELECT * FROM clientes ORDER BY id LIMIT 1').get();
    assert.ok(row);
    return row;
  };
  beforeEach(t => {
    assert.ok('after' in t);
    sql = connectSqlite(t);
    sql.exec(`CREATE TABLE ajustes(clave TEXT PRIMARY KEY,valor TEXT,actualizado_en TEXT);
      CREATE TABLE clientes(id INTEGER PRIMARY KEY,nombre_empresa TEXT,cif TEXT,cups TEXT,estado TEXT,creado_en TEXT,bloqueado_en TEXT,bloqueado_hasta TEXT);
      CREATE TABLE comparativas(cliente_nombre TEXT,datos_cliente_json TEXT,estado TEXT,fecha TEXT);
      CREATE TABLE resguardos_comparativas(comparativa_id INTEGER,cliente_id INTEGER);
      CREATE TABLE puntos_suministro(cliente_id INTEGER,cups TEXT);
      CREATE TABLE renovaciones(id INTEGER PRIMARY KEY,cliente_id INTEGER,cups TEXT,fecha_firma TEXT DEFAULT '',fecha_vencimiento TEXT);`);
    const values = new Map<string, string>();
    mockGlobals(t, {
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, String(value)),
      },
    });
  });

  describe('Parámetros de Inactividad (Ajustes)', () => {
    test('obtiene parámetros por defecto si no existen en BD', async () => {
      const params = await getClientInactivityParams();
      assert.strictEqual(params.mesesNuevo, 3, 'Meses de cortesía por defecto debe ser 3');
      assert.strictEqual(params.diasVencimiento, 30, 'Días de vencimiento por defecto debe ser 30');
    });

    test('guarda y recupera parámetros actualizados', async () => {
      await saveClientInactivityParams({ mesesNuevo: 6, diasVencimiento: 45 });
      const params = await getClientInactivityParams();
      assert.strictEqual(params.mesesNuevo, 6);
      assert.strictEqual(params.diasVencimiento, 45);
    });
  });

  describe('Actualización de Estado de Cliente', () => {
    test('rechaza estados no válidos', async () => {
      await assert.rejects(async () => {
        // Reproducir un estado externo al conjunto admitido por el editor.
        const updateFromJs = updateClienteEstado as (
          id: number,
          status: string,
        ) => ReturnType<typeof updateClienteEstado>;
        await updateFromJs(1, 'estado_invalido');
      }, /Estado inválido/);
    });

    test('bloquea un cliente estableciendo fechas de bloqueo a 6 años', async () => {
      addClient({ id: 1, nombre_empresa: 'Empresa Test', estado: 'activo' });
      const now = new Date('2026-09-20T10:00:00Z');
      const bEn = now.toISOString();
      const bHasta = '2032-09-20';

      await updateClienteEstado(1, 'bloqueado', { bloqueado_en: bEn, bloqueado_hasta: bHasta });
      const client = firstClient();
      assert.strictEqual(client.estado, 'bloqueado');
      assert.strictEqual(client.bloqueado_en, bEn);
      assert.strictEqual(client.bloqueado_hasta, bHasta);
    });

    test('una reactivación ordinaria no puede levantar el bloqueo ni limpiar las fechas', async () => {
      addClient({
        id: 2,
        nombre_empresa: 'Cliente Bloqueado',
        estado: 'bloqueado',
        bloqueado_en: '2026-09-20T10:00:00Z',
        bloqueado_hasta: '2032-09-20',
      });

      await assert.rejects(updateClienteEstado(2, 'activo'), /disponible/);
      const client = firstClient();
      assert.strictEqual(client.estado, 'bloqueado');
      assert.strictEqual(client.bloqueado_en, '2026-09-20T10:00:00Z');
      assert.strictEqual(client.bloqueado_hasta, '2032-09-20');
    });
  });

  describe('Detección y Transición Automática a Inactivo', () => {
    test('cliente nuevo creado hace menos de 3 meses permanece activo', async () => {
      const now = new Date();
      const oneMonthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();

      addClient({
        id: 10,
        nombre_empresa: 'Nuevo Cliente Reciente',
        creado_en: oneMonthAgo,
        estado: 'activo',
      });

      const res = await syncClientesEstadoAutomatico();
      assert.strictEqual(res.transitionedCount, 0, 'No debe pasar a inactivo un cliente nuevo reciente');
      assert.strictEqual(firstClient().estado, 'activo');
    });

    test('cliente nuevo sin contratos creado hace más de 3 meses pasa a inactivo', async () => {
      const now = new Date();
      const fourMonthsAgo = new Date(now.getTime() - 120 * 24 * 60 * 60 * 1000).toISOString();

      addClient({
        id: 11,
        nombre_empresa: 'Prospecto Desatendido',
        creado_en: fourMonthsAgo,
        estado: 'activo',
      });

      const res = await syncClientesEstadoAutomatico();
      assert.strictEqual(res.transitionedCount, 1, 'Debe transicionar a inactivo');
      assert.strictEqual(firstClient().estado, 'inactivo');
    });

    const activeIds = async () => (await getClientesForSelect()).map(row => row.id).sort((a, b) => a - b);

    test('una propuesta de hoy mantiene la ficha en el comparador incluso si se rechazó o cambió el nombre', async () => {
      sql.exec(`
        INSERT INTO clientes (nombre_empresa, estado, creado_en) VALUES
          ('Nombre nuevo','activo',datetime('now','-150 days')),
          ('Nombre anterior','activo',datetime('now','-150 days')),
          ('Rechazada','activo',datetime('now','-150 days')),
          ('Sin estado',NULL,datetime('now','-150 days')),
          ('Baja manual','inactivo',datetime('now','-150 days')),
          ('Bloqueada','bloqueado',datetime('now','-150 days'));
        INSERT INTO comparativas VALUES
          ('Nombre anterior','{"clientId":1}','Pendiente de aceptación',datetime('now')),
          ('Rechazada','{"clientId":3}','Rechazada',datetime('now')),
          ('Sin estado','{"clientId":4}',NULL,datetime('now')),
          ('Baja manual','{"clientId":5}','Pendiente de aceptación',datetime('now')),
          ('Bloqueada','{"clientId":6}','Pendiente de aceptación',datetime('now'));
      `);
      assert.deepEqual(await syncClientesEstadoAutomatico(), { transitionedCount: 1 });
      assert.deepEqual(await activeIds(), [1, 3, 4]);
      assert.deepEqual(await syncClientesEstadoAutomatico(), { transitionedCount: 0 });
      assert.equal(sql.prepare('SELECT estado FROM clientes WHERE id=6').get()?.estado, 'bloqueado');
    });

    test('sin contrato se usa la última fecha entre el alta y todo el historial, incluido el último día del plazo', async () => {
      await saveClientInactivityParams({ mesesNuevo: 2, diasVencimiento: 10 });
      sql.exec(`
        INSERT INTO clientes (nombre_empresa, estado, creado_en) VALUES
          ('Al límite','activo',datetime('now','-150 days')),
          ('Fuera','activo',datetime('now','-150 days')),
          ('Alta reciente','activo',datetime('now','-30 days')),
          ('Propuesta anterior al cambio de nombre','activo',datetime('now','-150 days'));
        INSERT INTO comparativas VALUES
          ('Al límite','{"clientId":1}','Rechazada',datetime('now','-60 days')),
          ('Al límite','{"clientId":1}','Pendiente de aceptación',datetime('now','-100 days')),
          ('Fuera','{"clientId":2}','Pendiente de aceptación',datetime('now','-61 days')),
          ('Alta reciente','{"clientId":3}','Rechazada',datetime('now','-80 days')),
          ('Antes','{"clientId":4}','Rechazada',datetime('now','-90 days')),
          ('Propuesta anterior al cambio de nombre','{"clientId":4}','Pendiente de aceptación',datetime('now','-59 days'));
      `);
      assert.deepEqual(await syncClientesEstadoAutomatico(), { transitionedCount: 1 });
      assert.deepEqual(await activeIds(), [1, 3, 4]);
      await saveClientInactivityParams({ mesesNuevo: 1, diasVencimiento: 10 });
      assert.deepEqual(await syncClientesEstadoAutomatico(), { transitionedCount: 2 });
      assert.deepEqual(await activeIds(), [3]);
    });

    test('una aceptada sin contrato conserva su plazo de 365 días más el margen configurado', async () => {
      await saveClientInactivityParams({ mesesNuevo: 1, diasVencimiento: 45 });
      sql.exec(`
        INSERT INTO clientes (nombre_empresa, estado, creado_en) VALUES
          ('En plazo','activo',datetime('now','-500 days')),
          ('Fuera','activo',datetime('now','-500 days'));
        INSERT INTO comparativas VALUES
          ('En plazo','{"clientId":1}','Aceptada',datetime('now','-410 days')),
          ('Fuera','{"clientId":2}','Aceptada',datetime('now','-411 days'));
      `);
      assert.deepEqual(await syncClientesEstadoAutomatico(), { transitionedCount: 1 });
      assert.deepEqual(await activeIds(), [1]);
    });

    test('una aceptada con fecha ilegible no se trata como una ficha sin aceptadas', async () => {
      sql.exec(`
        INSERT INTO clientes (nombre_empresa,estado,creado_en) VALUES ('A','activo',datetime('now','-500 days'));
        INSERT INTO comparativas VALUES ('A','{"clientId":1}','Aceptada','ilegible');
      `);
      assert.deepEqual(await syncClientesEstadoAutomatico(), { transitionedCount: 0 });
      assert.deepEqual(await activeIds(), [1]);
      sql.exec("UPDATE comparativas SET fecha=datetime('now','-400 days')");
      assert.deepEqual(await syncClientesEstadoAutomatico(), { transitionedCount: 1 });
    });

    test('una propuesta guardada entre la lectura y la escritura evita una baja desactualizada', async () => {
      sql.exec(`INSERT INTO clientes (nombre_empresa,estado,creado_en) VALUES
        ('A','activo',datetime('now','-150 days')), ('B','activo',datetime('now','-150 days'))`);
      await saveClientInactivityParams({ mesesNuevo: 3, diasVencimiento: 30 });
      const core = getTauri()?.core;
      assert.ok(core);
      const invoke = core.invoke;
      core.invoke = async (command, args) => {
        if (command === 'db_execute') {
          sql.exec(`INSERT INTO comparativas VALUES ('A','{"clientId":1}','Rechazada',datetime('now'))`);
        }
        return invoke(command, args);
      };
      assert.deepEqual(await syncClientesEstadoAutomatico(), { transitionedCount: 1 });
      assert.deepEqual(await activeIds(), [1]);
    });

    test('si el plazo cambia durante la revisión, el siguiente intento aplica el valor nuevo', async () => {
      sql.exec(
        `INSERT INTO clientes (nombre_empresa,estado,creado_en) VALUES ('A','activo',datetime('now','-150 days'))`,
      );
      await saveClientInactivityParams({ mesesNuevo: 3, diasVencimiento: 30 });
      const core = getTauri()?.core;
      assert.ok(core);
      const invoke = core.invoke;
      core.invoke = async (command, args) => {
        if (command === 'db_execute') {
          sql.exec(
            `UPDATE ajustes SET valor='{"mesesNuevo":6,"diasVencimiento":30}' WHERE clave='client_inactivity_params'`,
          );
        }
        return invoke(command, args);
      };
      assert.deepEqual(await syncClientesEstadoAutomatico(), { transitionedCount: 0 });
      assert.equal((await getClientInactivityParams()).mesesNuevo, 6);
      assert.deepEqual(await syncClientesEstadoAutomatico(), { transitionedCount: 0 });
      assert.deepEqual(await activeIds(), [1]);
    });

    test('un plazo ilegible detiene la revisión hasta corregirlo', async t => {
      t.mock.method(console, 'error', () => {});
      sql.exec(`INSERT INTO clientes (nombre_empresa,estado,creado_en) VALUES ('A','activo',datetime('now','-150 days'));
        INSERT INTO ajustes (clave,valor) VALUES ('client_inactivity_params','{')`);
      const result = await syncClientesEstadoAutomatico();
      assert.equal(result.transitionedCount, 0);
      assert.match(result.error ?? '', /plazos de inactividad/);
      assert.deepEqual(await activeIds(), [1]);
      await saveClientInactivityParams({ mesesNuevo: 3, diasVencimiento: 30 });
      assert.deepEqual(await syncClientesEstadoAutomatico(), { transitionedCount: 1 });
    });

    test('cliente multi-CUPS con un contrato vigente y otro vencido permanece activo', async () => {
      const now = new Date();
      const futureDate = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
      const expiredDate = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

      addClient({
        id: 12,
        nombre_empresa: 'Empresa Multi CUPS',
        creado_en: '2025-01-01T00:00:00Z',
        estado: 'activo',
      });

      addContracts(
        { id: 101, cliente_id: 12, cups: 'ES0001', fecha_vencimiento: futureDate },
        { id: 102, cliente_id: 12, cups: 'ES0002', fecha_vencimiento: expiredDate },
      );

      const res = await syncClientesEstadoAutomatico();
      assert.strictEqual(res.transitionedCount, 0, 'Cliente multi-CUPS con 1 activo debe seguir activo');
      assert.strictEqual(firstClient().estado, 'activo');
    });

    test('cliente con todos los CUPS vencidos hace más de 30 días pasa a inactivo', async () => {
      const now = new Date();
      const expiredDate1 = new Date(now.getTime() - 45 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
      const expiredDate2 = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

      addClient({
        id: 13,
        nombre_empresa: 'Empresa Vencida',
        creado_en: '2025-01-01T00:00:00Z',
        estado: 'activo',
      });

      addContracts(
        { id: 103, cliente_id: 13, cups: 'ES0003', fecha_vencimiento: expiredDate1 },
        { id: 104, cliente_id: 13, cups: 'ES0004', fecha_vencimiento: expiredDate2 },
      );

      const res = await syncClientesEstadoAutomatico();
      assert.strictEqual(res.transitionedCount, 1, 'Cliente con todos los CUPS vencidos debe pasar a inactivo');
      assert.strictEqual(firstClient().estado, 'inactivo');
    });

    test('cliente bloqueado por LOPD nunca es modificado por la sincronización automática', async () => {
      addClient({
        id: 14,
        nombre_empresa: 'Cliente Bloqueado LOPD',
        creado_en: '2024-01-01T00:00:00Z',
        estado: 'bloqueado',
        bloqueado_en: '2026-01-01T00:00:00Z',
        bloqueado_hasta: '2032-01-01',
      });

      const res = await syncClientesEstadoAutomatico();
      assert.strictEqual(res.transitionedCount, 0);
      assert.strictEqual(firstClient().estado, 'bloqueado');
    });
  });

  describe('Filtros para Selección y Búsqueda (Comparador)', () => {
    test('getClientesForSelect y searchClientes excluyen inactivos y bloqueados por defecto', async () => {
      (
        [
          { id: 1, nombre_empresa: 'Empresa Activa', estado: 'activo' },
          { id: 2, nombre_empresa: 'Empresa Inactiva', estado: 'inactivo' },
          { id: 3, nombre_empresa: 'Empresa Bloqueada', estado: 'bloqueado' },
        ] satisfies ClientRow[]
      ).forEach(addClient);

      const selectList = await getClientesForSelect();
      assert.strictEqual(selectList.length, 1);
      assert.strictEqual(selectList[0].nombre_empresa, 'Empresa Activa');

      const searchList = await searchClientes('Empresa');
      assert.strictEqual(searchList.length, 1);
      assert.strictEqual(searchList[0].nombre_empresa, 'Empresa Activa');
    });
  });

  describe('Generador de certificado aislado de las vistas ordinarias', () => {
    test('generateLopdCertificatePdf genera el documento en memoria e invoca save_pdf', async () => {
      let savedFilename: string | null = null;
      let savedBase64: string | null = null;

      // Mock jsPDF
      const mockDoc = {
        setFont: () => {},
        setFontSize: () => {},
        setTextColor: () => {},
        setFillColor: () => {},
        setDrawColor: () => {},
        setLineWidth: () => {},
        rect: () => {},
        roundedRect: () => {},
        line: () => {},
        text: () => {},
        splitTextToSize: (txt: string) => [txt],
        addImage: () => {},
        output: () => 'data:application/pdf;base64,JVBERi0xLjQK...',
        save: () => assert.fail('En Tauri el certificado debe guardarse mediante save_pdf'),
      };

      const pdfWindow = {
        __TAURI__: {
          core: {
            invoke: async (...[cmd, args]: Invocation<'db_select' | 'save_pdf' | 'get_company_logo'>) => {
              if (cmd === 'db_select') return [];
              if (cmd === 'save_pdf') {
                savedFilename = args.filename;
                savedBase64 = args.base64Data;
                return '/fake/path/' + args.filename;
              }
              return null;
            },
          },
        },
        jspdf: {
          jsPDF: function () {
            return mockDoc;
          },
        },
      };
      // connectSqlite instala una ventana temporal para esta prueba.
      Object.assign(globalThis.window, pdfWindow);
      const cliente = {
        id: 99,
        nombre_empresa: 'Cliente Bloqueado S.L.',
        cif: 'B99887766',
        bloqueado_en: '2026-09-20T00:00:00Z',
        bloqueado_hasta: '2032-09-20',
      };

      const companyConfig = {
        name: 'Asesoría Energética Test',
        cif: 'B12345678',
        email: 'info@test.es',
        phone: '900000000',
      };

      const path = await generateLopdCertificatePdf(cliente, companyConfig);
      const expectedFilename = 'certificado_bloqueo_lopd_cliente_bloqueado_s_l__b99887766.pdf';
      assert.strictEqual(savedFilename, expectedFilename);
      assert.strictEqual(path, '/fake/path/' + expectedFilename);
      assert.strictEqual(savedBase64, 'JVBERi0xLjQK...');
    });
  });
});
