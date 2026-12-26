import { describe, expect, it } from "vitest";
import {
  buildComparisonPdf,
  buildComparisonPdfFilename,
  sanitizePdfText,
} from "@/domain/pdf-export";
import {
  DEFAULT_PERU_TAX_CONFIG_2026,
  DEFAULT_SAMPLE_SCENARIOS,
} from "@/domain/peru-defaults";

describe("pdf-export", () => {
  it("sanitiza texto para Helvetica WinAnsi conservando tildes y operadores", () => {
    expect(sanitizePdfText("Planilla — Régimen General · 18 × 2 ÷ 1 🏆")).toBe(
      "Planilla - Régimen General · 18 × 2 ÷ 1",
    );
    expect(sanitizePdfText("“Oferta” → Perú 2026…")).toBe('"Oferta" -> Perú 2026...');
  });

  it("construye nombre de archivo con fecha local YYYY-MM-DD", () => {
    const date = new Date(2026, 11, 7, 14, 30, 0);
    expect(buildComparisonPdfFilename(date)).toBe("compensa-comparativa-2026-12-07.pdf");
  });

  it("genera un PDF vertical válido para los 3 escenarios de ejemplo", () => {
    const doc = buildComparisonPdf({
      scenarios: DEFAULT_SAMPLE_SCENARIOS,
      taxConfig: DEFAULT_PERU_TAX_CONFIG_2026,
      isTaxConfigModified: false,
      viewMode: "monthly",
      generatedAt: new Date(2026, 11, 7),
    });

    const width = doc.internal.pageSize.getWidth();
    const height = doc.internal.pageSize.getHeight();
    expect(width).toBeLessThan(height);
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1);

    const bytes = new Uint8Array(doc.output("arraybuffer"));
    const header = new TextDecoder("ascii").decode(bytes.slice(0, 8));
    expect(header.startsWith("%PDF-1.")).toBe(true);
    expect(bytes.byteLength).toBeGreaterThan(2000);
  });

  it("cambia automáticamente a orientación horizontal con 4 o más ofertas", () => {
    const fourScenarios = [
      ...DEFAULT_SAMPLE_SCENARIOS,
      {
        ...DEFAULT_SAMPLE_SCENARIOS[1],
        id: "offer-c",
        name: "Oferta Remota Senior",
        company: "Empresa C",
        grossMonthly: 9200,
      },
    ];

    const doc = buildComparisonPdf({
      scenarios: fourScenarios,
      taxConfig: DEFAULT_PERU_TAX_CONFIG_2026,
      isTaxConfigModified: true,
      viewMode: "annual",
      generatedAt: new Date(2026, 11, 7),
    });

    expect(doc.internal.pageSize.getWidth()).toBeGreaterThan(doc.internal.pageSize.getHeight());
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1);
  });

  it("maneja lista vacía y escenarios sin gastos ni bonos sin fallar", () => {
    const emptyDoc = buildComparisonPdf({
      scenarios: [],
      taxConfig: DEFAULT_PERU_TAX_CONFIG_2026,
      isTaxConfigModified: false,
      viewMode: "monthly",
    });
    expect(emptyDoc.getNumberOfPages()).toBe(1);

    const noExpensesDoc = buildComparisonPdf({
      scenarios: [{ ...DEFAULT_SAMPLE_SCENARIOS[0], expenses: [], annualBonus: 0 }],
      taxConfig: DEFAULT_PERU_TAX_CONFIG_2026,
      isTaxConfigModified: false,
      viewMode: "monthly",
    });
    expect(noExpensesDoc.getNumberOfPages()).toBe(1);
  });
});
