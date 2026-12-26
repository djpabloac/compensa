import { mdiDeleteOutline, mdiPlus, mdiRestore } from "@mdi/js";
import { formatPEN } from "@/domain/format";
import { MdiIcon } from "@/components/ui/MdiIcon";
import type { AfpRateConfig, PeruTaxConfig, TaxBracket } from "@/domain/types";

interface PeruRulesPanelProps {
  config: PeruTaxConfig;
  isModified: boolean;
  onChange: (next: PeruTaxConfig) => void;
  onReset: () => void;
}

function PercentInput({
  label,
  value,
  onChange,
  helper,
}: {
  label: string;
  value: number;
  onChange: (nextDecimal: number) => void;
  helper?: string;
}) {
  return (
    <div>
      <label className="block text-xs font-semibold text-[#334155] mb-1">{label}</label>
      <div className="flex items-center gap-1.5 h-11 sm:h-10 rounded-xl border border-[#CBD2DF] bg-white px-3 focus-within:border-[#0F766E]">
        <input
          type="number"
          step="0.01"
          min={0}
          max={100}
          value={Number((value * 100).toFixed(4))}
          onChange={(e) => onChange(Math.max(0, (Number(e.target.value) || 0) / 100))}
          className="w-full bg-transparent text-base sm:text-sm font-bold text-[#0F172A] tabular-nums outline-none"
        />
        <span className="text-xs font-semibold text-[#64748B]">%</span>
      </div>
      {helper && <p className="mt-1 text-[11px] text-[#64748B]">{helper}</p>}
    </div>
  );
}

function NumberInput({
  label,
  value,
  prefix,
  step = 1,
  onChange,
  helper,
}: {
  label: string;
  value: number;
  prefix?: string;
  step?: number;
  onChange: (next: number) => void;
  helper?: string;
}) {
  return (
    <div>
      <label className="block text-xs font-semibold text-[#334155] mb-1">{label}</label>
      <div className="flex items-center gap-1.5 h-11 sm:h-10 rounded-xl border border-[#CBD2DF] bg-white px-3 focus-within:border-[#0F766E]">
        {prefix && <span className="text-xs font-semibold text-[#64748B]">{prefix}</span>}
        <input
          type="number"
          step={step}
          min={0}
          value={value}
          onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
          className="w-full bg-transparent text-base sm:text-sm font-bold text-[#0F172A] tabular-nums outline-none"
        />
      </div>
      {helper && <p className="mt-1 text-[11px] text-[#64748B]">{helper}</p>}
    </div>
  );
}

export function PeruRulesPanel({
  config,
  isModified,
  onChange,
  onReset,
}: PeruRulesPanelProps) {
  const updateField = <K extends keyof PeruTaxConfig>(key: K, value: PeruTaxConfig[K]) => {
    onChange({ ...config, [key]: value });
  };

  const updateAfp = (index: number, patch: Partial<AfpRateConfig>) => {
    const next = config.afps.map((item, idx) => (idx === index ? { ...item, ...patch } : item));
    updateField("afps", next);
  };

  const updateBracket = (index: number, patch: Partial<TaxBracket>) => {
    const next = config.taxBrackets.map((item, idx) =>
      idx === index ? { ...item, ...patch } : item,
    );
    updateField("taxBrackets", next);
  };

  const addBracket = () => {
    const lastFinite = [...config.taxBrackets]
      .reverse()
      .find((b) => b.upToUit !== null);
    const nextUit = lastFinite && lastFinite.upToUit !== null ? lastFinite.upToUit + 10 : 5;
    const withoutLast = config.taxBrackets.slice(0, -1);
    const last = config.taxBrackets[config.taxBrackets.length - 1];
    updateField("taxBrackets", [
      ...withoutLast,
      { upToUit: nextUit, rate: Math.max(0, Math.min(0.25, (last?.rate ?? 0.3) - 0.05)) },
      last ?? { upToUit: null, rate: 0.3 },
    ]);
  };

  const removeBracket = (index: number) => {
    if (config.taxBrackets.length <= 2) return;
    updateField(
      "taxBrackets",
      config.taxBrackets.filter((_, idx) => idx !== index),
    );
  };

  return (
    <section className="space-y-5">
      <div className="rounded-2xl border border-[#E2E6EE] bg-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-extrabold text-[#0F172A]">
              Parámetros tributarios y laborales de Perú
            </h2>
            {isModified ? (
              <span className="rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-[11px] font-bold text-[#92400E]">
                Personalizado
              </span>
            ) : (
              <span className="rounded-full bg-[#CCFBF1] px-2.5 py-0.5 text-[11px] font-bold text-[#115E59]">
                Oficial dic 2026
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-[#64748B]">
            Cualquier cambio se guarda en tu navegador y recalcula todas las ofertas en tiempo real.
          </p>
        </div>

        <button
          type="button"
          onClick={onReset}
          disabled={!isModified}
          className="inline-flex items-center justify-center gap-1.5 h-10 rounded-xl border border-[#CBD2DF] bg-white px-4 text-xs font-semibold text-[#334155] hover:bg-[#F6F7F9] disabled:opacity-45 disabled:cursor-not-allowed shrink-0 cursor-pointer"
        >
          <MdiIcon path={mdiRestore} className="h-3.5 w-3.5" />
          Restaurar Perú 2026
        </button>
      </div>

      {/* 1. Indicadores base */}
      <div className="rounded-2xl border border-[#E2E6EE] bg-white p-4 sm:p-5 space-y-4">
        <h3 className="text-sm font-bold text-[#0F172A]">1. Indicadores base y salud</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          <NumberInput
            label="UIT vigente"
            prefix="S/"
            step={50}
            value={config.uit}
            onChange={(v) => updateField("uit", v)}
            helper={`7 UIT = ${formatPEN(config.uit * config.fixedDeductionUit, { decimals: 0 })}`}
          />
          <NumberInput
            label="RMV (sueldo mínimo)"
            prefix="S/"
            step={10}
            value={config.rmv}
            onChange={(v) => updateField("rmv", v)}
            helper={`Asig. familiar = ${formatPEN(config.rmv * config.familyAllowanceRate)}`}
          />
          <PercentInput
            label="% Asignación familiar"
            value={config.familyAllowanceRate}
            onChange={(v) => updateField("familyAllowanceRate", v)}
            helper="Ley N.° 25129 (10 % RMV)"
          />
          <PercentInput
            label="EsSalud / Bonif. grati"
            value={config.essaludRate}
            onChange={(v) => updateField("essaludRate", v)}
            helper="Bonif. extraordinaria EsSalud"
          />
          <PercentInput
            label="Bonif. grati con EPS"
            value={config.epsBonusRate}
            onChange={(v) => updateField("epsBonusRate", v)}
            helper="Bonif. extraordinaria EPS"
          />
        </div>
      </div>

      {/* 2. Pensiones ONP y AFP */}
      <div className="rounded-2xl border border-[#E2E6EE] bg-white p-4 sm:p-5 space-y-4">
        <h3 className="text-sm font-bold text-[#0F172A]">2. Pensiones (ONP y AFP — SBS)</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <PercentInput
            label="ONP (tasa mensual)"
            value={config.onpRate}
            onChange={(v) => updateField("onpRate", v)}
          />
          <PercentInput
            label="AFP aporte obligatorio"
            value={config.afpMandatoryRate}
            onChange={(v) => updateField("afpMandatoryRate", v)}
          />
          <PercentInput
            label="AFP prima de seguro"
            value={config.afpInsuranceRate}
            onChange={(v) => updateField("afpInsuranceRate", v)}
            helper={`Tope seguro: ${formatPEN(config.afpMaxInsurableSalary * config.afpInsuranceRate)}/mes`}
          />
          <NumberInput
            label="Tope RMA (seguro AFP)"
            prefix="S/"
            step={10}
            value={config.afpMaxInsurableSalary}
            onChange={(v) => updateField("afpMaxInsurableSalary", v)}
            helper="Remuneración Máxima Asegurable"
          />
        </div>

        {/* Vista móvil en tarjetas para evitar scroll horizontal */}
        <div className="md:hidden space-y-2.5 pt-1">
          {config.afps.map((afp, idx) => (
            <div
              key={afp.id}
              className="rounded-xl border border-[#E2E6EE] bg-[#F9FAFB] p-3 space-y-2"
            >
              <p className="text-xs font-bold text-[#0F172A]">{afp.name}</p>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                    Flujo (%)
                  </label>
                  <div className="flex items-center gap-1 h-10 rounded-lg border border-[#CBD2DF] bg-white px-2.5 focus-within:border-[#0F766E]">
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={Number((afp.flowRate * 100).toFixed(4))}
                      onChange={(e) =>
                        updateAfp(idx, {
                          flowRate: Math.max(0, (Number(e.target.value) || 0) / 100),
                        })
                      }
                      aria-label={`Comisión flujo ${afp.name}`}
                      className="w-full bg-transparent text-base font-bold tabular-nums outline-none"
                    />
                    <span className="text-xs text-[#64748B]">%</span>
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                    Saldo anual (%)
                  </label>
                  <div className="flex items-center gap-1 h-10 rounded-lg border border-[#CBD2DF] bg-white px-2.5 focus-within:border-[#0F766E]">
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={Number((afp.balanceRate * 100).toFixed(4))}
                      onChange={(e) =>
                        updateAfp(idx, {
                          balanceRate: Math.max(0, (Number(e.target.value) || 0) / 100),
                        })
                      }
                      aria-label={`Comisión saldo ${afp.name}`}
                      className="w-full bg-transparent text-base font-bold tabular-nums outline-none"
                    />
                    <span className="text-xs text-[#64748B]">%</span>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Vista escritorio en tabla */}
        <div className="hidden md:block overflow-x-auto pt-2">
          <table className="w-full text-left border-collapse min-w-[420px] text-xs">
            <thead>
              <tr className="border-b border-[#E2E6EE] text-[#64748B]">
                <th className="py-2 pr-3 font-semibold">AFP</th>
                <th className="py-2 px-3 font-semibold">Comisión Flujo (%)</th>
                <th className="py-2 pl-3 font-semibold">Comisión Anual Saldo (% ref.)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF1F5]">
              {config.afps.map((afp, idx) => (
                <tr key={afp.id}>
                  <td className="py-2 pr-3 font-semibold text-[#0F172A]">{afp.name}</td>
                  <td className="py-2 px-3">
                    <div className="flex items-center gap-1 w-28 h-9 rounded-lg border border-[#CBD2DF] bg-white px-2.5">
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        value={Number((afp.flowRate * 100).toFixed(4))}
                        onChange={(e) =>
                          updateAfp(idx, {
                            flowRate: Math.max(0, (Number(e.target.value) || 0) / 100),
                          })
                        }
                        aria-label={`Comisión flujo ${afp.name}`}
                        className="w-full bg-transparent font-bold tabular-nums outline-none"
                      />
                      <span className="text-[#64748B]">%</span>
                    </div>
                  </td>
                  <td className="py-2 pl-3">
                    <div className="flex items-center gap-1 w-28 h-9 rounded-lg border border-[#CBD2DF] bg-white px-2.5">
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        value={Number((afp.balanceRate * 100).toFixed(4))}
                        onChange={(e) =>
                          updateAfp(idx, {
                            balanceRate: Math.max(0, (Number(e.target.value) || 0) / 100),
                          })
                        }
                        aria-label={`Comisión saldo ${afp.name}`}
                        className="w-full bg-transparent font-bold tabular-nums outline-none"
                      />
                      <span className="text-[#64748B]">%</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. Impuesto a la Renta 5ta y 4ta */}
      <div className="rounded-2xl border border-[#E2E6EE] bg-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#0F172A]">
            3. Impuesto a la Renta (5ta y 4ta categoría)
          </h3>
          <button
            type="button"
            onClick={addBracket}
            className="inline-flex items-center gap-1 rounded-lg border border-[#CBD2DF] px-2.5 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F6F7F9] shrink-0 cursor-pointer"
          >
            <MdiIcon path={mdiPlus} className="h-3.5 w-3.5" />
            Agregar tramo
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          <NumberInput
            label="Deducción fija (en UIT)"
            value={config.fixedDeductionUit}
            onChange={(v) => updateField("fixedDeductionUit", v)}
            helper={`Equivale a ${formatPEN(config.fixedDeductionUit * config.uit, { decimals: 0 })}`}
          />
          <NumberInput
            label="Tope deducción adicional (UIT)"
            value={config.maxAdditionalDeductionUit}
            onChange={(v) => updateField("maxAdditionalDeductionUit", v)}
            helper={`Máximo ${formatPEN(config.maxAdditionalDeductionUit * config.uit, { decimals: 0 })}`}
          />
          <PercentInput
            label="Deducción 4ta categoría (RXH)"
            value={config.fourthCategoryDeductionRate}
            onChange={(v) => updateField("fourthCategoryDeductionRate", v)}
            helper={`Tope ${config.fourthCategoryMaxDeductionUit} UIT (${formatPEN(
              config.fourthCategoryMaxDeductionUit * config.uit,
              { decimals: 0 },
            )})`}
          />
          <NumberInput
            label="Tope deducción 20 % RXH (UIT)"
            value={config.fourthCategoryMaxDeductionUit}
            onChange={(v) => updateField("fourthCategoryMaxDeductionUit", v)}
          />
          <PercentInput
            label="Retención RXH (> umbral)"
            value={config.fourthCategoryRetentionRate}
            onChange={(v) => updateField("fourthCategoryRetentionRate", v)}
            helper={`Aplica a recibos > ${formatPEN(config.fourthCategoryReceiptThreshold, { decimals: 0 })}`}
          />
          <NumberInput
            label="Límite anual suspensión RXH"
            prefix="S/"
            step={50}
            value={config.fourthCategoryAnnualSuspensionLimit}
            onChange={(v) => updateField("fourthCategoryAnnualSuspensionLimit", v)}
          />
        </div>

        {/* Tramos progresivos */}
        <div className="pt-2">
          <p className="text-xs font-semibold text-[#334155] mb-2">
            Tramos progresivos sobre renta neta anual
          </p>
          <div className="space-y-2">
            {config.taxBrackets.map((bracket, idx) => {
              const prevUit = idx === 0 ? 0 : (config.taxBrackets[idx - 1].upToUit ?? 0);
              const isLast = bracket.upToUit === null;
              return (
                <div
                  key={idx}
                  className="flex flex-col gap-2 sm:grid sm:grid-cols-12 sm:items-center sm:gap-2 rounded-xl border border-[#E2E6EE] bg-[#F9FAFB] px-3 py-2.5 sm:py-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2 sm:contents">
                    <div className="sm:col-span-4 font-semibold text-[#334155]">
                      {isLast ? (
                        <span>Más de {prevUit} UIT</span>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[#64748B] shrink-0">Hasta</span>
                          <input
                            type="number"
                            min={prevUit + 1}
                            value={bracket.upToUit ?? 0}
                            onChange={(e) =>
                              updateBracket(idx, {
                                upToUit: Math.max(1, Number(e.target.value) || 1),
                              })
                            }
                            onBlur={() => {
                              if ((bracket.upToUit ?? 0) <= prevUit) {
                                updateBracket(idx, { upToUit: prevUit + 1 });
                              }
                            }}
                            aria-label={`Límite superior tramo ${idx + 1} en UIT`}
                            className="w-16 h-9 sm:h-8 rounded-lg border border-[#CBD2DF] bg-white px-2 text-base sm:text-xs font-bold tabular-nums outline-none"
                          />
                          <span className="text-[#64748B]">UIT</span>
                        </div>
                      )}
                    </div>

                    <div className="sm:col-span-4 text-[11px] text-[#64748B] tabular-nums text-right sm:text-left">
                      {isLast
                        ? `> ${formatPEN(prevUit * config.uit, { decimals: 0 })}`
                        : `${formatPEN(prevUit * config.uit, { decimals: 0 })} – ${formatPEN(
                            (bracket.upToUit ?? 0) * config.uit,
                            { decimals: 0 },
                          )}`}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 sm:contents">
                    <div className="flex-1 sm:col-span-3">
                      <div className="flex items-center gap-1 h-9 sm:h-8 rounded-lg border border-[#CBD2DF] bg-white px-2">
                        <input
                          type="number"
                          step="0.5"
                          min={0}
                          max={100}
                          value={Number((bracket.rate * 100).toFixed(2))}
                          onChange={(e) =>
                            updateBracket(idx, {
                              rate: Math.max(0, (Number(e.target.value) || 0) / 100),
                            })
                          }
                          aria-label={`Tasa tramo ${idx + 1}`}
                          className="w-full bg-transparent text-base sm:text-xs font-bold tabular-nums outline-none"
                        />
                        <span className="text-[#64748B]">%</span>
                      </div>
                    </div>

                    <div className="sm:col-span-1 flex justify-end">
                      {!isLast && config.taxBrackets.length > 2 && (
                        <button
                          type="button"
                          onClick={() => removeBracket(idx)}
                          aria-label="Eliminar tramo"
                          className="h-9 w-9 sm:h-8 sm:w-8 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-[#FEF2F2] hover:text-[#DC2626] cursor-pointer"
                        >
                          <MdiIcon path={mdiDeleteOutline} className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
