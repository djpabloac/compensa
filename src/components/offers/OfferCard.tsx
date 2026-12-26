import { useEffect, useMemo, useRef, useState } from "react";
import {
  mdiCalculatorVariantOutline,
  mdiChevronDown,
  mdiChevronUp,
  mdiClockOutline,
  mdiContentCopy,
  mdiDeleteOutline,
  mdiHelpCircleOutline,
  mdiOpenInNew,
  mdiPencilOutline,
  mdiPlus,
  mdiStar,
  mdiStarOutline,
  mdiTuneVariant,
} from "@mdi/js";
import { EXPENSE_CATEGORY_META, REGIME_META } from "@/domain/peru-defaults";
import { evaluateAmountInput, formatExpressionPretty } from "@/domain/math-amount";
import { formatCentsPEN, formatPEN, formatPct } from "@/domain/format";
import {
  estimateOnpVsAfpMonthlyDiff,
  getExpensesAmountByMode,
  getNetSalaryAmountByMode,
  getRealAmountByMode,
  getRegimeChangePatch,
} from "@/domain/calculator";
import { AutocompleteSelect, type AutocompleteOption } from "@/components/ui/AutocompleteSelect";
import { MdiIcon } from "@/components/ui/MdiIcon";
import type {
  AdjustmentDirection,
  AdjustmentFrequency,
  AfpProvider,
  AssociatedExpense,
  ComparisonViewMode,
  ExpenseCategory,
  LaborRegime,
  NormalizedAdjustmentItem,
  OfferAdjustment,
  OfferScenario,
  PeruTaxConfig,
  ScenarioCalculation,
} from "@/domain/types";

interface OfferCardProps {
  scenario: OfferScenario;
  calc: ScenarioCalculation;
  baselineCalc: ScenarioCalculation | null;
  baselineName?: string;
  isWinner: boolean;
  canDelete: boolean;
  viewMode: ComparisonViewMode;
  taxConfig: PeruTaxConfig;
  autoFocusGross?: boolean;
  onFocusHandled?: () => void;
  onUpdate: (patch: Partial<OfferScenario>) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onSetBaseline: () => void;
  onQuickAddExpense: (expense: Omit<AssociatedExpense, "id">) => void;
  onOpenRegimeGuide: () => void;
  onOpenAddExpense: () => void;
  onOpenAddOpportunity: () => void;
  onOpenEditExpense: (expense: AssociatedExpense) => void;
  onDeleteExpense: (expenseId: string) => void;
  onAddAdjustment: (adjustment: Omit<OfferAdjustment, "id">) => void;
  onUpdateAdjustment: (
    adjustmentId: string,
    patch: Partial<Omit<OfferAdjustment, "id">>,
  ) => void;
  onDeleteAdjustment: (adjustmentId: string) => void;
}

const REGIMES: LaborRegime[] = ["general", "pequena", "micro", "rxh"];

const QUICK_CHIPS: Array<{ label: string; category: ExpenseCategory; placeholder: string }> = [
  { label: "Movilidad", category: "transporte", placeholder: "Ej. 18*2*12" },
  { label: "Almuerzos", category: "alimentacion", placeholder: "Ej. 20*12" },
  { label: "Internet / luz", category: "servicios", placeholder: "Ej. 120+45" },
  { label: "Seguro privado", category: "salud", placeholder: "Ej. 320" },
];

const ADJUSTMENT_PRESET_CHIPS: Array<{
  label: string;
  direction: AdjustmentDirection;
  frequency: AdjustmentFrequency;
  taxable: boolean;
  placeholder: string;
}> = [
  {
    label: "Vales alimentos",
    direction: "addition",
    frequency: "monthly",
    taxable: false,
    placeholder: "Ej. 300",
  },
  {
    label: "Bono internet",
    direction: "addition",
    frequency: "monthly",
    taxable: false,
    placeholder: "Ej. 150",
  },
  {
    label: "Movilidad fija",
    direction: "addition",
    frequency: "monthly",
    taxable: false,
    placeholder: "Ej. 200",
  },
  {
    label: "Seguro extra",
    direction: "deduction",
    frequency: "monthly",
    taxable: false,
    placeholder: "Ej. 80",
  },
];

function formatQuincenaSummary(monthlyNet: number): string {
  const totalCents = Math.round(monthlyNet * 100);
  const firstCents = Math.floor(totalCents / 2);
  const secondCents = totalCents - firstCents;
  if (firstCents === secondCents) {
    return `Quincena ${formatCentsPEN(firstCents)}`;
  }
  return `Quincenas ${formatCentsPEN(firstCents)} + ${formatCentsPEN(secondCents)}`;
}

function inferCategoryFromLabel(label: string, fallback: ExpenseCategory = "otros"): ExpenseCategory {
  const norm = label
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (/(movil|pasaj|taxi|uber|combust|gasolin|transp|estacion|cochera|peaje)/.test(norm)) {
    return "transporte";
  }
  if (/(almuerz|comid|menu|desayun|cena|cafe|aliment)/.test(norm)) {
    return "alimentacion";
  }
  if (/(internet|luz|agua|electr|cel|telefon|servici|fibra)/.test(norm)) {
    return "servicios";
  }
  if (/(alquil|cuarto|depa|mudanz|viviend|mantenim|habitacion)/.test(norm)) {
    return "vivienda";
  }
  if (/(segur|salud|clinic|medic|eps|dental)/.test(norm)) {
    return "salud";
  }
  if (/(espera|oportunidad|lucro)/.test(norm)) {
    return "oportunidad";
  }
  return fallback;
}

function shortLabel(name: string | undefined): string {
  const clean = (name ?? "").trim();
  if (!clean) return "base";
  return clean.length > 16 ? `${clean.slice(0, 15)}…` : clean;
}

interface AdjustmentItemRowProps {
  item: NormalizedAdjustmentItem;
  onUpdate: (patch: Partial<Omit<OfferAdjustment, "id">>) => void;
  onDelete: () => void;
}

function AdjustmentItemRow({ item, onUpdate, onDelete }: AdjustmentItemRowProps) {
  const { adjustment } = item;
  const [exprDraft, setExprDraft] = useState(adjustment.expression);

  useEffect(() => {
    setExprDraft(adjustment.expression);
  }, [adjustment.expression]);

  const evalRes = evaluateAmountInput(exprDraft);
  const hasError = Boolean(exprDraft.trim() && evalRes.error);
  const isAdd = adjustment.direction === "addition";
  const hasFormula = /[+\-*/×÷()]/.test(adjustment.expression);

  const handleExprChange = (next: string) => {
    setExprDraft(next);
    const parsed = evaluateAmountInput(next);
    if (parsed.valid && parsed.cents !== null && parsed.cents > 0) {
      onUpdate({
        expression: parsed.normalizedExpression || next.trim(),
        amountCents: parsed.cents,
      });
    }
  };

  const handleExprBlur = () => {
    const parsed = evaluateAmountInput(exprDraft);
    if (!parsed.valid || parsed.cents === null || parsed.cents <= 0) {
      setExprDraft(adjustment.expression);
    }
  };

  return (
    <li className="rounded-xl border border-[#E2E6EE] bg-[#F9FAFB] px-3 py-2.5 sm:py-2">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                onUpdate({
                  direction: isAdd ? "deduction" : "addition",
                  taxable: isAdd ? false : adjustment.taxable,
                })
              }
              title={
                isAdd
                  ? "Suma como beneficio (clic para cambiar a descuento)"
                  : "Resta como descuento (clic para cambiar a beneficio)"
              }
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold cursor-pointer ${
                isAdd
                  ? "bg-[#CCFBF1] text-[#115E59] hover:bg-[#99F6E4]"
                  : "bg-[#FEE2E2] text-[#B91C1C] hover:bg-[#FECACA]"
              }`}
            >
              {isAdd ? "+ Beneficio" : "− Descuento"}
            </button>

            <input
              type="text"
              value={adjustment.label}
              onChange={(e) => onUpdate({ label: e.target.value })}
              aria-label={`Nombre de ${adjustment.label}`}
              className="min-w-0 flex-1 bg-transparent text-base sm:text-xs font-semibold text-[#0F172A] border border-transparent hover:border-[#CBD2DF] focus:border-[#0F766E] focus:bg-white rounded px-1 py-0.5 -mx-1 outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
            <button
              type="button"
              onClick={() =>
                onUpdate({
                  frequency: adjustment.frequency === "monthly" ? "annual" : "monthly",
                })
              }
              title="Clic para alternar entre mensual y anual"
              className="rounded-md border border-[#E2E6EE] bg-white px-2 py-1 sm:px-1.5 sm:py-0.5 font-semibold text-[#475569] hover:border-[#0F766E] hover:text-[#0F766E] cursor-pointer"
            >
              {adjustment.frequency === "annual"
                ? `Anual (${formatPEN(item.signedMonthly, { signed: true })}/m)`
                : "Mensual"}
            </button>

            {isAdd && (
              <button
                type="button"
                onClick={() => onUpdate({ taxable: !adjustment.taxable })}
                title="Clic para alternar si este beneficio entra en la base de IR"
                className={`rounded-md border px-2 py-1 sm:px-1.5 sm:py-0.5 font-semibold cursor-pointer ${
                  adjustment.taxable
                    ? "border-[#93C5FD] bg-[#DBEAFE] text-[#1D4ED8]"
                    : "border-[#E2E6EE] bg-white text-[#64748B] hover:border-[#0F766E]"
                }`}
              >
                {adjustment.taxable ? "Gravado IR" : "Libre IR"}
              </button>
            )}

            {hasFormula && !hasError && (
              <span className="inline-flex items-center gap-1 rounded-md bg-white border border-[#E2E6EE] px-1.5 py-0.5 font-mono text-[#115E59]">
                <MdiIcon
                  path={mdiCalculatorVariantOutline}
                  className="h-3 w-3 text-[#0F766E]"
                />
                {formatExpressionPretty(adjustment.expression)} = {formatPEN(item.rawAmount)}
              </span>
            )}
          </div>

          {hasError && <p className="text-[10px] font-medium text-[#DC2626]">{evalRes.error}</p>}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-1 w-full sm:w-auto shrink-0">
          <div
            className={`flex items-center gap-1 h-9 sm:h-8 flex-1 sm:flex-none sm:w-28 rounded-lg border px-2 transition-colors ${
              hasError
                ? "border-[#DC2626] bg-[#FEF2F2]"
                : "border-[#CBD2DF] bg-white focus-within:border-[#0F766E]"
            }`}
          >
            <span className="text-[11px] font-semibold text-[#64748B]">S/</span>
            <input
              type="text"
              inputMode="text"
              value={exprDraft}
              onChange={(e) => handleExprChange(e.target.value)}
              onBlur={handleExprBlur}
              aria-label={`Monto o fórmula de ${adjustment.label}`}
              className={`w-full bg-transparent text-base sm:text-xs font-bold tabular-nums outline-none ${
                isAdd ? "text-[#0F766E]" : "text-[#DC2626]"
              }`}
            />
          </div>
          <button
            type="button"
            onClick={onDelete}
            aria-label={`Eliminar ${adjustment.label}`}
            className="h-9 w-9 sm:h-7 sm:w-7 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-[#FEF2F2] hover:text-[#DC2626] cursor-pointer"
          >
            <MdiIcon path={mdiDeleteOutline} className="h-4 w-4" />
          </button>
        </div>
      </div>
    </li>
  );
}

export function OfferCard({
  scenario,
  calc,
  baselineCalc,
  baselineName,
  isWinner,
  canDelete,
  viewMode,
  taxConfig,
  autoFocusGross = false,
  onFocusHandled,
  onUpdate,
  onDuplicate,
  onDelete,
  onSetBaseline,
  onQuickAddExpense,
  onOpenRegimeGuide,
  onOpenAddExpense,
  onOpenAddOpportunity,
  onOpenEditExpense,
  onDeleteExpense,
  onAddAdjustment,
  onUpdateAdjustment,
  onDeleteAdjustment,
}: OfferCardProps) {
  const [showTaxDetail, setShowTaxDetail] = useState(false);
  const [showRealHelp, setShowRealHelp] = useState(false);
  const [pensionUnsure, setPensionUnsure] = useState(false);
  const [showAfpAdvanced, setShowAfpAdvanced] = useState(
    () => scenario.afpCommissionType === "flujo",
  );
  const [expensesOpen, setExpensesOpen] = useState(false);
  const [extrasOpen, setExtrasOpen] = useState(false);

  // Campos estructurales opcionales abiertos explícitamente mediante chip antes de escribir monto/texto
  const [openExtras, setOpenExtras] = useState<{
    company: boolean;
    annualBonus: boolean;
    additionalTaxDeduction: boolean;
  }>({ company: false, annualBonus: false, additionalTaxDeduction: false });

  // Estado del alta rápida inline de gastos
  const [quickLabel, setQuickLabel] = useState("");
  const [quickExpr, setQuickExpr] = useState("");
  const [quickCategory, setQuickCategory] = useState<ExpenseCategory>("otros");
  const [quickPlaceholder, setQuickPlaceholder] = useState("Monto o 18*2*12");

  // Estado del alta rápida inline de beneficios / ajustes extra
  const [adjLabel, setAdjLabel] = useState("");
  const [adjExpr, setAdjExpr] = useState("");
  const [adjDirection, setAdjDirection] = useState<AdjustmentDirection>("addition");
  const [adjFrequency, setAdjFrequency] = useState<AdjustmentFrequency>("monthly");
  const [adjTaxable, setAdjTaxable] = useState(false);
  const [adjPlaceholder, setAdjPlaceholder] = useState("Monto o 15*20");

  const cardRef = useRef<HTMLElement>(null);
  const grossInputRef = useRef<HTMLInputElement>(null);
  const quickAmountRef = useRef<HTMLInputElement>(null);
  const adjAmountRef = useRef<HTMLInputElement>(null);
  const companyInputRef = useRef<HTMLInputElement>(null);
  const epsInputRef = useRef<HTMLInputElement>(null);
  const bonusInputRef = useRef<HTMLInputElement>(null);
  const deductionInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!autoFocusGross) return;
    cardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    const timer = window.setTimeout(() => {
      grossInputRef.current?.focus();
      grossInputRef.current?.select();
      onFocusHandled?.();
    }, 120);
    return () => window.clearTimeout(timer);
  }, [autoFocusGross, onFocusHandled]);

  const isAnnual = viewMode === "annual";
  const realAmount = getRealAmountByMode(calc, viewMode);
  const netSalaryAmount = getNetSalaryAmountByMode(calc, viewMode);
  const expensesAmount = getExpensesAmountByMode(calc, viewMode);
  const baselineRealAmount = baselineCalc ? getRealAmountByMode(baselineCalc, viewMode) : null;
  const hasSalary = scenario.grossMonthly > 0;
  const deltaVsBaseline =
    !scenario.isBaseline && hasSalary && baselineRealAmount !== null && baselineRealAmount > 0
      ? realAmount - baselineRealAmount
      : null;

  const regimeOptions = useMemo<AutocompleteOption<LaborRegime>[]>(
    () =>
      REGIMES.map((reg) => ({
        value: reg,
        label: REGIME_META[reg].label,
        description: REGIME_META[reg].description,
      })),
    [],
  );

  const afpOptions = useMemo<AutocompleteOption<AfpProvider>[]>(
    () =>
      taxConfig.afps.map((afp) => ({
        value: afp.id,
        label: afp.name,
        description: `Saldo 0% boleta (${formatPct(afp.balanceRate)} anual) · Flujo ${formatPct(afp.flowRate)}`,
      })),
    [taxConfig.afps],
  );

  const isPlanilla = scenario.regime !== "rxh";
  const showEpsControls = isPlanilla && scenario.regime !== "micro";
  const selectedAfp =
    taxConfig.afps.find((item) => item.id === scenario.afpProvider) ?? taxConfig.afps[0];

  const quickEval = evaluateAmountInput(quickExpr);
  const quickHasError = Boolean(quickExpr.trim() && quickEval.error);
  const canQuickSubmit = Boolean(
    quickLabel.trim() && quickEval.valid && quickEval.cents !== null && quickEval.cents > 0,
  );

  const adjEval = evaluateAmountInput(adjExpr);
  const adjHasError = Boolean(adjExpr.trim() && adjEval.error);
  const canAdjSubmit = Boolean(
    adjLabel.trim() && adjEval.valid && adjEval.cents !== null && adjEval.cents > 0,
  );

  useEffect(() => {
    setPensionUnsure(false);
  }, [scenario.regime]);

  const handleRegimeChange = (nextRegime: LaborRegime) => {
    setPensionUnsure(false);
    onUpdate(getRegimeChangePatch(scenario, nextRegime));
  };

  const isPensionUnsureActive =
    pensionUnsure &&
    isPlanilla &&
    scenario.pensionSystem === "afp" &&
    scenario.afpCommissionType === "saldo";

  const afpSaldoRatePct = formatPct(taxConfig.afpMandatoryRate + taxConfig.afpInsuranceRate, 2);
  const onpRatePct = formatPct(
    taxConfig.onpRate,
    Number.isInteger(Math.round(taxConfig.onpRate * 10000) / 100) ? 0 : 1,
  );
  const onpVsAfpMonthlyDiff = useMemo(() => {
    if (!isPensionUnsureActive || !hasSalary) return 0;
    return estimateOnpVsAfpMonthlyDiff(scenario, taxConfig);
  }, [isPensionUnsureActive, hasSalary, scenario, taxConfig]);

  const handleQuickAdd = () => {
    if (!canQuickSubmit || quickEval.cents === null) return;
    const trimmedLabel = quickLabel.trim();
    const resolvedCategory =
      quickCategory !== "otros"
        ? quickCategory
        : inferCategoryFromLabel(trimmedLabel, "otros");
    onQuickAddExpense({
      label: trimmedLabel,
      category: resolvedCategory,
      expression: quickEval.normalizedExpression || quickExpr.trim(),
      amountCents: quickEval.cents,
      frequency: "monthly",
      amortizeMonths: 12,
      note: "",
    });
    setQuickLabel("");
    setQuickExpr("");
    setQuickCategory("otros");
    setQuickPlaceholder("Monto o 18*2*12");
  };

  const handleChipClick = (chip: (typeof QUICK_CHIPS)[number]) => {
    setQuickLabel(chip.label);
    setQuickCategory(chip.category);
    setQuickPlaceholder(chip.placeholder);
    requestAnimationFrame(() => quickAmountRef.current?.focus());
  };

  const handleAddAdjustment = () => {
    if (!canAdjSubmit || adjEval.cents === null) return;
    onAddAdjustment({
      label: adjLabel.trim(),
      direction: adjDirection,
      expression: adjEval.normalizedExpression || adjExpr.trim(),
      amountCents: adjEval.cents,
      frequency: adjFrequency,
      taxable: adjDirection === "addition" ? adjTaxable : false,
    });
    setAdjLabel("");
    setAdjExpr("");
    setAdjDirection("addition");
    setAdjFrequency("monthly");
    setAdjTaxable(false);
    setAdjPlaceholder("Monto o 15*20");
  };

  const handleAdjustmentChipClick = (chip: (typeof ADJUSTMENT_PRESET_CHIPS)[number]) => {
    setAdjLabel(chip.label);
    setAdjDirection(chip.direction);
    setAdjFrequency(chip.frequency);
    setAdjTaxable(chip.taxable);
    setAdjPlaceholder(chip.placeholder);
    requestAnimationFrame(() => adjAmountRef.current?.focus());
  };

  const existingLabelsLower = new Set(scenario.expenses.map((e) => e.label.toLowerCase()));
  const visibleChips =
    scenario.expenses.length < 4
      ? QUICK_CHIPS.filter(
          (chip) =>
            !Array.from(existingLabelsLower).some((existing) =>
              existing.includes(chip.label.split(" ")[0].toLowerCase()),
            ),
        )
      : [];

  const showCompanyItem = Boolean(scenario.company.trim() || openExtras.company);
  const showFamilyAllowanceItem = isPlanilla && scenario.hasFamilyAllowance;
  const showEpsItem = showEpsControls && scenario.healthSystem === "eps";
  const showAnnualBonusItem = scenario.annualBonus > 0 || openExtras.annualBonus;
  const showAdditionalDeductionItem =
    scenario.additionalTaxDeduction > 0 || openExtras.additionalTaxDeduction;

  const existingAdjLabelsLower = new Set(
    (scenario.adjustments ?? []).map((a) => a.label.toLowerCase()),
  );
  const visibleAdjustmentPresetChips = ADJUSTMENT_PRESET_CHIPS.filter(
    (chip) =>
      !Array.from(existingAdjLabelsLower).some((existing) =>
        existing.includes(chip.label.split(" ")[0].toLowerCase()),
      ),
  );

  const activeExtrasCount =
    (showCompanyItem ? 1 : 0) +
    (showFamilyAllowanceItem ? 1 : 0) +
    (showEpsItem ? 1 : 0) +
    (showAnnualBonusItem ? 1 : 0) +
    (showAdditionalDeductionItem ? 1 : 0) +
    calc.adjustmentItems.length;

  return (
    <article
      ref={cardRef}
      className={`rounded-2xl border bg-white transition-shadow flex flex-col ${
        isWinner && hasSalary
          ? "border-[#0F766E] ring-2 ring-[#0F766E]/15 shadow-sm"
          : "border-[#E2E6EE] shadow-2xs"
      }`}
    >
      {/* Cabecera de oferta */}
      <div className="p-3 sm:p-4 border-b border-[#EEF1F5]">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 mb-1">
              {scenario.isBaseline && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#EEF1F5] px-2 py-0.5 text-[10px] font-semibold text-[#334155]">
                  <MdiIcon path={mdiStar} className="h-3 w-3 text-[#334155]" />
                  Base
                </span>
              )}
              {isWinner && hasSalary && (
                <span className="inline-flex items-center rounded-full bg-[#CCFBF1] px-2 py-0.5 text-[10px] font-bold text-[#115E59]">
                  Mejor sueldo real
                </span>
              )}
              <span className="inline-flex items-center rounded-full bg-[#F6F7F9] border border-[#E2E6EE] px-2 py-0.5 text-[10px] font-medium text-[#475569]">
                {REGIME_META[scenario.regime].shortLabel}
              </span>
            </div>

            <div className="group flex items-center gap-1">
              <input
                type="text"
                value={scenario.name}
                onChange={(e) => onUpdate({ name: e.target.value })}
                aria-label="Nombre de la oferta"
                placeholder="Nombre de la oferta"
                className="w-full text-base font-bold text-[#0F172A] bg-transparent border border-transparent hover:border-[#CBD2DF] focus:border-[#0F766E] focus:bg-[#F6F7F9] outline-none rounded-lg px-1.5 py-0.5 -mx-1.5 transition-colors"
              />
              <MdiIcon
                path={mdiPencilOutline}
                className="h-3.5 w-3.5 text-[#94A3B8] opacity-50 group-hover:opacity-100 shrink-0 pointer-events-none"
              />
            </div>
            {scenario.company && (
              <p className="text-xs text-[#64748B] truncate mt-0.5">{scenario.company}</p>
            )}
          </div>

          <div className="flex items-center gap-1 sm:gap-0.5 shrink-0">
            {!scenario.isBaseline && (
              <button
                type="button"
                onClick={onSetBaseline}
                title="Usar como base de comparación"
                aria-label="Usar como base de comparación"
                className="h-9 w-9 sm:h-8 sm:w-8 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-[#EEF1F5] hover:text-[#0F172A] cursor-pointer"
              >
                <MdiIcon path={mdiStarOutline} className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onDuplicate}
              title="Duplicar oferta"
              aria-label="Duplicar oferta"
              className="h-9 w-9 sm:h-8 sm:w-8 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-[#EEF1F5] hover:text-[#0F172A] cursor-pointer"
            >
              <MdiIcon path={mdiContentCopy} className="h-4 w-4" />
            </button>
            {canDelete && (
              <button
                type="button"
                onClick={onDelete}
                title="Eliminar oferta"
                aria-label="Eliminar oferta"
                className="h-9 w-9 sm:h-8 sm:w-8 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-[#FEF2F2] hover:text-[#DC2626] cursor-pointer"
              >
                <MdiIcon path={mdiDeleteOutline} className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* KPI principal: solo aparece cuando hay sueldo o gastos para evitar cajas vacías en móvil */}
        {(hasSalary || calc.monthlyExpensesTotal > 0) && (
          <div className="mt-2.5 sm:mt-3 rounded-xl bg-[#F6F7F9] p-2.5 sm:p-3 border border-[#E2E6EE]">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
              <div className="inline-flex items-center gap-1">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                  Te queda libre / {isAnnual ? "año" : "mes"}
                </span>
                <button
                  type="button"
                  onClick={() => setShowRealHelp((v) => !v)}
                  aria-label="Explicar qué es el sueldo real disponible"
                  title="¿Qué incluye este monto?"
                  className="text-[#64748B] hover:text-[#0F766E] cursor-pointer"
                >
                  <MdiIcon path={mdiHelpCircleOutline} className="h-3.5 w-3.5" />
                </button>
              </div>
              {deltaVsBaseline !== null && (
                <span
                  className={`text-xs font-bold tabular-nums ${
                    deltaVsBaseline > 0
                      ? "text-[#0F766E]"
                      : deltaVsBaseline < 0
                        ? "text-[#DC2626]"
                        : "text-[#64748B]"
                  }`}
                >
                  {formatPEN(deltaVsBaseline, { signed: true })} vs {shortLabel(baselineName)}
                </span>
              )}
            </div>

            {showRealHelp && (
              <p className="mt-1.5 rounded-lg bg-white border border-[#E2E6EE] px-2.5 py-1.5 text-[11px] text-[#475569] leading-snug">
                Es tu <strong>sueldo real disponible</strong>: sueldo + grati y CTS prorrateados,
                menos impuestos, pensión y los gastos de este trabajo.
              </p>
            )}

            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className="text-2xl font-extrabold tracking-tight text-[#0F172A] tabular-nums">
                {formatPEN(realAmount)}
              </span>
              <span className="text-xs text-[#64748B] tabular-nums">
                {isAnnual
                  ? `${formatPEN(calc.realMonthlyWithCts)}/mes`
                  : `${formatPEN(calc.realAnnualWithCts, { decimals: 0 })}/año`}
              </span>
            </div>

            <div className="mt-2 pt-2 border-t border-[#E2E6EE] grid grid-cols-3 gap-1.5 sm:gap-2 text-[11px]">
              <div className="min-w-0">
                <span className="text-[#64748B] block truncate">Sueldo neto</span>
                <span className="font-semibold text-[#0F172A] tabular-nums">
                  {formatPEN(netSalaryAmount, { decimals: 0 })}
                </span>
              </div>
              <div className="min-w-0">
                <span className="text-[#64748B] block truncate">Gastos trabajo</span>
                <span className="font-semibold text-[#B45309] tabular-nums">
                  -{formatPEN(expensesAmount, { decimals: 0 })}
                </span>
              </div>
              <div className="min-w-0">
                <span className="text-[#64748B] block truncate">Descuentos ley</span>
                <span className="font-semibold text-[#475569] tabular-nums">
                  {calc.taxesAndPensionSharePct.toFixed(1)}%
                </span>
              </div>
            </div>

            {hasSalary && (
              <div className="mt-2 pt-1.5 border-t border-[#E2E6EE]/80 flex flex-wrap items-center justify-between gap-1 text-[11px] text-[#475569]">
                <span>
                  {isPlanilla ? "Pago mes normal:" : "Neto mensual sin gastos:"}{" "}
                  <strong className="text-[#0F172A] tabular-nums">
                    {formatPEN(calc.regularMonthlyNet)}
                  </strong>
                </span>
                {isPlanilla && (
                  <span className="tabular-nums text-[#64748B]">
                    {formatQuincenaSummary(calc.regularMonthlyNet)}
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Parámetros esenciales */}
      <div className="p-3 sm:p-4 space-y-2.5 sm:space-y-3.5 flex-1">
        {/* 1. Bruto mensual y Tipo de contrato */}
        <div className="space-y-1.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-[#334155] mb-1 truncate">
                Sueldo bruto / mes
              </label>
              <div className="flex items-center gap-1.5 h-11 sm:h-10 rounded-xl border border-[#CBD2DF] bg-white px-3 focus-within:border-[#0F766E] focus-within:ring-2 focus-within:ring-[#0F766E]/15">
                <span className="text-sm font-semibold text-[#64748B]">S/</span>
                <input
                  ref={grossInputRef}
                  type="number"
                  min={0}
                  step={50}
                  value={scenario.grossMonthly || ""}
                  placeholder="Ej. 3500"
                  onChange={(e) =>
                    onUpdate({ grossMonthly: Math.max(0, Number(e.target.value) || 0) })
                  }
                  aria-label={`Sueldo bruto mensual de ${scenario.name}`}
                  className="w-full bg-transparent text-base sm:text-sm font-bold text-[#0F172A] tabular-nums outline-none placeholder:text-[#94A3B8] placeholder:font-normal"
                />
              </div>
            </div>

            <div className="min-w-0">
              <label className="block text-xs font-semibold text-[#334155] mb-1 truncate">
                Tipo de contrato
              </label>
              <AutocompleteSelect
                value={scenario.regime}
                options={regimeOptions}
                onChange={handleRegimeChange}
                ariaLabel={`Tipo de contrato de ${scenario.name}`}
                placeholder="Elegir contrato..."
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <p className="text-[11px] text-[#64748B] leading-snug">
              {REGIME_META[scenario.regime].description}
            </p>
            <button
              type="button"
              onClick={onOpenRegimeGuide}
              className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#0F766E] hover:underline cursor-pointer shrink-0"
            >
              <MdiIcon path={mdiHelpCircleOutline} className="h-3.5 w-3.5" />
              ¿No sabes cuál es?
            </button>
          </div>
        </div>

        {/* 2. Pensión: en planilla incluye opción "No sé" con estimado automático + guía rápida SBS */}
        <div className="space-y-2">
          <span className="block text-xs font-semibold text-[#334155]">Pensión</span>
          {isPlanilla ? (
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#EEF1F5] p-1">
              <button
                type="button"
                onClick={() => {
                  setPensionUnsure(false);
                  onUpdate({ pensionSystem: "afp" });
                }}
                className={`rounded-lg py-2 sm:py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  !isPensionUnsureActive && scenario.pensionSystem === "afp"
                    ? "bg-white text-[#0F172A] shadow-2xs"
                    : "text-[#64748B] hover:text-[#0F172A]"
                }`}
              >
                AFP
              </button>
              <button
                type="button"
                onClick={() => {
                  setPensionUnsure(false);
                  onUpdate({ pensionSystem: "onp" });
                }}
                className={`rounded-lg py-2 sm:py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  !isPensionUnsureActive && scenario.pensionSystem === "onp"
                    ? "bg-white text-[#0F172A] shadow-2xs"
                    : "text-[#64748B] hover:text-[#0F172A]"
                }`}
              >
                ONP ({onpRatePct})
              </button>
              <button
                type="button"
                onClick={() => {
                  setPensionUnsure(true);
                  setShowAfpAdvanced(false);
                  // En esquema por saldo (mayoría desde 2013), las 4 AFPs descuentan el mismo porcentaje en boleta.
                  onUpdate({ pensionSystem: "afp", afpCommissionType: "saldo" });
                }}
                className={`rounded-lg py-2 sm:py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  isPensionUnsureActive
                    ? "bg-white text-[#0F766E] shadow-2xs"
                    : "text-[#64748B] hover:text-[#0F172A]"
                }`}
              >
                No recuerdo
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#EEF1F5] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setPensionUnsure(false);
                    onUpdate({ pensionSystem: "none" });
                  }}
                  className={`rounded-lg py-2 sm:py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                    scenario.pensionSystem === "none"
                      ? "bg-white text-[#0F172A] shadow-2xs"
                      : "text-[#64748B] hover:text-[#0F172A]"
                  }`}
                >
                  Sin aporte
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPensionUnsure(false);
                    onUpdate({ pensionSystem: "afp" });
                  }}
                  className={`rounded-lg py-2 sm:py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                    scenario.pensionSystem === "afp"
                      ? "bg-white text-[#0F172A] shadow-2xs"
                      : "text-[#64748B] hover:text-[#0F172A]"
                  }`}
                >
                  AFP vol.
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPensionUnsure(false);
                    onUpdate({ pensionSystem: "onp" });
                  }}
                  className={`rounded-lg py-2 sm:py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                    scenario.pensionSystem === "onp"
                      ? "bg-white text-[#0F172A] shadow-2xs"
                      : "text-[#64748B] hover:text-[#0F172A]"
                  }`}
                >
                  ONP vol.
                </button>
              </div>
              <label
                title="Exonera la retención mensual del 8% si tus ingresos anuales no superan el tope SUNAT"
                className="inline-flex items-center gap-2 text-xs font-medium text-[#334155] cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={scenario.rxhHasSuspension}
                  onChange={(e) => onUpdate({ rxhHasSuspension: e.target.checked })}
                  className="h-4 w-4 rounded accent-[#0F766E]"
                />
                Tengo suspensión de 4ta (sin retención del 8%)
              </label>
            </div>
          )}

          {isPensionUnsureActive && (
            <div className="rounded-xl border border-[#99F6E4] bg-[#F0FDFA] p-3 space-y-2 text-xs text-[#134E4A]">
              <p className="leading-snug">
                <strong>Tranquilo, usamos AFP estándar ({afpSaldoRatePct})</strong> para que
                compares sin trabarte.{" "}
                {hasSalary ? (
                  <>
                    Si fuera ONP ({onpRatePct}), la diferencia sería de solo{" "}
                    <strong className="tabular-nums">
                      ~{formatPEN(onpVsAfpMonthlyDiff, { decimals: 0 })}/mes
                    </strong>
                    .
                  </>
                ) : (
                  `Las 4 AFPs descuentan casi lo mismo (${afpSaldoRatePct}) y si ambas ofertas son planilla casi no cambia quién gana.`
                )}
              </p>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setPensionUnsure(false);
                    onUpdate({ pensionSystem: "onp" });
                  }}
                  className="rounded-lg border border-[#0F766E]/25 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#0F172A] hover:border-[#0F766E] cursor-pointer"
                >
                  Mi boleta dice ONP ({onpRatePct})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPensionUnsure(false);
                    onUpdate({ pensionSystem: "afp", afpCommissionType: "saldo" });
                  }}
                  className="rounded-lg border border-[#0F766E]/25 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#0F172A] hover:border-[#0F766E] cursor-pointer"
                >
                  Dice Integra / Prima / Profuturo / Habitat
                </button>
              </div>

              <a
                href="https://servicios.sbs.gob.pe/serviciosenlinea"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0F766E] hover:underline"
              >
                <span>Consultar mi AFP gratis con mi DNI en la SBS</span>
                <MdiIcon path={mdiOpenInNew} className="h-3.5 w-3.5" />
              </a>
            </div>
          )}

          {scenario.pensionSystem === "afp" && !isPensionUnsureActive && (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
                <span>
                  {selectedAfp?.name ?? "AFP"} ·{" "}
                  {scenario.afpCommissionType === "flujo" && selectedAfp
                    ? `comisión flujo (${formatPct(taxConfig.afpMandatoryRate + taxConfig.afpInsuranceRate + selectedAfp.flowRate, 2)})`
                    : `comisión sobre saldo (${formatPct(taxConfig.afpMandatoryRate + taxConfig.afpInsuranceRate, 2)})`}
                </span>
                <button
                  type="button"
                  onClick={() => setShowAfpAdvanced((v) => !v)}
                  className="font-semibold text-[#0F766E] hover:underline py-0.5 cursor-pointer"
                >
                  {showAfpAdvanced ? "Ocultar detalle AFP" : "Cambiar AFP / flujo"}
                </button>
              </div>

              {showAfpAdvanced && (
                <div className="space-y-2 rounded-xl border border-[#E2E6EE] bg-[#F8FAFC] p-2.5">
                  <AutocompleteSelect
                    value={scenario.afpProvider}
                    options={afpOptions}
                    onChange={(next) => onUpdate({ afpProvider: next })}
                    ariaLabel="Seleccionar AFP"
                    placeholder="Buscar AFP..."
                  />

                  <label
                    title="Por defecto se aplica comisión sobre saldo (0% en boleta), el esquema de la mayoría de afiliados desde 2013. Márcalo solo si eres afiliado antiguo con descuento de comisión por flujo."
                    className="inline-flex items-start gap-2 text-xs sm:text-[11px] text-[#475569] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={scenario.afpCommissionType === "flujo"}
                      onChange={(e) => {
                        setPensionUnsure(false);
                        onUpdate({ afpCommissionType: e.target.checked ? "flujo" : "saldo" });
                      }}
                      className="mt-0.5 h-4 w-4 sm:h-3.5 sm:w-3.5 rounded accent-[#0F766E] shrink-0"
                    />
                    <span>
                      Soy afiliado antiguo con comisión por flujo
                      {selectedAfp ? ` (+${formatPct(selectedAfp.flowRate, 2)} en boleta)` : ""}
                    </span>
                  </label>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 3. Gastos de este trabajo (colapsable cuando está vacío para evitar sobrecarga) */}
        <div className="pt-2.5 border-t border-[#EEF1F5] space-y-2">
          <button
            type="button"
            onClick={() => setExpensesOpen((v) => !v)}
            aria-expanded={expensesOpen}
            className="w-full flex items-center justify-between gap-2 py-1 text-left cursor-pointer group"
          >
            <div className="min-w-0">
              <span className="block text-xs font-bold text-[#0F172A] group-hover:text-[#0F766E]">
                Gastos de este trabajo
                {scenario.expenses.length > 0 ? ` (${scenario.expenses.length})` : ""}
              </span>
              {!expensesOpen && scenario.expenses.length === 0 && (
                <span className="block text-[11px] text-[#64748B]">
                  Opcional · pasajes, almuerzos, alquiler extra...
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {calc.monthlyExpensesTotal > 0 ? (
                <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-bold text-[#B45309] tabular-nums">
                  -{formatPEN(calc.monthlyExpensesTotal, { decimals: 0 })}/m
                </span>
              ) : (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[11px] font-semibold text-[#475569] group-hover:bg-[#CCFBF1]/60 group-hover:text-[#0F766E]">
                  <MdiIcon path={mdiPlus} className="h-3 w-3" />
                  Agregar
                </span>
              )}
              <MdiIcon
                path={expensesOpen ? mdiChevronUp : mdiChevronDown}
                className="h-4 w-4 text-[#64748B]"
              />
            </div>
          </button>

          {expensesOpen && (
            <div className="space-y-2 pt-0.5">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-1.5">
                <input
                  type="text"
                  value={quickLabel}
                  onChange={(e) => {
                    setQuickLabel(e.target.value);
                    setQuickCategory("otros");
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      if (canQuickSubmit) {
                        handleQuickAdd();
                      } else if (quickLabel.trim()) {
                        quickAmountRef.current?.focus();
                      }
                    }
                  }}
                  aria-label={`Nuevo gasto para ${scenario.name}`}
                  placeholder="Ej. Movilidad, Almuerzos..."
                  className="w-full sm:flex-1 min-w-0 h-10 sm:h-9 rounded-xl border border-[#CBD2DF] bg-white px-3 sm:px-2.5 text-base sm:text-xs text-[#0F172A] outline-none focus:border-[#0F766E] placeholder:text-[#94A3B8]"
                />
                <div className="flex items-center gap-1.5 sm:contents">
                  <div
                    className={`flex items-center gap-1 h-10 sm:h-9 flex-1 sm:flex-none sm:w-28 rounded-xl border px-2.5 sm:px-2 transition-colors ${
                      quickHasError
                        ? "border-[#DC2626] bg-[#FEF2F2]"
                        : "border-[#CBD2DF] bg-white focus-within:border-[#0F766E]"
                    }`}
                  >
                    <span className="text-xs sm:text-[11px] font-semibold text-[#64748B]">S/</span>
                    <input
                      ref={quickAmountRef}
                      type="text"
                      inputMode="text"
                      value={quickExpr}
                      onChange={(e) => setQuickExpr(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleQuickAdd();
                        }
                      }}
                      aria-label={`Monto o fórmula para ${scenario.name}`}
                      placeholder={quickPlaceholder}
                      className="w-full bg-transparent text-base sm:text-xs font-semibold tabular-nums text-[#0F172A] outline-none placeholder:text-[#94A3B8] placeholder:font-normal"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={!canQuickSubmit}
                    onClick={handleQuickAdd}
                    aria-label="Agregar gasto rápido"
                    className="h-10 sm:h-9 rounded-xl bg-[#0F766E] px-4 sm:px-2.5 text-xs font-semibold text-white hover:bg-[#115E59] disabled:opacity-40 disabled:cursor-not-allowed shrink-0 cursor-pointer"
                  >
                    Agregar
                  </button>
                </div>
              </div>

              {quickHasError ? (
                <p className="text-[11px] font-medium text-[#DC2626]">{quickEval.error}</p>
              ) : quickEval.isExpression && quickEval.valid && quickEval.cents !== null ? (
                <p className="text-[11px] font-semibold text-[#115E59] tabular-nums">
                  {formatExpressionPretty(quickExpr)} = {formatCentsPEN(quickEval.cents)} / mes
                </p>
              ) : null}

              {visibleChips.length > 0 && (
                <div className="flex flex-wrap gap-1.5 sm:gap-1">
                  {visibleChips.map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => handleChipClick(chip)}
                      className="rounded-full border border-[#E2E6EE] bg-[#F6F7F9] px-2.5 py-1.5 sm:px-2 sm:py-0.5 text-xs sm:text-[11px] font-medium text-[#475569] hover:border-[#0F766E] hover:bg-[#CCFBF1]/40 hover:text-[#0F766E] transition-colors cursor-pointer"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              )}

              {/* Accesos secundarios discretos para gastos especiales */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-xs sm:text-[11px]">
                <button
                  type="button"
                  onClick={onOpenAddExpense}
                  className="inline-flex items-center gap-1 py-1 sm:py-0 font-medium text-[#64748B] hover:text-[#0F766E] cursor-pointer"
                >
                  <MdiIcon path={mdiTuneVariant} className="h-3.5 w-3.5" />
                  Gasto anual / único o copiar
                </button>
                <button
                  type="button"
                  onClick={onOpenAddOpportunity}
                  className="inline-flex items-center gap-1 py-1 sm:py-0 font-medium text-[#0E7490] hover:underline cursor-pointer"
                >
                  <MdiIcon path={mdiClockOutline} className="h-3.5 w-3.5" />
                  Costo de espera
                </button>
              </div>
            </div>
          )}

          {calc.expenseItems.length > 0 && (
            <ul className="space-y-1.5">
              {calc.expenseItems.map((item) => {
                const { expense } = item;
                const catMeta = EXPENSE_CATEGORY_META[expense.category];
                const hasFormula = /[+\-*/×÷()]/.test(expense.expression);

                return (
                  <li
                    key={expense.id}
                    onClick={() => onOpenEditExpense(expense)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onOpenEditExpense(expense);
                      }
                    }}
                    title="Clic para editar este gasto"
                    className="rounded-xl border border-[#E2E6EE] bg-[#F9FAFB] hover:border-[#0F766E]/50 hover:bg-white px-3 py-2 transition-colors cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-[#0F172A] truncate">
                            {expense.label}
                          </span>
                          <span
                            className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
                            style={{ backgroundColor: catMeta.bg, color: catMeta.color }}
                          >
                            {catMeta.label.split(" / ")[0]}
                          </span>
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#475569]">
                          {hasFormula && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-white border border-[#E2E6EE] px-1.5 py-0.5 font-mono text-[10px] text-[#115E59]">
                              <MdiIcon
                                path={mdiCalculatorVariantOutline}
                                className="h-3 w-3 text-[#0F766E]"
                              />
                              {formatExpressionPretty(expense.expression)} ={" "}
                              {formatPEN(item.rawAmount)}
                            </span>
                          )}
                          {expense.frequency === "annual" && (
                            <span className="text-[10px] text-[#64748B]">
                              Anual ({formatPEN(item.rawAmount)} ÷ 12)
                            </span>
                          )}
                          {expense.frequency === "one_time" && (
                            <span className="text-[10px] text-[#64748B]">
                              Único ({formatPEN(item.rawAmount)} ÷ {expense.amortizeMonths}m)
                            </span>
                          )}
                        </div>

                        {expense.note && (
                          <p className="mt-0.5 text-[11px] text-[#64748B] leading-snug">
                            {expense.note}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <span className="text-xs font-bold text-[#B45309] tabular-nums mr-0.5">
                          -{formatPEN(item.monthlyEquivalent)}
                          <span className="font-normal text-[10px] text-[#64748B]">/m</span>
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteExpense(expense.id);
                          }}
                          aria-label={`Eliminar ${expense.label}`}
                          className="h-9 w-9 sm:h-7 sm:w-7 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-[#FEF2F2] hover:text-[#DC2626] cursor-pointer"
                        >
                          <MdiIcon path={mdiDeleteOutline} className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* 4. Beneficios y descuentos extra (plegable para mantener la tarjeta limpia) */}
        <div className="pt-2.5 border-t border-[#EEF1F5] space-y-2">
          <button
            type="button"
            onClick={() => setExtrasOpen((v) => !v)}
            aria-expanded={extrasOpen}
            className="w-full flex items-center justify-between gap-2 py-1 text-left cursor-pointer group"
          >
            <div className="min-w-0">
              <span className="block text-xs font-bold text-[#0F172A] group-hover:text-[#0F766E]">
                Beneficios y descuentos extra
                {activeExtrasCount > 0 ? ` (${activeExtrasCount})` : ""}
              </span>
              {!extrasOpen && activeExtrasCount === 0 && (
                <span className="block text-[11px] text-[#64748B]">
                  Opcional · vales, bonos, EPS, asignación familiar...
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {activeExtrasCount > 0 ? (
                <span className="rounded-full bg-[#CCFBF1]/70 px-2 py-0.5 text-[11px] font-bold text-[#115E59]">
                  {activeExtrasCount} {activeExtrasCount === 1 ? "activo" : "activos"}
                </span>
              ) : (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[11px] font-semibold text-[#475569] group-hover:bg-[#CCFBF1]/60 group-hover:text-[#0F766E]">
                  <MdiIcon path={mdiPlus} className="h-3 w-3" />
                  Agregar
                </span>
              )}
              <MdiIcon
                path={extrasOpen ? mdiChevronUp : mdiChevronDown}
                className="h-4 w-4 text-[#64748B]"
              />
            </div>
          </button>

          {extrasOpen && (
            <div className="space-y-2 pt-0.5">
              {/* Alta rápida inline de cualquier otro beneficio (+) o descuento (-) */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-1.5">
                <div className="flex items-center gap-1.5 sm:contents">
                  <button
                    type="button"
                    onClick={() =>
                      setAdjDirection((d) => (d === "addition" ? "deduction" : "addition"))
                    }
                    title={
                      adjDirection === "addition"
                        ? "Suma al sueldo (clic para cambiar a descuento)"
                        : "Resta del sueldo (clic para cambiar a beneficio)"
                    }
                    aria-label={
                      adjDirection === "addition"
                        ? "Tipo beneficio suma, clic para cambiar a descuento"
                        : "Tipo descuento resta, clic para cambiar a beneficio"
                    }
                    className={`h-10 w-10 sm:h-9 sm:w-8 rounded-xl border text-sm font-extrabold shrink-0 cursor-pointer transition-colors ${
                      adjDirection === "addition"
                        ? "border-[#0F766E]/40 bg-[#CCFBF1]/50 text-[#0F766E] hover:bg-[#CCFBF1]"
                        : "border-[#DC2626]/35 bg-[#FEF2F2] text-[#DC2626] hover:bg-[#FEE2E2]"
                    }`}
                  >
                    {adjDirection === "addition" ? "+" : "−"}
                  </button>

                  <input
                    type="text"
                    value={adjLabel}
                    onChange={(e) => setAdjLabel(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        if (canAdjSubmit) {
                          handleAddAdjustment();
                        } else if (adjLabel.trim()) {
                          adjAmountRef.current?.focus();
                        }
                      }
                    }}
                    aria-label={`Nuevo beneficio o ajuste para ${scenario.name}`}
                    placeholder="Ej. Vales, Bono internet, Seguro..."
                    className="min-w-0 flex-1 h-10 sm:h-9 rounded-xl border border-[#CBD2DF] bg-white px-3 sm:px-2.5 text-base sm:text-xs text-[#0F172A] outline-none focus:border-[#0F766E] placeholder:text-[#94A3B8]"
                  />
                </div>

                <div className="flex items-center gap-1.5 sm:contents">
                  <div
                    className={`flex items-center gap-1 h-10 sm:h-9 flex-1 sm:flex-none sm:w-28 rounded-xl border px-2.5 sm:px-2 transition-colors ${
                      adjHasError
                        ? "border-[#DC2626] bg-[#FEF2F2]"
                        : "border-[#CBD2DF] bg-white focus-within:border-[#0F766E]"
                    }`}
                  >
                    <span className="text-xs sm:text-[11px] font-semibold text-[#64748B]">S/</span>
                    <input
                      ref={adjAmountRef}
                      type="text"
                      inputMode="text"
                      value={adjExpr}
                      onChange={(e) => setAdjExpr(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddAdjustment();
                        }
                      }}
                      aria-label={`Monto o fórmula del beneficio o ajuste para ${scenario.name}`}
                      placeholder={adjPlaceholder}
                      className="w-full bg-transparent text-base sm:text-xs font-semibold tabular-nums text-[#0F172A] outline-none placeholder:text-[#94A3B8] placeholder:font-normal"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={!canAdjSubmit}
                    onClick={handleAddAdjustment}
                    aria-label="Agregar beneficio o ajuste"
                    className="h-10 sm:h-9 rounded-xl bg-[#0F766E] px-4 sm:px-2.5 text-xs font-semibold text-white hover:bg-[#115E59] disabled:opacity-40 disabled:cursor-not-allowed shrink-0 cursor-pointer"
                  >
                    Agregar
                  </button>
                </div>
              </div>

              {(adjLabel.trim() || adjExpr.trim()) && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569]">
                  <div className="inline-flex items-center gap-1 rounded-lg bg-[#EEF1F5] p-0.5">
                    <button
                      type="button"
                      onClick={() => setAdjFrequency("monthly")}
                      className={`rounded-md px-2 py-0.5 text-[10px] font-semibold cursor-pointer ${
                        adjFrequency === "monthly"
                          ? "bg-white text-[#0F172A] shadow-2xs"
                          : "text-[#64748B]"
                      }`}
                    >
                      Mensual
                    </button>
                    <button
                      type="button"
                      onClick={() => setAdjFrequency("annual")}
                      className={`rounded-md px-2 py-0.5 text-[10px] font-semibold cursor-pointer ${
                        adjFrequency === "annual"
                          ? "bg-white text-[#0F172A] shadow-2xs"
                          : "text-[#64748B]"
                      }`}
                    >
                      Anual
                    </button>
                  </div>

                  {adjDirection === "addition" && (
                    <label
                      title="Márcalo si este ingreso extra tributa renta de 5ta/4ta categoría"
                      className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#334155] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={adjTaxable}
                        onChange={(e) => setAdjTaxable(e.target.checked)}
                        className="h-3.5 w-3.5 rounded accent-[#0F766E]"
                      />
                      Afecto a IR
                    </label>
                  )}
                </div>
              )}

              {adjHasError ? (
                <p className="text-[11px] font-medium text-[#DC2626]">{adjEval.error}</p>
              ) : adjEval.isExpression && adjEval.valid && adjEval.cents !== null ? (
                <p className="text-[11px] font-semibold text-[#115E59] tabular-nums">
                  {formatExpressionPretty(adjExpr)} = {formatCentsPEN(adjEval.cents)} /{" "}
                  {adjFrequency === "annual" ? "año" : "mes"}
                </p>
              ) : null}

              {/* Chips predefinidos: reglas Perú + beneficios/descuentos frecuentes */}
              <div className="flex flex-wrap gap-1.5 sm:gap-1">
                {isPlanilla && !showFamilyAllowanceItem && (
                  <button
                    type="button"
                    onClick={() => onUpdate({ hasFamilyAllowance: true })}
                    className="rounded-full border border-[#E2E6EE] bg-[#F6F7F9] px-2.5 py-1.5 sm:px-2 sm:py-0.5 text-xs sm:text-[11px] font-medium text-[#475569] hover:border-[#0F766E] hover:bg-[#CCFBF1]/40 hover:text-[#0F766E] transition-colors cursor-pointer"
                  >
                    + Asig. Familiar
                  </button>
                )}
                {showEpsControls && !showEpsItem && (
                  <button
                    type="button"
                    onClick={() => {
                      onUpdate({ healthSystem: "eps" });
                      requestAnimationFrame(() => epsInputRef.current?.focus());
                    }}
                    className="rounded-full border border-[#E2E6EE] bg-[#F6F7F9] px-2.5 py-1.5 sm:px-2 sm:py-0.5 text-xs sm:text-[11px] font-medium text-[#475569] hover:border-[#0F766E] hover:bg-[#CCFBF1]/40 hover:text-[#0F766E] transition-colors cursor-pointer"
                  >
                    + EPS
                  </button>
                )}
                {!showAnnualBonusItem && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenExtras((prev) => ({ ...prev, annualBonus: true }));
                      requestAnimationFrame(() => bonusInputRef.current?.focus());
                    }}
                    className="rounded-full border border-[#E2E6EE] bg-[#F6F7F9] px-2.5 py-1.5 sm:px-2 sm:py-0.5 text-xs sm:text-[11px] font-medium text-[#475569] hover:border-[#0F766E] hover:bg-[#CCFBF1]/40 hover:text-[#0F766E] transition-colors cursor-pointer"
                  >
                    + Bono anual
                  </button>
                )}
                {!showAdditionalDeductionItem && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenExtras((prev) => ({ ...prev, additionalTaxDeduction: true }));
                      requestAnimationFrame(() => deductionInputRef.current?.focus());
                    }}
                    className="rounded-full border border-[#E2E6EE] bg-[#F6F7F9] px-2.5 py-1.5 sm:px-2 sm:py-0.5 text-xs sm:text-[11px] font-medium text-[#475569] hover:border-[#0F766E] hover:bg-[#CCFBF1]/40 hover:text-[#0F766E] transition-colors cursor-pointer"
                  >
                    + Deducción 3 UIT
                  </button>
                )}
                {!showCompanyItem && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenExtras((prev) => ({ ...prev, company: true }));
                      requestAnimationFrame(() => companyInputRef.current?.focus());
                    }}
                    className="rounded-full border border-[#E2E6EE] bg-[#F6F7F9] px-2.5 py-1.5 sm:px-2 sm:py-0.5 text-xs sm:text-[11px] font-medium text-[#475569] hover:border-[#0F766E] hover:bg-[#CCFBF1]/40 hover:text-[#0F766E] transition-colors cursor-pointer"
                  >
                    + Empresa
                  </button>
                )}
                {visibleAdjustmentPresetChips.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => handleAdjustmentChipClick(chip)}
                    className="rounded-full border border-[#E2E6EE] bg-[#F6F7F9] px-2.5 py-1.5 sm:px-2 sm:py-0.5 text-xs sm:text-[11px] font-medium text-[#475569] hover:border-[#0F766E] hover:bg-[#CCFBF1]/40 hover:text-[#0F766E] transition-colors cursor-pointer"
                  >
                    {chip.direction === "addition" ? "+" : "−"} {chip.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Lista de beneficios, opciones y ajustes agregados */}
          {activeExtrasCount > 0 && (
            <ul className="space-y-1.5">
              {showCompanyItem && (
                <li className="rounded-xl border border-[#E2E6EE] bg-[#F9FAFB] px-3 py-2.5 sm:py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <label
                      htmlFor={`company-${scenario.id}`}
                      className="block text-[10px] font-semibold uppercase tracking-wide text-[#64748B] mb-0.5"
                    >
                      Empresa o modalidad
                    </label>
                    <input
                      ref={companyInputRef}
                      id={`company-${scenario.id}`}
                      type="text"
                      value={scenario.company}
                      onChange={(e) => onUpdate({ company: e.target.value })}
                      placeholder="Ej. Remoto, Híbrido 3x2, Empresa X"
                      className="w-full h-9 sm:h-8 rounded-lg border border-[#CBD2DF] bg-white px-2 text-base sm:text-xs text-[#0F172A] outline-none focus:border-[#0F766E]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenExtras((prev) => ({ ...prev, company: false }));
                      onUpdate({ company: "" });
                    }}
                    aria-label="Quitar empresa o modalidad"
                    className="h-9 w-9 sm:h-7 sm:w-7 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-[#FEF2F2] hover:text-[#DC2626] shrink-0 cursor-pointer"
                  >
                    <MdiIcon path={mdiDeleteOutline} className="h-4 w-4" />
                  </button>
                </li>
              )}

              {showFamilyAllowanceItem && (
                <li className="rounded-xl border border-[#E2E6EE] bg-[#F9FAFB] px-3 py-2.5 sm:py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-[#0F172A]">
                        Asignación familiar
                      </span>
                      <span className="rounded-full bg-[#CCFBF1] px-1.5 py-0.5 text-[10px] font-semibold text-[#115E59]">
                        Fijo por ley
                      </span>
                    </div>
                    <span className="text-[11px] text-[#64748B]">
                      {(taxConfig.familyAllowanceRate * 100).toFixed(0)}% RMV · computa para grati y CTS
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="text-xs font-bold text-[#0F766E] tabular-nums mr-0.5">
                      +{formatPEN(calc.familyAllowanceMonthly)}
                      <span className="font-normal text-[10px] text-[#64748B]">/m</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => onUpdate({ hasFamilyAllowance: false })}
                      aria-label="Quitar asignación familiar"
                      className="h-9 w-9 sm:h-7 sm:w-7 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-[#FEF2F2] hover:text-[#DC2626] cursor-pointer"
                    >
                      <MdiIcon path={mdiDeleteOutline} className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              )}

              {showEpsItem && (
                <li className="rounded-xl border border-[#E2E6EE] bg-[#F9FAFB] px-3 py-2.5 sm:py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-[#0F172A]">EPS</span>
                      <span className="rounded-full bg-[#FFE4E6] px-1.5 py-0.5 text-[10px] font-semibold text-[#BE123C]">
                        Bonif. {(taxConfig.epsBonusRate * 100).toFixed(2)}%
                      </span>
                    </div>
                    <span className="text-[11px] text-[#64748B]">Copago mensual</span>
                  </div>
                  <div className="flex items-center gap-1.5 sm:gap-1 w-full sm:w-auto shrink-0">
                    <div className="flex items-center gap-1 h-9 sm:h-8 flex-1 sm:flex-none sm:w-28 rounded-lg border border-[#CBD2DF] bg-white px-2 focus-within:border-[#0F766E]">
                      <span className="text-[11px] font-semibold text-[#64748B]">S/</span>
                      <input
                        ref={epsInputRef}
                        id={`eps-copay-${scenario.id}`}
                        type="number"
                        min={0}
                        step={10}
                        value={scenario.epsMonthlyCopay || ""}
                        placeholder="0"
                        onChange={(e) =>
                          onUpdate({ epsMonthlyCopay: Math.max(0, Number(e.target.value) || 0) })
                        }
                        aria-label="Copago EPS mensual"
                        className="w-full bg-transparent text-base sm:text-xs font-bold tabular-nums text-[#0F172A] outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => onUpdate({ healthSystem: "essalud", epsMonthlyCopay: 0 })}
                      aria-label="Quitar EPS y volver a EsSalud"
                      className="h-9 w-9 sm:h-7 sm:w-7 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-[#FEF2F2] hover:text-[#DC2626] cursor-pointer"
                    >
                      <MdiIcon path={mdiDeleteOutline} className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              )}

              {showAnnualBonusItem && (
                <li className="rounded-xl border border-[#E2E6EE] bg-[#F9FAFB] px-3 py-2.5 sm:py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-[#0F172A]">
                        Bono / Utilidades
                      </span>
                      <span className="rounded-full bg-[#CCFBF1] px-1.5 py-0.5 text-[10px] font-semibold text-[#115E59]">
                        Anual · IR
                      </span>
                    </div>
                    <span className="text-[11px] text-[#64748B]">
                      {scenario.annualBonus > 0
                        ? `~${formatPEN(scenario.annualBonus / 12)}/mes bruto`
                        : "Ingresa el monto anual"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 sm:gap-1 w-full sm:w-auto shrink-0">
                    <div className="flex items-center gap-1 h-9 sm:h-8 flex-1 sm:flex-none sm:w-28 rounded-lg border border-[#CBD2DF] bg-white px-2 focus-within:border-[#0F766E]">
                      <span className="text-[11px] font-semibold text-[#64748B]">S/</span>
                      <input
                        ref={bonusInputRef}
                        type="number"
                        min={0}
                        step={100}
                        value={scenario.annualBonus || ""}
                        placeholder="0"
                        onChange={(e) =>
                          onUpdate({ annualBonus: Math.max(0, Number(e.target.value) || 0) })
                        }
                        aria-label="Bonos o utilidades anuales"
                        className="w-full bg-transparent text-base sm:text-xs font-bold tabular-nums text-[#0F172A] outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenExtras((prev) => ({ ...prev, annualBonus: false }));
                        onUpdate({ annualBonus: 0 });
                      }}
                      aria-label="Quitar bono anual"
                      className="h-9 w-9 sm:h-7 sm:w-7 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-[#FEF2F2] hover:text-[#DC2626] cursor-pointer"
                    >
                      <MdiIcon path={mdiDeleteOutline} className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              )}

              {showAdditionalDeductionItem && (
                <li className="rounded-xl border border-[#E2E6EE] bg-[#F9FAFB] px-3 py-2.5 sm:py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-[#0F172A]">Deducción IR</span>
                      <span className="rounded-full bg-[#DBEAFE] px-1.5 py-0.5 text-[10px] font-semibold text-[#1D4ED8]">
                        Máx. {taxConfig.maxAdditionalDeductionUit} UIT
                      </span>
                    </div>
                    <span className="text-[11px] text-[#64748B]">
                      Tope {formatPEN(taxConfig.maxAdditionalDeductionUit * taxConfig.uit, { decimals: 0 })}/año
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 sm:gap-1 w-full sm:w-auto shrink-0">
                    <div className="flex items-center gap-1 h-9 sm:h-8 flex-1 sm:flex-none sm:w-28 rounded-lg border border-[#CBD2DF] bg-white px-2 focus-within:border-[#0F766E]">
                      <span className="text-[11px] font-semibold text-[#64748B]">S/</span>
                      <input
                        ref={deductionInputRef}
                        type="number"
                        min={0}
                        step={100}
                        value={scenario.additionalTaxDeduction || ""}
                        placeholder="0"
                        onChange={(e) =>
                          onUpdate({
                            additionalTaxDeduction: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        aria-label="Deducción adicional IR anual"
                        className="w-full bg-transparent text-base sm:text-xs font-bold tabular-nums text-[#0F172A] outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenExtras((prev) => ({ ...prev, additionalTaxDeduction: false }));
                        onUpdate({ additionalTaxDeduction: 0 });
                      }}
                      aria-label="Quitar deducción IR adicional"
                      className="h-9 w-9 sm:h-7 sm:w-7 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-[#FEF2F2] hover:text-[#DC2626] cursor-pointer"
                    >
                      <MdiIcon path={mdiDeleteOutline} className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              )}

              {calc.adjustmentItems.map((item) => (
                <AdjustmentItemRow
                  key={item.adjustment.id}
                  item={item}
                  onUpdate={(patch) => onUpdateAdjustment(item.adjustment.id, patch)}
                  onDelete={() => onDeleteAdjustment(item.adjustment.id)}
                />
              ))}
            </ul>
          )}
        </div>

        {/* 5. Desglose tributario desplegable (solo cuando hay sueldo) */}
        {hasSalary && (
          <div className="pt-2 border-t border-[#EEF1F5]">
            <button
              type="button"
              onClick={() => setShowTaxDetail((v) => !v)}
              className="w-full py-2 sm:py-0.5 flex items-center justify-between text-xs font-semibold text-[#475569] hover:text-[#0F172A] cursor-pointer"
            >
              <span>¿Cómo se calculó? (impuestos y beneficios)</span>
              <MdiIcon
                path={showTaxDetail ? mdiChevronUp : mdiChevronDown}
                className="h-4 w-4"
              />
            </button>

            {showTaxDetail && (
              <div className="mt-2.5 space-y-2 rounded-xl bg-[#F6F7F9] border border-[#E2E6EE] p-3 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#475569]">Remuneración mensual</span>
                  <span className="font-semibold tabular-nums">
                    {formatPEN(calc.remunerationMonthly)}
                  </span>
                </div>

                <div className="flex justify-between">
                  <span className="text-[#475569]">
                    Pensión ({formatPct(calc.pensionEffectiveRate)})
                  </span>
                  <span className="font-semibold text-[#DC2626] tabular-nums">
                    -{formatPEN(calc.pensionTotalMonthly)}/mes
                  </span>
                </div>

                {scenario.pensionSystem === "afp" && (
                  <div className="pl-3 space-y-0.5 text-[11px] text-[#64748B]">
                    <div className="flex justify-between">
                      <span>Aporte obligatorio ({formatPct(taxConfig.afpMandatoryRate, 1)})</span>
                      <span className="tabular-nums">{formatPEN(calc.pensionMandatoryMonthly)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>
                        Prima seguro ({formatPct(taxConfig.afpInsuranceRate)})
                        {calc.remunerationMonthly > taxConfig.afpMaxInsurableSalary
                          ? " (tope RMA)"
                          : ""}
                      </span>
                      <span className="tabular-nums">{formatPEN(calc.pensionInsuranceMonthly)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>
                        Comisión{" "}
                        {scenario.afpCommissionType === "flujo" ? "flujo" : "saldo (0% boleta)"}
                      </span>
                      <span className="tabular-nums">{formatPEN(calc.pensionCommissionMonthly)}</span>
                    </div>
                  </div>
                )}

                <div className="flex justify-between">
                  <span className="text-[#475569]">
                    IR {scenario.regime === "rxh" ? "4ta" : "5ta"} cat. (
                    {formatPct(calc.effectiveIncomeTaxRate)} efec.)
                  </span>
                  <span className="font-semibold text-[#DC2626] tabular-nums">
                    -{formatPEN(calc.monthlyIncomeTax)}/mes
                  </span>
                </div>

                {calc.taxBracketBreakdown.length > 0 && (
                  <div className="pl-3 space-y-0.5 text-[11px] text-[#64748B]">
                    {calc.taxBracketBreakdown.map((slice) => (
                      <div key={slice.label} className="flex justify-between">
                        <span>
                          {slice.label} ({(slice.rate * 100).toFixed(0)}%)
                        </span>
                        <span className="tabular-nums">{formatPEN(slice.taxAmount)}/año</span>
                      </div>
                    ))}
                  </div>
                )}

                {scenario.regime === "rxh" && (
                  <div className="rounded-lg bg-white border border-[#E2E6EE] p-2 text-[11px] text-[#475569] space-y-0.5">
                    <div className="flex justify-between">
                      <span>Retención 8% en recibo mensual</span>
                      <span className="font-semibold tabular-nums">
                        {formatPEN(calc.rxhMonthlyRetention)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>
                        {calc.rxhAnnualRegularization >= 0
                          ? "Regularización anual a pagar"
                          : "Saldo a favor SUNAT"}
                      </span>
                      <span className="font-semibold tabular-nums">
                        {formatPEN(Math.abs(calc.rxhAnnualRegularization))}
                      </span>
                    </div>
                  </div>
                )}

                {calc.adjustmentItems.length > 0 && (
                  <div className="flex justify-between">
                    <span className="text-[#475569]">Otros beneficios / ajustes</span>
                    <span
                      className={`font-semibold tabular-nums ${
                        calc.monthlyAdjustmentsNet >= 0 ? "text-[#0F766E]" : "text-[#DC2626]"
                      }`}
                    >
                      {formatPEN(calc.monthlyAdjustmentsNet, { signed: true })}/mes
                    </span>
                  </div>
                )}

                {isPlanilla && (
                  <div className="pt-1.5 border-t border-[#E2E6EE] space-y-1 text-[11px]">
                    <div className="flex justify-between">
                      <span className="text-[#475569]">Gratificaciones + Bonif. (anual)</span>
                      <span className="font-semibold text-[#0F766E] tabular-nums">
                        +{formatPEN(calc.gratificationAnnualTotal + calc.gratificationBonusAnnualTotal)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#475569]">CTS anual (inafecta)</span>
                      <span className="font-semibold text-[#0F766E] tabular-nums">
                        +{formatPEN(calc.ctsAnnualTotal)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#475569]">Vacaciones de ley</span>
                      <span className="font-semibold text-[#0F172A]">
                        {calc.vacationDays} días/año
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
