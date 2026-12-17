import type { jsPDF } from 'jspdf';
import type { Report } from './model.ts';

const money = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const euros = (amount: number) => money.format(amount) + ' €';

type Row = { name: string; cur: number; prop: number };

function breakdown(data: Report) {
  const before = data.currentCostDetail?.annual;
  const after = data.costDetail?.annual;
  if (!before || !after) return [];
  const rows: Row[] = [];
  function add(name: string, cur?: number, prop?: number) {
    if (cur == null || prop == null || !Number.isFinite(cur) || !Number.isFinite(prop)) return false;
    rows.push({ name, cur, prop });
    return true;
  }
  function extra(name: string, cur = 0, prop = 0) {
    if (cur || prop) add(name, cur, prop);
  }
  if (data.energyType === 'LUZ') {
    const six = data.tariffDetails.tipo_tarifa === '3.0TD';
    if (
      !add(
        six ? 'Término de Potencia (P1-P6)' : 'Término de Potencia (Capacidad)',
        before.potenciaTotal,
        after.potenciaTotal,
      ) ||
      !add(
        six ? 'Término de Energía (P1-P6)' : 'Término de Energía (Consumos P1/P2/P3)',
        before.energiaTotal,
        after.energiaTotal,
      )
    )
      return [];
    extra('Compensación de Excedentes', -(before.excedenteDiscount ?? 0), -(after.excedenteDiscount ?? 0));
    extra('Descuento Bono Social', -(before.bonoSocialDiscount ?? 0), -(after.bonoSocialDiscount ?? 0));
    if (
      !add('Impuesto de Electricidad (IEE)', before.iee, after.iee) ||
      before.alquiler == null ||
      after.alquiler == null ||
      before.bonoSocial == null ||
      after.bonoSocial == null ||
      !add(
        'Alquiler contador y Tasa bono social',
        before.alquiler + before.bonoSocial,
        after.alquiler + after.bonoSocial,
      )
    )
      return [];
  } else {
    if (
      !add('Término Fijo (Mensualidad)', before.fijo, after.fijo) ||
      !add('Término Variable (Energía Gas)', before.variable, after.variable) ||
      !add('Impuesto sobre Hidrocarburos', before.hidrocarburos, after.hidrocarburos) ||
      !add('Alquiler de Contador Gas', before.alquiler, after.alquiler)
    )
      return [];
  }
  extra('Mantenimientos y Otros Conceptos', before.otherConcepts, after.otherConcepts);
  if (data.energyType === 'LUZ')
    extra('Recargo Reactiva y Penalizaciones', before.reactivePenalties, after.reactivePenalties);
  return add('IVA / IGIC aplicable', before.impuestos, after.impuestos) ? rows : [];
}

// Incluso con nueve conceptos y seis periodos el pie del A4 queda libre.
export function drawBreakdown(doc: jsPDF, data: Report) {
  const rows = breakdown(data);
  let y = 147;
  doc.setTextColor(30, 30, 30);
  doc.setFont('helvetica', 'normal');
  if (!rows.length) {
    doc.text('Desglose no disponible en la comparativa guardada.', 18, y + 7);
    return y + 7;
  }
  const height = Math.min(7, 50 / rows.length);
  doc.setFontSize(8.5);
  for (const row of rows) {
    y += height;
    doc.setFillColor(248, 249, 250);
    doc.rect(15, y - height + 1.5, 180, height, 'F');
    const diff = row.cur - row.prop;
    doc.setTextColor(30, 30, 30);
    doc.text(row.name, 18, y);
    doc.text(euros(row.cur), 80, y);
    doc.text(euros(row.prop), 120, y);
    if (diff > 0) doc.setTextColor(16, 124, 65);
    else doc.setTextColor(100, 100, 100);
    doc.text(euros(diff), 160, y);
  }
  return y;
}
