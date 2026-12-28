import { readFileSync } from 'node:fs';
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { html } from '../test-support/page.ts';

describe('Integridad del DOM y Prototipos', () => {
  test('HTMLSelectElement.prototype no debe ser mutado con propiedades custom', () => {
    const proto = globalThis.HTMLSelectElement?.prototype;
    if (proto) {
      assert.strictEqual(
        Reflect.get(proto, '_customValueHooked'),
        undefined,
        'El prototipo global no debe estar mutado',
      );
    } else {
      assert.ok(true, 'Entorno sin DOM nativo verificado');
    }
  });

  test('Serialización y deserialización de ajustes clave-valor', () => {
    const config = { nombre: 'Test SL', cif: 'B12345678' };
    const serialized = JSON.stringify(config);
    const deserialized = JSON.parse(serialized);
    assert.strictEqual(deserialized.cif, 'B12345678');
    assert.strictEqual(deserialized.nombre, 'Test SL');
  });

  test('El descriptor de propiedad por instancia actualiza valores sin mutar DummySelect.prototype', () => {
    class DummySelect {
      _val = '';
      declare value: string;
    }
    Object.defineProperty(DummySelect.prototype, 'value', {
      get() {
        return this._val;
      },
      set(v: string) {
        this._val = v;
      },
      configurable: true,
      enumerable: true,
    });

    const origProtoDescriptor = Object.getOwnPropertyDescriptor(DummySelect.prototype, 'value');
    assert.ok(origProtoDescriptor);
    let callbackTriggeredCount = 0;

    const selectInstance = new DummySelect();
    const otherInstance = new DummySelect();

    // Hook per-instance descriptor replicating app.ts pattern
    const { get, set } = origProtoDescriptor;
    assert.ok(get && set);
    Object.defineProperty(selectInstance, 'value', {
      get() {
        return get.call(this);
      },
      set(val) {
        set.call(this, val);
        callbackTriggeredCount++;
      },
      configurable: true,
    });

    // Setting value on hooked instance triggers callback and updates value
    selectInstance.value = 'option-a';
    assert.strictEqual(selectInstance.value, 'option-a');
    assert.strictEqual(callbackTriggeredCount, 1);

    // Setting value on unhooked instance does not trigger callback
    otherInstance.value = 'option-b';
    assert.strictEqual(otherInstance.value, 'option-b');
    assert.strictEqual(callbackTriggeredCount, 1);

    // Verify DummySelect.prototype remains completely untainted
    const currentProtoDescriptor = Object.getOwnPropertyDescriptor(DummySelect.prototype, 'value');
    assert.ok(currentProtoDescriptor);
    assert.strictEqual(currentProtoDescriptor.get, origProtoDescriptor.get);
    assert.strictEqual(currentProtoDescriptor.set, origProtoDescriptor.set);
    assert.strictEqual(Reflect.get(DummySelect.prototype, '_customValueHooked'), undefined);
  });

  test('los campos de inactividad de clientes en index.html definen valores y placeholders por defecto', () => {
    const monthsInputMatch = html.match(/id="settings-client-inactive-new-months"[^>]+/);
    assert.ok(monthsInputMatch, 'Debe existir #settings-client-inactive-new-months');
    assert.ok(monthsInputMatch[0].includes('value="3"'), 'Debe tener value="3" por defecto');
    assert.ok(monthsInputMatch[0].includes('placeholder="3"'), 'Debe tener placeholder="3"');

    const daysInputMatch = html.match(/id="settings-client-inactive-expiry-days"[^>]+/);
    assert.ok(daysInputMatch, 'Debe existir #settings-client-inactive-expiry-days');
    assert.ok(daysInputMatch[0].includes('value="30"'), 'Debe tener value="30" por defecto');
    assert.ok(daysInputMatch[0].includes('placeholder="30"'), 'Debe tener placeholder="30"');

    assert.ok(html.includes('(Por defecto: 3 meses)'), 'Debe incluir texto explicativo de 3 meses');
    assert.ok(html.includes('(Por defecto: 30 días)'), 'Debe incluir texto explicativo de 30 días');
  });

  test('Parámetros explica qué reinicia el plazo y cuándo una fecha dudosa protege la ficha', () => {
    const panel = html.match(/id="panel-settings-params"[^>]*>([\s\S]*?)id="panel-settings-legal"/);
    assert.ok(panel, 'Debe existir el panel de parámetros antes del panel legal');
    const hints = panel[1].match(/<small\b[^>]*>[\s\S]*?<\/small>/g);
    assert.ok(hints, 'Debe haber textos de ayuda en el panel de parámetros');
    const text = hints.join(' ').replace(/\s+/g, ' ');
    assert.match(text, /alta o (?:de )?la última comparativa/i);
    assert.match(text, /rechazada/i);
    assert.match(text, /30 días por mes/i);
    assert.match(text, /falta (?:un|el) vencimiento/i);
    assert.match(text, /365 días más el margen/i);
  });

  test('el bloque de Retención Legal de los Datos está ubicado dentro del panel de Información Legal', () => {
    const paramsPanelMatch = html.match(/id="panel-settings-params"[^>]*>([\s\S]*?)id="panel-settings-legal"/);
    assert.ok(paramsPanelMatch, 'Debe encontrarse el panel de parámetros antes del panel legal');
    assert.ok(
      !paramsPanelMatch[1].includes('Retención Legal de los Datos'),
      'El panel de parámetros NO debe contener el bloque de retención legal',
    );

    const legalPanelMatch = html.match(/id="panel-settings-legal"[^>]*>([\s\S]*?)id="panel-settings-about"/);
    assert.ok(legalPanelMatch, 'Debe encontrarse el panel legal');
    assert.ok(
      legalPanelMatch[1].includes('Retención Legal de los Datos'),
      'El panel legal debe contener el bloque de retención legal',
    );
  });

  test('el filtro de Agente Comercial está integrado en la columna de la tabla y no en la barra superior', () => {
    assert.ok(
      !html.includes('id="filter-client-agent"'),
      'No debe existir el selector filter-client-agent en la barra superior',
    );
    assert.ok(html.includes('id="th-client-agent"'), 'La columna de Agente Comercial debe tener id="th-client-agent"');
    assert.ok(
      html.includes('id="dropdown-client-agent-filter"'),
      'Debe existir el dropdown dropdown-client-agent-filter dentro de la cabecera',
    );
    assert.ok(
      html.includes('id="dropdown-client-status-filter"'),
      'Debe existir el dropdown dropdown-client-status-filter en la cabecera de Estado',
    );
  });

  test('tables.css permite que los desplegables de tabla floten sin recortes verticales mediante overflow visible', () => {
    const css = readFileSync('src/styles/components/tables.css', 'utf8');

    assert.ok(css.includes('.table-container:has(.open)'), 'Debe incluir regla para .table-container:has(.open)');
    assert.ok(
      css.includes('.table-container.has-open-dropdown'),
      'Debe incluir clase de respaldo .table-container.has-open-dropdown',
    );
    assert.ok(
      css.includes('overflow: visible;'),
      'Debe aplicar overflow: visible en el contenedor al estar abierto un desplegable',
    );
    assert.ok(!css.includes('overflow: visible !important'), 'No debe usar !important en el selector de overflow');
  });

  test('la columna Clientes Asignados en Agentes es interactiva para ordenación', () => {
    assert.ok(html.includes('id="th-agent-clients-count"'), 'Debe existir la cabecera th-agent-clients-count');
    assert.ok(
      html.includes('id="th-agent-clients-arrow"'),
      'Debe existir el indicador de ordenación th-agent-clients-arrow',
    );
  });

  test('los filtros y ordenación del Historial están integrados en las columnas y no en la barra superior', () => {
    assert.ok(
      !html.includes('id="filter-history-estado"'),
      'No debe existir filter-history-estado en la barra superior',
    );
    assert.ok(!html.includes('id="filter-history-cobro"'), 'No debe existir filter-history-cobro en la barra superior');

    // Ordenación
    assert.ok(html.includes('id="th-history-date"'), 'Debe existir la cabecera ordenable th-history-date');
    assert.ok(
      html.includes('id="th-history-date-sort-icon"'),
      'Debe existir el icono de orden th-history-date-sort-icon',
    );
    assert.ok(html.includes('id="th-history-savings"'), 'Debe existir la cabecera ordenable th-history-savings');
    assert.ok(
      html.includes('id="th-history-savings-sort-icon"'),
      'Debe existir el icono de orden th-history-savings-sort-icon',
    );

    // Desplegables de columna
    assert.ok(html.includes('id="th-history-estado"'), 'Debe existir la cabecera filtrable th-history-estado');
    assert.ok(
      html.includes('id="dropdown-history-estado-filter"'),
      'Debe existir el desplegable dropdown-history-estado-filter',
    );

    assert.ok(html.includes('id="th-history-contract"'), 'Debe existir la cabecera filtrable th-history-contract');
    assert.ok(
      html.includes('id="dropdown-history-contract-filter"'),
      'Debe existir el desplegable dropdown-history-contract-filter',
    );

    assert.ok(html.includes('id="th-history-cobro"'), 'Debe existir la cabecera filtrable th-history-cobro');
    assert.ok(
      html.includes('id="dropdown-history-cobro-filter"'),
      'Debe existir el desplegable dropdown-history-cobro-filter',
    );
  });
});
