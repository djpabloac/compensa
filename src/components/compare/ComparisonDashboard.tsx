import { useState } from "react";
import {
  mdiAlertOutline,
  mdiAutoFix,
  mdiCalculatorVariantOutline,
  mdiChevronDown,
  mdiChevronUp,
  mdiHelpCircleOutline,
  mdiPencilOutline,
  mdiStar,
  mdiTrophyOutline,
} from "@mdi/js";
import { REGIME_META } from "@/domain/peru-defaults";
import { formatExpressionPretty } from "@/domain/math-amount";
import { formatPEN } from "@/domain/format";
import {
  getExpensesAmountByMode,
  getGrossAmountByMode,
  getNetSalaryAmountByMode,
  getRealAmountByMode,
} from "@/domain/calculator";
import { MdiIcon } from "@/components/ui/MdiIcon";
import type {
  AfpProvider,
  ComparisonViewMode,
  OfferScenario,
  ScenarioCalculation,
} from "@/domain/types";

const AFP_SHORT_NAMES: Record<AfpProvider, string> = {
  habitat: "Habitat",
  integra: "Integra",
  prima: "Prima",
  profuturo: "Profuturo",
};

interface ComparisonBaseProps {
  scenarios: OfferScenario[];
  calculations: Record<string, ScenarioCalculation>;
  viewMode: ComparisonViewMode;
  winnerId: string | null;
}

interface VerdictBannerProps extends ComparisonBaseProps {
  onEditOffers?: () => void;
  onLoadSamples?: () => void;
}

interface ComparisonDetailsProps extends ComparisonBaseProps {
  onSetBaseline?: (id: string) => void;
}

const VIEW_MODE_LABELS: Record<ComparisonViewMode, string> = {
  monthly: "Incluye grati y CTS repartidos al mes, menos descuentos y gastos",
  annual: "Total al año con grati y CTS, menos descuentos y gastos",
};

function shortBaselineLabel(name: string | undefined): string {
  const clean = (name ?? "").trim();
  if (!clean) return "base";
  return clean.length > 18 ? `${clean.slice(0, 17)}…` : clean;
}

export function VerdictBanner({
  scenarios,
  calculations,
  viewMode,
  winnerId,
  onEditOffers,
  onLoadSamples,
}: VerdictBannerProps) {
  const [showWhatIsReal, setShowWhatIsReal] = useState(false);
  const baselineScenario = scenarios.find((s) => s.isBaseline) ?? scenarios[0];
  const baselineCalc = baselineScenario ? calculations[baselineScenario.id] : null;
  const winnerScenario = scenarios.find((s) => s.id === winnerId) ?? scenarios[0];
  const winnerCalc = winnerScenario ? calculations[winnerScenario.id] : null;

  if (!winnerScenario || !winnerCalc) return null;

  const hasAnySalary = scenarios.some((s) => s.grossMonthly > 0);
  if (!hasAnySalary) {
    return (
      <section className="rounded-2xl border border-[#0F766E]/25 bg-gradient-to-br from-white via-white to-[#CCFBF1]/30 p-3.5 sm:p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#CCFBF1] px-2.5 py-0.5 text-[11px] font-bold text-[#115E59]">
            <MdiIcon path={mdiTrophyOutline} className="h-3.5 w-3.5" />
            Compara tus trabajos en 3 pasos
          </div>
          <p className="text-sm font-bold text-[#0F172A]">
            Escribe cuánto te ofrecen al mes y descubre qué opción te deja más plata libre.
          </p>
          <p className="text-xs text-[#64748B]">
            1. Ingresa el sueldo bruto · 2. Elige tu contrato y pensión · 3. Suma gastos si quieres (pasajes, almuerzos).
          </p>
        </div>
        <div className="grid grid-cols-1 sm:flex items-center gap-2 w-full sm:w-auto shrink-0">
          {onLoadSamples && (
            <button
              type="button"
              onClick={onLoadSamples}
              className="inline-flex items-center justify-center gap-1.5 h-10 sm:h-9 rounded-xl border border-[#0F766E]/35 bg-white px-3.5 text-xs font-bold text-[#0F766E] hover:bg-[#F0FDFA] cursor-pointer"
            >
              <MdiIcon path={mdiAutoFix} className="h-3.5 w-3.5" />
              Ver ejemplo primero
            </button>
          )}
          {onEditOffers && (
            <button
              type="button"
              onClick={onEditOffers}
              className="md:hidden inline-flex items-center justify-center gap-1.5 h-10 rounded-xl bg-[#0F766E] px-4 text-xs font-bold text-white hover:bg-[#115E59] cursor-pointer"
            >
              <MdiIcon path={mdiPencilOutline} className="h-3.5 w-3.5" />
              Ingresar mis sueldos
            </button>
          )}
        </div>
      </section>
    );
  }

  const isAnnual = viewMode === "annual";
  const periodUnit = isAnnual ? "año" : "mes";
  const periodShort = isAnnual ? "/año" : "/m";

  const winnerReal = getRealAmountByMode(winnerCalc, viewMode);
  const baselineReal = baselineCalc ? getRealAmountByMode(baselineCalc, viewMode) : null;
  const winnerDeltaVsBaseline =
    baselineReal !== null && winnerScenario.id !== baselineScenario?.id
      ? winnerReal - baselineReal
      : null;
  const winnerDeltaAlt =
    baselineCalc && winnerScenario.id !== baselineScenario?.id
      ? isAnnual
        ? winnerCalc.realMonthlyWithCts - baselineCalc.realMonthlyWithCts
        : winnerCalc.realAnnualWithCts - baselineCalc.realAnnualWithCts
      : null;

  // Detecta la trampa clásica del bruto: una oferta con bruto mayor que el ganador pero menor neto real
  const higherGrossTrap = scenarios.find((s) => {
    const c = calculations[s.id];
    if (!c || s.id === winnerScenario.id) return false;
    return (
      s.grossMonthly > winnerScenario.grossMonthly &&
      getRealAmountByMode(c, viewMode) < winnerReal
    );
  });
  const trapCalc = higherGrossTrap ? calculations[higherGrossTrap.id] : null;

  return (
    <section className="rounded-2xl border border-[#0F766E]/25 bg-gradient-to-br from-white via-white to-[#CCFBF1]/35 p-3.5 sm:p-5 shadow-2xs">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#CCFBF1] px-2.5 py-0.5 text-[11px] font-bold text-[#115E59]">
              <MdiIcon path={mdiTrophyOutline} className="h-3.5 w-3.5" />
              Mejor opción ({scenarios.length} comparadas)
            </span>
            <button
              type="button"
              onClick={() => setShowWhatIsReal((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F766E] hover:underline cursor-pointer"
            >
              <MdiIcon path={mdiHelpCircleOutline} className="h-3.5 w-3.5" />
              ¿Qué es el sueldo real?
            </button>
          </div>
          <h2 className="text-lg sm:text-xl font-extrabold text-[#0F172A] line-clamp-2 sm:truncate">
            {winnerScenario.name}
            {winnerScenario.company ? (
              <span className="font-medium text-[#64748B]"> · {winnerScenario.company}</span>
            ) : null}
          </h2>
          <p className="text-xs text-[#475569]">{VIEW_MODE_LABELS[viewMode]}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3 sm:gap-5 shrink-0">
          <div>
            <span className="block text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">
              Te queda libre / {periodUnit}
            </span>
            <span className="text-2xl sm:text-3xl font-extrabold text-[#0F766E] tabular-nums leading-none">
              {formatPEN(winnerReal)}
            </span>
          </div>

          {winnerDeltaVsBaseline !== null && winnerDeltaAlt !== null && baselineScenario && (
            <div className="rounded-xl bg-white border border-[#E2E6EE] px-3 py-1.5">
              <span className="block text-[11px] text-[#64748B]">
                vs {shortBaselineLabel(baselineScenario.name)}
              </span>
              <span
                className={`text-xs sm:text-sm font-bold tabular-nums ${
                  winnerDeltaVsBaseline >= 0 ? "text-[#0F766E]" : "text-[#DC2626]"
                }`}
              >
                {formatPEN(winnerDeltaVsBaseline, { signed: true })}
                {periodShort} (
                {formatPEN(winnerDeltaAlt, { signed: true, decimals: isAnnual ? 2 : 0 })}
                {isAnnual ? "/m" : "/año"})
              </span>
            </div>
          )}

          {onEditOffers && (
            <button
              type="button"
              onClick={onEditOffers}
              className="md:hidden w-full sm:w-auto h-10 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0F766E] px-3.5 text-xs font-bold text-white hover:bg-[#115E59] cursor-pointer"
            >
              <MdiIcon path={mdiPencilOutline} className="h-3.5 w-3.5" />
              Editar ofertas
            </button>
          )}
        </div>
      </div>

      {showWhatIsReal && (
        <div className="mt-3 rounded-xl border border-[#99F6E4] bg-white/90 px-3.5 py-2.5 text-xs text-[#134E4A] leading-relaxed">
          <strong>Sueldo real disponible</strong> es la plata que te queda realmente libre:{" "}
          <span className="font-semibold">
            tu sueldo bruto + gratificaciones y CTS repartidos al mes − impuestos y pensión − los
            gastos propios de ese trabajo
          </span>{" "}
          (pasajes, almuerzos, alquiler extra, etc.). Así comparas manzanas con manzanas entre
          planilla, MYPE y honorarios.
        </div>
      )}

      {higherGrossTrap && trapCalc && (
        <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2 text-xs text-[#92400E]">
          <MdiIcon path={mdiAlertOutline} className="h-4 w-4 shrink-0 mt-0.5 text-[#D97706]" />
          <p>
            <strong>Cuidado con el bruto:</strong>{" "}
            <span className="font-semibold">{higherGrossTrap.name}</span> ofrece{" "}
            <strong className="tabular-nums">
              {formatPEN(higherGrossTrap.grossMonthly - winnerScenario.grossMonthly, {
                signed: true,
                decimals: 0,
              })}
            </strong>{" "}
            más de sueldo bruto mensual, pero termina dejándote{" "}
            <strong className="tabular-nums">
              {formatPEN(winnerReal - getRealAmountByMode(trapCalc, viewMode))}/{periodUnit} menos
            </strong>{" "}
            en sueldo real al descontar régimen, impuestos y gastos asociados.
          </p>
        </div>
      )}
    </section>
  );
}

export function ComparisonDetails({
  scenarios,
  calculations,
  viewMode,
  onSetBaseline,
}: ComparisonDetailsProps) {
  const [showFullTable, setShowFullTable] = useState(false);
  const baselineScenario = scenarios.find((s) => s.isBaseline) ?? scenarios[0];
  const baselineCalc = baselineScenario ? calculations[baselineScenario.id] : null;
  const baselineLabel = shortBaselineLabel(baselineScenario?.name);
  const hasAnyAdjustments = scenarios.some(
    (s) => (calculations[s.id]?.adjustmentItems.length ?? 0) > 0,
  );

  if (scenarios.length === 0 || !scenarios.some((s) => s.grossMonthly > 0)) return null;

  const isAnnual = viewMode === "annual";
  const periodUnit = isAnnual ? "año" : "mes";
  const periodShort = isAnnual ? "/año" : "/m";

  const hasAnyBonus = scenarios.some((s) => s.annualBonus > 0);
  const maxGrossEquiv = Math.max(
    1,
    ...scenarios.map((s) => {
      const c = calculations[s.id];
      if (!c) return 0;
      return getGrossAmountByMode(c, viewMode);
    }),
  );

  return (
    <section className="space-y-3 sm:space-y-4">
      {/* Gráfico comparativo horizontal (Bruto vs Deducciones vs Gastos vs Sueldo Real) */}
      <div className="rounded-2xl border border-[#E2E6EE] bg-white p-3.5 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-sm font-bold text-[#0F172A]">
              A dónde se va cada sol de tu sueldo
            </h3>
            <p className="text-xs text-[#64748B]">
              Proporción {isAnnual ? "anual" : "mensual equivalente"} con los beneficios de cada régimen
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-[#475569]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-[#0F766E]" />
              Te queda libre
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-[#F59E0B]" />
              Gastos del trabajo
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-[#CBD5E1]" />
              Descuentos de ley
            </span>
          </div>
        </div>

        <div className="space-y-3.5">
          {scenarios.map((scenario) => {
            const c = calculations[scenario.id];
            if (!c) return null;
            const grossEquiv = getGrossAmountByMode(c, viewMode);
            const netSalary = getNetSalaryAmountByMode(c, viewMode);
            const realAmount = getRealAmountByMode(c, viewMode);
            const realClamped = Math.max(0, realAmount);
            const expensesAmount = getExpensesAmountByMode(c, viewMode);
            const deductions = Math.max(0, grossEquiv - netSalary);
            const expenses = Math.min(expensesAmount, Math.max(0, netSalary));

            const totalBarPct = grossEquiv > 0 ? Math.max(4, (grossEquiv / maxGrossEquiv) * 100) : 0;
            const realPct = grossEquiv > 0 ? (realClamped / grossEquiv) * 100 : 0;
            const expPct = grossEquiv > 0 ? (expenses / grossEquiv) * 100 : 0;
            const dedPct = grossEquiv > 0 ? Math.max(0, 100 - realPct - expPct) : 0;

            return (
              <div key={scenario.id} className="space-y-1">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <div className="min-w-0 flex flex-col sm:flex-row sm:items-baseline sm:gap-1.5">
                    <span className="font-bold text-[#0F172A] truncate">{scenario.name}</span>
                    <span className="text-[11px] text-[#64748B] shrink-0">
                      Bruto {formatPEN(scenario.grossMonthly, { decimals: 0 })}/m
                    </span>
                  </div>
                  <span className="font-extrabold text-[#0F766E] tabular-nums shrink-0">
                    {formatPEN(realAmount)} libre/{periodUnit}
                  </span>
                </div>

                <div className="w-full h-5 rounded-lg bg-[#F1F5F9] overflow-hidden">
                  <div
                    className="h-full flex rounded-lg overflow-hidden transition-all duration-300"
                    style={{ width: `${totalBarPct}%` }}
                  >
                    <div
                      className="h-full bg-[#0F766E]"
                      style={{ width: `${realPct}%` }}
                      title={`Sueldo real: ${formatPEN(realAmount)}`}
                    />
                    <div
                      className="h-full bg-[#F59E0B]"
                      style={{ width: `${expPct}%` }}
                      title={`Gastos asociados: ${formatPEN(expensesAmount)}`}
                    />
                    <div
                      className="h-full bg-[#CBD5E1]"
                      style={{ width: `${dedPct}%` }}
                      title={`Impuestos, pensión y EPS: ${formatPEN(deductions)}`}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Tabla comparativa: vista resumida por defecto + desglose completo en 1 toque */}
      <div className="rounded-2xl border border-[#E2E6EE] bg-white overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#EEF1F5] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#0F172A]">Comparativa lado a lado</h3>
            <p className="text-xs text-[#64748B]">
              {showFullTable
                ? "Desglose completo de impuestos, pensión, beneficios y gastos"
                : "Resumen con los números clave para decidir rápido"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="md:hidden text-[11px] font-semibold text-[#0F766E]">Desliza ↔</span>
            <button
              type="button"
              onClick={() => setShowFullTable((v) => !v)}
              className="inline-flex items-center gap-1 rounded-xl border border-[#CBD2DF] bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#334155] hover:border-[#0F766E] hover:text-[#0F766E] cursor-pointer"
            >
              <span>{showFullTable ? "Ver resumen" : "Ver detalle completo"}</span>
              <MdiIcon
                path={showFullTable ? mdiChevronUp : mdiChevronDown}
                className="h-4 w-4"
              />
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[460px] sm:min-w-[560px]">
            <thead>
              <tr className="border-b border-[#E2E6EE] bg-[#F8FAFC] text-xs">
                <th className="py-3 px-3 sm:px-4 font-bold text-[#475569] w-32 sm:w-48 max-w-[132px] sm:max-w-none sticky left-0 bg-[#F8FAFC] z-10 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.06)]">
                  Concepto
                </th>
                {scenarios.map((s) => (
                  <th key={s.id} className="py-3 px-3.5 sm:px-4 font-bold text-[#0F172A] align-top">
                    <div className="flex flex-col gap-0.5">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate max-w-[140px] sm:max-w-[160px]">{s.name}</span>
                        {s.isBaseline ? (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-[#EEF1F5] px-1.5 py-0.5 text-[10px] font-semibold text-[#334155] shrink-0">
                            <MdiIcon path={mdiStar} className="h-2.5 w-2.5 text-[#334155]" />
                            Base
                          </span>
                        ) : (
                          onSetBaseline && (
                            <button
                              type="button"
                              onClick={() => onSetBaseline(s.id)}
                              className="text-[10px] font-semibold text-[#0F766E] hover:underline py-1 px-1.5 -mx-1.5 rounded-md shrink-0 cursor-pointer"
                            >
                              Usar base
                            </button>
                          )
                        )}
                      </div>
                      <span className="text-[11px] font-medium text-[#64748B]">
                        {REGIME_META[s.regime].shortLabel} ·{" "}
                        {s.pensionSystem === "onp"
                          ? "ONP"
                          : s.pensionSystem === "afp"
                            ? `AFP ${AFP_SHORT_NAMES[s.afpProvider] ?? ""}${s.afpCommissionType === "flujo" ? " (flujo)" : ""}`
                            : "Sin pensión"}
                      </span>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y divide-[#EEF1F5] text-xs">
              <tr>
                <td className="py-2.5 px-3 sm:px-4 font-medium text-[#475569] w-32 sm:w-48 max-w-[132px] sm:max-w-none sticky left-0 bg-white shadow-[2px_0_6px_-2px_rgba(15,23,42,0.06)]">
                  Sueldo ofrecido (bruto/m)
                </td>
                {scenarios.map((s) => (
                  <td key={s.id} className="py-2.5 px-3.5 sm:px-4 font-semibold tabular-nums">
                    {formatPEN(s.grossMonthly)}
                  </td>
                ))}
              </tr>

              {!showFullTable && (
                <tr>
                  <td className="py-2.5 px-3 sm:px-4 font-medium text-[#475569] w-32 sm:w-48 max-w-[132px] sm:max-w-none sticky left-0 bg-white shadow-[2px_0_6px_-2px_rgba(15,23,42,0.06)]">
                    Pago mes normal (boleta)
                  </td>
                  {scenarios.map((s) => (
                    <td key={s.id} className="py-2.5 px-3.5 sm:px-4 font-semibold tabular-nums text-[#0F172A]">
                      {formatPEN(calculations[s.id].regularMonthlyNet)}
                    </td>
                  ))}
                </tr>
              )}

              {showFullTable && (
                <>
                  <tr>
                    <td className="py-2.5 px-3 sm:px-4 font-medium text-[#475569] w-32 sm:w-48 max-w-[132px] sm:max-w-none sticky left-0 bg-white shadow-[2px_0_6px_-2px_rgba(15,23,42,0.06)]">
                      Asignación familiar
                    </td>
                    {scenarios.map((s) => (
                      <td key={s.id} className="py-2.5 px-3.5 sm:px-4 tabular-nums text-[#334155]">
                        {calculations[s.id].familyAllowanceMonthly > 0
                          ? `+${formatPEN(calculations[s.id].familyAllowanceMonthly)}`
                          : "—"}
                      </td>
                    ))}
                  </tr>

                  {hasAnyBonus && (
                    <tr>
                      <td className="py-2.5 px-3 sm:px-4 font-medium text-[#475569] w-32 sm:w-48 max-w-[132px] sm:max-w-none sticky left-0 bg-white shadow-[2px_0_6px_-2px_rgba(15,23,42,0.06)]">
                        Bono anual / utilidades
                      </td>
                      {scenarios.map((s) => (
                        <td key={s.id} className="py-2.5 px-3.5 sm:px-4 tabular-nums text-[#0F766E]">
                          {s.annualBonus > 0 ? `+${formatPEN(s.annualBonus)}` : "—"}
                        </td>
                      ))}
                    </tr>
                  )}

                  <tr>
                    <td className="py-2.5 px-3 sm:px-4 font-medium text-[#475569] w-32 sm:w-48 max-w-[132px] sm:max-w-none sticky left-0 bg-white shadow-[2px_0_6px_-2px_rgba(15,23,42,0.06)]">
                      Pensión mensual (ONP/AFP)
                    </td>
                    {scenarios.map((s) => (
                      <td key={s.id} className="py-2.5 px-3.5 sm:px-4 tabular-nums text-[#DC2626]">
                        {calculations[s.id].pensionTotalMonthly > 0
                          ? `-${formatPEN(calculations[s.id].pensionTotalMonthly)}`
                          : "—"}
                      </td>
                    ))}
                  </tr>

                  <tr>
                    <td className="py-2.5 px-3 sm:px-4 font-medium text-[#475569] w-32 sm:w-48 max-w-[132px] sm:max-w-none sticky left-0 bg-white shadow-[2px_0_6px_-2px_rgba(15,23,42,0.06)]">
                      Impuesto a la renta (prom./m)
                    </td>
                    {scenarios.map((s) => (
                      <td key={s.id} className="py-2.5 px-3.5 sm:px-4 tabular-nums text-[#DC2626]">
                        {calculations[s.id].monthlyIncomeTax > 0
                          ? `-${formatPEN(calculations[s.id].monthlyIncomeTax)}`
                          : "S/ 0.00"}
                      </td>
                    ))}
                  </tr>

                  <tr>
                    <td className="py-2.5 px-3 sm:px-4 font-medium text-[#475569] w-32 sm:w-48 max-w-[132px] sm:max-w-none sticky left-0 bg-white shadow-[2px_0_6px_-2px_rgba(15,23,42,0.06)]">
                      Copago EPS mensual
                    </td>
                    {scenarios.map((s) => (
                      <td key={s.id} className="py-2.5 px-3.5 sm:px-4 tabular-nums text-[#DC2626]">
                        {calculations[s.id].epsCopayMonthly > 0
                          ? `-${formatPEN(calculations[s.id].epsCopayMonthly)}`
                          : "—"}
                      </td>
                    ))}
                  </tr>

                  {hasAnyAdjustments && (
                    <tr>
                      <td className="py-3 px-3 sm:px-4 font-semibold text-[#0F766E] align-top w-32 sm:w-48 max-w-[132px] sm:max-w-none sticky left-0 bg-white shadow-[2px_0_6px_-2px_rgba(15,23,42,0.06)]">
                        Otros beneficios / ajustes / mes
                      </td>
                      {scenarios.map((s) => {
                        const c = calculations[s.id];
                        return (
                          <td key={s.id} className="py-3 px-3.5 sm:px-4 align-top">
                            <div
                              className={`font-bold tabular-nums ${
                                c.monthlyAdjustmentsNet > 0
                                  ? "text-[#0F766E]"
                                  : c.monthlyAdjustmentsNet < 0
                                    ? "text-[#DC2626]"
                                    : "text-[#64748B]"
                              }`}
                            >
                              {c.adjustmentItems.length > 0
                                ? formatPEN(c.monthlyAdjustmentsNet, { signed: true })
                                : "—"}
                            </div>
                            {c.adjustmentItems.length > 0 && (
                              <ul className="mt-1.5 space-y-1">
                                {c.adjustmentItems.map((item) => {
                                  const hasFormula = /[+\-*/×÷()]/.test(item.adjustment.expression);
                                  return (
                                    <li
                                      key={item.adjustment.id}
                                      className="text-[11px] text-[#475569] leading-tight"
                                    >
                                      <span className="font-medium text-[#0F172A]">
                                        {item.adjustment.label}:
                                      </span>{" "}
                                      <span className="tabular-nums">
                                        {formatPEN(item.signedMonthly, { signed: true })}
                                      </span>
                                      {hasFormula && (
                                        <span className="inline-flex items-center gap-0.5 ml-1 font-mono text-[10px] text-[#115E59] bg-[#CCFBF1]/60 px-1 rounded">
                                          <MdiIcon
                                            path={mdiCalculatorVariantOutline}
                                            className="h-2.5 w-2.5"
                                          />
                                          {formatExpressionPretty(item.adjustment.expression)}
                                        </span>
                                      )}
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  )}

                  <tr className="bg-[#F8FAFC]">
                    <td className="py-2.5 px-3 sm:px-4 font-bold text-[#0F172A] w-32 sm:w-48 max-w-[132px] sm:max-w-none sticky left-0 bg-[#F8FAFC] shadow-[2px_0_6px_-2px_rgba(15,23,42,0.06)]">
                      Pago en un mes normal
                    </td>
                    {scenarios.map((s) => (
                      <td key={s.id} className="py-2.5 px-3.5 sm:px-4 font-bold tabular-nums text-[#0F172A]">
                        {formatPEN(calculations[s.id].regularMonthlyNet)}
                      </td>
                    ))}
                  </tr>

                  <tr>
                    <td className="py-2.5 px-3 sm:px-4 font-medium text-[#475569] w-32 sm:w-48 max-w-[132px] sm:max-w-none sticky left-0 bg-white shadow-[2px_0_6px_-2px_rgba(15,23,42,0.06)]">
                      Gratificaciones + bonif. (año)
                    </td>
                    {scenarios.map((s) => {
                      const total =
                        calculations[s.id].gratificationAnnualTotal +
                        calculations[s.id].gratificationBonusAnnualTotal;
                      return (
                        <td key={s.id} className="py-2.5 px-3.5 sm:px-4 tabular-nums text-[#0F766E]">
                          {total > 0 ? `+${formatPEN(total)}` : "—"}
                        </td>
                      );
                    })}
                  </tr>

                  <tr>
                    <td className="py-2.5 px-3 sm:px-4 font-medium text-[#475569] w-32 sm:w-48 max-w-[132px] sm:max-w-none sticky left-0 bg-white shadow-[2px_0_6px_-2px_rgba(15,23,42,0.06)]">
                      CTS anual (sin descuentos)
                    </td>
                    {scenarios.map((s) => (
                      <td key={s.id} className="py-2.5 px-3.5 sm:px-4 tabular-nums text-[#0F766E]">
                        {calculations[s.id].ctsAnnualTotal > 0
                          ? `+${formatPEN(calculations[s.id].ctsAnnualTotal)}`
                          : "—"}
                      </td>
                    ))}
                  </tr>
                </>
              )}

              <tr className="bg-[#F8FAFC]">
                <td className="py-2.5 px-3 sm:px-4 font-bold text-[#0F172A] w-32 sm:w-48 max-w-[132px] sm:max-w-none sticky left-0 bg-[#F8FAFC] shadow-[2px_0_6px_-2px_rgba(15,23,42,0.06)]">
                  Sueldo neto total ({isAnnual ? "anual" : "prom. / mes"})
                </td>
                {scenarios.map((s) => (
                  <td key={s.id} className="py-2.5 px-3.5 sm:px-4 font-bold tabular-nums text-[#0F172A]">
                    {formatPEN(getNetSalaryAmountByMode(calculations[s.id], viewMode))}
                  </td>
                ))}
              </tr>

              <tr>
                <td className="py-3 px-3 sm:px-4 font-semibold text-[#B45309] align-top w-32 sm:w-48 max-w-[132px] sm:max-w-none sticky left-0 bg-white shadow-[2px_0_6px_-2px_rgba(15,23,42,0.06)]">
                  Gastos del trabajo / {periodUnit}
                </td>
                {scenarios.map((s) => {
                  const c = calculations[s.id];
                  const expVal = getExpensesAmountByMode(c, viewMode);
                  return (
                    <td key={s.id} className="py-3 px-3.5 sm:px-4 align-top">
                      <div className="font-bold text-[#B45309] tabular-nums">
                        {expVal > 0 ? `-${formatPEN(expVal)}` : "S/ 0.00"}
                      </div>
                      {c.expenseItems.length > 0 && (
                        <ul className="mt-1.5 space-y-1">
                          {c.expenseItems.map((item) => {
                            const hasFormula = /[+\-*/×÷()]/.test(item.expense.expression);
                            return (
                              <li
                                key={item.expense.id}
                                className="text-[11px] text-[#475569] leading-tight"
                              >
                                <span className="font-medium text-[#0F172A]">
                                  {item.expense.label}:
                                </span>{" "}
                                <span className="tabular-nums">
                                  {formatPEN(isAnnual ? item.annualEquivalent : item.monthlyEquivalent)}
                                </span>
                                {hasFormula && (
                                  <span className="inline-flex items-center gap-0.5 ml-1 font-mono text-[10px] text-[#115E59] bg-[#CCFBF1]/60 px-1 rounded">
                                    <MdiIcon
                                      path={mdiCalculatorVariantOutline}
                                      className="h-2.5 w-2.5"
                                    />
                                    {formatExpressionPretty(item.expense.expression)}
                                  </span>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </td>
                  );
                })}
              </tr>

              {showFullTable && (
                <tr>
                  <td className="py-2.5 px-3 sm:px-4 font-medium text-[#475569] w-32 sm:w-48 max-w-[132px] sm:max-w-none sticky left-0 bg-white shadow-[2px_0_6px_-2px_rgba(15,23,42,0.06)]">
                    Vacaciones de ley
                  </td>
                  {scenarios.map((s) => (
                    <td key={s.id} className="py-2.5 px-3.5 sm:px-4 tabular-nums text-[#334155]">
                      {calculations[s.id].vacationDays > 0
                        ? `${calculations[s.id].vacationDays} días/año`
                        : "Sin vacaciones pagadas"}
                    </td>
                  ))}
                </tr>
              )}

              <tr className="bg-[#CCFBF1]/35">
                <td className="py-3.5 px-3 sm:px-4 font-extrabold text-[#115E59] w-32 sm:w-48 max-w-[132px] sm:max-w-none sticky left-0 bg-[#E6FAF5] shadow-[2px_0_6px_-2px_rgba(15,23,42,0.06)]">
                  TE QUEDA LIBRE / {isAnnual ? "AÑO" : "MES"}
                </td>
                {scenarios.map((s) => {
                  const c = calculations[s.id];
                  const val = getRealAmountByMode(c, viewMode);
                  const altVal = isAnnual ? c.realMonthlyWithCts : c.realAnnualWithCts;
                  const delta =
                    baselineCalc && !s.isBaseline
                      ? val - getRealAmountByMode(baselineCalc, viewMode)
                      : null;

                  return (
                    <td key={s.id} className="py-3.5 px-3.5 sm:px-4">
                      <div className="text-sm font-extrabold text-[#0F766E] tabular-nums">
                        {formatPEN(val)}
                      </div>
                      <div className="text-[11px] text-[#475569] tabular-nums">
                        {isAnnual
                          ? `${formatPEN(altVal)}/mes`
                          : `${formatPEN(altVal, { decimals: 0 })}/año`}
                      </div>
                      {delta !== null && (
                        <div
                          className={`mt-0.5 text-[11px] font-bold tabular-nums ${
                            delta >= 0 ? "text-[#0F766E]" : "text-[#DC2626]"
                          }`}
                        >
                          {formatPEN(delta, { signed: true })}
                          {periodShort} vs {baselineLabel}
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

export function ComparisonDashboard(
  props: VerdictBannerProps & { onSetBaseline?: (id: string) => void },
) {
  return (
    <div className="space-y-4">
      <VerdictBanner {...props} />
      <ComparisonDetails {...props} />
    </div>
  );
}
