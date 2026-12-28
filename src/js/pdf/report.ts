import { powerKeys, energyKeys } from '../domain/tariffs.ts';
import type { jsPDF } from 'jspdf';
import { formatPriceDecimals } from '../calculator.ts';
import { hasPrices, address, type Report, type Company } from './model.ts';
import { drawLogo } from './logo.ts';
import { drawBreakdown, euros } from './breakdown.ts';

// Reservar espacio para hasta dos líneas, sin invadir la siguiente columna.
function heading(doc: jsPDF, value: string, x: number, y: number, width: number, size: number) {
  doc.setFontSize(size);
  const title = value.replace(/\s+/g, ' ').trim();
  if (doc.getTextWidth(title) <= width) {
    doc.text(title, x, y);
    return;
  }
  let lines: string[];
  let font = Math.min(size, 14);
  do {
    doc.setFontSize(font);
    lines = doc.splitTextToSize(title, width);
    font--;
  } while (lines.length > 2 && font >= 7);
  if (lines.length > 2) {
    lines = [lines[0], lines[1].slice(0, -3) + '...'];
  }
  doc.text(lines, x, y - (size > 14 ? 4 : 0));
}

export async function drawReport(doc: jsPDF, data: Report, { config, logo }: { config: Company; logo: string | null }) {
  const primaryColor = [10, 62, 130]; // Azul elegante MD3
  const secondaryColor = [74, 91, 108]; // Gris azulado
  const successColor = [16, 124, 65]; // Verde éxito
  const errorColor = [186, 26, 26]; // Rojo error/actual
  const surfaceVariant = [240, 244, 248]; // Fondo gris suave

  // --- CONFIGURACIÓN DE PÁGINA Y FUENTES ---
  doc.setFont('helvetica');

  // --- CABECERA DE LA PÁGINA ---
  // Franja decorativa superior
  doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
  doc.rect(0, 0, 210, 15, 'F');

  await drawLogo(doc, logo, 15, 18);
  // Título e Identidad
  const companyName = config.consultora_nombre || 'Comparetica';
  doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
  doc.setFont('helvetica', 'bold');
  heading(doc, companyName, 38, 28, 100, 22);

  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(secondaryColor[0], secondaryColor[1], secondaryColor[2]);
  doc.text('Estudio de Ahorro y Optimización Energética', 38, 36);

  // Fecha del informe
  const todayStr = new Date().toLocaleDateString('es-ES', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  doc.text(`Fecha: ${todayStr}`, 195, 28, { align: 'right' });
  const is30TD = data.energyType === 'LUZ' && data.tariffDetails && data.tariffDetails.tipo_tarifa === '3.0TD';
  let supplyText: string = data.energyType;
  if (is30TD) {
    supplyText += ' (3.0TD)';
  } else if (data.energyType === 'GAS' && data.tariffDetails && data.tariffDetails.tipo_tarifa) {
    supplyText += ` (${data.tariffDetails.tipo_tarifa})`;
  }
  doc.text(`Suministro: ${supplyText}`, 195, 36, { align: 'right' });

  // Línea divisoria de cabecera
  doc.setDrawColor(220, 225, 230);
  doc.setLineWidth(0.5);
  doc.line(15, 41, 195, 41);

  // --- DATOS DEL CLIENTE ---
  doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text('INFORMACIÓN DEL CLIENTE', 15, 48);

  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(30, 30, 30);
  heading(doc, `Cliente: ${data.clientName}`, 15, 54, 80, 10);
  heading(
    doc,
    `Tarifa Propuesta: ${data.tariffDetails.comercializadora_nombre} - ${data.tariffDetails.nombre}`,
    100,
    54,
    95,
    10,
  );
  doc.setFontSize(10);
  doc.text(`CUPS: ${data.clientCups || 'No aportado'}`, 15, 63);
  const days = data.inputDetails?.dias;
  doc.text(days ? `Periodo simulado: ${days} días (anualizado)` : 'Periodo simulado no disponible', 100, 63);

  // --- DASHBOARD DE RESUMEN (TARJETAS) ---
  // 1. Tarjeta Gasto Actual (Izquierda)
  doc.setFillColor(surfaceVariant[0], surfaceVariant[1], surfaceVariant[2]);
  doc.rect(15, 68, 85, 30, 'F');

  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(errorColor[0], errorColor[1], errorColor[2]);
  doc.text('COSTO ESTIMADO ACTUAL', 20, 74);

  doc.setFontSize(18);
  doc.text(euros(data.currentCost), 20, 83);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(secondaryColor[0], secondaryColor[1], secondaryColor[2]);
  doc.text('anuales (impuestos incl.)', 20, 89);

  // 2. Tarjeta Gasto Propuesto (Derecha)
  doc.setFillColor(surfaceVariant[0], surfaceVariant[1], surfaceVariant[2]);
  doc.rect(110, 68, 85, 30, 'F');

  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
  doc.text('COSTO PROPUESTO NUEVO', 115, 74);

  doc.setFontSize(18);
  doc.text(euros(data.proposedCost), 115, 83);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(secondaryColor[0], secondaryColor[1], secondaryColor[2]);
  doc.text('anuales (impuestos incl.)', 115, 89);

  // 3. Tarjeta Ahorro Total / Costo Adicional (Centro)
  const isLoss = data.ahorro < 0;
  const cardBgColor = isLoss ? [254, 240, 240] : [224, 242, 230];
  const cardBorderColor = isLoss ? errorColor : successColor;
  const labelText = isLoss ? 'COSTO ADICIONAL ANUALIZADO:' : 'AHORRO NETO ANUALIZADO:';
  const displayVal = Math.abs(data.ahorro);
  const displayValMensual = displayVal / 12;

  doc.setFillColor(cardBgColor[0], cardBgColor[1], cardBgColor[2]);
  doc.rect(15, 103, 180, 20, 'F');
  doc.setDrawColor(cardBorderColor[0], cardBorderColor[1], cardBorderColor[2]);
  doc.setLineWidth(0.5);
  doc.rect(15, 103, 180, 20, 'S');

  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(cardBorderColor[0], cardBorderColor[1], cardBorderColor[2]);
  doc.text(labelText, 22, 115);

  doc.setFontSize(18);
  doc.text(
    `${isLoss ? '+' : ''}${displayVal.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € / año`,
    95,
    116,
  );
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `(~ ${isLoss ? '+' : ''}${displayValMensual.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € al mes)`,
    152,
    115,
  );

  // --- TABLA DE DESGLOSE ANUAL ---
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
  doc.text('DESGLOSE DE CONCEPTOS ANUALIZADOS', 15, 134);

  // Dibujar cabecera de tabla
  doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
  doc.rect(15, 139, 180, 8, 'F');

  doc.setFontSize(9);
  doc.setTextColor(255, 255, 255);
  doc.text('Concepto Facturado', 18, 144);
  doc.text('Situación Actual', 80, 144);
  doc.text('Propuesta Sugerida', 120, 144);
  doc.text('Diferencia / Ahorro', 160, 144);

  let currentY = drawBreakdown(doc, data);
  // --- PRECIOS DE LA TARIFA PROPUESTA ---
  currentY += 8;
  doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('PRECIOS UNITARIOS DE LA TARIFA PROPUESTA', 15, currentY);

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(30, 30, 30);
  if (data.hasTariffPrices === false || !hasPrices(data.energyType, data.tariffDetails)) {
    currentY += 5;
    doc.text('Precios unitarios no disponibles en la comparativa guardada.', 15, currentY);
  } else {
    const lines = priceLines(data);
    for (const line of lines) {
      currentY += 4.5;
      doc.text(line, 15, currentY);
    }
  }
  // --- NOTAS LEGALES Y PRIVACIDAD ---
  currentY += 7;
  doc.setFontSize(7.5);
  doc.setTextColor(secondaryColor[0], secondaryColor[1], secondaryColor[2]);
  doc.setFont('helvetica', 'normal');
  doc.text('Nota informativa:', 15, currentY);
  currentY += 4.5;
  doc.text(
    '1. El presente documento es una estimación económica y comercial. No constituye un contrato vinculante.',
    15,
    currentY,
  );
  currentY += 4;
  doc.text(
    '2. Las tarifas simuladas corresponden a precios vigentes facilitados por las comercializadoras en la fecha del reporte.',
    15,
    currentY,
  );
  currentY += 4;
  doc.text(
    '3. Los consumos han sido anualizados de forma lineal, por lo que podrían variar ligeramente según los hábitos reales del cliente.',
    15,
    currentY,
  );
  currentY += 4;
  doc.text(
    '4. El emisor y el software declinan toda responsabilidad por discrepancias. Valide precios finales con la comercializadora antes de contratar.',
    15,
    currentY,
  );

  // --- FIRMA Y FOOTER ---
  doc.line(15, 250, 195, 250);

  doc.setFontSize(7);
  doc.setTextColor(secondaryColor[0], secondaryColor[1], secondaryColor[2]);

  const footerLines = [];
  if (config.consultora_nombre) {
    let line1 = `Documento preparado por: ${config.consultora_nombre}`;

    const fullAddress = address(config);
    if (fullAddress) {
      line1 += ` | Dirección: ${fullAddress}`;
    }
    footerLines.push(line1);

    let line2 = '';
    if (config.consultora_telefono) line2 += `Tel: ${config.consultora_telefono}  `;
    if (config.consultora_email) line2 += `Email: ${config.consultora_email}  `;
    if (config.consultora_web) line2 += `Web: ${config.consultora_web}  `;
    if (line2.trim()) footerLines.push(line2.trim());
  } else {
    footerLines.push('Generado de forma automatizada por Comparetica App');
  }

  const contact = footerLines.flatMap(line => doc.splitTextToSize(line, 155) as string[]);
  doc.text(contact, 15, 255);
  doc.setFontSize(8);
  doc.text('Página 1 de 1', 195, 255, { align: 'right' });
  // Cláusula Informativa de Privacidad (RGPD)
  doc.setFontSize(6);
  doc.setTextColor(110, 120, 130);
  const privacyText =
    'Tratamiento de Datos (RGPD/LOPDGDD): Los datos personales de este estudio se tratan localmente por la consultora en calidad de Responsable del Tratamiento con la finalidad exclusiva de realizar esta propuesta. Puede ejercer sus derechos de acceso, rectificación, supresión y otros dirigiéndose a los datos de contacto del emisor indicados arriba.';
  const splitPrivacy = doc.splitTextToSize(privacyText, 180);
  doc.text(splitPrivacy, 15, Math.max(264, 258 + contact.length * 3));
}
function priceLines({ energyType, tariffDetails: t }: Report) {
  if (energyType === 'GAS') {
    const type = t.tipo_tarifa ? 'Peaje: ' + t.tipo_tarifa + ' | ' : '';
    return [
      `${type}Término Fijo: ${formatPriceDecimals(t.termino_fijo)} €/mes | Término Variable: ${formatPriceDecimals(t.termino_variable)} €/kWh`,
    ];
  }
  const six = t.tipo_tarifa === '3.0TD';
  const power = powerKeys
    .slice(0, six ? 6 : 2)
    .map((key, i) => `P${i + 1}: ${formatPriceDecimals((t[key] ?? 0) / 365)}`);
  const energy = energyKeys.slice(0, six ? 6 : 3).map((key, i) => `P${i + 1}: ${formatPriceDecimals(t[key])}`);
  const lines = six
    ? [
        'Potencia P1-P3 (€/kW/día): ' + power.slice(0, 3).join(' | '),
        'Potencia P4-P6 (€/kW/día): ' + power.slice(3).join(' | '),
        'Energía P1-P3 (€/kWh): ' + energy.slice(0, 3).join(' | '),
        'Energía P4-P6 (€/kWh): ' + energy.slice(3).join(' | '),
      ]
    : ['Potencia (€/kW/día): ' + power.join(' | '), 'Energía (€/kWh): ' + energy.join(' | ')];
  if (t.excedente && t.excedente > 0) lines[lines.length - 1] += ' | Excedente: ' + formatPriceDecimals(t.excedente);
  return lines;
}
