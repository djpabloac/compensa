import { describe, expect, it } from "vitest";
import {
  REFERENCE_REGIME_GROSS_MONTHLY,
  calculateScenario,
  computeProgressiveTax,
  estimateOnpVsAfpMonthlyDiff,
  getRegimeChangePatch,
  previewReferenceRegimeAmounts,
  previewRegimeRealAmounts,
} from "@/domain/calculator";
import { DEFAULT_PERU_TAX_CONFIG_2026 } from "@/domain/peru-defaults";
import type { OfferScenario } from "@/domain/types";

const baseOffer: OfferScenario = {
  id: "test-1",
  name: "Base",
  company: "ACME",
  isBaseline: true,
  regime: "general",
  grossMonthly: 5000,
  hasFamilyAllowance: false,
  pensionSystem: "afp",
  afpProvider: "integra",
  afpCommissionType: "saldo",
  healthSystem: "essalud",
  epsMonthlyCopay: 0,
  annualBonus: 0,
  additionalTaxDeduction: 0,
  rxhHasSuspension: false,
  expenses: [],
};

describe("computeProgressiveTax (Perú 2026, UIT S/ 5,500)", () => {
  it("calcula tramos progresivos 8 %, 14 % y 17 % correctamente", () => {
    // 5 UIT = 27,500 al 8 % = 2,200
    // Siguientes 15 UIT (82,500) al 14 % = 11,550
    // Exceso de 10,000 sobre 20 UIT (110,000) al 17 % = 1,700
    // Total para renta neta imponible S/ 120,000 = 15,450
    const res = computeProgressiveTax(
      120000,
      DEFAULT_PERU_TAX_CONFIG_2026.uit,
      DEFAULT_PERU_TAX_CONFIG_2026.taxBrackets,
    );
    expect(res.totalTax).toBe(15450);
    expect(res.slices).toHaveLength(3);
  });

  it("no grava doblemente cuando hay tramos UIT no crecientes y conserva el invariante de renta total", () => {
    const nonMonotonicBrackets = [
      { upToUit: 5, rate: 0.08 },
      { upToUit: 2, rate: 0.14 },
      { upToUit: 35, rate: 0.17 },
      { upToUit: null, rate: 0.3 },
    ];
    const res = computeProgressiveTax(
      120000,
      DEFAULT_PERU_TAX_CONFIG_2026.uit,
      nonMonotonicBrackets,
    );

    const totalTaxedBase = res.slices.reduce((sum, s) => sum + s.taxableAmount, 0);
    expect(totalTaxedBase).toBe(120000);
    // 0..5 UIT (27,500) al 8 % = 2,200; tramo 2 (upTo 2 <= 5) no grava; 5..35 UIT (92,500) al 17 % = 15,725
    expect(res.totalTax).toBe(17925);
  });

  it("es idempotente al calcular el mismo escenario dos veces", () => {
    const first = calculateScenario(baseOffer, DEFAULT_PERU_TAX_CONFIG_2026);
    const second = calculateScenario(baseOffer, DEFAULT_PERU_TAX_CONFIG_2026);
    expect(second).toEqual(first);
  });
});

describe("calculateScenario (reglas Perú 2026)", () => {
  it("diferencia ONP vs AFP Saldo vs AFP Flujo para el mismo sueldo bruto", () => {
    const afpSaldo = calculateScenario(baseOffer, DEFAULT_PERU_TAX_CONFIG_2026);
    const afpFlujo = calculateScenario(
      { ...baseOffer, afpCommissionType: "flujo" },
      DEFAULT_PERU_TAX_CONFIG_2026,
    );
    const onp = calculateScenario(
      { ...baseOffer, pensionSystem: "onp" },
      DEFAULT_PERU_TAX_CONFIG_2026,
    );

    // AFP Integra Saldo: 10 % + 1.37 % = 11.37 % de 5,000 = 568.50
    expect(afpSaldo.pensionTotalMonthly).toBe(568.5);
    // AFP Integra Flujo: 10 % + 1.37 % + 1.55 % = 12.92 % de 5,000 = 646.00
    expect(afpFlujo.pensionTotalMonthly).toBe(646);
    // ONP: 13 % de 5,000 = 650.00
    expect(onp.pensionTotalMonthly).toBe(650);

    // El impuesto a la renta de 5ta es idéntico porque ONP/AFP no reducen la base de 5ta
    expect(afpSaldo.annualIncomeTax).toBe(onp.annualIncomeTax);
    expect(afpSaldo.regularMonthlyNet).toBeGreaterThan(afpFlujo.regularMonthlyNet);
    expect(afpFlujo.regularMonthlyNet).toBeGreaterThan(onp.regularMonthlyNet);
  });

  it("aplica tope de Remuneración Máxima Asegurable (RMA S/ 12,732.70) solo a prima de seguro AFP", () => {
    const highSalary = calculateScenario(
      { ...baseOffer, grossMonthly: 20000, pensionSystem: "afp", afpCommissionType: "saldo" },
      DEFAULT_PERU_TAX_CONFIG_2026,
    );

    // 10 % sin tope = 2,000.00
    expect(highSalary.pensionMandatoryMonthly).toBe(2000);
    // 1.37 % con tope RMA 12,732.70 = 174.44
    expect(highSalary.pensionInsuranceMonthly).toBe(174.44);
    expect(highSalary.pensionTotalMonthly).toBe(2174.44);
  });

  it("calcula gratificación, bonificación extraordinaria 9 % / 6.75 %, asignación familiar y CTS", () => {
    const generalEssalud = calculateScenario(
      { ...baseOffer, grossMonthly: 6000, hasFamilyAllowance: true, healthSystem: "essalud" },
      DEFAULT_PERU_TAX_CONFIG_2026,
    );
    const generalEps = calculateScenario(
      { ...baseOffer, grossMonthly: 6000, hasFamilyAllowance: true, healthSystem: "eps" },
      DEFAULT_PERU_TAX_CONFIG_2026,
    );
    const pequena = calculateScenario(
      { ...baseOffer, regime: "pequena", grossMonthly: 6000 },
      DEFAULT_PERU_TAX_CONFIG_2026,
    );
    const micro = calculateScenario(
      { ...baseOffer, regime: "micro", grossMonthly: 6000 },
      DEFAULT_PERU_TAX_CONFIG_2026,
    );

    // Asignación familiar 2026 = 10 % de S/ 1,230 = S/ 123
    expect(generalEssalud.familyAllowanceMonthly).toBe(123);
    expect(generalEssalud.remunerationMonthly).toBe(6123);
    // Bonificación extraordinaria 9 % vs 6.75 %
    expect(generalEssalud.gratificationBonusSingle).toBe(551.07);
    expect(generalEps.gratificationBonusSingle).toBe(413.3);
    // CTS General: 6123 + 6123/6 = 7143.50
    expect(generalEssalud.ctsAnnualTotal).toBe(7143.5);
    // Pequeña empresa: gratificación 50 % = 3000; CTS = 0.5 * (6000 + 3000/6) = 3250
    expect(pequena.gratificationSingle).toBe(3000);
    expect(pequena.ctsAnnualTotal).toBe(3250);
    // Microempresa: sin grati ni CTS
    expect(micro.gratificationAnnualTotal).toBe(0);
    expect(micro.ctsAnnualTotal).toBe(0);
  });

  it("calcula 4ta categoría (RXH) con deducción 20 % (tope 24 UIT), 7 UIT y suspensión", () => {
    // Sueldo mensual 3,500 => anual 42,000 <= 48,125 (elegible a suspensión, impuesto 0)
    const rxhLow = calculateScenario(
      { ...baseOffer, regime: "rxh", grossMonthly: 3500, pensionSystem: "none" },
      DEFAULT_PERU_TAX_CONFIG_2026,
    );
    expect(rxhLow.rxhEligibleForSuspension).toBe(true);
    expect(rxhLow.annualIncomeTax).toBe(0);

    // Sueldo mensual 10,000 => anual 120,000
    // Deducción 20 % = 24,000 (< 24 UIT = 132,000) -> 96,000
    // Menos 7 UIT (38,500) -> renta neta imponible = 57,500
    // Tramo 1: 27,500 * 8 % = 2,200; Tramo 2: 30,000 * 14 % = 4,200 => Total IR = 6,400
    const rxhMid = calculateScenario(
      { ...baseOffer, regime: "rxh", grossMonthly: 10000, pensionSystem: "none" },
      DEFAULT_PERU_TAX_CONFIG_2026,
    );
    expect(rxhMid.fourthCategory20Deduction).toBe(24000);
    expect(rxhMid.netTaxableIncome).toBe(57500);
    expect(rxhMid.annualIncomeTax).toBe(6400);
    expect(rxhMid.rxhMonthlyRetention).toBe(800);
  });

  it("prorratea gastos asociados mensuales, anuales y únicos (mudanza)", () => {
    const withCosts = calculateScenario(
      {
        ...baseOffer,
        expenses: [
          {
            id: "e1",
            label: "Movilidad",
            category: "transporte",
            expression: "18*2*12",
            amountCents: 43200,
            frequency: "monthly",
            amortizeMonths: 12,
            note: "",
          },
          {
            id: "e2",
            label: "Seguro anual",
            category: "salud",
            expression: "1200",
            amountCents: 120000,
            frequency: "annual",
            amortizeMonths: 12,
            note: "",
          },
          {
            id: "e3",
            label: "Mudanza",
            category: "vivienda",
            expression: "1800+600",
            amountCents: 240000,
            frequency: "one_time",
            amortizeMonths: 12,
            note: "Flete y garantía prorrateada",
          },
        ],
      },
      DEFAULT_PERU_TAX_CONFIG_2026,
    );

    // 432 + 100 + 200 = 732 / mes
    expect(withCosts.monthlyExpensesTotal).toBe(732);
    expect(withCosts.realMonthlyProrated).toBe(
      Math.round((withCosts.monthlyProratedNet - 732) * 100) / 100,
    );
  });

  it("recalcula al cambiar parámetros configurables (ej. subida de UIT)", () => {
    const calc2026 = calculateScenario(
      { ...baseOffer, grossMonthly: 8000 },
      DEFAULT_PERU_TAX_CONFIG_2026,
    );
    const calcFuture = calculateScenario(
      { ...baseOffer, grossMonthly: 8000 },
      { ...DEFAULT_PERU_TAX_CONFIG_2026, uit: 6000 },
    );

    // Con UIT más alta, las 7 UIT y los tramos suben => menor IR 5ta => mayor neto real
    expect(calcFuture.annualIncomeTax).toBeLessThan(calc2026.annualIncomeTax);
    expect(calcFuture.realMonthlyProrated).toBeGreaterThan(calc2026.realMonthlyProrated);
  });

  it("aplica copago EPS solo en planilla con EPS (no en EsSalud, microempresa ni RXH)", () => {
    const withEps = calculateScenario(
      { ...baseOffer, healthSystem: "eps", epsMonthlyCopay: 140 },
      DEFAULT_PERU_TAX_CONFIG_2026,
    );
    const withEssalud = calculateScenario(
      { ...baseOffer, healthSystem: "essalud", epsMonthlyCopay: 140 },
      DEFAULT_PERU_TAX_CONFIG_2026,
    );
    const withRxh = calculateScenario(
      { ...baseOffer, regime: "rxh", healthSystem: "eps", epsMonthlyCopay: 140, pensionSystem: "none" },
      DEFAULT_PERU_TAX_CONFIG_2026,
    );
    const withMicro = calculateScenario(
      { ...baseOffer, regime: "micro", healthSystem: "eps", epsMonthlyCopay: 140 },
      DEFAULT_PERU_TAX_CONFIG_2026,
    );

    expect(withEps.epsCopayMonthly).toBe(140);
    expect(withEssalud.epsCopayMonthly).toBe(0);
    expect(withRxh.epsCopayMonthly).toBe(0);
    expect(withMicro.epsCopayMonthly).toBe(0);
  });

  it("cuadra al centavo con boleta PLAME 2026 REMYPE Microempresa S/ 10,000 AFP Saldo", () => {
    const remypeMicro = calculateScenario(
      {
        ...baseOffer,
        regime: "micro",
        grossMonthly: 10000,
        pensionSystem: "afp",
        afpCommissionType: "saldo",
        hasFamilyAllowance: false,
      },
      DEFAULT_PERU_TAX_CONFIG_2026,
    );

    expect(remypeMicro.pensionTotalMonthly).toBe(1137);
    expect(remypeMicro.monthlyIncomeTax).toBe(813.33);
    expect(remypeMicro.regularMonthlyNet).toBe(8049.67);
  });

  it("aplica beneficios y descuentos personalizados (libres de IR y gravados)", () => {
    const baseMicro = {
      ...baseOffer,
      regime: "micro" as const,
      grossMonthly: 10000,
      pensionSystem: "afp" as const,
      afpProvider: "integra" as const,
      afpCommissionType: "saldo" as const,
      hasFamilyAllowance: false,
    };

    const withNonTaxable = calculateScenario(
      {
        ...baseMicro,
        adjustments: [
          {
            id: "adj-1",
            label: "Vales alimentos",
            direction: "addition",
            expression: "15*20",
            amountCents: 30000,
            frequency: "monthly",
            taxable: false,
          },
          {
            id: "adj-2",
            label: "Seguro extra",
            direction: "deduction",
            expression: "80",
            amountCents: 8000,
            frequency: "monthly",
            taxable: false,
          },
        ],
      },
      DEFAULT_PERU_TAX_CONFIG_2026,
    );

    // No altera el IR 5ta porque los vales están marcados como no gravados
    expect(withNonTaxable.annualIncomeTax).toBe(9760);
    expect(withNonTaxable.monthlyAdjustmentsNet).toBe(220);
    expect(withNonTaxable.regularMonthlyNet).toBe(8269.67);
    expect(withNonTaxable.monthlyProratedNet).toBe(8269.67);

    const withTaxableAnnual = calculateScenario(
      {
        ...baseMicro,
        adjustments: [
          {
            id: "adj-3",
            label: "Bono desempeño",
            direction: "addition",
            expression: "3600",
            amountCents: 360000,
            frequency: "annual",
            taxable: true,
          },
        ],
      },
      DEFAULT_PERU_TAX_CONFIG_2026,
    );

    // 3,600 adicionales caen en tramo 14 % => +504 de IR anual (9,760 + 504 = 10,264)
    expect(withTaxableAnnual.annualTaxableAdjustmentsTotal).toBe(3600);
    expect(withTaxableAnnual.annualIncomeTax).toBe(10264);
    expect(withTaxableAnnual.monthlyAdjustmentsNet).toBe(300);
    expect(withTaxableAnnual.monthlyProratedNet).toBe(8307.67);
  });

  it("previsualiza el sueldo real en los 4 regímenes y ajusta pensión al cambiar a/desde RXH", () => {
    const sample = { ...baseOffer, grossMonthly: 4500, hasFamilyAllowance: true };
    const toRxh = getRegimeChangePatch(sample, "rxh");
    expect(toRxh).toEqual({ regime: "rxh", pensionSystem: "none", hasFamilyAllowance: false });

    const rxhOffer = { ...sample, ...toRxh };
    const backToPlanilla = getRegimeChangePatch(rxhOffer, "general");
    expect(backToPlanilla).toEqual({
      regime: "general",
      pensionSystem: "afp",
      afpCommissionType: "saldo",
    });

    const monthlyPreviews = previewRegimeRealAmounts(
      sample,
      DEFAULT_PERU_TAX_CONFIG_2026,
      "monthly",
    );
    expect(monthlyPreviews.general).toBeGreaterThan(monthlyPreviews.pequena);
    expect(monthlyPreviews.pequena).toBeGreaterThan(monthlyPreviews.micro);
    expect(monthlyPreviews.rxh).toBeGreaterThan(0);
  });

  it("estima la diferencia mensual ONP vs AFP respetando tope RMA, asignación familiar y reglas personalizadas", () => {
    const highSalary = { ...baseOffer, grossMonthly: 20000, hasFamilyAllowance: false };
    const onpHigh = calculateScenario(
      { ...highSalary, pensionSystem: "onp" },
      DEFAULT_PERU_TAX_CONFIG_2026,
    );
    const afpHigh = calculateScenario(
      { ...highSalary, pensionSystem: "afp", afpCommissionType: "saldo" },
      DEFAULT_PERU_TAX_CONFIG_2026,
    );
    const diffHigh = estimateOnpVsAfpMonthlyDiff(highSalary, DEFAULT_PERU_TAX_CONFIG_2026);
    expect(diffHigh).toBe(
      Math.round(Math.abs(onpHigh.pensionTotalMonthly - afpHigh.pensionTotalMonthly) * 100) / 100,
    );
    // Sobre RMA (S/ 12,732.70), la prima AFP se topa: 2600 - (2000 + 174.44) = 425.56
    expect(diffHigh).toBe(425.56);
    // Invariante de idempotencia
    expect(estimateOnpVsAfpMonthlyDiff(highSalary, DEFAULT_PERU_TAX_CONFIG_2026)).toBe(diffHigh);

    const withFamily = { ...baseOffer, grossMonthly: 4500, hasFamilyAllowance: true };
    const customConfig = { ...DEFAULT_PERU_TAX_CONFIG_2026, onpRate: 0.14 };
    const diffCustom = estimateOnpVsAfpMonthlyDiff(withFamily, customConfig);
    const expectedCustom =
      Math.round(
        Math.abs(
          calculateScenario({ ...withFamily, pensionSystem: "onp" }, customConfig)
            .pensionTotalMonthly -
            calculateScenario(
              { ...withFamily, pensionSystem: "afp", afpCommissionType: "saldo" },
              customConfig,
            ).pensionTotalMonthly,
        ) * 100,
      ) / 100;
    expect(diffCustom).toBe(expectedCustom);
  });

  it("calcula el ejemplo referencial de regímenes para el explorador desde onboarding", () => {
    const refMonthly = previewReferenceRegimeAmounts(DEFAULT_PERU_TAX_CONFIG_2026, "monthly");
    const refAnnual = previewReferenceRegimeAmounts(DEFAULT_PERU_TAX_CONFIG_2026, "annual");

    expect(REFERENCE_REGIME_GROSS_MONTHLY).toBe(3500);
    expect(refMonthly.general).toBeGreaterThan(refMonthly.pequena);
    expect(refMonthly.pequena).toBeGreaterThan(refMonthly.micro);
    expect(refMonthly.rxh).toBeGreaterThan(0);
    expect(refAnnual.general).toBeGreaterThan(refMonthly.general * 11);
  });
});
