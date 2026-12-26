import { useEffect, useMemo, useRef, useState } from "react";
import {
  mdiArrowLeft,
  mdiBriefcaseOutline,
  mdiChartBar,
  mdiChevronDown,
  mdiDeleteSweepOutline,
  mdiDownload,
  mdiEraser,
  mdiFileDocumentOutline,
  mdiFilePdfBox,
  mdiGithub,
  mdiInformationOutline,
  mdiLicense,
  mdiPlus,
  mdiRestore,
  mdiShareVariantOutline,
  mdiShieldLockOutline,
  mdiTuneVariant,
  mdiUndo,
  mdiUpload,
} from "@mdi/js";
import {
  calculateScenario,
  getRealAmountByMode,
  getRegimeChangePatch,
  normalizeExpenseMonthly,
} from "@/domain/calculator";
import {
  LICENSE_NAME,
  LICENSE_URL,
  PREVIEW_BADGE_LABEL,
  PREVIEW_BADGE_SHORT,
  PREVIEW_DISCLAIMER_BODY,
  PREVIEW_DISCLAIMER_TITLE,
  PREVIEW_NOTICE_VERSION,
  PREVIEW_SHORT_NOTICE,
  REPO_GITHUB_DISPLAY,
  REPO_GITHUB_URL,
  isPreviewNoticeDismissed,
  persistPreviewNoticePreference,
  shouldShowPreviewNotice,
} from "@/domain/disclaimer";
import { exportComparisonHtmlReport, exportComparisonPdf } from "@/utils/download";
import type { AssociatedExpense, ComparisonViewMode, ScenarioCalculation } from "@/domain/types";
import { MAX_IMPORT_BYTES, isExactSampleScenarioSet } from "@/state/compensa-state";
import { useCompensaStore } from "@/state/useCompensaStore";
import { AutocompleteSelect } from "@/components/ui/AutocompleteSelect";
import { CompensaMark } from "@/components/ui/CompensaMark";
import { MdiIcon } from "@/components/ui/MdiIcon";
import { PreviewOnboardingModal } from "@/components/ui/PreviewOnboardingModal";
import { RegimeExplorerSheet } from "@/components/ui/RegimeExplorerSheet";
import { OfferCard } from "@/components/offers/OfferCard";
import { ComparisonDetails, VerdictBanner } from "@/components/compare/ComparisonDashboard";
import { PeruRulesPanel } from "@/components/settings/PeruRulesPanel";
import {
  ExpenseModal,
  type ExpenseModalMode,
  type SaveExpenseOptions,
} from "@/components/expenses/ExpenseModal";

type MobileTab = "compare" | "offers";

interface UndoExpenseState {
  scenarioId: string;
  expense: AssociatedExpense;
  index: number;
}

const VIEW_MODES: Array<{ id: ComparisonViewMode; label: string; short: string }> = [
  { id: "monthly", label: "Mensual", short: "Mensual" },
  { id: "annual", label: "Anual", short: "Anual" },
];

function getBrowserStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function App() {
  const store = useCompensaStore();
  // En celular, si aún no hay sueldos cargados abrimos directo en "Ofertas" para evitar pasos extra.
  const [mobileTab, setMobileTab] = useState<MobileTab>(() =>
    store.scenarios.some((s) => s.grossMonthly > 0) ? "compare" : "offers",
  );
  const [showRules, setShowRules] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [focusedOfferId, setFocusedOfferId] = useState<string | null>(null);
  const [previewNoticeOpen, setPreviewNoticeOpen] = useState<boolean>(() =>
    shouldShowPreviewNotice(getBrowserStorage()),
  );
  const [previewNoticeDismissed, setPreviewNoticeDismissed] = useState<boolean>(() =>
    isPreviewNoticeDismissed(getBrowserStorage()),
  );
  const [sampleBannerHidden, setSampleBannerHidden] = useState(false);
  const [regimeSheetState, setRegimeSheetState] = useState<{
    open: boolean;
    source: "onboarding" | "offer";
    scenarioId: string | null;
  }>({ open: false, source: "onboarding", scenarioId: null });
  const [expenseModalState, setExpenseModalState] = useState<{
    open: boolean;
    scenarioId: string;
    editing: AssociatedExpense | null;
    initialMode: ExpenseModalMode;
  }>({ open: false, scenarioId: "", editing: null, initialMode: "standard" });
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [undoExpense, setUndoExpense] = useState<UndoExpenseState | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const feedbackTimerRef = useRef<number | null>(null);

  const showFeedback = (message: string, undo?: UndoExpenseState, durationMs = 3800) => {
    setFeedbackMessage(message);
    setUndoExpense(undo ?? null);
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedbackMessage(null);
      setUndoExpense(null);
      feedbackTimerRef.current = null;
    }, durationMs);
  };

  useEffect(() => {
    if (!exportMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExportMenuOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [exportMenuOpen]);

  const handleConfirmPreviewNotice = (dontShowAgain: boolean) => {
    persistPreviewNoticePreference(getBrowserStorage(), dontShowAgain);
    setPreviewNoticeDismissed(dontShowAgain);
    setPreviewNoticeOpen(false);
  };

  const isViewingSample = useMemo(
    () => isExactSampleScenarioSet(store.scenarios),
    [store.scenarios],
  );
  const hasAnySalary = useMemo(
    () => store.scenarios.some((s) => s.grossMonthly > 0),
    [store.scenarios],
  );

  const calculations = useMemo(() => {
    const map: Record<string, ScenarioCalculation> = {};
    for (const scenario of store.scenarios) {
      map[scenario.id] = calculateScenario(scenario, store.taxConfig);
    }
    return map;
  }, [store.scenarios, store.taxConfig]);

  const baselineScenario = useMemo(
    () => store.scenarios.find((s) => s.isBaseline) ?? store.scenarios[0] ?? null,
    [store.scenarios],
  );
  const baselineCalc = baselineScenario ? calculations[baselineScenario.id] : null;

  const winnerId = useMemo(() => {
    if (store.scenarios.length === 0) return null;
    let bestId = store.scenarios[0].id;
    let bestVal = -Infinity;
    for (const s of store.scenarios) {
      const val = getRealAmountByMode(calculations[s.id], store.viewMode);
      if (val > bestVal) {
        bestVal = val;
        bestId = s.id;
      }
    }
    return bestId;
  }, [store.scenarios, calculations, store.viewMode]);

  const modalScenario = store.scenarios.find((s) => s.id === expenseModalState.scenarioId);
  const regimeSheetScenario = regimeSheetState.scenarioId
    ? (store.scenarios.find((s) => s.id === regimeSheetState.scenarioId) ?? null)
    : null;
  const regimeSheetCurrentReal = regimeSheetScenario
    ? getRealAmountByMode(calculations[regimeSheetScenario.id], store.viewMode)
    : null;

  const otherOffersForModal = useMemo(() => {
    return store.scenarios
      .filter((s) => s.id !== expenseModalState.scenarioId)
      .map((s) => ({
        id: s.id,
        name: s.name,
        realMonthly: calculations[s.id].realMonthlyWithCts,
        isBaseline: s.isBaseline,
      }));
  }, [store.scenarios, calculations, expenseModalState.scenarioId]);

  const currentOfferRealBeforeEdit = useMemo(() => {
    if (!modalScenario) return null;
    const baseReal = calculations[modalScenario.id].realMonthlyWithCts;
    if (!expenseModalState.editing) return baseReal;
    const editingImpact = normalizeExpenseMonthly(expenseModalState.editing).monthlyEquivalent;
    return baseReal + editingImpact;
  }, [modalScenario, calculations, expenseModalState.editing]);

  const baselineOptions = useMemo(
    () =>
      store.scenarios.map((s) => ({
        value: s.id,
        label: s.name || "Sin nombre",
        description: s.company || undefined,
      })),
    [store.scenarios],
  );

  const handleImportFile = (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      showFeedback("El archivo supera el límite permitido de 512 KB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      const res = store.importJson(text);
      showFeedback(res.ok ? "Escenarios importados correctamente." : (res.error ?? "Error"));
    };
    reader.readAsText(file);
  };

  const handleClearLocalData = () => {
    setExportMenuOpen(false);
    const firstId = store.clearLocalData();
    persistPreviewNoticePreference(getBrowserStorage(), false);
    setPreviewNoticeDismissed(false);
    setShowRules(false);
    setMobileTab("offers");
    setFocusedOfferId(firstId);
    showFeedback("Datos eliminados del localStorage de este navegador.");
  };

  const handleExportPdf = () => {
    setExportMenuOpen(false);
    try {
      const filename = exportComparisonPdf({
        scenarios: store.scenarios,
        calculations,
        taxConfig: store.taxConfig,
        isTaxConfigModified: store.isTaxConfigModified,
        viewMode: store.viewMode,
        winnerId,
      });
      showFeedback(`PDF descargado: ${filename}`);
    } catch {
      showFeedback("No se pudo generar el PDF. Inténtalo nuevamente.");
    }
  };

  const handleExportHtml = () => {
    setExportMenuOpen(false);
    try {
      const filename = exportComparisonHtmlReport({
        scenarios: store.scenarios,
        calculations,
        taxConfig: store.taxConfig,
        isTaxConfigModified: store.isTaxConfigModified,
        viewMode: store.viewMode,
        winnerId,
      });
      showFeedback(`Reporte HTML descargado: ${filename}`);
    } catch {
      showFeedback("No se pudo generar el reporte HTML. Inténtalo nuevamente.");
    }
  };

  const handleAddScenario = () => {
    const newId = store.addScenario();
    setShowRules(false);
    setMobileTab("offers");
    setFocusedOfferId(newId);
  };

  const handleStartFresh = () => {
    const firstId = store.startFresh();
    setShowRules(false);
    setMobileTab("offers");
    setFocusedOfferId(firstId);
    showFeedback("Listo: 2 ofertas en blanco para ingresar tus montos.");
  };

  const handleResetSamples = () => {
    store.resetSampleData();
    setShowRules(false);
    setSampleBannerHidden(false);
    showFeedback("Ejemplo cargado: 3 propuestas para ver cómo funciona.");
  };

  const handleDeleteExpense = (scenarioId: string, expenseId: string) => {
    const targetScenario = store.scenarios.find((s) => s.id === scenarioId);
    const expenseIndex = targetScenario?.expenses.findIndex((e) => e.id === expenseId) ?? -1;
    const removed = expenseIndex >= 0 ? targetScenario?.expenses[expenseIndex] : undefined;

    store.deleteExpense(scenarioId, expenseId);
    if (removed) {
      showFeedback(
        `Gasto "${removed.label}" eliminado.`,
        { scenarioId, expense: removed, index: expenseIndex },
        5000,
      );
    }
  };

  const handleUndoDeleteExpense = () => {
    if (!undoExpense) return;
    store.restoreExpense(undoExpense.scenarioId, undoExpense.expense, undoExpense.index);
    setFeedbackMessage(null);
    setUndoExpense(null);
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
  };

  const handleSaveModalExpense = (
    expense: Omit<AssociatedExpense, "id">,
    options?: SaveExpenseOptions,
  ) => {
    if (!modalScenario) return;
    if (expenseModalState.editing) {
      store.updateExpense(modalScenario.id, expenseModalState.editing.id, expense);
      return;
    }
    const targets = [modalScenario.id, ...(options?.alsoScenarioIds ?? [])];
    store.addExpenseToMany(targets, expense);
    if (targets.length > 1) {
      showFeedback(`Gasto "${expense.label}" agregado a ${targets.length} ofertas.`);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-[#0F172A] pb-[calc(4.25rem+env(safe-area-inset-bottom))] md:pb-12">
      {/* Cabecera fija: compacta en móvil para que logo, título y badge nunca se recorten */}
      <header className="sticky top-0 z-30 border-b border-[#E2E6EE] bg-white/95 backdrop-blur">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <CompensaMark className="h-8 w-8 sm:h-9 sm:w-9 shrink-0 rounded-xl shadow-2xs" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-[#0F172A] whitespace-nowrap">
                  Compensa
                </h1>
                <button
                  type="button"
                  onClick={() => setPreviewNoticeOpen(true)}
                  title="Ver aviso de versión preview y descargo de responsabilidad"
                  className="inline-flex rounded-full bg-[#EFF6FF] border border-[#BFDBFE] px-1.5 sm:px-2 py-0.5 text-[10px] font-extrabold text-[#1D4ED8] shrink-0 hover:bg-[#DBEAFE] cursor-pointer"
                >
                  {PREVIEW_BADGE_SHORT}
                </button>
                <button
                  type="button"
                  onClick={() => setShowRules((v) => !v)}
                  title="Configurar UIT, RMV, AFP, ONP y tramos tributarios de Perú"
                  className={`hidden sm:inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold transition-colors cursor-pointer shrink-0 ${
                    showRules
                      ? "bg-[#0F766E] text-white"
                      : "bg-[#EEF1F5] text-[#475569] hover:bg-[#E2E6EE] hover:text-[#0F172A]"
                  }`}
                >
                  <MdiIcon path={mdiTuneVariant} className="h-3.5 w-3.5" />
                  Perú {store.isTaxConfigModified ? "Custom" : "2026"}
                  {store.isTaxConfigModified && !showRules && (
                    <span className="h-1.5 w-1.5 rounded-full bg-[#D97706]" />
                  )}
                </button>
              </div>
              <p className="hidden sm:block text-[11px] text-[#64748B] truncate">
                Compara propuestas y descubre cuánto te queda libre
              </p>
            </div>
          </div>

          {/* Acciones globales: icono Exportar en móvil + Nueva oferta */}
          <div className="flex items-center gap-2 shrink-0">
            <div ref={exportMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setExportMenuOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={exportMenuOpen}
                aria-label="Exportar o importar"
                className="h-10 w-10 sm:h-9 sm:w-auto rounded-xl border border-[#CBD2DF] bg-white sm:px-3 flex items-center justify-center gap-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F6F7F9] cursor-pointer"
              >
                <MdiIcon path={mdiShareVariantOutline} className="h-4 w-4 text-[#0F766E]" />
                <span className="hidden sm:inline">Exportar</span>
                <MdiIcon path={mdiChevronDown} className="hidden sm:block h-4 w-4 text-[#64748B]" />
              </button>

              {exportMenuOpen && (
                <div
                  role="menu"
                  className="fixed inset-x-4 top-[60px] sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-1.5 sm:w-64 rounded-2xl border border-[#E2E6EE] bg-white shadow-xl p-1.5 z-40"
                >
                  <button
                    type="button"
                    role="menuitem"
                    disabled={store.scenarios.length === 0}
                    onClick={handleExportHtml}
                    className="w-full flex items-start gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-[#F0FDFA] disabled:opacity-50 cursor-pointer"
                  >
                    <MdiIcon
                      path={mdiFileDocumentOutline}
                      className="h-4 w-4 text-[#0F766E] shrink-0 mt-0.5"
                    />
                    <div>
                      <span className="block text-xs font-bold text-[#0F172A]">
                        Reporte HTML interactivo
                      </span>
                      <span className="block text-[11px] text-[#64748B]">
                        Offline, filtros en vivo y matriz para decidir
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    disabled={store.scenarios.length === 0}
                    onClick={handleExportPdf}
                    className="w-full flex items-start gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-[#F6F7F9] disabled:opacity-50 cursor-pointer"
                  >
                    <MdiIcon
                      path={mdiFilePdfBox}
                      className="h-4 w-4 text-[#334155] shrink-0 mt-0.5"
                    />
                    <div>
                      <span className="block text-xs font-bold text-[#0F172A]">Resumen PDF</span>
                      <span className="block text-[11px] text-[#64748B]">
                        Tabla, barras y gastos listos para compartir
                      </span>
                    </div>
                  </button>

                  <div className="my-1 border-t border-[#EEF1F5]" />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setExportMenuOpen(false);
                      store.exportJson();
                      showFeedback("Respaldo JSON descargado.");
                    }}
                    className="w-full flex items-start gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-[#F6F7F9] cursor-pointer"
                  >
                    <MdiIcon
                      path={mdiDownload}
                      className="h-4 w-4 text-[#475569] shrink-0 mt-0.5"
                    />
                    <div>
                      <span className="block text-xs font-semibold text-[#0F172A]">
                        Guardar respaldo JSON
                      </span>
                      <span className="block text-[11px] text-[#64748B]">
                        Copia tus ofertas y reglas para otro equipo
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setExportMenuOpen(false);
                      fileInputRef.current?.click();
                    }}
                    className="w-full flex items-start gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-[#F6F7F9] cursor-pointer"
                  >
                    <MdiIcon path={mdiUpload} className="h-4 w-4 text-[#475569] shrink-0 mt-0.5" />
                    <div>
                      <span className="block text-xs font-semibold text-[#0F172A]">
                        Importar respaldo JSON
                      </span>
                      <span className="block text-[11px] text-[#64748B]">
                        Restaura escenarios guardados previamente
                      </span>
                    </div>
                  </button>

                  <div className="my-1 border-t border-[#EEF1F5]" />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleClearLocalData}
                    className="w-full flex items-start gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-[#FEF2F2] cursor-pointer"
                  >
                    <MdiIcon
                      path={mdiDeleteSweepOutline}
                      className="h-4 w-4 text-[#DC2626] shrink-0 mt-0.5"
                    />
                    <div>
                      <span className="block text-xs font-semibold text-[#B91C1C]">
                        Borrar datos del navegador
                      </span>
                      <span className="block text-[11px] text-[#64748B]">
                        Limpia el localStorage (recomendado en equipos compartidos)
                      </span>
                    </div>
                  </button>
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="application/json"
                className="hidden"
                onChange={(e) => {
                  handleImportFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </div>

            <button
              type="button"
              onClick={handleAddScenario}
              className="h-10 sm:h-9 rounded-xl bg-[#0F766E] px-3 sm:px-3.5 flex items-center gap-1.5 text-xs font-bold text-white hover:bg-[#115E59] shrink-0 cursor-pointer"
            >
              <MdiIcon path={mdiPlus} className="h-4 w-4" />
              <span className="hidden sm:inline">Nueva oferta</span>
              <span className="sm:hidden">Oferta</span>
            </button>
          </div>
        </div>
      </header>

      {/* Barra secundaria: compacta en 1 fila en móvil para no desperdiciar espacio vertical */}
      {!showRules && (
        <div className="border-b border-[#E2E6EE] bg-[#F8FAFC] md:sticky md:top-16 md:z-20">
          <div className="mx-auto max-w-7xl px-3 sm:px-6 py-1.5 sm:py-2 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-1.5 sm:gap-2">
            <div className="flex items-center justify-between sm:justify-start gap-2 sm:gap-3">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-semibold text-[#64748B] shrink-0 hidden sm:inline">
                  Ver por:
                </span>
                <div className="inline-flex rounded-xl bg-[#EEF1F5] p-0.5">
                  {VIEW_MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => store.setViewMode(m.id)}
                      className={`rounded-lg px-2.5 sm:px-3 py-1 text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                        store.viewMode === m.id
                          ? "bg-white text-[#0F766E] shadow-2xs"
                          : "text-[#475569] hover:text-[#0F172A]"
                      }`}
                    >
                      <span className="hidden sm:inline">{m.label}</span>
                      <span className="sm:hidden">{m.short}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Acciones rápidas inline en móvil junto a Mensual/Anual */}
              <div className="flex sm:hidden items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleStartFresh}
                  title="Reemplazar por 2 ofertas vacías listas para llenar"
                  className="inline-flex items-center gap-1 h-8 rounded-lg border border-[#CBD2DF] bg-white px-2 text-[11px] font-semibold text-[#334155] hover:border-[#0F766E] hover:text-[#0F766E] cursor-pointer"
                >
                  <MdiIcon path={mdiEraser} className="h-3.5 w-3.5" />
                  Limpiar
                </button>
                <button
                  type="button"
                  onClick={handleResetSamples}
                  title="Cargar comparación de ejemplo"
                  className="inline-flex items-center gap-1 h-8 rounded-lg border border-[#E2E6EE] bg-white px-2 text-[11px] font-semibold text-[#475569] hover:text-[#0F172A] cursor-pointer"
                >
                  <MdiIcon path={mdiRestore} className="h-3.5 w-3.5" />
                  Ejemplo
                </button>
              </div>

              {hasAnySalary && store.scenarios.length > 1 && baselineScenario && (
                <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-semibold text-[#64748B]">
                  <span className="shrink-0">Comparar vs:</span>
                  <AutocompleteSelect
                    value={baselineScenario.id}
                    options={baselineOptions}
                    onChange={store.setBaseline}
                    size="sm"
                    ariaLabel="Oferta base de comparación"
                    placeholder="Elegir base..."
                    className="w-48"
                  />
                </div>
              )}
            </div>

            {hasAnySalary && store.scenarios.length > 1 && baselineScenario && (
              <div className="flex sm:hidden items-center gap-2 text-[11px] font-semibold text-[#64748B]">
                <span className="shrink-0">Base:</span>
                <AutocompleteSelect
                  value={baselineScenario.id}
                  options={baselineOptions}
                  onChange={store.setBaseline}
                  size="sm"
                  ariaLabel="Oferta base de comparación"
                  placeholder="Elegir base..."
                  className="flex-1"
                />
              </div>
            )}

            <div className="hidden sm:flex items-center gap-2">
              <button
                type="button"
                onClick={handleStartFresh}
                title="Reemplazar por 2 ofertas vacías listas para llenar"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD2DF] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#334155] hover:border-[#0F766E] hover:text-[#0F766E] cursor-pointer"
              >
                <MdiIcon path={mdiEraser} className="h-3.5 w-3.5" />
                Empezar desde cero
              </button>
              <button
                type="button"
                onClick={handleResetSamples}
                title="Cargar comparación de ejemplo para explorar la herramienta"
                className="inline-flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-[11px] font-semibold text-[#64748B] hover:text-[#0F172A] cursor-pointer"
              >
                <MdiIcon path={mdiRestore} className="h-3.5 w-3.5" />
                Ver ejemplo
              </button>
            </div>
          </div>
        </div>
      )}

      {feedbackMessage && (
        <div className="fixed bottom-[calc(4rem+env(safe-area-inset-bottom))] inset-x-3 z-40 md:static md:inset-auto md:mx-auto md:max-w-7xl md:px-6 md:pt-3">
          <div className="rounded-xl bg-[#CCFBF1] border border-[#0F766E]/25 px-3.5 py-2 text-xs font-semibold text-[#115E59] flex items-center justify-between gap-3 shadow-lg md:shadow-none">
            <span>{feedbackMessage}</span>
            {undoExpense && (
              <button
                type="button"
                onClick={handleUndoDeleteExpense}
                className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-[#0F766E] border border-[#0F766E]/30 hover:bg-[#F0FDFA] shrink-0 cursor-pointer"
              >
                <MdiIcon path={mdiUndo} className="h-3.5 w-3.5" />
                Deshacer
              </button>
            )}
          </div>
        </div>
      )}

      {/* Contenido principal */}
      <main className="mx-auto max-w-7xl px-3 sm:px-6 py-3 sm:py-5 space-y-3 sm:space-y-6">
        {showRules ? (
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => setShowRules(false)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD2DF] bg-white px-3 py-1.5 text-xs font-bold text-[#334155] hover:bg-[#F6F7F9] cursor-pointer"
            >
              <MdiIcon path={mdiArrowLeft} className="h-3.5 w-3.5" />
              Volver al comparador
            </button>
            <PeruRulesPanel
              config={store.taxConfig}
              isModified={store.isTaxConfigModified}
              onChange={store.updateTaxConfig}
              onReset={store.resetTaxConfig}
            />
          </div>
        ) : (
          <>
            {isViewingSample && !sampleBannerHidden && (
              <div className="rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#1E3A8A]">
                <span className="leading-snug">
                  <strong>Ejemplo cargado</strong> (máx. S/ 4,500) · Edítalo o carga tus montos.
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleStartFresh}
                    className="h-7 rounded-lg bg-[#1D4ED8] px-2.5 text-[11px] font-bold text-white hover:bg-[#1E40AF] cursor-pointer"
                  >
                    Mis ofertas
                  </button>
                  <button
                    type="button"
                    onClick={() => setSampleBannerHidden(true)}
                    className="h-7 rounded-lg px-2 text-[11px] font-semibold text-[#1E40AF] hover:bg-[#DBEAFE] cursor-pointer"
                  >
                    Ocultar
                  </button>
                </div>
              </div>
            )}

            {/* 1. Veredicto: en móvil vive dentro de la pestaña Comparar para dejar las Ofertas desde arriba */}
            <div className={mobileTab === "compare" ? "block" : "hidden md:block"}>
              <VerdictBanner
                scenarios={store.scenarios}
                calculations={calculations}
                viewMode={store.viewMode}
                winnerId={winnerId}
                onEditOffers={mobileTab === "compare" ? () => setMobileTab("offers") : undefined}
                onLoadSamples={handleResetSamples}
              />
            </div>

            {/* 2. Tarjetas editables */}
            <section
              className={
                mobileTab === "offers" ? "block space-y-2.5 sm:space-y-3" : "hidden md:block space-y-3"
              }
            >
              <div className="hidden md:flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-extrabold text-[#0F172A]">
                    Tus trabajos u ofertas ({store.scenarios.length})
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Solo necesitas el sueldo bruto para empezar; gastos y beneficios son opcionales.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAddScenario}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#0F766E] bg-white px-3 py-1.5 text-xs font-bold text-[#0F766E] hover:bg-[#CCFBF1]/40 cursor-pointer shrink-0"
                >
                  <MdiIcon path={mdiPlus} className="h-3.5 w-3.5" />
                  Agregar oferta
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4 items-start">
                {store.scenarios.map((scenario) => (
                  <OfferCard
                    key={scenario.id}
                    scenario={scenario}
                    calc={calculations[scenario.id]}
                    baselineCalc={baselineCalc}
                    baselineName={baselineScenario?.name}
                    isWinner={scenario.id === winnerId}
                    canDelete={store.scenarios.length > 1}
                    viewMode={store.viewMode}
                    taxConfig={store.taxConfig}
                    autoFocusGross={focusedOfferId === scenario.id}
                    onFocusHandled={() => setFocusedOfferId(null)}
                    onUpdate={(patch) => store.updateScenario(scenario.id, patch)}
                    onDuplicate={() => {
                      const copiedId = store.duplicateScenario(scenario.id);
                      if (copiedId) setFocusedOfferId(copiedId);
                    }}
                    onDelete={() => store.deleteScenario(scenario.id)}
                    onSetBaseline={() => store.setBaseline(scenario.id)}
                    onQuickAddExpense={(expense) => store.addExpense(scenario.id, expense)}
                    onOpenRegimeGuide={() =>
                      setRegimeSheetState({
                        open: true,
                        source: "offer",
                        scenarioId: scenario.id,
                      })
                    }
                    onOpenAddExpense={() =>
                      setExpenseModalState({
                        open: true,
                        scenarioId: scenario.id,
                        editing: null,
                        initialMode: "standard",
                      })
                    }
                    onOpenAddOpportunity={() =>
                      setExpenseModalState({
                        open: true,
                        scenarioId: scenario.id,
                        editing: null,
                        initialMode: "opportunity",
                      })
                    }
                    onOpenEditExpense={(expense) =>
                      setExpenseModalState({
                        open: true,
                        scenarioId: scenario.id,
                        editing: expense,
                        initialMode: expense.opportunityMeta ? "opportunity" : "standard",
                      })
                    }
                    onDeleteExpense={(expenseId) => handleDeleteExpense(scenario.id, expenseId)}
                    onAddAdjustment={(adjustment) => store.addAdjustment(scenario.id, adjustment)}
                    onUpdateAdjustment={(adjustmentId, patch) =>
                      store.updateAdjustment(scenario.id, adjustmentId, patch)
                    }
                    onDeleteAdjustment={(adjustmentId) =>
                      store.deleteAdjustment(scenario.id, adjustmentId)
                    }
                  />
                ))}
              </div>
            </section>

            {/* 3. Gráfico proporcional + tabla línea por línea debajo */}
            <div className={mobileTab === "compare" ? "block" : "hidden md:block"}>
              <ComparisonDetails
                scenarios={store.scenarios}
                calculations={calculations}
                viewMode={store.viewMode}
                winnerId={winnerId}
                onSetBaseline={store.setBaseline}
              />
            </div>
          </>
        )}

        {/* Aviso legal, estado preview y firma de autoría */}
        <footer
          id="aviso-preview"
          role="note"
          aria-label="Aviso de versión preview, descargo de responsabilidad y autoría"
          className="rounded-2xl border border-[#E2E6EE] bg-white p-3.5 sm:p-5 text-xs text-[#475569] space-y-2.5 sm:space-y-3"
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#EFF6FF] border border-[#BFDBFE] px-2 py-0.5 text-[10px] font-extrabold text-[#1D4ED8]">
                <MdiIcon path={mdiInformationOutline} className="h-3.5 w-3.5" />
                {PREVIEW_BADGE_LABEL}
              </span>
              <h2 className="hidden sm:block font-bold text-[#0F172A]">{PREVIEW_DISCLAIMER_TITLE}</h2>
            </div>
            <p className="sm:hidden leading-snug text-[11.5px]">{PREVIEW_SHORT_NOTICE}</p>
            <p className="hidden sm:block leading-relaxed">{PREVIEW_DISCLAIMER_BODY}</p>
          </div>

          <div className="pt-2.5 border-t border-[#EEF1F5] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span>
                <strong className="font-semibold text-[#334155]">Compensa</strong> ·{" "}
                {PREVIEW_BADGE_SHORT} v{PREVIEW_NOTICE_VERSION}
              </span>
              <span className="inline-flex items-center gap-1 text-[#0F766E] font-medium">
                <MdiIcon path={mdiShieldLockOutline} className="h-3.5 w-3.5" />
                100 % local en tu navegador
              </span>
              <button
                type="button"
                onClick={() => setPreviewNoticeOpen(true)}
                className="font-semibold text-[#1D4ED8] hover:underline cursor-pointer"
              >
                Ver aviso
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <a
                href={LICENSE_URL}
                target="_blank"
                rel="noopener noreferrer"
                title={`Código abierto bajo ${LICENSE_NAME}`}
                className="inline-flex items-center gap-1 rounded-lg border border-[#0F766E]/25 bg-[#F0FDFA] px-2 py-1 font-semibold text-[#115E59] hover:border-[#0F766E] transition-colors"
              >
                <MdiIcon path={mdiLicense} className="h-3.5 w-3.5 text-[#0F766E]" />
                <span>{LICENSE_NAME}</span>
              </a>
              <a
                href={REPO_GITHUB_URL}
                target="_blank"
                rel="noopener noreferrer"
                title={REPO_GITHUB_DISPLAY}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E6EE] bg-[#F8FAFC] px-2.5 py-1 font-semibold text-[#334155] hover:border-[#0F766E] hover:text-[#0F766E] transition-colors"
              >
                <MdiIcon path={mdiGithub} className="h-3.5 w-3.5" />
                <span>{REPO_GITHUB_DISPLAY}</span>
              </a>
            </div>
          </div>
        </footer>
      </main>

      {/* Barra inferior de navegación móvil: Comparar, Ofertas, Reglas */}
      <nav
        aria-label="Navegación principal móvil"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[#E2E6EE] bg-white/95 backdrop-blur px-2 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-3 h-14">
          <button
            type="button"
            aria-current={!showRules && mobileTab === "compare" ? "page" : undefined}
            onClick={() => {
              setShowRules(false);
              setMobileTab("compare");
            }}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold cursor-pointer ${
              !showRules && mobileTab === "compare" ? "text-[#0F766E]" : "text-[#64748B]"
            }`}
          >
            <MdiIcon path={mdiChartBar} className="h-5 w-5" />
            Comparar
          </button>
          <button
            type="button"
            aria-current={!showRules && mobileTab === "offers" ? "page" : undefined}
            onClick={() => {
              setShowRules(false);
              setMobileTab("offers");
            }}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold cursor-pointer ${
              !showRules && mobileTab === "offers" ? "text-[#0F766E]" : "text-[#64748B]"
            }`}
          >
            <MdiIcon path={mdiBriefcaseOutline} className="h-5 w-5" />
            Ofertas ({store.scenarios.length})
          </button>
          <button
            type="button"
            aria-current={showRules ? "page" : undefined}
            onClick={() => setShowRules(true)}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold cursor-pointer ${
              showRules ? "text-[#0F766E]" : "text-[#64748B]"
            }`}
          >
            <span className="relative inline-flex">
              <MdiIcon path={mdiTuneVariant} className="h-5 w-5" />
              {store.isTaxConfigModified && (
                <span className="absolute -top-0.5 -right-1 h-2 w-2 rounded-full bg-[#D97706]" />
              )}
            </span>
            Reglas
          </button>
        </div>
      </nav>

      {/* Onboarding versionado con aviso de versión preview y descargo de responsabilidad */}
      <PreviewOnboardingModal
        open={previewNoticeOpen}
        initialDontShowAgain={previewNoticeDismissed}
        suspended={regimeSheetState.open}
        onOpenRegimeGuide={() =>
          setRegimeSheetState({ open: true, source: "onboarding", scenarioId: null })
        }
        onConfirm={handleConfirmPreviewNotice}
      />

      {/* Bottom sheet / carrusel educativo y selector de régimen laboral */}
      <RegimeExplorerSheet
        open={regimeSheetState.open}
        mode={regimeSheetState.source}
        offerName={regimeSheetScenario?.name}
        scenario={regimeSheetScenario}
        currentRealAmount={regimeSheetCurrentReal}
        taxConfig={store.taxConfig}
        viewMode={store.viewMode}
        onSelectRegime={(nextRegime) => {
          if (!regimeSheetScenario) return;
          store.updateScenario(
            regimeSheetScenario.id,
            getRegimeChangePatch(regimeSheetScenario, nextRegime),
          );
        }}
        onClose={() =>
          setRegimeSheetState((prev) => ({ ...prev, open: false }))
        }
      />

      {/* Modal de gastos asociados con aritmética viva + costo de espera */}
      <ExpenseModal
        open={expenseModalState.open && Boolean(modalScenario)}
        offerName={modalScenario?.name ?? ""}
        initial={expenseModalState.editing}
        initialMode={expenseModalState.initialMode}
        otherOffers={otherOffersForModal}
        currentOfferRealMonthlyBeforeEdit={currentOfferRealBeforeEdit}
        onClose={() =>
          setExpenseModalState({
            open: false,
            scenarioId: "",
            editing: null,
            initialMode: "standard",
          })
        }
        onSave={handleSaveModalExpense}
      />
    </div>
  );
}
