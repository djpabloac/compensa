/**
 * Generador de reporte comparativo HTML autocontenido e interactivo para
 * apoyar la toma de decisiones de Compensa.
 *
 * - 100 % offline y sin dependencias externas (funciona abriendo el .html local).
 * - Pre-renderiza los datos en HTML estático (legible incluso en visores sin JS)
 *   e hidrata controles interactivos (cambio de vista mensual, cambio de oferta
 *   base, filtro de gastos, matriz cualitativa y botón de impresión/PDF).
 * - Incluye aviso de versión preview, descargo de responsabilidad y firma de autoría.
 */
import {
  calculateScenario,
  getExpensesAmountByMode,
  getGrossAmountByMode,
  getNetSalaryAmountByMode,
  getRealAmountByMode,
} from "@/domain/calculator";
import {
  APP_VERSION,
  LICENSE_NAME,
  PREVIEW_BADGE_LABEL,
  PREVIEW_DISCLAIMER_BODY,
  PREVIEW_DISCLAIMER_TITLE,
  PREVIEW_SHORT_NOTICE,
  REPO_GITHUB_DISPLAY,
  REPO_GITHUB_URL,
} from "@/domain/disclaimer";
import { formatPEN, formatPct } from "@/domain/format";
import { formatExpressionPretty } from "@/domain/math-amount";
import { EXPENSE_CATEGORY_META, REGIME_META } from "@/domain/peru-defaults";
import type {
  ComparisonViewMode,
  ExpenseFrequency,
  OfferScenario,
  PeruTaxConfig,
  ScenarioCalculation,
} from "@/domain/types";

export interface ComparisonHtmlInput {
  scenarios: OfferScenario[];
  calculations?: Record<string, ScenarioCalculation>;
  taxConfig: PeruTaxConfig;
  isTaxConfigModified: boolean;
  viewMode: ComparisonViewMode;
  winnerId?: string | null;
  generatedAt?: Date;
}

export interface DecisionInsight {
  kind: "warning" | "info";
  title: string;
  detail: string;
}

const VIEW_MODE_META: Record<
  ComparisonViewMode,
  { label: string; short: string; netRowLabel: string }
> = {
  monthly: {
    label: "Equivalente mensual (con todos los beneficios de cada régimen)",
    short: "Mensual",
    netRowLabel: "Neto salarial total (equiv. / mes)",
  },
  annual: {
    label: "Total anual (con todos los beneficios de cada régimen)",
    short: "Anual",
    netRowLabel: "Neto salarial total (anual)",
  },
};

export function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function safeJsonForScript(data: unknown): string {
  return JSON.stringify(data)
    .replaceAll("<", "\\u003c")
    .replaceAll(">", "\\u003e")
    .replaceAll("&", "\\u0026")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");
}

export function buildComparisonHtmlFilename(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `compensa-reporte-${year}-${month}-${day}.html`;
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
  return `Único (${months} meses)`;
}

function formatPensionShort(scenario: OfferScenario, taxConfig: PeruTaxConfig): string {
  if (scenario.pensionSystem === "onp") return "ONP 13%";
  if (scenario.pensionSystem === "afp") {
    const afp = taxConfig.afps.find((item) => item.id === scenario.afpProvider);
    const name = afp ? afp.name.replace(/\s*AFP\s*/gi, "").trim() : "AFP";
    return scenario.afpCommissionType === "flujo" ? `AFP ${name} (flujo)` : `AFP ${name}`;
  }
  return "Sin pensión";
}

function formatHealthShort(scenario: OfferScenario): string {
  if (scenario.regime === "rxh") return "Sin EsSalud empleador";
  return scenario.healthSystem === "eps" ? "EPS" : "EsSalud";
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

function findWinnerByValue(
  scenarios: OfferScenario[],
  getValue: (scenarioId: string) => number,
): string | null {
  if (scenarios.length === 0) return null;
  let bestId = scenarios[0].id;
  let bestVal = -Infinity;
  for (const scenario of scenarios) {
    const val = getValue(scenario.id);
    if (val > bestVal) {
      bestVal = val;
      bestId = scenario.id;
    }
  }
  return bestId;
}

function findWinnerId(
  scenarios: OfferScenario[],
  calculations: Record<string, ScenarioCalculation>,
  mode: ComparisonViewMode,
): string | null {
  return findWinnerByValue(scenarios, (id) => getRealAmountByMode(calculations[id], mode));
}

export function buildDecisionInsights(
  scenarios: OfferScenario[],
  calculations: Record<string, ScenarioCalculation>,
  viewMode: ComparisonViewMode,
): DecisionInsight[] {
  if (scenarios.length === 0) return [];
  const insights: DecisionInsight[] = [];
  const isAnnual = viewMode === "annual";
  const periodUnit = isAnnual ? "año" : "mes";

  const winnerId = findWinnerId(scenarios, calculations, viewMode);
  const winner = scenarios.find((s) => s.id === winnerId) ?? scenarios[0];
  const winnerReal = getRealAmountByMode(calculations[winner.id], viewMode);

  // 1. Trampa del bruto: mayor sueldo bruto pero menor sueldo real
  const higherGrossTrap = scenarios.find((s) => {
    const calc = calculations[s.id];
    return (
      s.id !== winner.id &&
      s.grossMonthly > winner.grossMonthly &&
      getRealAmountByMode(calc, viewMode) < winnerReal
    );
  });
  if (higherGrossTrap) {
    const trapCalc = calculations[higherGrossTrap.id];
    const grossDiff = formatPEN(higherGrossTrap.grossMonthly - winner.grossMonthly, {
      signed: true,
      decimals: 0,
    });
    const realLoss = formatPEN(winnerReal - getRealAmountByMode(trapCalc, viewMode));
    insights.push({
      kind: "warning",
      title: "Cuidado con el sueldo bruto engañoso",
      detail: `${higherGrossTrap.name} ofrece ${grossDiff}/mes más en bruto que ${winner.name}, pero deja ${realLoss}/${periodUnit} menos en sueldo real al descontar régimen, impuestos y gastos asociados.`,
    });
  }

  // 2. Cambio de líder según liquidez mensual vs compensación completa con beneficios/CTS
  const winnerProrated = findWinnerByValue(
    scenarios,
    (id) => calculations[id].realMonthlyProrated,
  );
  const winnerWithCts = findWinnerByValue(
    scenarios,
    (id) => calculations[id].realMonthlyWithCts,
  );
  const winnerRegular = findWinnerByValue(
    scenarios,
    (id) => calculations[id].realMonthlyRegular,
  );
  if (winnerProrated && winnerWithCts && winnerProrated !== winnerWithCts) {
    const ctsWinnerName = scenarios.find((s) => s.id === winnerWithCts)?.name ?? "";
    const proratedWinnerName = scenarios.find((s) => s.id === winnerProrated)?.name ?? "";
    insights.push({
      kind: "info",
      title: "La CTS cambia cuál oferta lidera",
      detail: `Sin CTS lidera ${proratedWinnerName}, pero al incorporar la CTS del régimen pasa a liderar ${ctsWinnerName}. Evalúa si priorizas liquidez mensual o compensación anual total.`,
    });
  } else if (winnerRegular && winnerProrated && winnerRegular !== winnerProrated) {
    const regName = scenarios.find((s) => s.id === winnerRegular)?.name ?? "";
    const proName = scenarios.find((s) => s.id === winnerProrated)?.name ?? "";
    insights.push({
      kind: "info",
      title: "Liquidez mensual vs ingreso anual con gratificaciones",
      detail: `En un mes normal sin gratificación deja más liquidez ${regName}, pero promediando julio y diciembre conviene más ${proName}.`,
    });
  }

  // 3. Cobertura laboral y previsional en RXH
  const rxhOffers = scenarios.filter((s) => s.regime === "rxh");
  for (const rxh of rxhOffers) {
    const calc = calculations[rxh.id];
    const regNote =
      calc.rxhAnnualRegularization > 0
        ? ` Además proyecta regularización anual estimada de ${formatPEN(calc.rxhAnnualRegularization)} ante SUNAT.`
        : calc.rxhAnnualRegularization < 0
          ? ` Además proyecta saldo a favor estimado de ${formatPEN(Math.abs(calc.rxhAnnualRegularization))} al regularizar.`
          : "";
    insights.push({
      kind: "warning",
      title: `Cobertura por cuenta propia en ${rxh.name} (RXH)`,
      detail: `Al ser 4ta categoría no incluye gratificaciones, CTS, vacaciones pagadas, EsSalud del empleador ni aporte pensionario automático. Verifica que tus gastos asociados reflejen seguro de salud y ahorro de retiro.${regNote}`,
    });
  }

  // 4. Beneficios MYPE reducidos
  const mypeOffers = scenarios.filter((s) => s.regime === "pequena" || s.regime === "micro");
  for (const mype of mypeOffers) {
    insights.push({
      kind: "info",
      title: `Régimen MYPE en ${mype.name}`,
      detail:
        mype.regime === "pequena"
          ? "Pequeña empresa contempla 50 % de gratificación y CTS, y 15 días de vacaciones al año (en lugar de 30)."
          : "Microempresa no obliga gratificación ni CTS y contempla 15 días de vacaciones al año (en lugar de 30).",
    });
  }

  // Umbral práctico: cuando los costos asociados superan el 12 % del neto salarial
  // conviene auditar si son negociables o si anulan una aparente subida de bruto.
  const heavyExpenseOffers = scenarios.filter(
    (s) => calculations[s.id].expensesShareOfNetPct >= 12,
  );
  for (const offer of heavyExpenseOffers) {
    const calc = calculations[offer.id];
    insights.push({
      kind: "warning",
      title: `Costos ocultos altos en ${offer.name}`,
      detail: `Los gastos asociados consumen ${calc.expensesShareOfNetPct.toFixed(1)} % del sueldo neto (${formatPEN(calc.monthlyExpensesTotal)}/mes · ${formatPEN(calc.annualExpensesTotal, { decimals: 0 })}/año). Revisa si parte de esos costos son negociables o evitables.`,
    });
  }

  // Señal específica cuando el usuario incorporó costo de oportunidad / espera
  for (const offer of scenarios) {
    const oppItems = calculations[offer.id].expenseItems.filter(
      (item) => item.expense.category === "oportunidad",
    );
    if (oppItems.length === 0) continue;
    const totalRaw = oppItems.reduce((acc, item) => acc + item.rawAmount, 0);
    const totalMonthly = oppItems.reduce((acc, item) => acc + item.monthlyEquivalent, 0);
    insights.push({
      kind: "info",
      title: `Costo de espera considerado en ${offer.name}`,
      detail: `Incluye ${formatPEN(totalRaw, { decimals: 0 })} en lucro cesante / búsqueda (${formatPEN(totalMonthly)}/mes prorrateados). Si la espera se alarga por pocas vacantes o descartes, el sueldo real efectivo bajará aún más.`,
    });
  }

  return insights;
}

function renderExpenseBreakdownHtml(
  scenarios: OfferScenario[],
  calculations: Record<string, ScenarioCalculation>,
): string {
  const rows: string[] = [];
  for (const scenario of scenarios) {
    const calc = calculations[scenario.id];
    for (const item of calc.expenseItems) {
      const hasFormula = /[+\-*/×÷()]/.test(item.expense.expression);
      const exprHtml = hasFormula
        ? `<code class="formula">${escapeHtml(formatExpressionPretty(item.expense.expression))}</code> <span class="muted">= ${escapeHtml(formatPEN(item.rawAmount))}</span>`
        : escapeHtml(formatPEN(item.rawAmount));
      const cat = EXPENSE_CATEGORY_META[item.expense.category];
      rows.push(`
        <tr data-offer-id="${escapeHtml(scenario.id)}">
          <td><strong>${escapeHtml(scenario.name)}</strong></td>
          <td>${escapeHtml(item.expense.label)}</td>
          <td><span class="cat-pill" style="color:${cat.color};background:${cat.bg}">${escapeHtml(cat.label)}</span></td>
          <td class="num">${exprHtml}</td>
          <td class="center">${escapeHtml(formatFrequencyLabel(item.expense.frequency, item.expense.amortizeMonths))}</td>
          <td class="num warn-text"><strong>${escapeHtml(formatPEN(item.monthlyEquivalent))}</strong></td>
          <td class="num muted">${escapeHtml(formatPEN(item.annualEquivalent, { decimals: 0 }))}</td>
          <td class="muted">${escapeHtml(item.expense.note || "—")}</td>
        </tr>
      `);
    }
  }

  if (rows.length === 0) {
    return `<p class="muted">No se registraron gastos asociados en las ofertas comparadas.</p>`;
  }

  const filterButtons = [
    `<button type="button" class="chip active" data-expense-filter="all">Todas las ofertas (${rows.length})</button>`,
    ...scenarios.map((s) => {
      const count = calculations[s.id].expenseItems.length;
      return `<button type="button" class="chip" data-expense-filter="${escapeHtml(s.id)}">${escapeHtml(s.name)} (${count})</button>`;
    }),
  ].join("");

  return `
    <div class="chip-row no-print" id="expense-filters">${filterButtons}</div>
    <div class="table-wrap">
      <table class="data-table" id="expense-table">
        <thead>
          <tr>
            <th>Oferta</th>
            <th>Concepto</th>
            <th>Categoría</th>
            <th class="num">Fórmula / Monto</th>
            <th class="center">Frecuencia</th>
            <th class="num">Mensual</th>
            <th class="num">Anual</th>
            <th>Nota</th>
          </tr>
        </thead>
        <tbody>${rows.join("")}</tbody>
      </table>
    </div>
  `;
}

function renderTaxAccordionsHtml(
  scenarios: OfferScenario[],
  calculations: Record<string, ScenarioCalculation>,
  taxConfig: PeruTaxConfig,
): string {
  return scenarios
    .map((scenario) => {
      const calc = calculations[scenario.id];
      const slicesHtml =
        calc.taxBracketBreakdown.length > 0
          ? `<table class="mini-table">
              <thead><tr><th>Tramo</th><th class="num">Tasa</th><th class="num">Base gravada</th><th class="num">Impuesto</th></tr></thead>
              <tbody>
                ${calc.taxBracketBreakdown
                  .map(
                    (slice) => `<tr>
                      <td>${escapeHtml(slice.label)}</td>
                      <td class="num">${escapeHtml(formatPct(slice.rate, 0))}</td>
                      <td class="num">${escapeHtml(formatPEN(slice.taxableAmount))}</td>
                      <td class="num danger-text">${escapeHtml(formatPEN(slice.taxAmount))}</td>
                    </tr>`,
                  )
                  .join("")}
              </tbody>
            </table>`
          : `<p class="muted" style="margin-top:8px">Renta neta imponible en S/ 0.00 (no paga Impuesto a la Renta).</p>`;

      const rxhSummary =
        scenario.regime === "rxh"
          ? `<div class="tax-note">
              <strong>4ta Categoría (RXH):</strong> Retención mensual 8 %: <strong>${escapeHtml(formatPEN(calc.rxhMonthlyRetention))}</strong>
              (${escapeHtml(formatPEN(calc.rxhAnnualRetentionTotal))}/año) ·
              ${
                calc.rxhAnnualRegularization > 0
                  ? `Regularización estimada por pagar: <strong class="danger-text">${escapeHtml(formatPEN(calc.rxhAnnualRegularization))}</strong>`
                  : calc.rxhAnnualRegularization < 0
                    ? `Saldo a favor estimado: <strong class="accent-text">${escapeHtml(formatPEN(Math.abs(calc.rxhAnnualRegularization)))}</strong>`
                    : `Sin regularización pendiente estimada`
              } ·
              ${calc.rxhEligibleForSuspension ? "Elegible a suspensión de 4ta categoría." : `Supera tope de suspensión (${escapeHtml(formatPEN(taxConfig.fourthCategoryAnnualSuspensionLimit, { decimals: 0 }))}/año).`}
            </div>`
          : "";

      return `
        <details class="tax-detail">
          <summary>
            <span><strong>${escapeHtml(scenario.name)}</strong> · ${escapeHtml(REGIME_META[scenario.regime].shortLabel)}</span>
            <span class="muted">IR anual: <strong class="danger-text">${escapeHtml(formatPEN(calc.annualIncomeTax))}</strong> (${escapeHtml(formatPct(calc.effectiveIncomeTaxRate, 1))} efectivo)</span>
          </summary>
          <div class="tax-body">
            <div class="kv-grid">
              <div><span class="kv-label">Ingreso bruto anual computable</span><span class="kv-val">${escapeHtml(formatPEN(calc.annualTaxableGross))}</span></div>
              ${calc.fourthCategory20Deduction > 0 ? `<div><span class="kv-label">Deducción 20 % (4ta cat.)</span><span class="kv-val accent-text">-${escapeHtml(formatPEN(calc.fourthCategory20Deduction))}</span></div>` : ""}
              <div><span class="kv-label">Deducción fija (${taxConfig.fixedDeductionUit} UIT)</span><span class="kv-val accent-text">-${escapeHtml(formatPEN(calc.fixed7UitDeduction))}</span></div>
              ${calc.additionalDeductionApplied > 0 ? `<div><span class="kv-label">Deducción adicional aplicada</span><span class="kv-val accent-text">-${escapeHtml(formatPEN(calc.additionalDeductionApplied))}</span></div>` : ""}
              <div><span class="kv-label">Renta neta imponible anual</span><span class="kv-val"><strong>${escapeHtml(formatPEN(calc.netTaxableIncome))}</strong></span></div>
              <div><span class="kv-label">IR mensual promedio</span><span class="kv-val danger-text"><strong>${escapeHtml(formatPEN(calc.monthlyIncomeTax))}</strong></span></div>
            </div>
            ${slicesHtml}
            ${rxhSummary}
          </div>
        </details>
      `;
    })
    .join("");
}

function renderQualitativeMatrixHtml(scenarios: OfferScenario[]): string {
  const criteria = [
    { id: "commute", label: "Modalidad / tiempo de traslado" },
    { id: "growth", label: "Aprendizaje y crecimiento profesional" },
    { id: "stability", label: "Estabilidad de la empresa y equipo" },
    { id: "benefits", label: "Cobertura médica y beneficios no monetarios" },
    { id: "balance", label: "Balance vida-trabajo y horarios" },
  ];

  const headerCols = scenarios
    .map((s) => `<th class="center">${escapeHtml(s.name)}</th>`)
    .join("");

  const bodyRows = criteria
    .map((criterion) => {
      const cells = scenarios
        .map(
          (s) => `<td class="center">
            <select class="score-select" data-score-offer="${escapeHtml(s.id)}" data-score-crit="${criterion.id}" aria-label="${escapeHtml(criterion.label)} - ${escapeHtml(s.name)}">
              <option value="0">—</option>
              <option value="1">1 · Bajo</option>
              <option value="2">2 · Regular</option>
              <option value="3" selected>3 · Bien</option>
              <option value="4">4 · Muy bien</option>
              <option value="5">5 · Excelente</option>
            </select>
          </td>`,
        )
        .join("");
      return `<tr><td>${escapeHtml(criterion.label)}</td>${cells}</tr>`;
    })
    .join("");

  const totalCells = scenarios
    .map(
      (s) =>
        `<td class="center"><strong class="accent-text" data-score-total="${escapeHtml(s.id)}">15 / 25</strong></td>`,
    )
    .join("");

  return `
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>Factor cualitativo (1 a 5)</th>
            ${headerCols}
          </tr>
        </thead>
        <tbody>
          ${bodyRows}
          <tr class="subtotal-row">
            <td><strong>Puntaje cualitativo total</strong></td>
            ${totalCells}
          </tr>
        </tbody>
      </table>
    </div>
    <div class="notes-box">
      <label for="decision-notes" class="kv-label">Notas personales / preguntas pendientes para RR. HH. (solo se guardan en esta pestaña y se incluyen al imprimir):</label>
      <textarea id="decision-notes" rows="3" placeholder="Ej. Confirmar cobertura EPS para dependientes, bono sujeto a metas, política de trabajo remoto, fecha de ajuste salarial..."></textarea>
    </div>
  `;
}

function renderStaticInitialSections(
  scenarios: OfferScenario[],
  calculations: Record<string, ScenarioCalculation>,
  taxConfig: PeruTaxConfig,
  viewMode: ComparisonViewMode,
  baselineId: string,
): {
  verdictHtml: string;
  insightsHtml: string;
  rankingHtml: string;
  barsHtml: string;
  tableHtml: string;
} {
  if (scenarios.length === 0) {
    return {
      verdictHtml: `<div class="card"><p class="muted">No hay ofertas cargadas para comparar.</p></div>`,
      insightsHtml: "",
      rankingHtml: "",
      barsHtml: "",
      tableHtml: "",
    };
  }

  const isAnnual = viewMode === "annual";
  const periodUnit = isAnnual ? "año" : "mes";
  const periodShort = isAnnual ? "/año" : "/m";

  const winnerId = findWinnerId(scenarios, calculations, viewMode) ?? scenarios[0].id;
  const winner = scenarios.find((s) => s.id === winnerId) ?? scenarios[0];
  const winnerCalc = calculations[winner.id];
  const winnerReal = getRealAmountByMode(winnerCalc, viewMode);
  const winnerAlt = isAnnual ? winnerCalc.realMonthlyWithCts : winnerCalc.realAnnualWithCts;
  const baseline = scenarios.find((s) => s.id === baselineId) ?? scenarios[0];
  const baselineCalc = calculations[baseline.id];
  const baselineReal = getRealAmountByMode(baselineCalc, viewMode);
  const deltaVsBase = winner.id !== baseline.id ? winnerReal - baselineReal : null;
  const deltaAlt =
    winner.id !== baseline.id
      ? isAnnual
        ? winnerCalc.realMonthlyWithCts - baselineCalc.realMonthlyWithCts
        : winnerCalc.realAnnualWithCts - baselineCalc.realAnnualWithCts
      : null;

  const verdictHtml = `
    <div class="verdict-card">
      <div>
        <div class="pill-accent">Mayor sueldo real estimado</div>
        <h2 class="verdict-title">${escapeHtml(winner.name)}${winner.company ? ` <span class="muted">· ${escapeHtml(winner.company)}</span>` : ""}</h2>
        <p class="verdict-meta">${escapeHtml(REGIME_META[winner.regime].label)} · <strong>${escapeHtml(VIEW_MODE_META[viewMode].label)}</strong></p>
      </div>
      <div class="verdict-numbers">
        <div>
          <span class="kv-label">SUELDO REAL / ${isAnnual ? "AÑO" : "MES"}</span>
          <div class="big-money">${escapeHtml(formatPEN(winnerReal))}</div>
          <div class="muted">${escapeHtml(isAnnual ? `${formatPEN(winnerAlt)} / mes` : `${formatPEN(winnerAlt, { decimals: 0 })} / año`)}</div>
        </div>
        ${
          deltaVsBase !== null && deltaAlt !== null
            ? `<div class="delta-box">
                <span class="kv-label">Diferencia vs ${escapeHtml(baseline.name)}</span>
                <div class="${deltaVsBase >= 0 ? "accent-text" : "danger-text"}" style="font-weight:800">
                  ${escapeHtml(formatPEN(deltaVsBase, { signed: true }))}/${periodUnit}
                </div>
                <div class="muted">${escapeHtml(formatPEN(deltaAlt, { signed: true, decimals: isAnnual ? 2 : 0 }))}/${isAnnual ? "mes" : "año"}</div>
              </div>`
            : ""
        }
      </div>
    </div>
  `;

  const insights = buildDecisionInsights(scenarios, calculations, viewMode);
  const insightsHtml =
    insights.length > 0
      ? insights
          .map(
            (item) => `<div class="insight ${item.kind === "warning" ? "insight-warn" : "insight-info"}">
              <div class="insight-title">${escapeHtml(item.title)}</div>
              <p>${escapeHtml(item.detail)}</p>
            </div>`,
          )
          .join("")
      : `<p class="muted">No se detectaron alertas estructurales entre las ofertas comparadas.</p>`;

  const ranked = [...scenarios].sort(
    (a, b) =>
      getRealAmountByMode(calculations[b.id], viewMode) -
      getRealAmountByMode(calculations[a.id], viewMode),
  );

  const rankingHtml = ranked
    .map((scenario, idx) => {
      const calc = calculations[scenario.id];
      const real = getRealAmountByMode(calc, viewMode);
      const alt = isAnnual ? calc.realMonthlyWithCts : calc.realAnnualWithCts;
      const grossEquiv = getGrossAmountByMode(calc, viewMode);
      const keepPct = grossEquiv > 0 ? Math.round((real / grossEquiv) * 100) : 0;
      const delta = scenario.id !== baseline.id ? real - baselineReal : null;
      const isWinner = scenario.id === winner.id;
      const isBase = scenario.id === baseline.id;

      return `
        <article class="rank-card ${isWinner ? "rank-winner" : ""}">
          <div class="rank-head">
            <span class="rank-pos">#${idx + 1}</span>
            <div class="rank-badges">
              ${isWinner ? `<span class="badge-accent">Mejor neto real</span>` : ""}
              ${isBase ? `<span class="badge-neutral">Base</span>` : ""}
            </div>
          </div>
          <h3 class="rank-name">${escapeHtml(scenario.name)}</h3>
          <p class="rank-sub">${escapeHtml(scenario.company || "Sin empresa")} · ${escapeHtml(REGIME_META[scenario.regime].shortLabel)} · ${escapeHtml(formatPensionShort(scenario, taxConfig))}</p>
          <div class="rank-money">${escapeHtml(formatPEN(real))}<span>/${periodUnit}</span></div>
          <div class="rank-annual">${escapeHtml(isAnnual ? `${formatPEN(alt)}/mes` : `${formatPEN(alt, { decimals: 0 })}/año`)} ${
            delta !== null
              ? `· <strong class="${delta >= 0 ? "accent-text" : "danger-text"}">${escapeHtml(formatPEN(delta, { signed: true }))}${periodShort} vs base</strong>`
              : ""
          }</div>
          <dl class="rank-stats">
            <div><dt>Bruto mensual</dt><dd>${escapeHtml(formatPEN(scenario.grossMonthly, { decimals: 0 }))}</dd></div>
            <div><dt>Retención real</dt><dd>${keepPct}% del bruto total</dd></div>
            <div><dt>Gastos / ${periodUnit}</dt><dd class="warn-text">-${escapeHtml(formatPEN(getExpensesAmountByMode(calc, viewMode)))}</dd></div>
            <div><dt>Vacaciones</dt><dd>${calc.vacationDays > 0 ? `${calc.vacationDays} días/año` : "No aplica"}</dd></div>
            <div><dt>Salud</dt><dd>${escapeHtml(formatHealthShort(scenario))}</dd></div>
            <div><dt>Carga trib./pens.</dt><dd>${calc.taxesAndPensionSharePct.toFixed(1)}%</dd></div>
          </dl>
        </article>
      `;
    })
    .join("");

  const maxGrossEquiv = Math.max(
    1,
    ...scenarios.map((s) => getGrossAmountByMode(calculations[s.id], viewMode)),
  );

  const barsHtml = scenarios
    .map((scenario) => {
      const calc = calculations[scenario.id];
      const grossEquiv = getGrossAmountByMode(calc, viewMode);
      const netSalary = getNetSalaryAmountByMode(calc, viewMode);
      const realRaw = getRealAmountByMode(calc, viewMode);
      const realClamped = Math.max(0, realRaw);
      const expenses = Math.min(getExpensesAmountByMode(calc, viewMode), Math.max(0, netSalary));
      const totalBarPct = Math.max(4, (grossEquiv / maxGrossEquiv) * 100);
      const realPct = grossEquiv > 0 ? (realClamped / grossEquiv) * 100 : 0;
      const expPct = grossEquiv > 0 ? (expenses / grossEquiv) * 100 : 0;
      const dedPct = Math.max(0, 100 - realPct - expPct);

      return `
        <div class="bar-item">
          <div class="bar-top">
            <span><strong>${escapeHtml(scenario.name)}</strong> <span class="muted">(Bruto ${escapeHtml(formatPEN(scenario.grossMonthly, { decimals: 0 }))}/m)</span></span>
            <strong class="${realRaw >= 0 ? "accent-text" : "danger-text"}">${escapeHtml(formatPEN(realRaw))} real/${periodUnit} (${Math.round(realPct)}%)</strong>
          </div>
          <div class="bar-track">
            <div class="bar-fill" style="width:${totalBarPct.toFixed(2)}%">
              <div class="seg-real" style="width:${realPct.toFixed(2)}%"></div>
              <div class="seg-exp" style="width:${expPct.toFixed(2)}%"></div>
              <div class="seg-ded" style="width:${dedPct.toFixed(2)}%"></div>
            </div>
          </div>
        </div>
      `;
    })
    .join("");

  const hasAnyBonus = scenarios.some((s) => s.annualBonus > 0);
  const thCols = scenarios
    .map(
      (s) => `<th class="num">
        <div>${escapeHtml(s.name)}</div>
        <div class="th-sub">${escapeHtml(REGIME_META[s.regime].shortLabel)} · ${escapeHtml(formatPensionShort(s, taxConfig))}</div>
      </th>`,
    )
    .join("");

  const row = (label: string, cells: string[], rowClass = "") =>
    `<tr class="${rowClass}"><td>${label}</td>${cells.map((c) => `<td class="num">${c}</td>`).join("")}</tr>`;

  const tableRows = [
    row(
      "Sueldo bruto mensual",
      scenarios.map((s) => `<strong>${escapeHtml(formatPEN(s.grossMonthly))}</strong>`),
    ),
    row(
      "Asignación familiar",
      scenarios.map((s) =>
        calculations[s.id].familyAllowanceMonthly > 0
          ? `+${escapeHtml(formatPEN(calculations[s.id].familyAllowanceMonthly))}`
          : "—",
      ),
    ),
    ...(hasAnyBonus
      ? [
          row(
            "Bono anual / utilidades",
            scenarios.map((s) =>
              s.annualBonus > 0 ? `+${escapeHtml(formatPEN(s.annualBonus))}` : "—",
            ),
          ),
        ]
      : []),
    row(
      "Pensión mensual (ONP/AFP)",
      scenarios.map((s) =>
        calculations[s.id].pensionTotalMonthly > 0
          ? `<span class="danger-text">-${escapeHtml(formatPEN(calculations[s.id].pensionTotalMonthly))}</span>`
          : "—",
      ),
    ),
    row(
      "IR 5ta / 4ta (promedio mensual)",
      scenarios.map((s) =>
        calculations[s.id].monthlyIncomeTax > 0
          ? `<span class="danger-text">-${escapeHtml(formatPEN(calculations[s.id].monthlyIncomeTax))}</span>`
          : "S/ 0.00",
      ),
    ),
    row(
      "Copago EPS mensual",
      scenarios.map((s) =>
        calculations[s.id].epsCopayMonthly > 0
          ? `<span class="danger-text">-${escapeHtml(formatPEN(calculations[s.id].epsCopayMonthly))}</span>`
          : "—",
      ),
    ),
    ...(scenarios.some((s) => calculations[s.id].adjustmentItems.length > 0)
      ? [
          row(
            "Otros beneficios / ajustes / mes",
            scenarios.map((s) => {
              const calc = calculations[s.id];
              if (calc.adjustmentItems.length === 0) return "—";
              const cls =
                calc.monthlyAdjustmentsNet > 0
                  ? "accent-text"
                  : calc.monthlyAdjustmentsNet < 0
                    ? "danger-text"
                    : "";
              const total = `<strong class="${cls}">${escapeHtml(formatPEN(calc.monthlyAdjustmentsNet, { signed: true }))}</strong>`;
              const items = calc.adjustmentItems
                .map((item) => {
                  const hasFormula = /[+\-*/×÷()]/.test(item.adjustment.expression);
                  return `<div class="cell-sub">${escapeHtml(item.adjustment.label)}: ${escapeHtml(formatPEN(item.signedMonthly, { signed: true }))}${hasFormula ? ` <code class="formula">${escapeHtml(formatExpressionPretty(item.adjustment.expression))}</code>` : ""}</div>`;
                })
                .join("");
              return `${total}${items}`;
            }),
          ),
        ]
      : []),
    row(
      "<strong>Neto en mes normal</strong>",
      scenarios.map((s) => `<strong>${escapeHtml(formatPEN(calculations[s.id].regularMonthlyNet))}</strong>`),
      "subtotal-row",
    ),
    row(
      "Gratificaciones + Bonif. (anual)",
      scenarios.map((s) => {
        const total =
          calculations[s.id].gratificationAnnualTotal +
          calculations[s.id].gratificationBonusAnnualTotal;
        return total > 0 ? `<span class="accent-text">+${escapeHtml(formatPEN(total))}</span>` : "—";
      }),
    ),
    row(
      "CTS anual (inafecta)",
      scenarios.map((s) =>
        calculations[s.id].ctsAnnualTotal > 0
          ? `<span class="accent-text">+${escapeHtml(formatPEN(calculations[s.id].ctsAnnualTotal))}</span>`
          : "—",
      ),
    ),
    row(
      `<strong>${escapeHtml(VIEW_MODE_META[viewMode].netRowLabel)}</strong>`,
      scenarios.map(
        (s) =>
          `<strong>${escapeHtml(formatPEN(getNetSalaryAmountByMode(calculations[s.id], viewMode)))}</strong>`,
      ),
      "subtotal-row",
    ),
    row(
      `<strong class="warn-text">Gastos asociados / ${periodUnit}</strong>`,
      scenarios.map((s) => {
        const calc = calculations[s.id];
        const expVal = getExpensesAmountByMode(calc, viewMode);
        const total =
          expVal > 0
            ? `<strong class="warn-text">-${escapeHtml(formatPEN(expVal))}</strong>`
            : "S/ 0.00";
        const items = calc.expenseItems
          .map((item) => {
            const hasFormula = /[+\-*/×÷()]/.test(item.expense.expression);
            return `<div class="cell-sub">${escapeHtml(item.expense.label)}: ${escapeHtml(formatPEN(isAnnual ? item.annualEquivalent : item.monthlyEquivalent))}${hasFormula ? ` <code class="formula">${escapeHtml(formatExpressionPretty(item.expense.expression))}</code>` : ""}</div>`;
          })
          .join("");
        return `${total}${items}`;
      }),
    ),
    row(
      "Vacaciones anuales / Salud",
      scenarios.map(
        (s) =>
          `${calculations[s.id].vacationDays > 0 ? `${calculations[s.id].vacationDays} días` : "Sin vac."} · ${escapeHtml(formatHealthShort(s))}`,
      ),
    ),
    row(
      `<strong class="accent-dark">SUELDO REAL / ${isAnnual ? "AÑO" : "MES"}</strong>`,
      scenarios.map((s) => {
        const calc = calculations[s.id];
        const val = getRealAmountByMode(calc, viewMode);
        const alt = isAnnual ? calc.realMonthlyWithCts : calc.realAnnualWithCts;
        const delta = s.id !== baseline.id ? val - baselineReal : null;
        return `<div class="${val >= 0 ? "accent-text" : "danger-text"}" style="font-size:14px;font-weight:800">${escapeHtml(formatPEN(val))}</div>
          <div class="cell-sub">${escapeHtml(isAnnual ? `${formatPEN(alt)}/mes` : `${formatPEN(alt, { decimals: 0 })}/año`)}</div>
          ${delta !== null ? `<div class="cell-sub ${delta >= 0 ? "accent-text" : "danger-text"}" style="font-weight:700">${escapeHtml(formatPEN(delta, { signed: true }))}${periodShort} vs base</div>` : ""}`;
      }),
      "final-row",
    ),
  ].join("");

  const tableHtml = `
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr><th>Concepto</th>${thCols}</tr>
        </thead>
        <tbody>${tableRows}</tbody>
      </table>
    </div>
  `;

  return { verdictHtml, insightsHtml, rankingHtml, barsHtml, tableHtml };
}

export function buildComparisonHtmlReport(input: ComparisonHtmlInput): string {
  const { scenarios, taxConfig, isTaxConfigModified, viewMode } = input;
  const generatedAt = input.generatedAt ?? new Date();
  const calculations = resolveCalculations(scenarios, taxConfig, input.calculations);
  const initialBaseline = scenarios.find((s) => s.isBaseline) ?? scenarios[0] ?? null;
  const baselineId = initialBaseline?.id ?? "";

  const initialSections = renderStaticInitialSections(
    scenarios,
    calculations,
    taxConfig,
    viewMode,
    baselineId,
  );
  const expenseHtml = renderExpenseBreakdownHtml(scenarios, calculations);
  const taxHtml = renderTaxAccordionsHtml(scenarios, calculations, taxConfig);
  const matrixHtml = renderQualitativeMatrixHtml(scenarios);

  const embeddedPayload = {
    viewMode,
    baselineId,
    scenarios: scenarios.map((s) => ({
      id: s.id,
      name: s.name,
      company: s.company,
      isBaseline: s.isBaseline,
      regime: s.regime,
      regimeLabel: REGIME_META[s.regime].label,
      regimeShort: REGIME_META[s.regime].shortLabel,
      pensionShort: formatPensionShort(s, taxConfig),
      healthShort: formatHealthShort(s),
      grossMonthly: s.grossMonthly,
      annualBonus: s.annualBonus,
      calc: calculations[s.id],
    })),
    insightsByMode: {
      monthly: buildDecisionInsights(scenarios, calculations, "monthly"),
      annual: buildDecisionInsights(scenarios, calculations, "annual"),
    },
  };

  const baselineOptions = scenarios
    .map(
      (s) =>
        `<option value="${escapeHtml(s.id)}" ${s.id === baselineId ? "selected" : ""}>${escapeHtml(s.name)}</option>`,
    )
    .join("");

  const rulesSummary = `UIT ${formatPEN(taxConfig.uit, { decimals: 0 })} · RMV ${formatPEN(taxConfig.rmv, { decimals: 0 })} · ONP ${formatPct(taxConfig.onpRate, 1)} · AFP oblig. ${formatPct(taxConfig.afpMandatoryRate, 1)} + prima ${formatPct(taxConfig.afpInsuranceRate, 2)} (RMA ${formatPEN(taxConfig.afpMaxInsurableSalary)})`;

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="theme-color" content="#0F766E" />
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64' fill='none'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='6' y1='4' x2='58' y2='60' gradientUnits='userSpaceOnUse'%3E%3Cstop offset='0%25' stop-color='%23149187'/%3E%3Cstop offset='55%25' stop-color='%230F766E'/%3E%3Cstop offset='100%25' stop-color='%230B5550'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='64' height='64' rx='16' fill='url(%23g)'/%3E%3Crect x='15' y='26' width='12' height='17' rx='3.5' fill='%23CCFBF1' fill-opacity='0.85'/%3E%3Crect x='37' y='14' width='12' height='29' rx='3.5' fill='%23FFFFFF'/%3E%3Crect x='12' y='46' width='40' height='3.5' rx='1.75' fill='%2399F6E4'/%3E%3Cpath d='M32 49.5L26.5 56H37.5L32 49.5Z' fill='%23FBBF24'/%3E%3C/svg%3E" />
  <title>Compensa — Reporte comparativo de decisión (${escapeHtml(formatDatePE(generatedAt))})</title>
  <style>
    :root {
      --bg: #F6F7F9;
      --surface: #FFFFFF;
      --subtle: #F8FAFC;
      --border: #E2E6EE;
      --text: #0F172A;
      --text-2: #475569;
      --muted: #64748B;
      --accent: #0F766E;
      --accent-dark: #115E59;
      --accent-soft: #CCFBF1;
      --accent-pale: #F0FDFA;
      --warn: #D97706;
      --warn-text: #B45309;
      --warn-bg: #FFFBEB;
      --warn-border: #FDE68A;
      --danger: #DC2626;
      --info-bg: #EFF6FF;
      --info-border: #BFDBFE;
      --info-text: #1E40AF;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, Arial, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.45;
      font-size: 14px;
    }
    .container { max-width: 1120px; margin: 0 auto; padding: 20px 16px 48px; }
    .header {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 18px 20px;
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 14px;
    }
    .brand { display: flex; align-items: center; gap: 12px; }
    .logo {
      width: 40px; height: 40px; border-radius: 12px;
      display: grid; place-items: center; flex-shrink: 0; overflow: hidden;
    }
    .brand h1 { margin: 0; font-size: 20px; line-height: 1.2; }
    .brand p { margin: 2px 0 0; font-size: 12px; color: var(--muted); }
    .preview-pill {
      display: inline-block; margin-left: 8px; padding: 2px 8px;
      border-radius: 999px; font-size: 10px; font-weight: 800;
      letter-spacing: 0.03em; background: var(--info-bg);
      color: var(--info-text); border: 1px solid var(--info-border); vertical-align: middle;
    }
    .header-meta { text-align: right; font-size: 12px; color: var(--text-2); }
    .header-actions { display: flex; gap: 8px; align-items: center; margin-top: 6px; justify-content: flex-end; }
    .btn {
      border: 1px solid var(--accent); background: var(--accent); color: #fff;
      padding: 7px 12px; border-radius: 10px; font-size: 12px; font-weight: 700;
      cursor: pointer;
    }
    .btn:hover { background: var(--accent-dark); }
    .preview-banner {
      margin-top: 12px; background: var(--info-bg); border: 1px solid var(--info-border);
      color: var(--info-text); border-radius: 12px; padding: 10px 14px; font-size: 12px;
    }
    .controls {
      margin-top: 14px; background: var(--surface); border: 1px solid var(--border);
      border-radius: 14px; padding: 12px 16px;
      display: flex; flex-wrap: wrap; gap: 14px; align-items: center; justify-content: space-between;
      position: sticky; top: 8px; z-index: 20; box-shadow: 0 4px 14px rgba(15, 23, 42, 0.05);
    }
    .control-group { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .control-label { font-size: 11px; font-weight: 700; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }
    .segmented { display: inline-flex; background: #EEF1F5; padding: 3px; border-radius: 10px; gap: 2px; flex-wrap: wrap; }
    .seg-btn {
      border: 0; background: transparent; padding: 6px 10px; border-radius: 8px;
      font-size: 12px; font-weight: 700; color: var(--text-2); cursor: pointer;
    }
    .seg-btn.active { background: #fff; color: var(--accent); box-shadow: 0 1px 2px rgba(0,0,0,0.06); }
    textarea {
      font-family: inherit; border: 1px solid #CBD2DF; border-radius: 9px;
      padding: 6px 10px; font-size: 12px; color: var(--text); background: #fff;
    }
    select {
      font-family: inherit; border: 1px solid #CBD2DF; border-radius: 9px;
      padding: 6px 32px 6px 10px; font-size: 12px; color: var(--text); background-color: #fff;
      appearance: none; -webkit-appearance: none;
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='%2364748B'%3E%3Cpath d='M7.41,8.58L12,13.17L16.59,8.58L18,10L12,16L6,10L7.41,8.58Z'/%3E%3C/svg%3E");
      background-repeat: no-repeat; background-position: right 8px center; background-size: 16px 16px;
    }
    section { margin-top: 18px; }
    .card {
      background: var(--surface); border: 1px solid var(--border);
      border-radius: 16px; padding: 18px 20px;
    }
    .section-title { margin: 0 0 4px; font-size: 15px; font-weight: 800; }
    .section-sub { margin: 0 0 14px; font-size: 12px; color: var(--muted); }
    .verdict-card {
      background: linear-gradient(135deg, #FFFFFF 0%, #FFFFFF 55%, #CCFBF1 140%);
      border: 1px solid rgba(15, 118, 110, 0.3);
      border-radius: 16px; padding: 18px 20px;
      display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 16px;
    }
    .pill-accent {
      display: inline-block; background: var(--accent-soft); color: var(--accent-dark);
      font-size: 11px; font-weight: 800; padding: 3px 10px; border-radius: 999px;
      text-transform: uppercase; letter-spacing: 0.03em;
    }
    .verdict-title { margin: 8px 0 4px; font-size: 20px; font-weight: 800; }
    .verdict-meta { margin: 0; font-size: 12px; color: var(--text-2); }
    .verdict-numbers { display: flex; flex-wrap: wrap; gap: 16px; align-items: flex-end; }
    .big-money { font-size: 28px; font-weight: 800; color: var(--accent); font-variant-numeric: tabular-nums; line-height: 1.1; }
    .delta-box { background: #fff; border: 1px solid var(--border); border-radius: 12px; padding: 8px 12px; }
    .kv-label { display: block; font-size: 10px; font-weight: 700; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }
    .kv-val { font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; }
    .insights-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 10px; }
    .insight { border-radius: 12px; padding: 12px 14px; font-size: 12px; }
    .insight p { margin: 4px 0 0; }
    .insight-title { font-weight: 800; }
    .insight-warn { background: var(--warn-bg); border: 1px solid var(--warn-border); color: #92400E; }
    .insight-info { background: var(--info-bg); border: 1px solid var(--info-border); color: var(--info-text); }
    .rank-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 14px; }
    .rank-card {
      background: var(--surface); border: 1px solid var(--border); border-radius: 14px;
      padding: 15px 16px; display: flex; flex-direction: column;
    }
    .rank-winner { border-color: rgba(15, 118, 110, 0.5); box-shadow: 0 0 0 2px rgba(15, 118, 110, 0.08); }
    .rank-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
    .rank-pos { font-size: 12px; font-weight: 800; color: var(--muted); }
    .rank-badges { display: flex; gap: 6px; }
    .badge-accent { background: var(--accent-soft); color: var(--accent-dark); font-size: 10px; font-weight: 800; padding: 2px 7px; border-radius: 999px; }
    .badge-neutral { background: #EEF1F5; color: var(--text-2); font-size: 10px; font-weight: 800; padding: 2px 7px; border-radius: 999px; }
    .rank-name { margin: 0; font-size: 15px; font-weight: 800; }
    .rank-sub { margin: 2px 0 10px; font-size: 11px; color: var(--muted); }
    .rank-money { font-size: 22px; font-weight: 800; color: var(--accent); font-variant-numeric: tabular-nums; }
    .rank-money span { font-size: 12px; font-weight: 600; color: var(--muted); }
    .rank-annual { font-size: 12px; color: var(--text-2); margin-bottom: 10px; font-variant-numeric: tabular-nums; }
    .rank-stats { margin: 0; padding-top: 10px; border-top: 1px solid #EEF1F5; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 11px; }
    .rank-stats dt { color: var(--muted); }
    .rank-stats dd { margin: 1px 0 0; font-weight: 700; font-variant-numeric: tabular-nums; }
    .legend { display: flex; flex-wrap: wrap; gap: 14px; font-size: 11px; font-weight: 600; color: var(--text-2); margin-bottom: 12px; }
    .legend span { display: inline-flex; align-items: center; gap: 6px; }
    .swatch { width: 10px; height: 10px; border-radius: 3px; display: inline-block; }
    .bar-item { margin-bottom: 12px; }
    .bar-item:last-child { margin-bottom: 0; }
    .bar-top { display: flex; justify-content: space-between; gap: 8px; font-size: 12px; margin-bottom: 4px; font-variant-numeric: tabular-nums; }
    .bar-track { height: 18px; background: #F1F5F9; border-radius: 7px; overflow: hidden; }
    .bar-fill { height: 100%; display: flex; border-radius: 7px; overflow: hidden; }
    .seg-real { background: var(--accent); }
    .seg-exp { background: #F59E0B; }
    .seg-ded { background: #CBD5E1; }
    .table-wrap { overflow-x: auto; }
    .data-table { width: 100%; border-collapse: collapse; font-size: 12px; min-width: 560px; }
    .data-table th, .data-table td { padding: 9px 10px; border-bottom: 1px solid #EEF1F5; vertical-align: top; text-align: left; }
    .data-table thead th { background: var(--subtle); color: var(--text-2); font-weight: 700; border-bottom: 1px solid var(--border); }
    .th-sub { font-size: 10px; font-weight: 500; color: var(--muted); margin-top: 2px; }
    .num { text-align: right !important; font-variant-numeric: tabular-nums; }
    .center { text-align: center !important; }
    .subtotal-row td { background: var(--subtle); }
    .final-row td { background: #E6FAF5; border-top: 1px solid rgba(15, 118, 110, 0.25); }
    .cell-sub { font-size: 11px; color: var(--text-2); margin-top: 2px; }
    .formula { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 10px; background: #CCFBF1; color: var(--accent-dark); padding: 1px 4px; border-radius: 4px; }
    .cat-pill { display: inline-block; padding: 2px 7px; border-radius: 999px; font-size: 10px; font-weight: 700; }
    .chip-row { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; }
    .chip { border: 1px solid var(--border); background: #fff; color: var(--text-2); padding: 5px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; cursor: pointer; }
    .chip.active { border-color: var(--accent); background: var(--accent-pale); color: var(--accent-dark); }
    .tax-detail { border: 1px solid var(--border); border-radius: 12px; margin-bottom: 10px; background: #fff; }
    .tax-detail summary { padding: 11px 14px; cursor: pointer; display: flex; justify-content: space-between; gap: 10px; font-size: 13px; list-style: none; }
    .tax-detail summary::-webkit-details-marker { display: none; }
    .tax-body { padding: 0 14px 14px; border-top: 1px solid #EEF1F5; }
    .kv-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px; margin: 12px 0; }
    .mini-table { width: 100%; border-collapse: collapse; font-size: 11px; }
    .mini-table th, .mini-table td { padding: 6px 8px; border-bottom: 1px solid #EEF1F5; text-align: left; }
    .mini-table thead th { background: var(--subtle); color: var(--text-2); }
    .tax-note { margin-top: 10px; background: var(--subtle); border: 1px solid var(--border); border-radius: 8px; padding: 8px 10px; font-size: 11px; color: var(--text-2); }
    .notes-box { margin-top: 14px; }
    .notes-box textarea { width: 100%; margin-top: 6px; resize: vertical; }
    .score-select { padding: 4px 6px; font-size: 11px; }
    .disclaimer-box {
      margin-top: 22px; background: var(--subtle); border: 1px solid var(--border);
      border-radius: 14px; padding: 14px 16px; font-size: 11.5px; color: var(--text-2);
    }
    .disclaimer-box h3 { margin: 0 0 6px; font-size: 12px; color: var(--text); text-transform: uppercase; letter-spacing: 0.03em; }
    .disclaimer-box p { margin: 0; }
    .params-foot { margin-top: 8px; font-size: 11px; color: var(--muted); }
    .author-foot {
      margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--border);
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
      gap: 8px; font-size: 11px; color: var(--muted);
    }
    .author-link {
      color: var(--text-2); font-weight: 700; text-decoration: none;
    }
    .author-link:hover { color: var(--accent); text-decoration: underline; }
    .accent-text { color: var(--accent); }
    .accent-dark { color: var(--accent-dark); }
    .warn-text { color: var(--warn-text); }
    .danger-text { color: var(--danger); }
    .muted { color: var(--muted); }
    @media print {
      body { background: #fff; font-size: 11px; }
      .container { max-width: none; padding: 0; }
      .no-print { display: none !important; }
      .card, .verdict-card, .rank-card, .disclaimer-box { break-inside: avoid; box-shadow: none; }
      .seg-real, .seg-exp, .seg-ded, .logo, .pill-accent, .preview-pill, .final-row td, .subtotal-row td {
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
    }
  </style>
</head>
<body>
  <div class="container">
    <header class="header">
      <div class="brand">
        <div class="logo" aria-hidden="true">
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="40" height="40" fill="none">
            <defs>
              <linearGradient id="compensa-report-bg" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#149187" />
                <stop offset="55%" stop-color="#0F766E" />
                <stop offset="100%" stop-color="#0B5550" />
              </linearGradient>
            </defs>
            <rect width="64" height="64" rx="16" fill="url(#compensa-report-bg)" />
            <rect x="15" y="26" width="12" height="17" rx="3.5" fill="#CCFBF1" fill-opacity="0.85" />
            <rect x="37" y="14" width="12" height="29" rx="3.5" fill="#FFFFFF" />
            <rect x="12" y="46" width="40" height="3.5" rx="1.75" fill="#99F6E4" />
            <path d="M32 49.5L26.5 56H37.5L32 49.5Z" fill="#FBBF24" />
          </svg>
        </div>
        <div>
          <h1>Compensa <span class="preview-pill">${escapeHtml(PREVIEW_BADGE_LABEL)}</span></h1>
          <p>Reporte interactivo de comparación salarial para toma de decisiones (Perú)</p>
        </div>
      </div>
      <div class="header-meta">
        <div><strong>${escapeHtml(formatDatePE(generatedAt))}</strong> · ${isTaxConfigModified ? "Reglas Perú personalizadas" : "Reglas Perú 2026"}</div>
        <div class="header-actions no-print">
          <button type="button" class="btn" onclick="window.print()">Imprimir / Guardar PDF</button>
        </div>
      </div>
    </header>

    <div class="preview-banner">
      <strong>Versión preview:</strong> ${escapeHtml(PREVIEW_SHORT_NOTICE)}
    </div>

    <div class="controls no-print" aria-label="Controles interactivos del reporte">
      <div class="control-group">
        <span class="control-label">Ver por</span>
        <div class="segmented" id="view-mode-switch">
          <button type="button" class="seg-btn ${viewMode === "monthly" ? "active" : ""}" data-view="monthly">Mensual</button>
          <button type="button" class="seg-btn ${viewMode === "annual" ? "active" : ""}" data-view="annual">Anual</button>
        </div>
      </div>
      <div class="control-group">
        <label class="control-label" for="baseline-select">Comparar contra</label>
        <select id="baseline-select">${baselineOptions}</select>
      </div>
    </div>

    <section id="verdict-section">${initialSections.verdictHtml}</section>

    <section class="card">
      <h2 class="section-title">Señales clave antes de decidir</h2>
      <p class="section-sub">Hallazgos automáticos sobre diferencias de régimen, beneficios, liquidez y costos ocultos</p>
      <div class="insights-grid" id="insights-container">${initialSections.insightsHtml}</div>
    </section>

    <section>
      <div class="rank-grid" id="ranking-container">${initialSections.rankingHtml}</div>
    </section>

    <section class="card">
      <h2 class="section-title">A dónde se va cada sol de tu sueldo</h2>
      <p class="section-sub">Proporción mensual equivalente según la vista elegida</p>
      <div class="legend">
        <span><i class="swatch" style="background:#0F766E"></i>Sueldo real</span>
        <span><i class="swatch" style="background:#F59E0B"></i>Gastos asociados</span>
        <span><i class="swatch" style="background:#CBD5E1"></i>Impuestos, pensión y EPS</span>
      </div>
      <div id="bars-container">${initialSections.barsHtml}</div>
    </section>

    <section class="card">
      <h2 class="section-title">Comparativa detallada línea por línea</h2>
      <p class="section-sub">Todos los montos se recalculan al cambiar la base mensual o la oferta de referencia</p>
      <div id="comparison-table-container">${initialSections.tableHtml}</div>
    </section>

    <section class="card">
      <h2 class="section-title">Detalle auditable de gastos asociados y fórmulas</h2>
      <p class="section-sub">Trazabilidad exacta de los montos que reducen tu sueldo disponible</p>
      ${expenseHtml}
    </section>

    <section class="card">
      <h2 class="section-title">Desglose tributario (Impuesto a la Renta 5ta / 4ta categoría)</h2>
      <p class="section-sub">Haz clic en cada oferta para inspeccionar deducciones y tramos UIT aplicados</p>
      ${taxHtml}
    </section>

    <section class="card">
      <h2 class="section-title">Matriz cualitativa: factores que el dinero no mide</h2>
      <p class="section-sub">Puntúa cada oferta del 1 al 5 para contrastar el neto económico con calidad de vida y proyección</p>
      ${matrixHtml}
    </section>

    <footer class="disclaimer-box" role="note" aria-label="Aviso de versión preview, descargo de responsabilidad y autoría">
      <h3>${escapeHtml(PREVIEW_DISCLAIMER_TITLE)}</h3>
      <p>${escapeHtml(PREVIEW_DISCLAIMER_BODY)}</p>
      <div class="params-foot"><strong>Parámetros aplicados${isTaxConfigModified ? " (personalizados)" : ""}:</strong> ${escapeHtml(rulesSummary)}</div>
      <div class="author-foot">
        <span><strong>Compensa</strong> · Preview v${escapeHtml(APP_VERSION)} · ${escapeHtml(LICENSE_NAME)}</span>
        <a class="author-link" href="${escapeHtml(REPO_GITHUB_URL)}" target="_blank" rel="noopener noreferrer">${escapeHtml(REPO_GITHUB_DISPLAY)}</a>
      </div>
    </footer>
  </div>

  <script>
    (function () {
      const DATA = ${safeJsonForScript(embeddedPayload)};
      const VIEW_LABELS = {
        monthly: { label: "Equivalente mensual (con todos los beneficios de cada régimen)", netRow: "Neto salarial total (equiv. / mes)" },
        annual: { label: "Total anual (con todos los beneficios de cada régimen)", netRow: "Neto salarial total (anual)" }
      };

      let currentView = DATA.viewMode;
      let currentBaselineId = DATA.baselineId;

      function esc(str) {
        return String(str)
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;")
          .replace(/'/g, "&#39;");
      }

      function formatPEN(amount, opts) {
        const decimals = opts && typeof opts.decimals === "number" ? opts.decimals : 2;
        const abs = Math.abs(amount);
        const formatted = abs.toLocaleString("en-US", {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals
        });
        const sign = amount < 0 ? "-" : opts && opts.signed && amount > 0 ? "+" : "";
        return sign + "S/ " + formatted;
      }

      function prettyExpr(raw) {
        return String(raw).trim().replace(/\\s+/g, "")
          .replace(/\\*/g, " × ").replace(/\\//g, " ÷ ")
          .replace(/\\+/g, " + ").replace(/-/g, " - ")
          .replace(/×/g, " × ").replace(/÷/g, " ÷ ")
          .replace(/\\s+/g, " ").trim();
      }

      function realByMode(calc, mode) {
        return mode === "annual" ? calc.realAnnualWithCts : calc.realMonthlyWithCts;
      }

      function netByMode(calc, mode) {
        return mode === "annual" ? calc.annualTotalCompNet : calc.monthlyTotalCompNet;
      }

      function grossEquiv(calc, mode) {
        const total = calc.annualGrossCash + calc.ctsAnnualTotal;
        return mode === "annual" ? total : total / 12;
      }

      function expByMode(calc, mode) {
        return mode === "annual" ? calc.annualExpensesTotal : calc.monthlyExpensesTotal;
      }

      function renderAll() {
        const list = DATA.scenarios;
        if (!list.length) return;
        const isAnnual = currentView === "annual";
        const periodUnit = isAnnual ? "año" : "mes";
        const periodShort = isAnnual ? "/año" : "/m";

        let winner = list[0];
        let bestVal = -Infinity;
        list.forEach(function (s) {
          const val = realByMode(s.calc, currentView);
          if (val > bestVal) { bestVal = val; winner = s; }
        });

        const baseline = list.find(function (s) { return s.id === currentBaselineId; }) || list[0];
        const baselineReal = realByMode(baseline.calc, currentView);
        const winnerReal = realByMode(winner.calc, currentView);
        const winnerAlt = isAnnual ? winner.calc.realMonthlyWithCts : winner.calc.realAnnualWithCts;
        const delta = winner.id !== baseline.id ? winnerReal - baselineReal : null;
        const deltaAlt = winner.id !== baseline.id
          ? (isAnnual ? winner.calc.realMonthlyWithCts - baseline.calc.realMonthlyWithCts : winner.calc.realAnnualWithCts - baseline.calc.realAnnualWithCts)
          : null;

        document.getElementById("verdict-section").innerHTML =
          '<div class="verdict-card">' +
            '<div>' +
              '<div class="pill-accent">Mayor sueldo real estimado</div>' +
              '<h2 class="verdict-title">' + esc(winner.name) + (winner.company ? ' <span class="muted">· ' + esc(winner.company) + '</span>' : '') + '</h2>' +
              '<p class="verdict-meta">' + esc(winner.regimeLabel) + ' · <strong>' + esc(VIEW_LABELS[currentView].label) + '</strong></p>' +
            '</div>' +
            '<div class="verdict-numbers">' +
              '<div>' +
                '<span class="kv-label">SUELDO REAL / ' + (isAnnual ? 'AÑO' : 'MES') + '</span>' +
                '<div class="big-money">' + esc(formatPEN(winnerReal)) + '</div>' +
                '<div class="muted">' + esc(isAnnual ? formatPEN(winnerAlt) + ' / mes' : formatPEN(winnerAlt, { decimals: 0 }) + ' / año') + '</div>' +
              '</div>' +
              (delta !== null && deltaAlt !== null
                ? '<div class="delta-box"><span class="kv-label">Diferencia vs ' + esc(baseline.name) + '</span>' +
                  '<div class="' + (delta >= 0 ? 'accent-text' : 'danger-text') + '" style="font-weight:800">' + esc(formatPEN(delta, { signed: true })) + '/' + periodUnit + '</div>' +
                  '<div class="muted">' + esc(formatPEN(deltaAlt, { signed: true, decimals: isAnnual ? 2 : 0 })) + '/' + (isAnnual ? 'mes' : 'año') + '</div></div>'
                : '') +
            '</div>' +
          '</div>';

        const insights = DATA.insightsByMode[currentView] || [];
        document.getElementById("insights-container").innerHTML = insights.length
          ? insights.map(function (item) {
              return '<div class="insight ' + (item.kind === "warning" ? "insight-warn" : "insight-info") + '">' +
                '<div class="insight-title">' + esc(item.title) + '</div>' +
                '<p>' + esc(item.detail) + '</p></div>';
            }).join("")
          : '<p class="muted">No se detectaron alertas estructurales entre las ofertas comparadas.</p>';

        const ranked = list.slice().sort(function (a, b) {
          return realByMode(b.calc, currentView) - realByMode(a.calc, currentView);
        });
        document.getElementById("ranking-container").innerHTML = ranked.map(function (s, idx) {
          const real = realByMode(s.calc, currentView);
          const alt = isAnnual ? s.calc.realMonthlyWithCts : s.calc.realAnnualWithCts;
          const gEq = grossEquiv(s.calc, currentView);
          const keepPct = gEq > 0 ? Math.round((real / gEq) * 100) : 0;
          const d = s.id !== baseline.id ? real - baselineReal : null;
          const isWin = s.id === winner.id;
          const isBase = s.id === baseline.id;
          return '<article class="rank-card ' + (isWin ? 'rank-winner' : '') + '">' +
            '<div class="rank-head"><span class="rank-pos">#' + (idx + 1) + '</span><div class="rank-badges">' +
              (isWin ? '<span class="badge-accent">Mejor neto real</span>' : '') +
              (isBase ? '<span class="badge-neutral">Base</span>' : '') +
            '</div></div>' +
            '<h3 class="rank-name">' + esc(s.name) + '</h3>' +
            '<p class="rank-sub">' + esc(s.company || "Sin empresa") + ' · ' + esc(s.regimeShort) + ' · ' + esc(s.pensionShort) + '</p>' +
            '<div class="rank-money">' + esc(formatPEN(real)) + '<span>/' + periodUnit + '</span></div>' +
            '<div class="rank-annual">' + esc(isAnnual ? formatPEN(alt) + '/mes' : formatPEN(alt, { decimals: 0 }) + '/año') +
              (d !== null ? ' · <strong class="' + (d >= 0 ? 'accent-text' : 'danger-text') + '">' + esc(formatPEN(d, { signed: true })) + periodShort + ' vs base</strong>' : '') +
            '</div>' +
            '<dl class="rank-stats">' +
              '<div><dt>Bruto mensual</dt><dd>' + esc(formatPEN(s.grossMonthly, { decimals: 0 })) + '</dd></div>' +
              '<div><dt>Retención real</dt><dd>' + keepPct + '% del bruto total</dd></div>' +
              '<div><dt>Gastos / ' + periodUnit + '</dt><dd class="warn-text">-' + esc(formatPEN(expByMode(s.calc, currentView))) + '</dd></div>' +
              '<div><dt>Vacaciones</dt><dd>' + (s.calc.vacationDays > 0 ? s.calc.vacationDays + ' días/año' : 'No aplica') + '</dd></div>' +
              '<div><dt>Salud</dt><dd>' + esc(s.healthShort) + '</dd></div>' +
              '<div><dt>Carga trib./pens.</dt><dd>' + s.calc.taxesAndPensionSharePct.toFixed(1) + '%</dd></div>' +
            '</dl></article>';
        }).join("");

        const maxG = Math.max.apply(null, [1].concat(list.map(function (s) { return grossEquiv(s.calc, currentView); })));
        document.getElementById("bars-container").innerHTML = list.map(function (s) {
          const gEq = grossEquiv(s.calc, currentView);
          const net = netByMode(s.calc, currentView);
          const realRaw = realByMode(s.calc, currentView);
          const realClamped = Math.max(0, realRaw);
          const exp = Math.min(expByMode(s.calc, currentView), Math.max(0, net));
          const barPct = Math.max(4, (gEq / maxG) * 100);
          const realPct = gEq > 0 ? (realClamped / gEq) * 100 : 0;
          const expPct = gEq > 0 ? (exp / gEq) * 100 : 0;
          const dedPct = Math.max(0, 100 - realPct - expPct);
          return '<div class="bar-item">' +
            '<div class="bar-top"><span><strong>' + esc(s.name) + '</strong> <span class="muted">(Bruto ' + esc(formatPEN(s.grossMonthly, { decimals: 0 })) + '/m)</span></span>' +
            '<strong class="' + (realRaw >= 0 ? 'accent-text' : 'danger-text') + '">' + esc(formatPEN(realRaw)) + ' real/' + periodUnit + ' (' + Math.round(realPct) + '%)</strong></div>' +
            '<div class="bar-track"><div class="bar-fill" style="width:' + barPct.toFixed(2) + '%">' +
              '<div class="seg-real" style="width:' + realPct.toFixed(2) + '%"></div>' +
              '<div class="seg-exp" style="width:' + expPct.toFixed(2) + '%"></div>' +
              '<div class="seg-ded" style="width:' + dedPct.toFixed(2) + '%"></div>' +
            '</div></div></div>';
        }).join("");

        const hasBonus = list.some(function (s) { return s.annualBonus > 0; });
        const hasAdjustments = list.some(function (s) { return (s.calc.adjustmentItems || []).length > 0; });
        function row(label, cells, cls) {
          return '<tr class="' + (cls || '') + '"><td>' + label + '</td>' +
            cells.map(function (c) { return '<td class="num">' + c + '</td>'; }).join('') + '</tr>';
        }
        const ths = list.map(function (s) {
          return '<th class="num"><div>' + esc(s.name) + '</div><div class="th-sub">' + esc(s.regimeShort) + ' · ' + esc(s.pensionShort) + '</div></th>';
        }).join("");
        const rows = [
          row("Sueldo bruto mensual", list.map(function (s) { return '<strong>' + esc(formatPEN(s.grossMonthly)) + '</strong>'; })),
          row("Asignación familiar", list.map(function (s) { return s.calc.familyAllowanceMonthly > 0 ? '+' + esc(formatPEN(s.calc.familyAllowanceMonthly)) : '—'; })),
          hasBonus ? row("Bono anual / utilidades", list.map(function (s) { return s.annualBonus > 0 ? '+' + esc(formatPEN(s.annualBonus)) : '—'; })) : "",
          row("Pensión mensual (ONP/AFP)", list.map(function (s) { return s.calc.pensionTotalMonthly > 0 ? '<span class="danger-text">-' + esc(formatPEN(s.calc.pensionTotalMonthly)) + '</span>' : '—'; })),
          row("IR 5ta / 4ta (promedio mensual)", list.map(function (s) { return s.calc.monthlyIncomeTax > 0 ? '<span class="danger-text">-' + esc(formatPEN(s.calc.monthlyIncomeTax)) + '</span>' : 'S/ 0.00'; })),
          row("Copago EPS mensual", list.map(function (s) { return s.calc.epsCopayMonthly > 0 ? '<span class="danger-text">-' + esc(formatPEN(s.calc.epsCopayMonthly)) + '</span>' : '—'; })),
          hasAdjustments ? row("Otros beneficios / ajustes / mes", list.map(function (s) {
            const items = s.calc.adjustmentItems || [];
            if (items.length === 0) return '—';
            const cls = s.calc.monthlyAdjustmentsNet > 0 ? 'accent-text' : s.calc.monthlyAdjustmentsNet < 0 ? 'danger-text' : '';
            const total = '<strong class="' + cls + '">' + esc(formatPEN(s.calc.monthlyAdjustmentsNet, { signed: true })) + '</strong>';
            const sub = items.map(function (item) {
              const hasF = /[+\\-*/×÷()]/.test(item.adjustment.expression);
              return '<div class="cell-sub">' + esc(item.adjustment.label) + ': ' + esc(formatPEN(item.signedMonthly, { signed: true })) +
                (hasF ? ' <code class="formula">' + esc(prettyExpr(item.adjustment.expression)) + '</code>' : '') + '</div>';
            }).join("");
            return total + sub;
          })) : "",
          row("<strong>Neto en mes normal</strong>", list.map(function (s) { return '<strong>' + esc(formatPEN(s.calc.regularMonthlyNet)) + '</strong>'; }), "subtotal-row"),
          row("Gratificaciones + Bonif. (anual)", list.map(function (s) {
            const t = s.calc.gratificationAnnualTotal + s.calc.gratificationBonusAnnualTotal;
            return t > 0 ? '<span class="accent-text">+' + esc(formatPEN(t)) + '</span>' : '—';
          })),
          row("CTS anual (inafecta)", list.map(function (s) { return s.calc.ctsAnnualTotal > 0 ? '<span class="accent-text">+' + esc(formatPEN(s.calc.ctsAnnualTotal)) + '</span>' : '—'; })),
          row("<strong>" + esc(VIEW_LABELS[currentView].netRow) + "</strong>", list.map(function (s) { return '<strong>' + esc(formatPEN(netByMode(s.calc, currentView))) + '</strong>'; }), "subtotal-row"),
          row('<strong class="warn-text">Gastos asociados / ' + periodUnit + '</strong>', list.map(function (s) {
            const expTotal = expByMode(s.calc, currentView);
            const total = expTotal > 0 ? '<strong class="warn-text">-' + esc(formatPEN(expTotal)) + '</strong>' : 'S/ 0.00';
            const sub = (s.calc.expenseItems || []).map(function (item) {
              const hasF = /[+\\-*/×÷()]/.test(item.expense.expression);
              return '<div class="cell-sub">' + esc(item.expense.label) + ': ' + esc(formatPEN(isAnnual ? item.annualEquivalent : item.monthlyEquivalent)) +
                (hasF ? ' <code class="formula">' + esc(prettyExpr(item.expense.expression)) + '</code>' : '') + '</div>';
            }).join("");
            return total + sub;
          })),
          row("Vacaciones anuales / Salud", list.map(function (s) { return (s.calc.vacationDays > 0 ? s.calc.vacationDays + ' días' : 'Sin vac.') + ' · ' + esc(s.healthShort); })),
          row('<strong class="accent-dark">SUELDO REAL / ' + (isAnnual ? 'AÑO' : 'MES') + '</strong>', list.map(function (s) {
            const val = realByMode(s.calc, currentView);
            const alt = isAnnual ? s.calc.realMonthlyWithCts : s.calc.realAnnualWithCts;
            const d = s.id !== baseline.id ? val - baselineReal : null;
            return '<div class="' + (val >= 0 ? 'accent-text' : 'danger-text') + '" style="font-size:14px;font-weight:800">' + esc(formatPEN(val)) + '</div>' +
              '<div class="cell-sub">' + esc(isAnnual ? formatPEN(alt) + '/mes' : formatPEN(alt, { decimals: 0 }) + '/año') + '</div>' +
              (d !== null ? '<div class="cell-sub ' + (d >= 0 ? 'accent-text' : 'danger-text') + '" style="font-weight:700">' + esc(formatPEN(d, { signed: true })) + periodShort + ' vs base</div>' : '');
          }), "final-row")
        ].join("");

        document.getElementById("comparison-table-container").innerHTML =
          '<div class="table-wrap"><table class="data-table"><thead><tr><th>Concepto</th>' + ths + '</tr></thead><tbody>' + rows + '</tbody></table></div>';
      }

      document.querySelectorAll("#view-mode-switch .seg-btn").forEach(function (btn) {
        btn.addEventListener("click", function () {
          currentView = btn.getAttribute("data-view") === "annual" ? "annual" : "monthly";
          document.querySelectorAll("#view-mode-switch .seg-btn").forEach(function (b) {
            b.classList.toggle("active", b === btn);
          });
          renderAll();
        });
      });

      const baseSelect = document.getElementById("baseline-select");
      if (baseSelect) {
        baseSelect.addEventListener("change", function () {
          currentBaselineId = baseSelect.value;
          renderAll();
        });
      }

      document.querySelectorAll("[data-expense-filter]").forEach(function (chip) {
        chip.addEventListener("click", function () {
          const target = chip.getAttribute("data-expense-filter");
          document.querySelectorAll("[data-expense-filter]").forEach(function (c) {
            c.classList.toggle("active", c === chip);
          });
          document.querySelectorAll("#expense-table tbody tr").forEach(function (tr) {
            const id = tr.getAttribute("data-offer-id");
            tr.style.display = target === "all" || id === target ? "" : "none";
          });
        });
      });

      function updateScores() {
        const totals = {};
        document.querySelectorAll("[data-score-offer]").forEach(function (sel) {
          const id = sel.getAttribute("data-score-offer");
          totals[id] = (totals[id] || 0) + Number(sel.value || 0);
        });
        document.querySelectorAll("[data-score-total]").forEach(function (el) {
          const id = el.getAttribute("data-score-total");
          if (id && Object.prototype.hasOwnProperty.call(totals, id)) {
            el.textContent = totals[id] + " / 25";
          }
        });
      }
      document.querySelectorAll("[data-score-offer]").forEach(function (sel) {
        sel.addEventListener("change", updateScores);
      });
    })();
  </script>
</body>
</html>`;
}
