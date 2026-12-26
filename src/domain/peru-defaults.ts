import type {
  ExpenseCategory,
  LaborRegime,
  OfferScenario,
  PeruTaxConfig,
} from "@/domain/types";

/**
 * Parámetros tributarios y previsionales vigentes en Perú a diciembre 2026:
 * - UIT 2026: S/ 5,500 (DS 301-2025-EF)
 * - RMV vigente desde oct 2026: S/ 1,230 (DS 015-2026-TR) -> Asig. Familiar S/ 123
 * - AFP Q4 2026 (SBS): aporte 10 %, prima seguro 1.37 %, RMA S/ 12,732.70
 * - Suspensión 4ta categoría 2026 (RS 000390-2025/SUNAT): S/ 48,125 (8.75 UIT)
 */
export const DEFAULT_PERU_TAX_CONFIG_2026: PeruTaxConfig = {
  label: "Perú 2026 (vigente dic 2026)",
  uit: 5500,
  rmv: 1230,
  familyAllowanceRate: 0.1,
  onpRate: 0.13,
  afpMandatoryRate: 0.1,
  afpInsuranceRate: 0.0137,
  afpMaxInsurableSalary: 12732.7,
  afps: [
    { id: "habitat", name: "AFP Habitat", flowRate: 0.0147, balanceRate: 0.0125 },
    { id: "integra", name: "AFP Integra", flowRate: 0.0155, balanceRate: 0.0078 },
    { id: "prima", name: "Prima AFP", flowRate: 0.016, balanceRate: 0.0125 },
    { id: "profuturo", name: "Profuturo AFP", flowRate: 0.0169, balanceRate: 0.0068 },
  ],
  essaludRate: 0.09,
  epsBonusRate: 0.0675,
  fixedDeductionUit: 7,
  maxAdditionalDeductionUit: 3,
  fourthCategoryDeductionRate: 0.2,
  fourthCategoryMaxDeductionUit: 24,
  fourthCategoryRetentionRate: 0.08,
  fourthCategoryReceiptThreshold: 1500,
  fourthCategoryAnnualSuspensionLimit: 48125,
  taxBrackets: [
    { upToUit: 5, rate: 0.08 },
    { upToUit: 20, rate: 0.14 },
    { upToUit: 35, rate: 0.17 },
    { upToUit: 45, rate: 0.2 },
    { upToUit: null, rate: 0.3 },
  ],
};

export const REGIME_META: Record<
  LaborRegime,
  { label: string; shortLabel: string; description: string }
> = {
  general: {
    label: "Planilla completa (Régimen General)",
    shortLabel: "Planilla",
    description: "Incluye 2 gratificaciones completas, CTS y 30 días de vacaciones.",
  },
  pequena: {
    label: "Planilla pequeña empresa (MYPE)",
    shortLabel: "Pequeña MYPE",
    description: "Incluye media gratificación, media CTS y 15 días de vacaciones.",
  },
  micro: {
    label: "Planilla microempresa (MYPE)",
    shortLabel: "Micro MYPE",
    description: "12 sueldos al año, sin gratificación ni CTS, 15 días de vacaciones.",
  },
  rxh: {
    label: "Recibos por honorarios (independiente)",
    shortLabel: "Honorarios",
    description: "Sin beneficios de planilla; emites recibo mensual (4ta categoría).",
  },
};

export const EXPENSE_CATEGORY_META: Record<
  ExpenseCategory,
  { label: string; color: string; bg: string }
> = {
  vivienda: { label: "Vivienda / Mudanza", color: "#0F766E", bg: "#CCFBF1" },
  transporte: { label: "Transporte / Movilidad", color: "#1D4ED8", bg: "#DBEAFE" },
  alimentacion: { label: "Alimentación", color: "#B45309", bg: "#FEF3C7" },
  servicios: { label: "Servicios / Internet", color: "#6D28D9", bg: "#EDE9FE" },
  salud: { label: "Salud / Seguro", color: "#BE123C", bg: "#FFE4E6" },
  oportunidad: { label: "Oportunidad / Espera", color: "#0E7490", bg: "#CFFAFE" },
  otros: { label: "Otros gastos", color: "#475569", bg: "#E2E8F0" },
};

export const DEFAULT_SAMPLE_SCENARIOS: OfferScenario[] = [
  {
    id: "offer-actual",
    name: "Trabajo actual (Remoto)",
    company: "Empresa actual · Remoto",
    isBaseline: true,
    regime: "general",
    grossMonthly: 3300,
    hasFamilyAllowance: false,
    pensionSystem: "afp",
    afpProvider: "integra",
    afpCommissionType: "saldo",
    healthSystem: "essalud",
    epsMonthlyCopay: 0,
    annualBonus: 0,
    additionalTaxDeduction: 0,
    rxhHasSuspension: false,
    adjustments: [
      {
        id: "adj-actual-1",
        label: "Bono internet",
        direction: "addition",
        expression: "100",
        amountCents: 10000,
        frequency: "monthly",
        taxable: false,
      },
    ],
    expenses: [
      {
        id: "exp-actual-1",
        label: "Internet fibra y luz casa",
        category: "servicios",
        expression: "80+40",
        amountCents: 12000,
        frequency: "monthly",
        amortizeMonths: 12,
        note: "Plan fibra + sobrecosto eléctrico home office",
      },
    ],
  },
  {
    id: "offer-a",
    name: "Oferta 1 (Híbrido)",
    company: "Empresa B · Híbrido 3x2",
    isBaseline: false,
    regime: "micro",
    grossMonthly: 4500,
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
    expenses: [
      {
        id: "exp-a-1",
        label: "Movilidad 3 días/semana",
        category: "transporte",
        expression: "10*2*12",
        amountCents: 24000,
        frequency: "monthly",
        amortizeMonths: 12,
        note: "Ida y vuelta S/ 10 x 12 días presenciales al mes",
      },
      {
        id: "exp-a-2",
        label: "Almuerzos oficina",
        category: "alimentacion",
        expression: "12*12",
        amountCents: 14400,
        frequency: "monthly",
        amortizeMonths: 12,
        note: "Menú promedio cerca a la oficina",
      },
    ],
  },
  {
    id: "offer-b",
    name: "Oferta 2 (Honorarios)",
    company: "Consultora · Remoto",
    isBaseline: false,
    regime: "rxh",
    grossMonthly: 4200,
    hasFamilyAllowance: false,
    pensionSystem: "none",
    afpProvider: "integra",
    afpCommissionType: "saldo",
    healthSystem: "essalud",
    epsMonthlyCopay: 0,
    annualBonus: 0,
    additionalTaxDeduction: 0,
    rxhHasSuspension: false,
    adjustments: [],
    expenses: [
      {
        id: "exp-b-1",
        label: "Seguro privado de salud",
        category: "salud",
        expression: "220",
        amountCents: 22000,
        frequency: "monthly",
        amortizeMonths: 12,
        note: "Cobertura que deja de pagar el empleador",
      },
      {
        id: "exp-b-2",
        label: "Ahorro propio fondo retiro",
        category: "otros",
        expression: "4200*0.1",
        amountCents: 42000,
        frequency: "monthly",
        amortizeMonths: 12,
        note: "10 % equivalente a aporte previsional",
      },
    ],
  },
];

export function clonePeruConfig(config: PeruTaxConfig): PeruTaxConfig {
  return {
    ...config,
    afps: config.afps.map((afp) => ({ ...afp })),
    taxBrackets: config.taxBrackets.map((b) => ({ ...b })),
  };
}
