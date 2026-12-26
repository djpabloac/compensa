import { useEffect, useMemo, useRef, useState } from "react";
import {
  mdiCalculatorVariantOutline,
  mdiCheck,
  mdiClockOutline,
  mdiClose,
} from "@mdi/js";
import { EXPENSE_CATEGORY_META } from "@/domain/peru-defaults";
import { evaluateAmountInput, formatExpressionPretty } from "@/domain/math-amount";
import { calculateOpportunityCost } from "@/domain/opportunity-cost";
import { formatPEN } from "@/domain/format";
import type { AssociatedExpense, ExpenseCategory, ExpenseFrequency } from "@/domain/types";
import { AmountInput } from "@/components/ui/AmountInput";
import { MdiIcon } from "@/components/ui/MdiIcon";
import { acquireBodyScrollLock } from "@/utils/body-scroll-lock";

export interface OfferReferenceOption {
  id: string;
  name: string;
  realMonthly: number;
  isBaseline: boolean;
}

export interface SaveExpenseOptions {
  keepOpen?: boolean;
  alsoScenarioIds?: string[];
}

export type ExpenseModalMode = "standard" | "opportunity";

interface ExpenseModalProps {
  open: boolean;
  offerName: string;
  initial?: AssociatedExpense | null;
  initialMode?: ExpenseModalMode;
  otherOffers?: OfferReferenceOption[];
  currentOfferRealMonthlyBeforeEdit?: number | null;
  onClose: () => void;
  onSave: (expense: Omit<AssociatedExpense, "id">, options?: SaveExpenseOptions) => void;
}

const QUICK_PRESETS: Array<{
  label: string;
  category: ExpenseCategory;
  expression: string;
  frequency: ExpenseFrequency;
  amortizeMonths: number;
  note: string;
}> = [
  {
    label: "Alquiler / Mudanza extra",
    category: "vivienda",
    expression: "1200+150",
    frequency: "monthly",
    amortizeMonths: 12,
    note: "Diferencia de alquiler + mantenimiento",
  },
  {
    label: "Movilidad oficina",
    category: "transporte",
    expression: "15*2*20",
    frequency: "monthly",
    amortizeMonths: 12,
    note: "Ida y vuelta x 20 días al mes",
  },
  {
    label: "Almuerzos fuera",
    category: "alimentacion",
    expression: "20*20",
    frequency: "monthly",
    amortizeMonths: 12,
    note: "Menú diario en oficina",
  },
  {
    label: "Servicios / Internet",
    category: "servicios",
    expression: "120+80+50",
    frequency: "monthly",
    amortizeMonths: 12,
    note: "Internet + luz + agua extra",
  },
  {
    label: "Seguro privado",
    category: "salud",
    expression: "320",
    frequency: "monthly",
    amortizeMonths: 12,
    note: "Seguro particular o copago familiar",
  },
  {
    label: "Gasto de mudanza (único)",
    category: "vivienda",
    expression: "1400+600",
    frequency: "one_time",
    amortizeMonths: 12,
    note: "Flete + instalación prorrateado en 12 meses",
  },
];

const WAIT_PRESETS = [1, 2, 3, 6, 9, 12];
const HORIZON_PRESETS = [12, 18, 24, 36];
const CATEGORIES = Object.keys(EXPENSE_CATEGORY_META) as ExpenseCategory[];

export function ExpenseModal({
  open,
  offerName,
  initial,
  initialMode = "standard",
  otherOffers = [],
  currentOfferRealMonthlyBeforeEdit = null,
  onClose,
  onSave,
}: ExpenseModalProps) {
  const [mode, setMode] = useState<ExpenseModalMode>("standard");

  // Estado modo estándar
  const [label, setLabel] = useState("");
  const [category, setCategory] = useState<ExpenseCategory>("transporte");
  const [expression, setExpression] = useState("");
  const [frequency, setFrequency] = useState<ExpenseFrequency>("monthly");
  const [amortizeMonths, setAmortizeMonths] = useState("12");
  const [note, setNote] = useState("");
  const [alsoScenarioIds, setAlsoScenarioIds] = useState<string[]>([]);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Estado asistente de costo de oportunidad / espera
  const [sourceOfferId, setSourceOfferId] = useState<string>("manual");
  const [foregoneMonthly, setForegoneMonthly] = useState("4500");
  const [waitingMonths, setWaitingMonths] = useState("3");
  const [extraSearchMonthly, setExtraSearchMonthly] = useState("0");
  const [oppHorizonMonths, setOppHorizonMonths] = useState("12");
  const [oppCustomLabel, setOppCustomLabel] = useState("");
  const [oppCustomNote, setOppCustomNote] = useState("");
  const [oppLabelDirty, setOppLabelDirty] = useState(false);
  const [oppNoteDirty, setOppNoteDirty] = useState(false);
  const otherOffersRef = useRef(otherOffers);
  otherOffersRef.current = otherOffers;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    return acquireBodyScrollLock();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (!initial) {
      dialogRef.current?.focus();
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onCloseRef.current();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, initial]);

  useEffect(() => {
    if (!open) return;

    setAlsoScenarioIds([]);
    setSavedNotice(null);

    const offersSnapshot = otherOffersRef.current;
    const defaultAlternative =
      offersSnapshot.find((o) => o.isBaseline) ?? offersSnapshot[0] ?? null;

    if (initial?.opportunityMeta) {
      const meta = initial.opportunityMeta;
      setMode("opportunity");
      setSourceOfferId(meta.sourceOfferId ?? "manual");
      setForegoneMonthly(String(meta.foregoneMonthly));
      setWaitingMonths(String(meta.waitingMonths));
      setExtraSearchMonthly(String(meta.extraSearchMonthly));
      setOppHorizonMonths(String(initial.amortizeMonths || 12));
      setOppCustomLabel(initial.label);
      setOppCustomNote(initial.note);
      setOppLabelDirty(true);
      setOppNoteDirty(true);

      setLabel(initial.label);
      setCategory(initial.category);
      setExpression(initial.expression);
      setFrequency(initial.frequency);
      setAmortizeMonths(String(initial.amortizeMonths || 12));
      setNote(initial.note);
      return;
    }

    if (defaultAlternative) {
      setSourceOfferId(defaultAlternative.id);
      setForegoneMonthly(String(Math.max(0, Math.round(defaultAlternative.realMonthly))));
    } else {
      setSourceOfferId("manual");
      setForegoneMonthly("4500");
    }
    setWaitingMonths("3");
    setExtraSearchMonthly("0");
    setOppHorizonMonths("12");
    setOppCustomLabel("");
    setOppCustomNote("");
    setOppLabelDirty(false);
    setOppNoteDirty(false);

    if (initial) {
      setMode("standard");
      setLabel(initial.label);
      setCategory(initial.category);
      setExpression(initial.expression);
      setFrequency(initial.frequency);
      setAmortizeMonths(String(initial.amortizeMonths || 12));
      setNote(initial.note);
    } else {
      setMode(initialMode);
      setLabel("");
      setCategory("transporte");
      setExpression("");
      setFrequency("monthly");
      setAmortizeMonths("12");
      setNote("");
    }
  }, [open, initial, initialMode]);

  const selectedAlternative = useMemo(
    () => otherOffers.find((o) => o.id === sourceOfferId) ?? null,
    [otherOffers, sourceOfferId],
  );

  const oppResult = useMemo(
    () =>
      calculateOpportunityCost({
        foregoneMonthly: Number(foregoneMonthly) || 0,
        waitingMonths: Number(waitingMonths) || 0,
        extraSearchMonthly: Number(extraSearchMonthly) || 0,
        amortizeMonths: Number(oppHorizonMonths) || 12,
        targetOfferRealMonthlyBeforeCost: currentOfferRealMonthlyBeforeEdit,
        alternativeLabel: selectedAlternative?.name,
      }),
    [
      foregoneMonthly,
      waitingMonths,
      extraSearchMonthly,
      oppHorizonMonths,
      currentOfferRealMonthlyBeforeEdit,
      selectedAlternative,
    ],
  );

  if (!open) return null;

  const evalRes = evaluateAmountInput(expression);
  const parsedMonths = Math.max(1, Math.round(Number(amortizeMonths) || 12));
  const rawSoles = evalRes.valid && evalRes.cents !== null ? evalRes.cents / 100 : 0;
  const monthlyImpact =
    frequency === "monthly"
      ? rawSoles
      : frequency === "annual"
        ? rawSoles / 12
        : rawSoles / parsedMonths;

  const oppEffectiveLabel = (oppLabelDirty ? oppCustomLabel : oppResult.suggestedLabel).trim();
  const oppEffectiveNote = (oppNoteDirty ? oppCustomNote : oppResult.suggestedNote).trim();

  const canSubmitStandard = Boolean(
    label.trim() && evalRes.valid && evalRes.cents !== null && evalRes.cents > 0,
  );
  const canSubmitOpportunity = Boolean(oppResult.valid && oppEffectiveLabel);
  const canSubmit = mode === "opportunity" ? canSubmitOpportunity : canSubmitStandard;

  const toggleAlsoScenario = (id: string) => {
    setAlsoScenarioIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleSelectAlternative = (offerId: string) => {
    setSourceOfferId(offerId);
    if (offerId === "manual") return;
    const found = otherOffers.find((o) => o.id === offerId);
    if (found) {
      setForegoneMonthly(String(Math.max(0, Math.round(found.realMonthly))));
    }
  };

  const handleMoveToStandardEditor = () => {
    if (!oppResult.valid) return;
    setLabel(oppEffectiveLabel);
    setCategory("oportunidad");
    setExpression(oppResult.expression);
    setFrequency("one_time");
    setAmortizeMonths(String(oppResult.amortizeMonths));
    setNote(oppEffectiveNote);
    setMode("standard");
  };

  const handleSubmit = (keepOpen = false) => {
    if (mode === "opportunity") {
      if (!canSubmitOpportunity) return;
      onSave(
        {
          label: oppEffectiveLabel,
          category: "oportunidad",
          expression: oppResult.expression,
          amountCents: oppResult.amountCents,
          frequency: "one_time",
          amortizeMonths: oppResult.amortizeMonths,
          note: oppEffectiveNote,
          opportunityMeta: {
            sourceOfferId,
            foregoneMonthly: Number(foregoneMonthly) || 0,
            waitingMonths: Number(waitingMonths) || 0,
            extraSearchMonthly: Number(extraSearchMonthly) || 0,
          },
        },
        { keepOpen: false },
      );
      onClose();
      return;
    }

    if (!canSubmitStandard || evalRes.cents === null) return;
    const savedLabel = label.trim();
    onSave(
      {
        label: savedLabel,
        category,
        expression: evalRes.normalizedExpression || expression.trim(),
        amountCents: evalRes.cents,
        frequency,
        amortizeMonths: frequency === "one_time" ? parsedMonths : 12,
        note: note.trim(),
      },
      { keepOpen, alsoScenarioIds: !initial ? alsoScenarioIds : undefined },
    );

    if (keepOpen && !initial) {
      setLabel("");
      setExpression("");
      setNote("");
      setSavedNotice(`"${savedLabel}" agregado. Puedes cargar el siguiente.`);
      return;
    }
    onClose();
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0F172A]/45 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={initial ? "Editar gasto asociado" : "Agregar gasto asociado"}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white shadow-2xl border border-[#E2E6EE] outline-none"
      >
        <div className="sticky top-0 z-10 border-b border-[#E2E6EE] bg-white/95 backdrop-blur px-5 pt-4 pb-3 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-[#0F172A]">
                {initial ? "Editar gasto asociado" : "Agregar gasto asociado"}
              </h2>
              <p className="text-xs text-[#64748B]">Para: {offerName}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="h-9 w-9 rounded-full flex items-center justify-center text-[#64748B] hover:bg-[#EEF1F5] hover:text-[#0F172A] cursor-pointer"
            >
              <MdiIcon path={mdiClose} className="h-5 w-5" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#EEF1F5] p-1">
            <button
              type="button"
              onClick={() => setMode("standard")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 sm:py-1.5 px-2 text-xs font-bold transition-colors cursor-pointer ${
                mode === "standard"
                  ? "bg-white text-[#0F172A] shadow-2xs"
                  : "text-[#64748B] hover:text-[#0F172A]"
              }`}
            >
              <MdiIcon path={mdiCalculatorVariantOutline} className="h-3.5 w-3.5 shrink-0" />
              <span>Gasto normal</span>
            </button>
            <button
              type="button"
              onClick={() => setMode("opportunity")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 sm:py-1.5 px-2 text-xs font-bold transition-colors cursor-pointer ${
                mode === "opportunity"
                  ? "bg-white text-[#0E7490] shadow-2xs"
                  : "text-[#64748B] hover:text-[#0F172A]"
              }`}
            >
              <MdiIcon path={mdiClockOutline} className="h-3.5 w-3.5 shrink-0" />
              <span className="sm:hidden">Costo de espera</span>
              <span className="hidden sm:inline">Costo de espera / oportunidad</span>
            </button>
          </div>
        </div>

        {mode === "opportunity" ? (
          <div className="p-5 space-y-4">
            <div className="rounded-xl border border-[#A5F3FC] bg-[#ECFEFF] px-3.5 py-2.5 text-xs text-[#155E75] leading-relaxed">
              Calcula cuánto dejas de percibir mientras esperas conseguir esta plaza (por pocas
              vacantes, procesos largos o barreras de selección) frente a aceptar hoy una opción
              inmediata. Se guarda como fórmula prorrateada.
            </div>

            <div>
              <span className="block text-xs font-semibold text-[#334155] mb-1.5">
                ¿Qué ingreso mensual dejas de percibir mientras esperas?
              </span>
              {otherOffers.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {otherOffers.map((offer) => (
                    <button
                      key={offer.id}
                      type="button"
                      onClick={() => handleSelectAlternative(offer.id)}
                      className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                        sourceOfferId === offer.id
                          ? "border-[#0E7490] bg-[#CFFAFE] text-[#155E75]"
                          : "border-[#E2E6EE] bg-[#F6F7F9] text-[#475569] hover:border-[#0E7490]"
                      }`}
                    >
                      {offer.name} ({formatPEN(offer.realMonthly, { decimals: 0 })}/m)
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => handleSelectAlternative("manual")}
                    className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                      sourceOfferId === "manual"
                        ? "border-[#0E7490] bg-[#CFFAFE] text-[#155E75]"
                        : "border-[#E2E6EE] bg-[#F6F7F9] text-[#475569] hover:border-[#0E7490]"
                    }`}
                  >
                    Monto manual
                  </button>
                </div>
              )}

              <div className="flex items-center gap-1.5 h-11 rounded-xl border border-[#CBD2DF] bg-white px-3 focus-within:border-[#0E7490] focus-within:ring-2 focus-within:ring-[#0E7490]/15">
                <span className="text-sm font-semibold text-[#64748B]">S/</span>
                <input
                  type="number"
                  min={0}
                  step={100}
                  value={foregoneMonthly}
                  onChange={(e) => {
                    setSourceOfferId("manual");
                    setForegoneMonthly(e.target.value);
                  }}
                  aria-label="Ingreso mensual que dejas de percibir"
                  className="w-full bg-transparent text-base sm:text-sm font-bold text-[#0F172A] tabular-nums outline-none"
                />
                <span className="text-xs text-[#64748B] shrink-0">/ mes</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="opp-wait-months"
                  className="block text-xs font-semibold text-[#334155] mb-1.5"
                >
                  Meses estimados de espera
                </label>
                <div className="flex flex-wrap gap-1 mb-1.5">
                  {WAIT_PRESETS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setWaitingMonths(String(m))}
                      className={`rounded-lg px-2.5 py-1.5 sm:px-2 sm:py-1 text-xs sm:text-[11px] font-bold cursor-pointer ${
                        Number(waitingMonths) === m
                          ? "bg-[#0E7490] text-white"
                          : "bg-[#EEF1F5] text-[#475569] hover:text-[#0F172A]"
                      }`}
                    >
                      {m}m
                    </button>
                  ))}
                </div>
                <input
                  id="opp-wait-months"
                  type="number"
                  min={0.5}
                  max={36}
                  step={0.5}
                  value={waitingMonths}
                  onChange={(e) => setWaitingMonths(e.target.value)}
                  className="w-full h-11 sm:h-10 rounded-xl border border-[#CBD2DF] px-3 text-base sm:text-sm font-bold tabular-nums text-[#0F172A] outline-none focus:border-[#0E7490]"
                />
              </div>

              <div>
                <label
                  htmlFor="opp-horizon-months"
                  className="block text-xs font-semibold text-[#334155] mb-1.5"
                >
                  Prorratear en (horizonte)
                </label>
                <div className="flex flex-wrap gap-1 mb-1.5">
                  {HORIZON_PRESETS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setOppHorizonMonths(String(m))}
                      className={`rounded-lg px-2.5 py-1.5 sm:px-2 sm:py-1 text-xs sm:text-[11px] font-bold cursor-pointer ${
                        Number(oppHorizonMonths) === m
                          ? "bg-[#0F766E] text-white"
                          : "bg-[#EEF1F5] text-[#475569] hover:text-[#0F172A]"
                      }`}
                    >
                      {m}m
                    </button>
                  ))}
                </div>
                <input
                  id="opp-horizon-months"
                  type="number"
                  min={1}
                  max={60}
                  step={1}
                  value={oppHorizonMonths}
                  onChange={(e) => setOppHorizonMonths(e.target.value)}
                  className="w-full h-11 sm:h-10 rounded-xl border border-[#CBD2DF] px-3 text-base sm:text-sm font-bold tabular-nums text-[#0F172A] outline-none focus:border-[#0F766E]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="opp-extra-search"
                className="block text-xs font-semibold text-[#334155] mb-1"
              >
                Gasto mensual extra en la búsqueda (opcional)
              </label>
              <div className="flex items-center gap-1.5 h-11 sm:h-10 rounded-xl border border-[#CBD2DF] bg-white px-3 focus-within:border-[#0E7490]">
                <span className="text-sm font-semibold text-[#64748B]">S/</span>
                <input
                  id="opp-extra-search"
                  type="number"
                  min={0}
                  step={50}
                  value={extraSearchMonthly}
                  onChange={(e) => setExtraSearchMonthly(e.target.value)}
                  placeholder="0"
                  className="w-full bg-transparent text-base sm:text-sm font-semibold text-[#0F172A] tabular-nums outline-none"
                />
                <span className="text-xs text-[#64748B] shrink-0">/ mes</span>
              </div>
              <p className="mt-1 text-[11px] text-[#64748B]">
                Ej. traslados a entrevistas, cursos, certificaciones o gastos fijos durante la espera.
              </p>
            </div>

            {/* Resultado en vivo + punto de equilibrio */}
            <div className="rounded-xl border border-[#E2E6EE] bg-[#F8FAFC] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <span className="block text-[11px] font-semibold text-[#64748B]">
                    Total dejado de percibir
                  </span>
                  <span className="text-lg font-extrabold text-[#0F172A] tabular-nums">
                    {formatPEN(oppResult.totalOpportunityCost)}
                  </span>
                  {oppResult.expression && (
                    <span className="ml-2 inline-flex rounded bg-[#CCFBF1] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#115E59]">
                      {formatExpressionPretty(oppResult.expression)}
                    </span>
                  )}
                </div>
                <div className="text-right">
                  <span className="block text-[11px] font-semibold text-[#64748B]">
                    Impacto mensual ({oppResult.amortizeMonths}m)
                  </span>
                  <span className="text-base font-extrabold text-[#B45309] tabular-nums">
                    -{formatPEN(oppResult.monthlyImpact)}/m
                  </span>
                </div>
              </div>

              {oppResult.valid && oppResult.monthlyGainOverAlternative !== null && (
                <div
                  className={`rounded-lg px-3 py-2 text-xs leading-snug ${
                    oppResult.totalMonthsFromTodayToBreakEven === null
                      ? "bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B]"
                      : oppResult.totalMonthsFromTodayToBreakEven > 18
                        ? "bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E]"
                        : "bg-[#F0FDFA] border border-[#99F6E4] text-[#115E59]"
                  }`}
                >
                  {oppResult.totalMonthsFromTodayToBreakEven !== null &&
                  oppResult.workMonthsToBreakEven !== null ? (
                    <>
                      <strong>Punto de equilibrio:</strong> esta oferta deja{" "}
                      <strong>
                        {formatPEN(oppResult.monthlyGainOverAlternative, { signed: true })}/mes
                      </strong>{" "}
                      más que la alternativa; necesitas{" "}
                      <strong>~{Math.ceil(oppResult.workMonthsToBreakEven)} meses trabajando</strong>{" "}
                      (<strong>mes {Math.ceil(oppResult.totalMonthsFromTodayToBreakEven)}</strong>{" "}
                      desde hoy) solo para recuperar la espera.
                    </>
                  ) : (
                    <>
                      <strong>Alerta de empate:</strong> el neto mensual de esta oferta (antes de
                      este costo) no supera el monto que dejas de percibir, por lo que la espera no
                      se recupera económicamente.
                    </>
                  )}
                </div>
              )}

              {oppResult.valid && (
                <button
                  type="button"
                  onClick={handleMoveToStandardEditor}
                  className="text-[11px] font-semibold text-[#0E7490] hover:underline cursor-pointer"
                >
                  Editar esta fórmula libremente en «Gasto normal»
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2.5">
              <div>
                <label
                  htmlFor="opp-label"
                  className="block text-xs font-semibold text-[#334155] mb-1"
                >
                  Concepto en la oferta
                </label>
                <input
                  id="opp-label"
                  type="text"
                  value={oppLabelDirty ? oppCustomLabel : oppResult.suggestedLabel}
                  onChange={(e) => {
                    setOppLabelDirty(true);
                    setOppCustomLabel(e.target.value);
                  }}
                  className="w-full h-11 sm:h-10 rounded-xl border border-[#CBD2DF] px-3 text-base sm:text-sm text-[#0F172A] outline-none focus:border-[#0E7490]"
                />
              </div>

              <div>
                <label
                  htmlFor="opp-note"
                  className="block text-xs font-semibold text-[#334155] mb-1"
                >
                  Nota de contexto (editable)
                </label>
                <input
                  id="opp-note"
                  type="text"
                  value={oppNoteDirty ? oppCustomNote : oppResult.suggestedNote}
                  onChange={(e) => {
                    setOppNoteDirty(true);
                    setOppCustomNote(e.target.value);
                  }}
                  className="w-full h-11 sm:h-10 rounded-xl border border-[#CBD2DF] px-3 text-base sm:text-xs text-[#0F172A] outline-none focus:border-[#0E7490]"
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="p-5 space-y-4">
            {savedNotice && (
              <div className="flex items-center gap-1.5 rounded-xl bg-[#CCFBF1] border border-[#0F766E]/25 px-3 py-2 text-xs font-semibold text-[#115E59]">
                <MdiIcon path={mdiCheck} className="h-3.5 w-3.5 shrink-0" />
                {savedNotice}
              </div>
            )}

            {!initial && (
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B] mb-2">
                  Plantillas rápidas (toca para rellenar)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setLabel(preset.label);
                        setCategory(preset.category);
                        setExpression(preset.expression);
                        setFrequency(preset.frequency);
                        setAmortizeMonths(String(preset.amortizeMonths));
                        setNote(preset.note);
                        setSavedNotice(null);
                      }}
                      className="rounded-full border border-[#E2E6EE] bg-[#F6F7F9] px-2.5 py-1 text-xs font-medium text-[#334155] hover:border-[#0F766E] hover:bg-[#CCFBF1]/40 hover:text-[#0F766E] transition-colors cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setMode("opportunity")}
                    className="rounded-full border border-[#A5F3FC] bg-[#ECFEFF] px-2.5 py-1 text-xs font-semibold text-[#0E7490] hover:bg-[#CFFAFE] transition-colors cursor-pointer"
                  >
                    + Calcular espera / oportunidad
                  </button>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#334155] mb-1.5">
                Monto u operación aritmética
              </label>
              <AmountInput
                value={expression}
                onChange={(next) => {
                  setExpression(next);
                  setSavedNotice(null);
                }}
                autoFocus={Boolean(initial)}
                onEnter={() => handleSubmit(false)}
              />
            </div>

            <div>
              <label
                htmlFor="expense-label"
                className="block text-xs font-semibold text-[#334155] mb-1"
              >
                Concepto del gasto
              </label>
              <input
                id="expense-label"
                type="text"
                value={label}
                onChange={(e) => {
                  setLabel(e.target.value);
                  setSavedNotice(null);
                }}
                placeholder="Ej. Pasajes ida y vuelta, Alquiler cuarto, Almuerzos..."
                className="w-full h-11 rounded-xl border border-[#CBD2DF] px-3 text-base sm:text-sm text-[#0F172A] outline-none focus:border-[#0F766E] focus:ring-2 focus:ring-[#0F766E]/15"
              />
            </div>

            <div>
              <span className="block text-xs font-semibold text-[#334155] mb-1.5">Categoría</span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {CATEGORIES.map((cat) => {
                  const meta = EXPENSE_CATEGORY_META[cat];
                  const active = category === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`rounded-xl border px-2.5 py-2 text-xs font-semibold text-left transition-all cursor-pointer ${
                        active
                          ? "border-[#0F766E] bg-[#CCFBF1]/50 text-[#115E59]"
                          : "border-[#E2E6EE] bg-white text-[#475569] hover:bg-[#F6F7F9]"
                      }`}
                    >
                      {meta.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <span className="block text-xs font-semibold text-[#334155] mb-1.5">Frecuencia</span>
                <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#EEF1F5] p-1">
                  {(
                    [
                      { id: "monthly", label: "Mensual" },
                      { id: "annual", label: "Anual" },
                      { id: "one_time", label: "Único" },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setFrequency(item.id)}
                      className={`rounded-lg py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        frequency === item.id
                          ? "bg-white text-[#0F172A] shadow-xs"
                          : "text-[#64748B] hover:text-[#0F172A]"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {frequency === "one_time" ? (
                <div>
                  <label
                    htmlFor="amortize-months"
                    className="block text-xs font-semibold text-[#334155] mb-1.5"
                  >
                    Prorratear en (meses)
                  </label>
                  <input
                    id="amortize-months"
                    type="number"
                    min={1}
                    max={60}
                    value={amortizeMonths}
                    onChange={(e) => setAmortizeMonths(e.target.value)}
                    className="w-full h-11 sm:h-10 rounded-xl border border-[#CBD2DF] px-3 text-base sm:text-sm font-semibold tabular-nums text-[#0F172A] outline-none focus:border-[#0F766E]"
                  />
                </div>
              ) : (
                <div className="rounded-xl bg-[#F6F7F9] border border-[#E2E6EE] px-3 py-2 flex flex-col justify-center">
                  <span className="text-[11px] text-[#64748B]">Impacto mensual equivalente</span>
                  <span className="text-sm font-bold text-[#0F172A] tabular-nums">
                    {formatPEN(monthlyImpact)} / mes
                  </span>
                </div>
              )}
            </div>

            {frequency === "one_time" && (
              <div className="rounded-xl bg-[#F6F7F9] border border-[#E2E6EE] px-3 py-2 flex items-center justify-between">
                <span className="text-xs text-[#475569]">
                  Equivalente mensual ({parsedMonths} meses)
                </span>
                <span className="text-sm font-bold text-[#0F172A] tabular-nums">
                  {formatPEN(monthlyImpact)} / mes
                </span>
              </div>
            )}

            <div>
              <label
                htmlFor="expense-note"
                className="block text-xs font-semibold text-[#334155] mb-1"
              >
                Detalle opcional (qué representa cada número)
              </label>
              <input
                id="expense-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ej. S/ 18 taxi x 2 viajes x 12 días presenciales"
                className="w-full h-11 sm:h-10 rounded-xl border border-[#CBD2DF] px-3 text-base sm:text-sm text-[#0F172A] outline-none focus:border-[#0F766E]"
              />
            </div>

            {!initial && otherOffers.length > 0 && (
              <div className="rounded-xl border border-[#E2E6EE] bg-[#F8FAFC] p-3">
                <span className="block text-xs font-semibold text-[#334155] mb-2">
                  Aplicar también a otras ofertas (opcional)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {otherOffers.map((offer) => {
                    const checked = alsoScenarioIds.includes(offer.id);
                    return (
                      <button
                        key={offer.id}
                        type="button"
                        onClick={() => toggleAlsoScenario(offer.id)}
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                          checked
                            ? "border-[#0F766E] bg-[#CCFBF1] text-[#115E59]"
                            : "border-[#CBD2DF] bg-white text-[#475569] hover:border-[#0F766E]"
                        }`}
                      >
                        {checked && <MdiIcon path={mdiCheck} className="h-3 w-3" />}
                        {offer.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="sticky bottom-0 flex flex-col sm:flex-row sm:items-center sm:justify-end gap-2 border-t border-[#E2E6EE] bg-white px-5 pt-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] sm:pb-3.5">
          <button
            type="button"
            disabled={!canSubmit}
            onClick={() => handleSubmit(false)}
            className="w-full sm:w-auto h-11 sm:h-10 order-1 sm:order-3 rounded-xl bg-[#0F766E] px-5 text-sm font-semibold text-white hover:bg-[#115E59] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
          >
            {mode === "opportunity"
              ? initial
                ? "Guardar cambios"
                : "Aplicar costo de espera"
              : initial
                ? "Guardar cambios"
                : "Agregar gasto"}
          </button>

          <div className="flex items-center gap-2 w-full sm:w-auto order-2 sm:order-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 sm:flex-initial h-10 rounded-xl border border-[#CBD2DF] px-4 text-sm font-semibold text-[#475569] hover:bg-[#F6F7F9] cursor-pointer"
            >
              Cancelar
            </button>
            {!initial && mode === "standard" && (
              <button
                type="button"
                disabled={!canSubmit}
                onClick={() => handleSubmit(true)}
                className="flex-1 sm:flex-initial h-10 rounded-xl border border-[#0F766E] bg-white px-4 text-sm font-semibold text-[#0F766E] hover:bg-[#CCFBF1]/40 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                Guardar y otro
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
