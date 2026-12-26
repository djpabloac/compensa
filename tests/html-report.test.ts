import { describe, expect, it } from "vitest";
import { calculateScenario } from "@/domain/calculator";
import {
  AUTHOR_GITHUB_DISPLAY,
  AUTHOR_GITHUB_URL,
  LICENSE_NAME,
  PREVIEW_BADGE_LABEL,
  PREVIEW_DISCLAIMER_TITLE,
  REPO_GITHUB_DISPLAY,
  REPO_GITHUB_URL,
} from "@/domain/disclaimer";
import {
  buildComparisonHtmlFilename,
  buildComparisonHtmlReport,
  buildDecisionInsights,
  escapeHtml,
} from "@/domain/html-report";
import {
  DEFAULT_PERU_TAX_CONFIG_2026,
  DEFAULT_SAMPLE_SCENARIOS,
} from "@/domain/peru-defaults";

describe("html-report", () => {
  it("escapa caracteres HTML potencialmente inseguros", () => {
    expect(escapeHtml(`<script>alert("x")</script> & 'ok'`)).toBe(
      "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;ok&#39;",
    );
  });

  it("genera nombre de archivo con fecha local YYYY-MM-DD", () => {
    const date = new Date(2026, 11, 7, 15, 0, 0);
    expect(buildComparisonHtmlFilename(date)).toBe("compensa-reporte-2026-12-07.html");
  });

  it("genera insights relevantes para los escenarios de ejemplo (RXH, costos ocultos y cambio de líder con CTS)", () => {
    const calcs = Object.fromEntries(
      DEFAULT_SAMPLE_SCENARIOS.map((s) => [s.id, calculateScenario(s, DEFAULT_PERU_TAX_CONFIG_2026)]),
    );
    const insights = buildDecisionInsights(DEFAULT_SAMPLE_SCENARIOS, calcs, "monthly");

    expect(insights.some((i) => i.title.includes("RXH"))).toBe(true);
    expect(insights.some((i) => i.title.includes("Costos ocultos"))).toBe(true);
    expect(insights.some((i) => i.title.includes("CTS cambia"))).toBe(true);
    expect(insights.some((i) => i.title.includes("MYPE"))).toBe(true);
    expect(insights.some((i) => i.title.includes("bruto engañoso"))).toBe(true);
  });

  it("reporta señal específica cuando una oferta incluye costo de espera / oportunidad", () => {
    const scenariosWithWait = DEFAULT_SAMPLE_SCENARIOS.map((s, idx) =>
      idx === 1
        ? {
            ...s,
            expenses: [
              ...s.expenses,
              {
                id: "exp-wait-1",
                label: "Costo de espera (4 meses)",
                category: "oportunidad" as const,
                expression: "4500*4",
                amountCents: 1800000,
                frequency: "one_time" as const,
                amortizeMonths: 12,
                note: "4 meses esperando plaza",
              },
            ],
          }
        : s,
    );
    const calcs = Object.fromEntries(
      scenariosWithWait.map((s) => [s.id, calculateScenario(s, DEFAULT_PERU_TAX_CONFIG_2026)]),
    );
    const insights = buildDecisionInsights(scenariosWithWait, calcs, "monthly");
    expect(insights.some((i) => i.title.includes("Costo de espera considerado"))).toBe(true);
  });

  it("construye un documento HTML autocontenido con aviso legal, controles interactivos y protección contra inyección", () => {
    const xssScenarios = DEFAULT_SAMPLE_SCENARIOS.map((s, idx) =>
      idx === 0
        ? {
            ...s,
            name: 'Trabajo <script>alert(1)</script> "actual"',
            expenses: s.expenses.map((e) => ({
              ...e,
              note: "Nota con </script> cierre malicioso",
            })),
          }
        : s,
    );

    const html = buildComparisonHtmlReport({
      scenarios: xssScenarios,
      taxConfig: DEFAULT_PERU_TAX_CONFIG_2026,
      isTaxConfigModified: false,
      viewMode: "monthly",
      generatedAt: new Date(2026, 11, 7),
    });

    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain(PREVIEW_BADGE_LABEL);
    expect(html).toContain(PREVIEW_DISCLAIMER_TITLE);
    expect(html).toContain(AUTHOR_GITHUB_DISPLAY);
    expect(html).toContain(AUTHOR_GITHUB_URL);
    expect(html).toContain(REPO_GITHUB_DISPLAY);
    expect(html).toContain(REPO_GITHUB_URL);
    expect(html).toContain(LICENSE_NAME);
    expect(html).not.toContain("Hecho por");
    expect(html).toContain("no determina, justifica ni reemplaza");
    expect(html).toContain('id="view-mode-switch"');
    expect(html).toContain('id="baseline-select"');
    expect(html).toContain("Matriz cualitativa");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");

    // El script embebido debe compilarse con new Function sin errores de sintaxis
    const scriptMatches = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
    expect(scriptMatches).toHaveLength(1);
    const scriptBody = scriptMatches[0][1];
    expect(() => new Function(scriptBody)).not.toThrow();
  });
});
