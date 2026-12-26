/**
 * Calculadora de costo de oportunidad por tiempo de espera o transición laboral.
 * Traduce los meses sin percibir ingreso (y eventuales costos de búsqueda) a una
 * fórmula aritmética auditable y prorrateada compatible con AssociatedExpense,
 * además de estimar el punto de equilibrio (break-even) frente a la alternativa inmediata.
 */
import { formatPEN } from "@/domain/format";

export interface OpportunityCostInput {
  /** Ingreso real mensual que se deja de percibir mientras se espera o busca. */
  foregoneMonthly: number;
  /** Meses estimados sin percibir ese ingreso hasta concretar la oferta. */
  waitingMonths: number;
  /** Costo mensual adicional durante la búsqueda (movilidad, cursos, sostén, etc.). */
  extraSearchMonthly: number;
  /** Horizonte en meses sobre el cual prorratear el lucro cesante (ej. 12, 18, 24). */
  amortizeMonths: number;
  /** Sueldo real mensual de la oferta destino antes de restar este costo de espera. */
  targetOfferRealMonthlyBeforeCost?: number | null;
  /** Nombre opcional de la alternativa inmediata usada como referencia. */
  alternativeLabel?: string;
}

export interface OpportunityCostResult {
  valid: boolean;
  totalOpportunityCost: number;
  monthlyImpact: number;
  amountCents: number;
  expression: string;
  amortizeMonths: number;
  monthlyGainOverAlternative: number | null;
  workMonthsToBreakEven: number | null;
  totalMonthsFromTodayToBreakEven: number | null;
  suggestedLabel: string;
  suggestedNote: string;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function formatNumberForExpression(value: number): string {
  const rounded = round2(value);
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

export function calculateOpportunityCost(input: OpportunityCostInput): OpportunityCostResult {
  const foregoneMonthly = Math.max(0, Number.isFinite(input.foregoneMonthly) ? input.foregoneMonthly : 0);
  const waitingMonths = Math.max(0, Number.isFinite(input.waitingMonths) ? input.waitingMonths : 0);
  const extraSearchMonthly = Math.max(
    0,
    Number.isFinite(input.extraSearchMonthly) ? input.extraSearchMonthly : 0,
  );
  const amortizeMonths = Math.max(1, Math.round(input.amortizeMonths || 12));

  const monthlyBurn = round2(foregoneMonthly + extraSearchMonthly);
  const totalOpportunityCost = round2(monthlyBurn * waitingMonths);
  const amountCents = Math.round(totalOpportunityCost * 100);
  const monthlyImpact = round2(totalOpportunityCost / amortizeMonths);
  const valid = waitingMonths > 0 && amountCents > 0;

  const waitStr = formatNumberForExpression(waitingMonths);
  let expression = "";
  if (valid) {
    if (foregoneMonthly > 0 && extraSearchMonthly > 0) {
      expression = `(${formatNumberForExpression(foregoneMonthly)}+${formatNumberForExpression(extraSearchMonthly)})*${waitStr}`;
    } else {
      expression = `${formatNumberForExpression(monthlyBurn)}*${waitStr}`;
    }
  }

  let monthlyGainOverAlternative: number | null = null;
  let workMonthsToBreakEven: number | null = null;
  let totalMonthsFromTodayToBreakEven: number | null = null;

  if (
    valid &&
    typeof input.targetOfferRealMonthlyBeforeCost === "number" &&
    Number.isFinite(input.targetOfferRealMonthlyBeforeCost) &&
    foregoneMonthly > 0
  ) {
    monthlyGainOverAlternative = round2(input.targetOfferRealMonthlyBeforeCost - foregoneMonthly);
    if (monthlyGainOverAlternative > 0) {
      workMonthsToBreakEven = round2(totalOpportunityCost / monthlyGainOverAlternative);
      totalMonthsFromTodayToBreakEven = round2(waitingMonths + workMonthsToBreakEven);
    }
  }

  const monthsWord = waitingMonths === 1 ? "mes" : "meses";
  const suggestedLabel =
    waitingMonths > 0
      ? `Costo de espera (${waitStr} ${monthsWord})`
      : "Costo de oportunidad / espera";

  const sourceDesc = input.alternativeLabel?.trim()
    ? `${formatPEN(foregoneMonthly, { decimals: 0 })}/m (${input.alternativeLabel.trim()})`
    : `${formatPEN(foregoneMonthly, { decimals: 0 })}/m`;

  const extraDesc =
    extraSearchMonthly > 0
      ? ` + ${formatPEN(extraSearchMonthly, { decimals: 0 })}/m de gastos de búsqueda`
      : "";

  const breakEvenDesc =
    totalMonthsFromTodayToBreakEven !== null
      ? ` · Empate estimado en mes ${Math.ceil(totalMonthsFromTodayToBreakEven)} desde hoy`
      : monthlyGainOverAlternative !== null && monthlyGainOverAlternative <= 0
        ? " · No recupera la espera frente a la alternativa"
        : "";

  const suggestedNote = valid
    ? `${waitStr} ${monthsWord} sin percibir ${sourceDesc}${extraDesc}, prorrateado en ${amortizeMonths}m${breakEvenDesc}`
    : "";

  return {
    valid,
    totalOpportunityCost,
    monthlyImpact,
    amountCents,
    expression,
    amortizeMonths,
    monthlyGainOverAlternative,
    workMonthsToBreakEven,
    totalMonthsFromTodayToBreakEven,
    suggestedLabel,
    suggestedNote,
  };
}
