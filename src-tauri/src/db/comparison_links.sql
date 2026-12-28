-- Se ejecuta una sola vez, antes de permitir ediciones e importaciones.
-- Las coincidencias dudosas protegen la ficha, pero nunca autorizan usar sus datos.
CREATE TABLE resguardos_comparativas (
    comparativa_id INTEGER NOT NULL REFERENCES comparativas(id) ON DELETE CASCADE,
    cliente_id INTEGER NOT NULL REFERENCES clientes(id) ON DELETE RESTRICT,
    PRIMARY KEY (comparativa_id, cliente_id)
) WITHOUT ROWID;
CREATE INDEX idx_resguardos_cliente ON resguardos_comparativas(cliente_id);

-- Solo se infiere un titular si el identificador está ausente en un objeto JSON válido.
-- Conservar también los documentos dañados y los identificadores de tipo incorrecto.
CREATE TEMP TABLE sin_titular AS
WITH historial AS (
    SELECT id, upper(trim(cliente_nombre)) AS nombre, fecha,
           upper(replace(trim(cliente_cups), ' ', '')) AS cups,
           upper(trim(tipo_energia)) AS energia,
           CASE WHEN json_valid(datos_cliente_json) THEN datos_cliente_json END AS datos
    FROM comparativas
)
SELECT id, nombre, fecha, cups, energia, json_extract(datos,'$.clientId') AS referencia,
       json_type(datos) = 'object' AND json_type(datos,'$.clientId') IS NULL AS sin_id
FROM historial
WHERE (json_type(datos,'$.clientId') = 'integer'
       AND json_extract(datos,'$.clientId') BETWEEN 1 AND 9007199254740991) IS NOT TRUE;

-- Para comparar el alta y la propuesta, normalizar la hora UTC sin admitir
-- fechas imposibles. Si solo se conoce el día, exigir que el alta sea anterior.
WITH fechas AS (
    SELECT 1 AS alta, id, creado_en AS valor FROM clientes
    UNION ALL SELECT 0, id, fecha FROM sin_titular
), instantes AS MATERIALIZED (
    SELECT alta, id, CASE
      WHEN typeof(valor) <> 'text' OR valor < '0001-01-01' THEN NULL
      WHEN valor = datetime(valor, '+0 seconds')
        OR valor = strftime('%Y-%m-%dT%H:%M:%SZ', valor, '+0 seconds')
        OR valor = strftime('%Y-%m-%dT%H:%M:%fZ', valor, '+0 seconds') THEN julianday(valor)
      WHEN valor = date(valor, '+0 days') THEN julianday(valor) + alta
    END AS instante
    FROM fechas
), puntos AS MATERIALIZED (
    SELECT p.cliente_id, upper(trim(c.nombre_empresa)) AS nombre,
           upper(replace(trim(p.cups), ' ', '')) AS cups, upper(trim(p.tipo_energia)) AS energia
    FROM puntos_suministro p JOIN clientes c ON c.id = p.cliente_id
), unicos AS (
    SELECT s.id, MIN(p.cliente_id) AS titular
    FROM sin_titular s
    JOIN puntos p USING (nombre, cups, energia)
    -- Buscar el alta después de reducir los candidatos por nombre, suministro y energía.
    CROSS JOIN instantes a ON a.alta = 1 AND a.id = p.cliente_id
    JOIN instantes f ON f.alta = 0 AND f.id = s.id
    WHERE s.sin_id AND s.nombre <> '' AND s.energia IN ('LUZ','GAS')
      AND length(s.cups) IN (20,22) AND substr(s.cups,1,2) = 'ES'
      AND substr(s.cups,3,16) NOT GLOB '*[^0-9]*'
      AND substr(s.cups,19,2) GLOB '[A-Z][A-Z]'
      AND substr(s.cups,21) NOT GLOB '*[^A-Z0-9]*'
      AND (a.instante <= f.instante) IS NOT FALSE
    GROUP BY s.id
    -- Otra ficha compatible con alta desconocida también impide resolver la duda.
    HAVING COUNT(DISTINCT p.cliente_id) = 1 AND COUNT(a.instante) = COUNT(*) AND COUNT(f.instante) = COUNT(*)
)
UPDATE comparativas AS c SET datos_cliente_json = json_set(c.datos_cliente_json, '$.clientId', u.titular)
FROM unicos u WHERE c.id = u.id;

-- Nunca recalcular las candidatas a partir de un nombre o CUPS reutilizado.
DELETE FROM sin_titular WHERE id IN (
    SELECT id FROM comparativas WHERE CASE WHEN json_valid(datos_cliente_json)
        THEN json_type(datos_cliente_json,'$.clientId') = 'integer'
             AND json_extract(datos_cliente_json,'$.clientId') BETWEEN 1 AND 9007199254740991 END
);
INSERT INTO resguardos_comparativas (comparativa_id, cliente_id)
SELECT s.id, c.id FROM sin_titular s JOIN clientes c ON s.nombre = upper(trim(c.nombre_empresa))
UNION
SELECT s.id, p.cliente_id FROM sin_titular s JOIN puntos_suministro p
    ON s.cups = upper(replace(trim(p.cups),' ','')) AND s.cups <> ''
UNION
SELECT s.id, c.id FROM sin_titular s JOIN clientes c ON c.id = s.referencia;

DROP TABLE sin_titular;
