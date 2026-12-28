// Un nombre, aunque ahora sea único, puede haber pasado de una ficha a otra.
// Los identificadores inválidos nunca se convierten en números ni se buscan por nombre.
export const comparisonOwner = `CASE WHEN json_valid(datos_cliente_json) THEN
  CASE WHEN json_type(datos_cliente_json, '$.clientId') = 'integer'
    AND json_extract(datos_cliente_json, '$.clientId') BETWEEN 1 AND 9007199254740991
    THEN json_extract(datos_cliente_json, '$.clientId')
  END
END`;
