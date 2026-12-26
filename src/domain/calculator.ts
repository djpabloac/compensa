import type {
  AssociatedExpense,
  ComparisonViewMode,
  LaborRegime,
  NormalizedAdjustmentItem,
  NormalizedExpenseItem,
  OfferAdjustment,
  OfferScenario,
  PeruTaxConfig,
  ScenarioCalculation,
  TaxBracket,
  TaxBracketSlice,
} from "@/domain/types";

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function computeProgressiveTax(
  netTaxableIncome: number,
  uit: number,
  brackets: TaxBracket[],
): { totalTax: number; slices: TaxBracketSlice[] } {
  const safeIncome = Number.isFinite(netTaxableIncome) ? Math.max(0, netTaxableIncome) : 0;
  const safeUit = Number.isFinite(uit) && uit > 0 ? uit : 0;
  if (safeIncome === 0 || safeUit === 0) {
    return { totalTax: 0, slices: [] };
  }

  const slices: TaxBracketSlice[] = [];
  let previousUpperUit = 0;
  let totalTax = 0;

  for (const bracket of brackets) {
    const safeRate = Number.isFinite(bracket.rate) ? Math.max(0, bracket.rate) : 0;
    const lowerAmount = previousUpperUit * safeUit;
    const upperAmount =
      bracket.upToUit === null
        ? Infinity
        : Number.isFinite(bracket.upToUit)
          ? bracket.upToUit * safeUit
          : lowerAmount;
    const label =
      bracket.upToUit === null
        ? `Más de ${previousUpperUit} UIT`
        : previousUpperUit === 0
          ? `Hasta ${bracket.upToUit} UIT`
          : `${previousUpperUit} a ${bracket.upToUit} UIT`;

    const taxableAmount = Math.max(0, Math.min(safeIncome, upperAmount) - lowerAmount);
    const taxAmount = taxableAmount * safeRate;

    if (taxableAmount > 0) {
      slices.push({
        label,
        rate: safeRate,
        taxableAmount: round2(taxableAmount),
        taxAmount: round2(taxAmount),
      });
      totalTax += taxAmount;
    }

    if (bracket.upToUit === null) {
      break;
    }
    if (Number.isFinite(bracket.upToUit)) {
      previousUpperUit = Math.max(previousUpperUit, bracket.upToUit);
    }
  }

  return {
    totalTax: round2(totalTax),
    slices,
  };
}

export function normalizeExpenseMonthly(expense: AssociatedExpense): NormalizedExpenseItem {
  const rawAmount = expense.amountCents / 100;
  let monthlyEquivalent = rawAmount;

  if (expense.frequency === "annual") {
    monthlyEquivalent = rawAmount / 12;
  } else if (expense.frequency === "one_time") {
    const months = Math.max(1, Math.round(expense.amortizeMonths || 12));
    monthlyEquivalent = rawAmount / months;
  }

  return {
    expense,
    rawAmount: round2(rawAmount),
    monthlyEquivalent: round2(monthlyEquivalent),
    annualEquivalent: round2(monthlyEquivalent * 12),
  };
}

export function normalizeAdjustment(adjustment: OfferAdjustment): NormalizedAdjustmentItem {
  const rawAmount = Math.max(0, adjustment.amountCents) / 100;
  const monthlyEquivalent = adjustment.frequency === "annual" ? rawAmount / 12 : rawAmount;
  const annualEquivalent = adjustment.frequency === "annual" ? rawAmount : rawAmount * 12;
  const sign = adjustment.direction === "addition" ? 1 : -1;

  return {
    adjustment,
    rawAmount: round2(rawAmount),
    monthlyEquivalent: round2(monthlyEquivalent),
    annualEquivalent: round2(annualEquivalent),
    signedMonthly: round2(monthlyEquivalent * sign),
    signedAnnual: round2(annualEquivalent * sign),
  };
}

export function calculateScenario(
  scenario: OfferScenario,
  config: PeruTaxConfig,
): ScenarioCalculation {
  const isPlanilla = scenario.regime !== "rxh";
  const grossMonthly = Math.max(0, scenario.grossMonthly);
  const familyAllowanceMonthly =
    isPlanilla && scenario.hasFamilyAllowance
      ? round2(config.rmv * config.familyAllowanceRate)
      : 0;
  const remunerationMonthly = round2(grossMonthly + familyAllowanceMonthly);

  // 1. Pensión mensual (ONP / AFP)
  let pensionMandatoryMonthly = 0;
  let pensionInsuranceMonthly = 0;
  let pensionCommissionMonthly = 0;
  let afpBalanceFeeRefRate = 0;

  if (scenario.pensionSystem === "onp") {
    pensionMandatoryMonthly = round2(remunerationMonthly * config.onpRate);
  } else if (scenario.pensionSystem === "afp") {
    const afp = config.afps.find((item) => item.id === scenario.afpProvider) ?? config.afps[0];
    pensionMandatoryMonthly = round2(remunerationMonthly * config.afpMandatoryRate);
    // La Remuneración Máxima Asegurable (RMA) topea la prima de seguro, no el aporte obligatorio.
    const insurableBase = Math.min(remunerationMonthly, config.afpMaxInsurableSalary);
    pensionInsuranceMonthly = round2(insurableBase * config.afpInsuranceRate);
    pensionCommissionMonthly =
      scenario.afpCommissionType === "flujo" && afp
        ? round2(remunerationMonthly * afp.flowRate)
        : 0;
    afpBalanceFeeRefRate = afp ? afp.balanceRate : 0;
  }

  const pensionTotalMonthly = round2(
    pensionMandatoryMonthly + pensionInsuranceMonthly + pensionCommissionMonthly,
  );
  const pensionEffectiveRate =
    remunerationMonthly > 0 ? pensionTotalMonthly / remunerationMonthly : 0;

  // El copago EPS solo aplica cuando la oferta está en planilla con EPS (no en EsSalud, microempresa ni RXH).
  const epsCopayMonthly =
    isPlanilla && scenario.regime !== "micro" && scenario.healthSystem === "eps"
      ? Math.max(0, scenario.epsMonthlyCopay)
      : 0;

  // 2. Beneficios por régimen laboral
  let gratificationCount = 0;
  let gratificationFactor = 0;
  let ctsFactor = 0;
  let vacationDays = 0;

  if (scenario.regime === "general") {
    gratificationCount = 2;
    gratificationFactor = 1;
    ctsFactor = 1;
    vacationDays = 30;
  } else if (scenario.regime === "pequena") {
    gratificationCount = 2;
    gratificationFactor = 0.5;
    ctsFactor = 0.5;
    vacationDays = 15;
  } else if (scenario.regime === "micro") {
    gratificationCount = 0;
    gratificationFactor = 0;
    ctsFactor = 0;
    vacationDays = 15;
  }

  const gratificationSingle = round2(remunerationMonthly * gratificationFactor);
  const gratificationBonusRate =
    gratificationCount > 0
      ? scenario.healthSystem === "eps"
        ? config.epsBonusRate
        : config.essaludRate
      : 0;
  const gratificationBonusSingle = round2(gratificationSingle * gratificationBonusRate);
  const gratificationAnnualTotal = round2(gratificationSingle * gratificationCount);
  const gratificationBonusAnnualTotal = round2(gratificationBonusSingle * gratificationCount);

  // CTS anual: remuneración computable (remuneración mensual + 1/6 de gratificación) por factor de régimen.
  // La bonificación extraordinaria del 9 % / 6.75 % no es remunerativa y no computa para CTS.
  const ctsComputableBase = remunerationMonthly + gratificationSingle / 6;
  const ctsAnnualTotal = ctsFactor > 0 ? round2(ctsComputableBase * ctsFactor) : 0;

  // 2.5. Beneficios y descuentos adicionales personalizados de la oferta
  const adjustmentItems = (scenario.adjustments ?? []).map(normalizeAdjustment);
  const annualAdditionsTotal = round2(
    adjustmentItems
      .filter((item) => item.adjustment.direction === "addition")
      .reduce((acc, item) => acc + item.annualEquivalent, 0),
  );
  const annualDeductionsTotal = round2(
    adjustmentItems
      .filter((item) => item.adjustment.direction === "deduction")
      .reduce((acc, item) => acc + item.annualEquivalent, 0),
  );
  const annualTaxableAdjustmentsTotal = round2(
    adjustmentItems
      .filter((item) => item.adjustment.direction === "addition" && item.adjustment.taxable)
      .reduce((acc, item) => acc + item.annualEquivalent, 0),
  );
  const monthlyRegularAdjustmentsNet = round2(
    adjustmentItems
      .filter((item) => item.adjustment.frequency === "monthly")
      .reduce((acc, item) => acc + item.signedMonthly, 0),
  );
  const annualAdjustmentsNet = round2(annualAdditionsTotal - annualDeductionsTotal);
  const monthlyAdjustmentsNet = round2(annualAdjustmentsNet / 12);

  // 3. Impuesto a la Renta (5ta en planilla o 4ta en RXH)
  const annualBonus = Math.max(0, scenario.annualBonus);
  const annualGrossCash = round2(
    remunerationMonthly * 12 +
      gratificationAnnualTotal +
      gratificationBonusAnnualTotal +
      annualBonus +
      annualAdditionsTotal,
  );
  const annualTaxableGross = round2(
    remunerationMonthly * 12 +
      gratificationAnnualTotal +
      gratificationBonusAnnualTotal +
      annualBonus +
      annualTaxableAdjustmentsTotal,
  );

  const fourthCategory20Deduction =
    scenario.regime === "rxh"
      ? round2(
          Math.min(
            annualTaxableGross * config.fourthCategoryDeductionRate,
            config.fourthCategoryMaxDeductionUit * config.uit,
          ),
        )
      : 0;

  const fixed7UitDeduction = round2(config.fixedDeductionUit * config.uit);
  const maxAdditionalDeduction = round2(config.maxAdditionalDeductionUit * config.uit);
  const additionalDeductionApplied = round2(
    Math.min(Math.max(0, scenario.additionalTaxDeduction), maxAdditionalDeduction),
  );

  const netTaxableIncome = round2(
    Math.max(
      0,
      annualTaxableGross -
        fourthCategory20Deduction -
        fixed7UitDeduction -
        additionalDeductionApplied,
    ),
  );

  const taxResult = computeProgressiveTax(netTaxableIncome, config.uit, config.taxBrackets);
  const annualIncomeTax = taxResult.totalTax;
  const monthlyIncomeTax = round2(annualIncomeTax / 12);
  const effectiveIncomeTaxRate =
    annualTaxableGross > 0 ? annualIncomeTax / annualTaxableGross : 0;

  // Retención mensual referencial en RXH (8 % en recibos > S/ 1,500 salvo suspensión)
  const rxhEligibleForSuspension =
    scenario.regime === "rxh" && annualTaxableGross <= config.fourthCategoryAnnualSuspensionLimit;
  const rxhMonthlyRetention =
    scenario.regime === "rxh" &&
    !scenario.rxhHasSuspension &&
    grossMonthly > config.fourthCategoryReceiptThreshold
      ? round2(grossMonthly * config.fourthCategoryRetentionRate)
      : 0;
  const rxhAnnualRetentionTotal = round2(rxhMonthlyRetention * 12);
  const rxhAnnualRegularization =
    scenario.regime === "rxh" ? round2(annualIncomeTax - rxhAnnualRetentionTotal) : 0;

  // 4. Sueldos netos salariales (antes de gastos asociados)
  const regularMonthlyNet = round2(
    remunerationMonthly -
      pensionTotalMonthly -
      monthlyIncomeTax -
      epsCopayMonthly +
      monthlyRegularAdjustmentsNet,
  );
  const annualPensionTotal = round2(pensionTotalMonthly * 12);
  const annualEpsCopayTotal = round2(epsCopayMonthly * 12);
  const annualCashNet = round2(
    annualGrossCash -
      annualPensionTotal -
      annualIncomeTax -
      annualEpsCopayTotal -
      annualDeductionsTotal,
  );
  const monthlyProratedNet = round2(annualCashNet / 12);
  const annualTotalCompNet = round2(annualCashNet + ctsAnnualTotal);
  const monthlyTotalCompNet = round2(annualTotalCompNet / 12);

  // 5. Gastos asociados independientes de la oferta
  const expenseItems = scenario.expenses.map(normalizeExpenseMonthly);
  const monthlyExpensesTotal = round2(
    expenseItems.reduce((acc, item) => acc + item.monthlyEquivalent, 0),
  );
  const annualExpensesTotal = round2(monthlyExpensesTotal * 12);

  // 6. Sueldo Real Disponible
  const realMonthlyRegular = round2(regularMonthlyNet - monthlyExpensesTotal);
  const realMonthlyProrated = round2(monthlyProratedNet - monthlyExpensesTotal);
  const realMonthlyWithCts = round2(monthlyTotalCompNet - monthlyExpensesTotal);
  const realAnnualCash = round2(annualCashNet - annualExpensesTotal);
  const realAnnualWithCts = round2(annualTotalCompNet - annualExpensesTotal);

  const taxesAndPensionSharePct =
    annualGrossCash > 0
      ? round2(((annualPensionTotal + annualIncomeTax) / annualGrossCash) * 100)
      : 0;
  const expensesShareOfNetPct =
    monthlyProratedNet > 0 ? round2((monthlyExpensesTotal / monthlyProratedNet) * 100) : 0;

  return {
    scenarioId: scenario.id,
    grossMonthly,
    familyAllowanceMonthly,
    remunerationMonthly,
    pensionMandatoryMonthly,
    pensionInsuranceMonthly,
    pensionCommissionMonthly,
    pensionTotalMonthly,
    pensionEffectiveRate,
    afpBalanceFeeRefRate,
    epsCopayMonthly,
    gratificationCount,
    gratificationFactor,
    gratificationSingle,
    gratificationBonusRate,
    gratificationBonusSingle,
    gratificationAnnualTotal,
    gratificationBonusAnnualTotal,
    ctsAnnualTotal,
    vacationDays,
    annualGrossCash,
    annualTaxableGross,
    fourthCategory20Deduction,
    fixed7UitDeduction,
    additionalDeductionApplied,
    netTaxableIncome,
    annualIncomeTax,
    monthlyIncomeTax,
    taxBracketBreakdown: taxResult.slices,
    effectiveIncomeTaxRate,
    rxhEligibleForSuspension,
    rxhMonthlyRetention,
    rxhAnnualRetentionTotal,
    rxhAnnualRegularization,
    regularMonthlyNet,
    annualCashNet,
    monthlyProratedNet,
    annualTotalCompNet,
    monthlyTotalCompNet,
    expenseItems,
    monthlyExpensesTotal,
    annualExpensesTotal,
    adjustmentItems,
    monthlyAdjustmentsNet,
    annualAdjustmentsNet,
    annualTaxableAdjustmentsTotal,
    realMonthlyRegular,
    realMonthlyProrated,
    realMonthlyWithCts,
    realAnnualCash,
    realAnnualWithCts,
    taxesAndPensionSharePct,
    expensesShareOfNetPct,
  };
}

export function getRealAmountByMode(
  calc: ScenarioCalculation,
  mode: ComparisonViewMode,
): number {
  return mode === "annual" ? calc.realAnnualWithCts : calc.realMonthlyWithCts;
}

export function getNetSalaryAmountByMode(
  calc: ScenarioCalculation,
  mode: ComparisonViewMode,
): number {
  return mode === "annual" ? calc.annualTotalCompNet : calc.monthlyTotalCompNet;
}

export function getGrossAmountByMode(
  calc: ScenarioCalculation,
  mode: ComparisonViewMode,
): number {
  const annualTotal = calc.annualGrossCash + calc.ctsAnnualTotal;
  return mode === "annual" ? round2(annualTotal) : round2(annualTotal / 12);
}

export function getExpensesAmountByMode(
  calc: ScenarioCalculation,
  mode: ComparisonViewMode,
): number {
  return mode === "annual" ? calc.annualExpensesTotal : calc.monthlyExpensesTotal;
}

export function getRegimeChangePatch(
  scenario: OfferScenario,
  nextRegime: LaborRegime,
): Partial<OfferScenario> {
  const patch: Partial<OfferScenario> = { regime: nextRegime };
  if (nextRegime === "rxh" && scenario.pensionSystem !== "none") {
    patch.pensionSystem = "none";
    patch.hasFamilyAllowance = false;
  } else if (nextRegime !== "rxh" && scenario.pensionSystem === "none") {
    patch.pensionSystem = "afp";
    patch.afpCommissionType = "saldo";
  }
  return patch;
}

const ALL_REGIMES: LaborRegime[] = ["general", "pequena", "micro", "rxh"];

export function previewRegimeRealAmounts(
  scenario: OfferScenario,
  taxConfig: PeruTaxConfig,
  mode: ComparisonViewMode,
): Record<LaborRegime, number> {
  const result = {} as Record<LaborRegime, number>;
  for (const regime of ALL_REGIMES) {
    const candidate =
      regime === scenario.regime
        ? scenario
        : { ...scenario, ...getRegimeChangePatch(scenario, regime) };
    result[regime] = getRealAmountByMode(calculateScenario(candidate, taxConfig), mode);
  }
  return result;
}

export function estimateOnpVsAfpMonthlyDiff(
  scenario: OfferScenario,
  taxConfig: PeruTaxConfig,
): number {
  const onpCalc = calculateScenario({ ...scenario, pensionSystem: "onp" }, taxConfig);
  const afpSaldoCalc = calculateScenario(
    { ...scenario, pensionSystem: "afp", afpCommissionType: "saldo" },
    taxConfig,
  );
  return round2(Math.abs(onpCalc.pensionTotalMonthly - afpSaldoCalc.pensionTotalMonthly));
}

export const REFERENCE_REGIME_GROSS_MONTHLY = 3500;

export function previewReferenceRegimeAmounts(
  taxConfig: PeruTaxConfig,
  mode: ComparisonViewMode,
  grossMonthly: number = REFERENCE_REGIME_GROSS_MONTHLY,
): Record<LaborRegime, number> {
  const referenceScenario: OfferScenario = {
    id: "regime-reference",
    name: "Referencia",
    company: "",
    isBaseline: false,
    regime: "general",
    grossMonthly,
    hasFamilyAllowance: false,
    pensionSystem: "afp",
    afpProvider: "integra",
    afpCommissionType: "saldo",
    healthSystem: "essalud",
    epsMonthlyCopay: 0,
    annualBonus: 0,
    additionalTaxDeduction: 0,
    rxhHasSuspension: false,
    adjustments: [],
    expenses: [],
  };
  return previewRegimeRealAmounts(referenceScenario, taxConfig, mode);
}
