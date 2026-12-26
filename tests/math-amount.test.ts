import { describe, expect, it } from "vitest";
import { evaluateAmountInput, formatExpressionPretty } from "@/domain/math-amount";

describe("evaluateAmountInput", () => {
  it("evalúa números simples, decimales con coma o punto y separadores de miles", () => {
    expect(evaluateAmountInput("1500")).toMatchObject({
      valid: true,
      cents: 150000,
      isExpression: false,
      error: null,
    });
    expect(evaluateAmountInput("45,50")).toMatchObject({
      valid: true,
      cents: 4550,
      isExpression: false,
    });
    expect(evaluateAmountInput("1,200")).toMatchObject({
      valid: true,
      cents: 120000,
      isExpression: false,
      error: null,
    });
    expect(evaluateAmountInput("1,200.50")).toMatchObject({
      valid: true,
      cents: 120050,
      isExpression: false,
      error: null,
    });
    expect(evaluateAmountInput("1,500*2")).toMatchObject({
      valid: true,
      cents: 300000,
      isExpression: true,
      error: null,
    });
    expect(evaluateAmountInput("1,000,000.25")).toMatchObject({
      valid: true,
      cents: 100000025,
      isExpression: false,
      error: null,
    });
  });

  it("evalúa sumas, multiplicaciones, divisiones y paréntesis respetando precedencia", () => {
    expect(evaluateAmountInput("22*14+60")).toMatchObject({
      valid: true,
      cents: 36800,
      isExpression: true,
      normalizedExpression: "22*14+60",
    });
    expect(evaluateAmountInput("(1200+150)/2")).toMatchObject({
      valid: true,
      cents: 67500,
      isExpression: true,
    });
    expect(evaluateAmountInput("18 × 2 × 12")).toMatchObject({
      valid: true,
      cents: 43200,
      isExpression: true,
    });
  });

  it("rechaza división por cero, negativos y expresiones incompletas", () => {
    expect(evaluateAmountInput("100/0").error).toBe("No se puede dividir entre 0");
    expect(evaluateAmountInput("10-50").error).toBe("El monto no puede ser negativo");
    expect(evaluateAmountInput("22*").error).toBe("Completa la operación");
    expect(evaluateAmountInput("abc").error).toBe("Usa solo números y + - × ÷ ( )");
  });

  it("formatea expresiones legibles para el detalle del gasto", () => {
    expect(formatExpressionPretty("18*2*12+40")).toBe("18 × 2 × 12 + 40");
  });
});
