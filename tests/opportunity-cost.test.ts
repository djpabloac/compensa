import { describe, expect, it } from "vitest";
import { evaluateAmountInput } from "@/domain/math-amount";
import { calculateOpportunityCost } from "@/domain/opportunity-cost";

describe("calculateOpportunityCost", () => {
  it("calcula lucro cesante, prorrateo, fórmula válida y punto de equilibrio", () => {
    // Alternativa inmediata: S/ 4,500/m; espera 4 meses; oferta destino: S/ 6,000/m (+S/ 1,500/m)
    // Lucro cesante = 18,000; prorrateado en 12m = 1,500/m
    // Empate = 18,000 / 1,500 = 12 meses trabajando => mes 16 desde hoy
    const res = calculateOpportunityCost({
      foregoneMonthly: 4500,
      waitingMonths: 4,
      extraSearchMonthly: 0,
      amortizeMonths: 12,
      targetOfferRealMonthlyBeforeCost: 6000,
      alternativeLabel: "Puesto menor rango hoy",
    });

    expect(res.valid).toBe(true);
    expect(res.totalOpportunityCost).toBe(18000);
    expect(res.amountCents).toBe(1800000);
    expect(res.monthlyImpact).toBe(1500);
    expect(res.expression).toBe("4500*4");
    expect(res.monthlyGainOverAlternative).toBe(1500);
    expect(res.workMonthsToBreakEven).toBe(12);
    expect(res.totalMonthsFromTodayToBreakEven).toBe(16);
    expect(res.suggestedNote).toContain("Puesto menor rango hoy");
    expect(res.suggestedNote).toContain("mes 16");

    // La fórmula generada debe ser evaluable por el parser seguro sin eval()
    const evalCheck = evaluateAmountInput(res.expression);
    expect(evalCheck.valid).toBe(true);
    expect(evalCheck.cents).toBe(res.amountCents);
  });

  it("incluye gasto mensual extra de búsqueda en una expresión con paréntesis", () => {
    const res = calculateOpportunityCost({
      foregoneMonthly: 4000,
      waitingMonths: 6,
      extraSearchMonthly: 250,
      amortizeMonths: 24,
      targetOfferRealMonthlyBeforeCost: 5500,
    });

    expect(res.valid).toBe(true);
    expect(res.expression).toBe("(4000+250)*6");
    expect(res.totalOpportunityCost).toBe(25500);
    expect(res.monthlyImpact).toBe(1062.5);
    expect(res.workMonthsToBreakEven).toBe(17);
    expect(res.totalMonthsFromTodayToBreakEven).toBe(23);

    const evalCheck = evaluateAmountInput(res.expression);
    expect(evalCheck.valid).toBe(true);
    expect(evalCheck.cents).toBe(res.amountCents);
  });

  it("indica que no hay recuperación cuando la oferta destino no supera a la alternativa", () => {
    const res = calculateOpportunityCost({
      foregoneMonthly: 5000,
      waitingMonths: 3,
      extraSearchMonthly: 0,
      amortizeMonths: 12,
      targetOfferRealMonthlyBeforeCost: 4800,
    });

    expect(res.valid).toBe(true);
    expect(res.monthlyGainOverAlternative).toBe(-200);
    expect(res.workMonthsToBreakEven).toBeNull();
    expect(res.totalMonthsFromTodayToBreakEven).toBeNull();
    expect(res.suggestedNote).toContain("No recupera la espera");
  });

  it("marca inválido cuando no hay meses de espera o montos positivos", () => {
    const res = calculateOpportunityCost({
      foregoneMonthly: 4500,
      waitingMonths: 0,
      extraSearchMonthly: 0,
      amortizeMonths: 12,
    });

    expect(res.valid).toBe(false);
    expect(res.expression).toBe("");
    expect(res.amountCents).toBe(0);
  });
});
