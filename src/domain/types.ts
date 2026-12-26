export type LaborRegime = "general" | "pequena" | "micro" | "rxh";

export type PensionSystem = "onp" | "afp" | "none";

export type AfpProvider = "habitat" | "integra" | "prima" | "profuturo";

export type AfpCommissionType = "saldo" | "flujo";

export type HealthSystem = "essalud" | "eps";

export type ExpenseFrequency = "monthly" | "annual" | "one_time";

export type AdjustmentDirection = "addition" | "deduction";

export type AdjustmentFrequency = "monthly" | "annual";

export type ExpenseCategory =
  | "vivienda"
  | "transporte"
  | "alimentacion"
  | "servicios"
  | "salud"
  | "oportunidad"
  | "otros";

export type ComparisonViewMode = "monthly" | "annual";

export interface TaxBracket {
  /** Límite superior del tramo en UIT. null representa el último tramo sin tope. */
  upToUit: number | null;
  /** Tasa decimal (ej. 0.08 = 8 %). */
  rate: number;
}

export interface AfpRateConfig {
  id: AfpProvider;
  name: string;
  /** Comisión porcentual sobre la remuneración bruta mensual (esquema flujo). */
  flowRate: number;
  /** Comisión anual sobre saldo acumulado (referencial; no descuenta del neto mensual). */
  balanceRate: number;
}

export interface PeruTaxConfig {
  label: string;
  uit: number;
  rmv: number;
  familyAllowanceRate: number;
  onpRate: number;
  afpMandatoryRate: number;
  afpInsuranceRate: number;
  afpMaxInsurableSalary: number;
  afps: AfpRateConfig[];
  essaludRate: number;
  epsBonusRate: number;
  fixedDeductionUit: number;
  maxAdditionalDeductionUit: number;
  fourthCategoryDeductionRate: number;
  fourthCategoryMaxDeductionUit: number;
  fourthCategoryRetentionRate: number;
  fourthCategoryReceiptThreshold: number;
  fourthCategoryAnnualSuspensionLimit: number;
  taxBrackets: TaxBracket[];
}

export interface OpportunityExpenseMeta {
  sourceOfferId?: string;
  foregoneMonthly: number;
  waitingMonths: number;
  extraSearchMonthly: number;
}

export interface AssociatedExpense {
  id: string;
  label: string;
  category: ExpenseCategory;
  /** Expresión exacta escrita por el usuario (ej. "22*14+60" o "950") para conservar trazabilidad. */
  expression: string;
  /** Resultado evaluado en céntimos enteros (ej. 36800 = S/ 368.00). */
  amountCents: number;
  frequency: ExpenseFrequency;
  /** Meses de prorrateo cuando frequency === "one_time" (ej. mudanza o depósito dividido en 12 meses). */
  amortizeMonths: number;
  note: string;
  /** Parámetros guardados cuando el gasto se crea desde el asistente de costo de espera. */
  opportunityMeta?: OpportunityExpenseMeta;
}

export interface OfferAdjustment {
  id: string;
  label: string;
  /** "addition" suma como beneficio/ingreso extra; "deduction" resta como descuento adicional. */
  direction: AdjustmentDirection;
  /** Expresión exacta escrita por el usuario (ej. "15*20" o "300"). */
  expression: string;
  /** Resultado evaluado en céntimos enteros. */
  amountCents: number;
  frequency: AdjustmentFrequency;
  /** Solo aplica cuando direction === "addition": si true entra a la base de IR (5ta/4ta). */
  taxable: boolean;
}

export interface OfferScenario {
  id: string;
  name: string;
  company: string;
  isBaseline: boolean;
  regime: LaborRegime;
  grossMonthly: number;
  hasFamilyAllowance: boolean;
  pensionSystem: PensionSystem;
  afpProvider: AfpProvider;
  afpCommissionType: AfpCommissionType;
  healthSystem: HealthSystem;
  epsMonthlyCopay: number;
  annualBonus: number;
  additionalTaxDeduction: number;
  rxhHasSuspension: boolean;
  /** Beneficios o descuentos extra propios de la oferta (vales, bono internet, seguros, etc.). */
  adjustments?: OfferAdjustment[];
  expenses: AssociatedExpense[];
}

export interface TaxBracketSlice {
  label: string;
  rate: number;
  taxableAmount: number;
  taxAmount: number;
}

export interface NormalizedExpenseItem {
  expense: AssociatedExpense;
  rawAmount: number;
  monthlyEquivalent: number;
  annualEquivalent: number;
}

export interface NormalizedAdjustmentItem {
  adjustment: OfferAdjustment;
  rawAmount: number;
  monthlyEquivalent: number;
  annualEquivalent: number;
  signedMonthly: number;
  signedAnnual: number;
}

export interface ScenarioCalculation {
  scenarioId: string;
  grossMonthly: number;
  familyAllowanceMonthly: number;
  remunerationMonthly: number;

  pensionMandatoryMonthly: number;
  pensionInsuranceMonthly: number;
  pensionCommissionMonthly: number;
  pensionTotalMonthly: number;
  pensionEffectiveRate: number;
  afpBalanceFeeRefRate: number;

  epsCopayMonthly: number;

  gratificationCount: number;
  gratificationFactor: number;
  gratificationSingle: number;
  gratificationBonusRate: number;
  gratificationBonusSingle: number;
  gratificationAnnualTotal: number;
  gratificationBonusAnnualTotal: number;
  ctsAnnualTotal: number;
  vacationDays: number;

  annualGrossCash: number;
  annualTaxableGross: number;
  fourthCategory20Deduction: number;
  fixed7UitDeduction: number;
  additionalDeductionApplied: number;
  netTaxableIncome: number;
  annualIncomeTax: number;
  monthlyIncomeTax: number;
  taxBracketBreakdown: TaxBracketSlice[];
  effectiveIncomeTaxRate: number;

  rxhEligibleForSuspension: boolean;
  rxhMonthlyRetention: number;
  rxhAnnualRetentionTotal: number;
  rxhAnnualRegularization: number;

  regularMonthlyNet: number;
  annualCashNet: number;
  monthlyProratedNet: number;
  annualTotalCompNet: number;
  monthlyTotalCompNet: number;

  expenseItems: NormalizedExpenseItem[];
  monthlyExpensesTotal: number;
  annualExpensesTotal: number;

  adjustmentItems: NormalizedAdjustmentItem[];
  monthlyAdjustmentsNet: number;
  annualAdjustmentsNet: number;
  annualTaxableAdjustmentsTotal: number;

  realMonthlyRegular: number;
  realMonthlyProrated: number;
  realMonthlyWithCts: number;
  realAnnualCash: number;
  realAnnualWithCts: number;

  taxesAndPensionSharePct: number;
  expensesShareOfNetPct: number;
}
