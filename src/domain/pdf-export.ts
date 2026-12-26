/**
 * Generador de reporte comparativo en PDF vectorial (jsPDF + jspdf-autotable)
 * para Compensa. Funciona 100 % en cliente y sin conexión (compatible con
 * bundle singlefile y file://).
 */
import { jsPDF } from "jspdf";
import { autoTable, type CellDef, type RowInput } from "jspdf-autotable";
import {
  calculateScenario,
  getExpensesAmountByMode,
  getGrossAmountByMode,
  getNetSalaryAmountByMode,
  getRealAmountByMode,
} from "@/domain/calculator";
import { formatPEN, formatPct } from "@/domain/format";
import { formatExpressionPretty } from "@/domain/math-amount";
import {
  AUTHOR_GITHUB_HANDLE,
  AUTHOR_SIGNATURE_LINE,
  PREVIEW_BADGE_LABEL,
  PREVIEW_DISCLAIMER_BODY,
  PREVIEW_DISCLAIMER_TITLE,
  REPO_GITHUB_URL,
} from "@/domain/disclaimer";
import { EXPENSE_CATEGORY_META, REGIME_META } from "@/domain/peru-defaults";
import type {
  ComparisonViewMode,
  ExpenseFrequency,
  OfferScenario,
  PeruTaxConfig,
  ScenarioCalculation,
} from "@/domain/types";

type RGB = [number, number, number];

const COLORS = {
  accent: [15, 118, 110] as RGB,
  accentDark: [17, 94, 89] as RGB,
  accentSoft: [204, 251, 241] as RGB,
  accentPale: [240, 253, 250] as RGB,
  accentRow: [230, 250, 245] as RGB,
  textPrimary: [15, 23, 42] as RGB,
  textSecondary: [71, 85, 105] as RGB,
  textMuted: [100, 116, 139] as RGB,
  border: [226, 230, 238] as RGB,
  surfaceSubtle: [248, 250, 252] as RGB,
  barTrack: [241, 245, 249] as RGB,
  barDeductions: [203, 213, 225] as RGB,
  infoBg: [239, 246, 255] as RGB,
  infoBorder: [191, 219, 254] as RGB,
  infoDark: [29, 78, 216] as RGB,
  warning: [245, 158, 11] as RGB,
  warningDark: [146, 64, 14] as RGB,
  warningText: [180, 83, 9] as RGB,
  warningBg: [255, 251, 235] as RGB,
  warningBorder: [253, 230, 138] as RGB,
  danger: [220, 38, 38] as RGB,
  white: [255, 255, 255] as RGB,
};

const VIEW_MODE_LABELS: Record<ComparisonViewMode, string> = {
  monthly: "Equivalente mensual (incluye todos los beneficios de cada régimen)",
  annual: "Total anual (incluye todos los beneficios de cada régimen)",
};

const VIEW_MODE_NET_ROW_LABEL: Record<ComparisonViewMode, string> = {
  monthly: "Neto salarial total (equiv. / mes)",
  annual: "Neto salarial total (anual)",
};

const PAGE_MARGIN = 14;
const FOOTER_RESERVE = 16;

export interface ComparisonPdfInput {
  scenarios: OfferScenario[];
  calculations?: Record<string, ScenarioCalculation>;
  taxConfig: PeruTaxConfig;
  isTaxConfigModified: boolean;
  viewMode: ComparisonViewMode;
  winnerId?: string | null;
  generatedAt?: Date;
}

interface JsPdfWithAutoTable extends jsPDF {
  lastAutoTable?: {
    finalY?: number;
  };
}

// Helvetica en jsPDF usa codificación WinAnsi (Latin-1). Reemplazamos símbolos
// comunes fuera de ese rango y descartamos emojis para evitar caracteres corruptos.
export function sanitizePdfText(raw: string): string {
  return raw
    .replaceAll("\u00A0", " ")
    .replaceAll(/[—–]/g, "-")
    .replaceAll(/[“”]/g, '"')
    .replaceAll(/[‘’]/g, "'")
    .replaceAll("…", "...")
    .replaceAll("→", "->")
    .replaceAll("←", "<-")
    .replaceAll("•", "-")
    .replace(/[^\t\n\r\x20-\x7E\xA0-\xFF]/g, "")
    .replaceAll(/[ ]{2,}/g, " ")
    .trim();
}

export function buildComparisonPdfFilename(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `compensa-comparativa-${year}-${month}-${day}.pdf`;
}

function formatDatePE(date: Date): string {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

function formatFrequencyLabel(frequency: ExpenseFrequency, amortizeMonths: number): string {
  if (frequency === "monthly") return "Mensual";
  if (frequency === "annual") return "Anual (/12)";
  const months = Math.max(1, Math.round(amortizeMonths || 12));
  return `Único (${months}m)`;
}

function formatPensionShort(scenario: OfferScenario, taxConfig: PeruTaxConfig): string {
  if (scenario.pensionSystem === "onp") return "ONP";
  if (scenario.pensionSystem === "afp") {
    const afp = taxConfig.afps.find((item) => item.id === scenario.afpProvider);
    const afpName = afp ? afp.name.replace(/\s*AFP\s*/gi, "").trim() : "AFP";
    return scenario.afpCommissionType === "flujo" ? `AFP ${afpName} (flujo)` : `AFP ${afpName}`;
  }
  return "Sin pensión";
}

function resolveCalculations(
  scenarios: OfferScenario[],
  taxConfig: PeruTaxConfig,
  provided?: Record<string, ScenarioCalculation>,
): Record<string, ScenarioCalculation> {
  const map: Record<string, ScenarioCalculation> = {};
  for (const scenario of scenarios) {
    map[scenario.id] = provided?.[scenario.id] ?? calculateScenario(scenario, taxConfig);
  }
  return map;
}

function resolveWinnerId(
  scenarios: OfferScenario[],
  calculations: Record<string, ScenarioCalculation>,
  viewMode: ComparisonViewMode,
  providedWinnerId?: string | null,
): string | null {
  if (scenarios.length === 0) return null;
  if (providedWinnerId && scenarios.some((s) => s.id === providedWinnerId)) {
    return providedWinnerId;
  }
  let bestId = scenarios[0].id;
  let bestVal = -Infinity;
  for (const scenario of scenarios) {
    const val = getRealAmountByMode(calculations[scenario.id], viewMode);
    if (val > bestVal) {
      bestVal = val;
      bestId = scenario.id;
    }
  }
  return bestId;
}

function ensurePageSpace(doc: jsPDF, currentY: number, neededHeight: number): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (currentY + neededHeight <= pageHeight - FOOTER_RESERVE) {
    return currentY;
  }
  doc.addPage();
  return PAGE_MARGIN;
}

function drawHeader(
  doc: jsPDF,
  contentWidth: number,
  generatedAt: Date,
  viewMode: ComparisonViewMode,
  isTaxConfigModified: boolean,
): number {
  const startY = PAGE_MARGIN;

  // Insignia CP
  doc.setFillColor(...COLORS.accent);
  doc.roundedRect(PAGE_MARGIN, startY, 10, 10, 2, 2, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...COLORS.white);
  doc.text("CP", PAGE_MARGIN + 5, startY + 6.5, { align: "center" });

  // Marca y subtítulo
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.setTextColor(...COLORS.textPrimary);
  doc.text("Compensa", PAGE_MARGIN + 13, startY + 5.2);

  // Etiqueta PREVIEW junto al título
  const brandWidth = doc.getTextWidth("Compensa");
  const badgeX = PAGE_MARGIN + 15.5 + brandWidth;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.4);
  const badgeText = sanitizePdfText(PREVIEW_BADGE_LABEL);
  const badgeWidth = doc.getTextWidth(badgeText) + 4.5;
  doc.setFillColor(...COLORS.infoBg);
  doc.setDrawColor(...COLORS.infoBorder);
  doc.setLineWidth(0.3);
  doc.roundedRect(badgeX, startY + 1.1, badgeWidth, 4.6, 1.2, 1.2, "FD");
  doc.setTextColor(...COLORS.infoDark);
  doc.text(badgeText, badgeX + badgeWidth / 2, startY + 4.2, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.textMuted);
  doc.text(
    sanitizePdfText("Comparativa de sueldo real disponible - Perú (uso referencial)"),
    PAGE_MARGIN + 13,
    startY + 9.4,
  );

  // Metadatos a la derecha
  const rightX = PAGE_MARGIN + contentWidth;
  const rulesLabel = isTaxConfigModified ? "Reglas Perú personalizadas" : "Reglas Perú 2026";
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...COLORS.textSecondary);
  doc.text(sanitizePdfText(`${formatDatePE(generatedAt)} · ${rulesLabel}`), rightX, startY + 4.4, {
    align: "right",
  });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.textMuted);
  doc.text(sanitizePdfText(`Vista: ${VIEW_MODE_LABELS[viewMode]}`), rightX, startY + 9, {
    align: "right",
  });

  // Línea separadora
  const lineY = startY + 13;
  doc.setDrawColor(...COLORS.border);
  doc.setLineWidth(0.35);
  doc.line(PAGE_MARGIN, lineY, rightX, lineY);

  return lineY + 5;
}

function drawVerdictCard(
  doc: jsPDF,
  y: number,
  contentWidth: number,
  scenarios: OfferScenario[],
  calculations: Record<string, ScenarioCalculation>,
  viewMode: ComparisonViewMode,
  winnerScenario: OfferScenario,
  baselineScenario: OfferScenario | null,
): number {
  const isAnnual = viewMode === "annual";
  const periodUnit = isAnnual ? "año" : "mes";
  const winnerCalc = calculations[winnerScenario.id];
  const winnerReal = getRealAmountByMode(winnerCalc, viewMode);
  const winnerAlt = isAnnual ? winnerCalc.realMonthlyWithCts : winnerCalc.realAnnualWithCts;
  const baselineCalc = baselineScenario ? calculations[baselineScenario.id] : null;
  const baselineReal = baselineCalc ? getRealAmountByMode(baselineCalc, viewMode) : null;
  const winnerDeltaVsBaseline =
    baselineReal !== null && baselineScenario && winnerScenario.id !== baselineScenario.id
      ? winnerReal - baselineReal
      : null;
  const winnerDeltaAlt =
    baselineCalc && baselineScenario && winnerScenario.id !== baselineScenario.id
      ? isAnnual
        ? winnerCalc.realMonthlyWithCts - baselineCalc.realMonthlyWithCts
        : winnerCalc.realAnnualWithCts - baselineCalc.realAnnualWithCts
      : null;

  // Misma detección que ComparisonDashboard: bruto más alto pero menor sueldo real
  const higherGrossTrap = scenarios.find((scenario) => {
    const calc = calculations[scenario.id];
    if (!calc || scenario.id === winnerScenario.id) return false;
    return (
      scenario.grossMonthly > winnerScenario.grossMonthly &&
      getRealAmountByMode(calc, viewMode) < winnerReal
    );
  });
  const trapCalc = higherGrossTrap ? calculations[higherGrossTrap.id] : null;

  const padX = 5;
  const padY = 4.5;
  const rightColWidth = 64;
  const leftColWidth = contentWidth - padX * 2 - rightColWidth - 4;

  const winnerTitle = sanitizePdfText(
    winnerScenario.company
      ? `${winnerScenario.name} · ${winnerScenario.company}`
      : winnerScenario.name,
  );

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  const titleLines = doc.splitTextToSize(winnerTitle, leftColWidth) as string[];
  const leftContentHeight = 6 + titleLines.length * 5 + 4;
  const rightContentHeight = winnerDeltaVsBaseline !== null ? 20 : 14;
  const topBlockHeight = Math.max(leftContentHeight, rightContentHeight);

  let trapLines: string[] = [];
  let trapBoxHeight = 0;
  if (higherGrossTrap && trapCalc) {
    const grossDiff = formatPEN(higherGrossTrap.grossMonthly - winnerScenario.grossMonthly, {
      signed: true,
      decimals: 0,
    });
    const realLoss = formatPEN(winnerReal - getRealAmountByMode(trapCalc, viewMode));
    const trapText = sanitizePdfText(
      `Cuidado con el bruto: ${higherGrossTrap.name} ofrece ${grossDiff} más de bruto mensual, pero deja ${realLoss}/${periodUnit} menos en sueldo real al descontar régimen, impuestos y gastos asociados.`,
    );
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    trapLines = doc.splitTextToSize(trapText, contentWidth - padX * 2 - 6) as string[];
    trapBoxHeight = trapLines.length * 3.8 + 4.5;
  }

  const totalCardHeight =
    padY * 2 + topBlockHeight + (trapBoxHeight > 0 ? trapBoxHeight + 3.5 : 0);
  const cardY = ensurePageSpace(doc, y, totalCardHeight);

  // Fondo y borde de tarjeta
  doc.setFillColor(...COLORS.accentPale);
  doc.setDrawColor(153, 224, 214);
  doc.setLineWidth(0.4);
  doc.roundedRect(PAGE_MARGIN, cardY, contentWidth, totalCardHeight, 2.5, 2.5, "FD");

  // Etiqueta superior
  doc.setFillColor(...COLORS.accentSoft);
  doc.roundedRect(PAGE_MARGIN + padX, cardY + padY, 46, 5, 1.5, 1.5, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.8);
  doc.setTextColor(...COLORS.accentDark);
  doc.text("MEJOR OPCIÓN EN SUELDO REAL", PAGE_MARGIN + padX + 23, cardY + padY + 3.4, {
    align: "center",
  });

  // Nombre de la oferta ganadora
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(...COLORS.textPrimary);
  doc.text(titleLines, PAGE_MARGIN + padX, cardY + padY + 10);

  const metaY = cardY + padY + 10 + (titleLines.length - 1) * 5 + 4.2;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.textSecondary);
  doc.text(
    sanitizePdfText(
      `${REGIME_META[winnerScenario.regime].label} · Bruto ${formatPEN(winnerScenario.grossMonthly, { decimals: 0 })}/mes`,
    ),
    PAGE_MARGIN + padX,
    metaY,
  );

  // Columna derecha: sueldo real destacado y delta vs base
  const rightX = PAGE_MARGIN + contentWidth - padX;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  doc.setTextColor(...COLORS.textMuted);
  doc.text(`SUELDO REAL / ${isAnnual ? "AÑO" : "MES"}`, rightX, cardY + padY + 3.2, {
    align: "right",
  });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.setTextColor(...COLORS.accent);
  doc.text(formatPEN(winnerReal), rightX, cardY + padY + 10.2, { align: "right" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.textSecondary);
  doc.text(
    isAnnual
      ? `${formatPEN(winnerAlt)} / mes`
      : `${formatPEN(winnerAlt, { decimals: 0 })} / año`,
    rightX,
    cardY + padY + 14.5,
    { align: "right" },
  );

  if (winnerDeltaVsBaseline !== null && winnerDeltaAlt !== null && baselineScenario) {
    const deltaColor = winnerDeltaVsBaseline >= 0 ? COLORS.accentDark : COLORS.danger;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.8);
    doc.setTextColor(...deltaColor);
    const deltaLabel = sanitizePdfText(
      `${formatPEN(winnerDeltaVsBaseline, { signed: true })}/${periodUnit} (${formatPEN(winnerDeltaAlt, { signed: true, decimals: isAnnual ? 2 : 0 })}/${isAnnual ? "mes" : "año"}) vs ${baselineScenario.name}`,
    );
    const maxDeltaWidth = contentWidth - padX * 2 - 20;
    const fittedDelta =
      doc.getTextWidth(deltaLabel) <= maxDeltaWidth
        ? deltaLabel
        : `${deltaLabel.slice(0, 62)}...`;
    doc.text(fittedDelta, rightX, cardY + padY + 19, { align: "right" });
  }

  // Alerta de trampa del bruto
  if (trapLines.length > 0) {
    const trapY = cardY + padY + topBlockHeight + 3;
    doc.setFillColor(...COLORS.warningBg);
    doc.setDrawColor(...COLORS.warningBorder);
    doc.setLineWidth(0.35);
    doc.roundedRect(
      PAGE_MARGIN + padX,
      trapY,
      contentWidth - padX * 2,
      trapBoxHeight,
      1.8,
      1.8,
      "FD",
    );
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.warningDark);
    doc.text(trapLines, PAGE_MARGIN + padX + 3, trapY + 4.5);
  }

  return cardY + totalCardHeight + 5;
}

function drawDistributionBars(
  doc: jsPDF,
  y: number,
  contentWidth: number,
  scenarios: OfferScenario[],
  calculations: Record<string, ScenarioCalculation>,
  viewMode: ComparisonViewMode,
): number {
  const rowHeight = 11;
  const headerHeight = 11;
  const paddingY = 4;
  const boxHeight = paddingY * 2 + headerHeight + scenarios.length * rowHeight;
  const startY = ensurePageSpace(doc, y, boxHeight);

  doc.setFillColor(...COLORS.white);
  doc.setDrawColor(...COLORS.border);
  doc.setLineWidth(0.35);
  doc.roundedRect(PAGE_MARGIN, startY, contentWidth, boxHeight, 2.5, 2.5, "FD");

  const innerX = PAGE_MARGIN + 5;
  const innerWidth = contentWidth - 10;
  const rightX = innerX + innerWidth;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(...COLORS.textPrimary);
  doc.text("A dónde se va cada sol de tu sueldo", innerX, startY + paddingY + 3.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...COLORS.textMuted);
  doc.text("Proporción mensual equivalente según la vista activa", innerX, startY + paddingY + 7.5);

  // Leyenda alineada a la derecha
  const legendItems: Array<{ label: string; color: RGB }> = [
    { label: "Sueldo real", color: COLORS.accent },
    { label: "Gastos asociados", color: COLORS.warning },
    { label: "Impuestos, pensión y EPS", color: COLORS.barDeductions },
  ];
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.2);
  let cursorX = rightX;
  for (let i = legendItems.length - 1; i >= 0; i--) {
    const item = legendItems[i];
    const textW = doc.getTextWidth(item.label);
    doc.setTextColor(...COLORS.textSecondary);
    doc.text(item.label, cursorX, startY + paddingY + 3.5, { align: "right" });
    cursorX -= textW + 4;
    doc.setFillColor(...item.color);
    doc.rect(cursorX, startY + paddingY + 1.2, 2.6, 2.6, "F");
    cursorX -= 4.5;
  }

  const maxGrossEquiv = Math.max(
    1,
    ...scenarios.map((s) => getGrossAmountByMode(calculations[s.id], viewMode)),
  );

  let rowY = startY + paddingY + headerHeight;
  for (const scenario of scenarios) {
    const calc = calculations[scenario.id];
    const grossEquiv = getGrossAmountByMode(calc, viewMode);
    const netSalary = getNetSalaryAmountByMode(calc, viewMode);
    const realRaw = getRealAmountByMode(calc, viewMode);
    const realClamped = Math.max(0, realRaw);
    const expensesAmount = getExpensesAmountByMode(calc, viewMode);
    const expenses = Math.min(expensesAmount, Math.max(0, netSalary));

    const totalBarWidth = Math.max(innerWidth * 0.04, (grossEquiv / maxGrossEquiv) * innerWidth);
    const realWidth = grossEquiv > 0 ? (realClamped / grossEquiv) * totalBarWidth : 0;
    const expWidth = grossEquiv > 0 ? (expenses / grossEquiv) * totalBarWidth : 0;
    const dedWidth = Math.max(0, totalBarWidth - realWidth - expWidth);

    const nameLabel = sanitizePdfText(
      `${scenario.name} (Bruto ${formatPEN(scenario.grossMonthly, { decimals: 0 })})`,
    );
    const realSharePct = grossEquiv > 0 ? Math.round((realRaw / grossEquiv) * 100) : 0;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(...COLORS.textPrimary);
    doc.text(nameLabel, innerX, rowY + 3);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(...(realRaw >= 0 ? COLORS.accent : COLORS.danger));
    doc.text(`${formatPEN(realRaw)} real (${realSharePct}%)`, rightX, rowY + 3, {
      align: "right",
    });

    const barY = rowY + 4.4;
    const barH = 3.8;
    doc.setFillColor(...COLORS.barTrack);
    doc.roundedRect(innerX, barY, innerWidth, barH, 1, 1, "F");

    let segX = innerX;
    if (realWidth > 0.2) {
      doc.setFillColor(...COLORS.accent);
      doc.rect(segX, barY, realWidth, barH, "F");
      segX += realWidth;
    }
    if (expWidth > 0.2) {
      doc.setFillColor(...COLORS.warning);
      doc.rect(segX, barY, expWidth, barH, "F");
      segX += expWidth;
    }
    if (dedWidth > 0.2) {
      doc.setFillColor(...COLORS.barDeductions);
      doc.rect(segX, barY, dedWidth, barH, "F");
    }

    rowY += rowHeight;
  }

  return startY + boxHeight + 5;
}

function buildExpenseSummaryCell(calc: ScenarioCalculation, viewMode: ComparisonViewMode): string {
  const isAnnual = viewMode === "annual";
  const total = getExpensesAmountByMode(calc, viewMode);
  const totalLine = total > 0 ? `-${formatPEN(total)}` : "S/ 0.00";
  if (calc.expenseItems.length === 0) return totalLine;

  const lines = [totalLine];
  for (const item of calc.expenseItems) {
    const hasFormula = /[+\-*/×÷()]/.test(item.expense.expression);
    const formulaSuffix = hasFormula
      ? ` [${formatExpressionPretty(item.expense.expression)}]`
      : "";
    lines.push(
      sanitizePdfText(
        `- ${item.expense.label}: ${formatPEN(isAnnual ? item.annualEquivalent : item.monthlyEquivalent)}${formulaSuffix}`,
      ),
    );
  }
  return lines.join("\n");
}

function buildAdjustmentSummaryCell(calc: ScenarioCalculation): string {
  if (calc.adjustmentItems.length === 0) return "-";
  const lines = [formatPEN(calc.monthlyAdjustmentsNet, { signed: true })];
  for (const item of calc.adjustmentItems) {
    const hasFormula = /[+\-*/×÷()]/.test(item.adjustment.expression);
    const formulaSuffix = hasFormula
      ? ` [${formatExpressionPretty(item.adjustment.expression)}]`
      : "";
    lines.push(
      sanitizePdfText(
        `${item.adjustment.label}: ${formatPEN(item.signedMonthly, { signed: true })}${formulaSuffix}`,
      ),
    );
  }
  return lines.join("\n");
}

function drawComparisonTable(
  doc: JsPdfWithAutoTable,
  y: number,
  contentWidth: number,
  scenarios: OfferScenario[],
  calculations: Record<string, ScenarioCalculation>,
  taxConfig: PeruTaxConfig,
  viewMode: ComparisonViewMode,
  winnerId: string | null,
  baselineScenario: OfferScenario | null,
): number {
  const startY = ensurePageSpace(doc, y, 42);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(...COLORS.textPrimary);
  doc.text("Comparativa detallada línea por línea", PAGE_MARGIN, startY + 3.5);

  const fontSize = scenarios.length >= 6 ? 7.2 : scenarios.length >= 4 ? 7.8 : 8.2;
  const conceptColWidth = scenarios.length >= 5 ? 44 : 50;
  const offerColWidth = (contentWidth - conceptColWidth) / Math.max(1, scenarios.length);
  const baselineCalc = baselineScenario ? calculations[baselineScenario.id] : null;
  const hasAnyBonus = scenarios.some((s) => s.annualBonus > 0);
  const hasAnyAdjustments = scenarios.some(
    (s) => (calculations[s.id]?.adjustmentItems.length ?? 0) > 0,
  );

  const headRow: CellDef[] = [
    {
      content: "Concepto",
      styles: { halign: "left", valign: "middle" },
    },
    ...scenarios.map((scenario): CellDef => {
      const tags: string[] = [];
      if (scenario.id === winnerId) tags.push("Mejor");
      if (scenario.isBaseline) tags.push("Base");
      const tagText = tags.length > 0 ? ` [${tags.join(" · ")}]` : "";
      const companyLine = scenario.company ? `\n${scenario.company}` : "";
      const regimeLine = `\n${REGIME_META[scenario.regime].shortLabel} · ${formatPensionShort(scenario, taxConfig)}`;
      return {
        content: sanitizePdfText(`${scenario.name}${tagText}${companyLine}${regimeLine}`),
        styles: { halign: "right", valign: "top" },
      };
    }),
  ];

  const bodyRows: RowInput[] = [];

  bodyRows.push([
    "Sueldo bruto mensual",
    ...scenarios.map((s) => ({
      content: formatPEN(s.grossMonthly),
      styles: { fontStyle: "bold" as const },
    })),
  ]);

  bodyRows.push([
    "Asignación familiar",
    ...scenarios.map((s) => {
      const val = calculations[s.id].familyAllowanceMonthly;
      return val > 0 ? `+${formatPEN(val)}` : "-";
    }),
  ]);

  if (hasAnyBonus) {
    bodyRows.push([
      "Bono anual / utilidades",
      ...scenarios.map((s) => (s.annualBonus > 0 ? `+${formatPEN(s.annualBonus)}` : "-")),
    ]);
  }

  bodyRows.push([
    "Pensión mensual (ONP/AFP)",
    ...scenarios.map((s) => {
      const val = calculations[s.id].pensionTotalMonthly;
      return {
        content: val > 0 ? `-${formatPEN(val)}` : "-",
        styles: val > 0 ? { textColor: COLORS.danger } : {},
      };
    }),
  ]);

  bodyRows.push([
    "IR 5ta / 4ta (promedio mensual)",
    ...scenarios.map((s) => {
      const val = calculations[s.id].monthlyIncomeTax;
      return {
        content: val > 0 ? `-${formatPEN(val)}` : "S/ 0.00",
        styles: val > 0 ? { textColor: COLORS.danger } : {},
      };
    }),
  ]);

  bodyRows.push([
    "Copago EPS mensual",
    ...scenarios.map((s) => {
      const val = calculations[s.id].epsCopayMonthly;
      return {
        content: val > 0 ? `-${formatPEN(val)}` : "-",
        styles: val > 0 ? { textColor: COLORS.danger } : {},
      };
    }),
  ]);

  if (hasAnyAdjustments) {
    bodyRows.push([
      {
        content: "Otros beneficios / ajustes / mes",
        styles: { fontStyle: "bold", textColor: COLORS.accent, valign: "top" },
      },
      ...scenarios.map((s) => {
        const val = calculations[s.id].monthlyAdjustmentsNet;
        return {
          content: buildAdjustmentSummaryCell(calculations[s.id]),
          styles: {
            textColor:
              val > 0 ? COLORS.accent : val < 0 ? COLORS.danger : COLORS.textSecondary,
            valign: "top" as const,
            fontSize: Math.max(6.8, fontSize - 0.6),
          },
        };
      }),
    ]);
  }

  bodyRows.push([
    {
      content: "Neto en mes normal",
      styles: { fontStyle: "bold", fillColor: COLORS.surfaceSubtle, textColor: COLORS.textPrimary },
    },
    ...scenarios.map((s) => ({
      content: formatPEN(calculations[s.id].regularMonthlyNet),
      styles: {
        fontStyle: "bold" as const,
        fillColor: COLORS.surfaceSubtle,
        textColor: COLORS.textPrimary,
      },
    })),
  ]);

  bodyRows.push([
    "Gratificaciones + Bonif. (anual)",
    ...scenarios.map((s) => {
      const calc = calculations[s.id];
      const total = calc.gratificationAnnualTotal + calc.gratificationBonusAnnualTotal;
      return {
        content: total > 0 ? `+${formatPEN(total)}` : "-",
        styles: total > 0 ? { textColor: COLORS.accent } : {},
      };
    }),
  ]);

  bodyRows.push([
    "CTS anual (inafecta)",
    ...scenarios.map((s) => {
      const val = calculations[s.id].ctsAnnualTotal;
      return {
        content: val > 0 ? `+${formatPEN(val)}` : "-",
        styles: val > 0 ? { textColor: COLORS.accent } : {},
      };
    }),
  ]);

  const isAnnual = viewMode === "annual";
  bodyRows.push([
    {
      content: VIEW_MODE_NET_ROW_LABEL[viewMode],
      styles: { fontStyle: "bold", fillColor: COLORS.surfaceSubtle, textColor: COLORS.textPrimary },
    },
    ...scenarios.map((s) => ({
      content: formatPEN(getNetSalaryAmountByMode(calculations[s.id], viewMode)),
      styles: {
        fontStyle: "bold" as const,
        fillColor: COLORS.surfaceSubtle,
        textColor: COLORS.textPrimary,
      },
    })),
  ]);

  bodyRows.push([
    {
      content: `Gastos asociados / ${isAnnual ? "año" : "mes"}`,
      styles: { fontStyle: "bold", textColor: COLORS.warningText, valign: "top" },
    },
    ...scenarios.map((s) => ({
      content: buildExpenseSummaryCell(calculations[s.id], viewMode),
      styles: {
        textColor:
          calculations[s.id].monthlyExpensesTotal > 0 ? COLORS.warningText : COLORS.textSecondary,
        valign: "top" as const,
        fontSize: Math.max(6.8, fontSize - 0.6),
      },
    })),
  ]);

  bodyRows.push([
    {
      content: `SUELDO REAL / ${isAnnual ? "AÑO" : "MES"}`,
      styles: {
        fontStyle: "bold",
        fillColor: COLORS.accentRow,
        textColor: COLORS.accentDark,
        valign: "middle",
      },
    },
    ...scenarios.map((s) => {
      const calc = calculations[s.id];
      const val = getRealAmountByMode(calc, viewMode);
      const altVal = isAnnual ? calc.realMonthlyWithCts : calc.realAnnualWithCts;
      const delta =
        baselineCalc && !s.isBaseline
          ? val - getRealAmountByMode(baselineCalc, viewMode)
          : null;
      const lines = [
        formatPEN(val),
        isAnnual ? `${formatPEN(altVal)}/mes` : `${formatPEN(altVal, { decimals: 0 })}/año`,
      ];
      if (delta !== null) {
        lines.push(`${formatPEN(delta, { signed: true })}/${isAnnual ? "año" : "m"} vs base`);
      }
      return {
        content: lines.join("\n"),
        styles: {
          fontStyle: "bold" as const,
          fillColor: COLORS.accentRow,
          textColor: val >= 0 ? COLORS.accent : COLORS.danger,
          valign: "middle" as const,
        },
      };
    }),
  ]);

  const columnStyles: Record<string, { cellWidth: number; halign: "left" | "right" }> = {
    0: { cellWidth: conceptColWidth, halign: "left" },
  };
  for (let i = 0; i < scenarios.length; i++) {
    columnStyles[String(i + 1)] = { cellWidth: offerColWidth, halign: "right" };
  }

  autoTable(doc, {
    startY: startY + 6,
    margin: { left: PAGE_MARGIN, right: PAGE_MARGIN, bottom: FOOTER_RESERVE },
    head: [headRow],
    body: bodyRows,
    theme: "grid",
    rowPageBreak: "avoid",
    showHead: "everyPage",
    styles: {
      font: "helvetica",
      fontSize,
      textColor: COLORS.textPrimary,
      lineColor: COLORS.border,
      lineWidth: 0.25,
      cellPadding: { top: 2.3, right: 2.6, bottom: 2.3, left: 2.6 },
      overflow: "linebreak",
    },
    headStyles: {
      fillColor: COLORS.surfaceSubtle,
      textColor: COLORS.textPrimary,
      fontStyle: "bold",
      fontSize: Math.max(7.2, fontSize - 0.2),
    },
    columnStyles,
  });

  return (doc.lastAutoTable?.finalY ?? startY + 20) + 6;
}

function drawExpenseBreakdownTable(
  doc: JsPdfWithAutoTable,
  y: number,
  contentWidth: number,
  scenarios: OfferScenario[],
  calculations: Record<string, ScenarioCalculation>,
): number {
  const rows: RowInput[] = [];
  for (const scenario of scenarios) {
    const calc = calculations[scenario.id];
    for (const item of calc.expenseItems) {
      const hasFormula = /[+\-*/×÷()]/.test(item.expense.expression);
      const exprDisplay = hasFormula
        ? `${formatExpressionPretty(item.expense.expression)} = ${formatPEN(item.rawAmount)}`
        : formatPEN(item.rawAmount);
      rows.push([
        sanitizePdfText(scenario.name),
        sanitizePdfText(item.expense.label),
        sanitizePdfText(EXPENSE_CATEGORY_META[item.expense.category].label),
        sanitizePdfText(exprDisplay),
        sanitizePdfText(formatFrequencyLabel(item.expense.frequency, item.expense.amortizeMonths)),
        formatPEN(item.monthlyEquivalent),
        sanitizePdfText(item.expense.note || "-"),
      ]);
    }
  }

  if (rows.length === 0) return y;

  const startY = ensurePageSpace(doc, y, 28);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(...COLORS.textPrimary);
  doc.text("Detalle de gastos asociados y fórmulas", PAGE_MARGIN, startY + 3.5);

  const scale = contentWidth / 182;
  autoTable(doc, {
    startY: startY + 6,
    margin: { left: PAGE_MARGIN, right: PAGE_MARGIN, bottom: FOOTER_RESERVE },
    head: [
      [
        "Oferta",
        "Concepto",
        "Categoría",
        "Fórmula / Monto",
        "Frecuencia",
        "Mensual",
        "Nota",
      ],
    ],
    body: rows,
    theme: "striped",
    rowPageBreak: "avoid",
    showHead: "everyPage",
    styles: {
      font: "helvetica",
      fontSize: 7.4,
      textColor: COLORS.textPrimary,
      lineColor: COLORS.border,
      lineWidth: 0.2,
      cellPadding: { top: 2, right: 2.2, bottom: 2, left: 2.2 },
      overflow: "linebreak",
    },
    headStyles: {
      fillColor: COLORS.surfaceSubtle,
      textColor: COLORS.textSecondary,
      fontStyle: "bold",
    },
    alternateRowStyles: {
      fillColor: [252, 253, 254],
    },
    columnStyles: {
      0: { cellWidth: 27 * scale, fontStyle: "bold" },
      1: { cellWidth: 27 * scale },
      2: { cellWidth: 22 * scale },
      3: { cellWidth: 36 * scale, halign: "right" },
      4: { cellWidth: 18 * scale, halign: "center" },
      5: { cellWidth: 20 * scale, halign: "right", fontStyle: "bold", textColor: COLORS.warningText },
      6: { cellWidth: 32 * scale, textColor: COLORS.textSecondary },
    },
  });

  return (doc.lastAutoTable?.finalY ?? startY + 20) + 5;
}

function drawLegalDisclaimerBox(doc: jsPDF, y: number, contentWidth: number): number {
  const padX = 4.5;
  const padY = 3.8;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.4);
  const bodyLines = doc.splitTextToSize(
    sanitizePdfText(PREVIEW_DISCLAIMER_BODY),
    contentWidth - padX * 2,
  ) as string[];
  const signatureHeight = 5.2;
  const boxHeight = padY * 2 + 4.8 + bodyLines.length * 3.4 + signatureHeight;
  const startY = ensurePageSpace(doc, y, boxHeight);

  doc.setFillColor(...COLORS.surfaceSubtle);
  doc.setDrawColor(...COLORS.border);
  doc.setLineWidth(0.35);
  doc.roundedRect(PAGE_MARGIN, startY, contentWidth, boxHeight, 2, 2, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.8);
  doc.setTextColor(...COLORS.textPrimary);
  doc.text(sanitizePdfText(PREVIEW_DISCLAIMER_TITLE), PAGE_MARGIN + padX, startY + padY + 2.6);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.4);
  doc.setTextColor(...COLORS.textSecondary);
  doc.text(bodyLines, PAGE_MARGIN + padX, startY + padY + 6.6);

  const sigDividerY = startY + padY + 6.6 + bodyLines.length * 3.4 + 0.4;
  doc.setDrawColor(...COLORS.border);
  doc.setLineWidth(0.2);
  doc.line(PAGE_MARGIN + padX, sigDividerY, PAGE_MARGIN + contentWidth - padX, sigDividerY);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.1);
  doc.setTextColor(...COLORS.textMuted);
  doc.text(sanitizePdfText(AUTHOR_SIGNATURE_LINE), PAGE_MARGIN + padX, sigDividerY + 3.6);

  return startY + boxHeight + 4;
}

function stampFooters(
  doc: jsPDF,
  taxConfig: PeruTaxConfig,
  isTaxConfigModified: boolean,
): void {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const footerLineY = pageHeight - 11.5;

  const paramsText = sanitizePdfText(
    `Parámetros${isTaxConfigModified ? " (personalizados)" : ""}: UIT ${formatPEN(taxConfig.uit, { decimals: 0 })} · RMV ${formatPEN(taxConfig.rmv, { decimals: 0 })} · ONP ${formatPct(taxConfig.onpRate, 1)} · AFP oblig. ${formatPct(taxConfig.afpMandatoryRate, 1)} + prima ${formatPct(taxConfig.afpInsuranceRate, 2)} (RMA ${formatPEN(taxConfig.afpMaxInsurableSalary)})`,
  );

  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page);
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.25);
    doc.line(PAGE_MARGIN, footerLineY, pageWidth - PAGE_MARGIN, footerLineY);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.8);
    doc.setTextColor(...COLORS.textMuted);
    doc.text(paramsText, PAGE_MARGIN, footerLineY + 4);
    doc.text(`Página ${page} de ${totalPages}`, pageWidth - PAGE_MARGIN, footerLineY + 4, {
      align: "right",
    });
  }
}

export function buildComparisonPdf(input: ComparisonPdfInput): jsPDF {
  const { scenarios, taxConfig, isTaxConfigModified, viewMode } = input;
  const generatedAt = input.generatedAt ?? new Date();
  const orientation = scenarios.length >= 4 ? "landscape" : "portrait";

  const doc = new jsPDF({
    orientation,
    unit: "mm",
    format: "a4",
    compress: true,
  }) as JsPdfWithAutoTable;

  doc.setProperties({
    title: "Compensa - Comparativa de propuestas laborales",
    subject: sanitizePdfText(`Comparativa salarial Perú (${VIEW_MODE_LABELS[viewMode]})`),
    author: AUTHOR_GITHUB_HANDLE,
    creator: `Compensa (${REPO_GITHUB_URL})`,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - PAGE_MARGIN * 2;

  let y = drawHeader(doc, contentWidth, generatedAt, viewMode, isTaxConfigModified);

  if (scenarios.length === 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(...COLORS.textSecondary);
    doc.text("No hay ofertas cargadas para comparar.", PAGE_MARGIN, y + 6);
    drawLegalDisclaimerBox(doc, y + 14, contentWidth);
    stampFooters(doc, taxConfig, isTaxConfigModified);
    return doc;
  }

  const calculations = resolveCalculations(scenarios, taxConfig, input.calculations);
  const baselineScenario = scenarios.find((s) => s.isBaseline) ?? scenarios[0] ?? null;
  const winnerId = resolveWinnerId(scenarios, calculations, viewMode, input.winnerId);
  const winnerScenario = scenarios.find((s) => s.id === winnerId) ?? scenarios[0];

  y = drawVerdictCard(
    doc,
    y,
    contentWidth,
    scenarios,
    calculations,
    viewMode,
    winnerScenario,
    baselineScenario,
  );

  y = drawDistributionBars(doc, y, contentWidth, scenarios, calculations, viewMode);

  y = drawComparisonTable(
    doc,
    y,
    contentWidth,
    scenarios,
    calculations,
    taxConfig,
    viewMode,
    winnerId,
    baselineScenario,
  );

  y = drawExpenseBreakdownTable(doc, y, contentWidth, scenarios, calculations);

  drawLegalDisclaimerBox(doc, y, contentWidth);

  stampFooters(doc, taxConfig, isTaxConfigModified);

  return doc;
}
