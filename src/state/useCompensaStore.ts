import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_PERU_TAX_CONFIG_2026,
  DEFAULT_SAMPLE_SCENARIOS,
  clonePeruConfig,
} from "@/domain/peru-defaults";
import type {
  AssociatedExpense,
  ComparisonViewMode,
  OfferAdjustment,
  OfferScenario,
  PeruTaxConfig,
} from "@/domain/types";
import {
  STORAGE_KEY,
  addExpenseToManyInList,
  clearStoredState,
  createEmptyScenarios,
  createFallbackState,
  deleteScenarioInList,
  duplicateScenarioInList,
  loadInitialStateWithMeta,
  makeId,
  parseImportedJsonText,
  restoreExpenseInList,
  type PersistedState,
  type StorageLike,
} from "@/state/compensa-state";
import { downloadBlob } from "@/utils/download";

function getSafeLocalStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function useCompensaStore() {
  const [initialMeta] = useState(() => loadInitialStateWithMeta(getSafeLocalStorage()));
  const [state, setState] = useState<PersistedState>(initialMeta.state);
  const [hasStoredData, setHasStoredData] = useState<boolean>(initialMeta.hasStoredData);

  // Evita escribir en localStorage al cargar sin cambios o justo después de limpiar/borrar datos.
  const shouldPersistRef = useRef<boolean>(false);

  // Referencia sincronizada para consultar existencia síncronamente sin efectos impuros dentro de updaters de setState.
  const scenariosRef = useRef<OfferScenario[]>(state.scenarios);
  scenariosRef.current = state.scenarios;

  const commitState = useCallback(
    (updater: PersistedState | ((prev: PersistedState) => PersistedState)) => {
      shouldPersistRef.current = true;
      setState(updater);
    },
    [],
  );

  useEffect(() => {
    if (!shouldPersistRef.current) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      setHasStoredData(true);
    } catch {
      // Ignorar si el navegador bloquea localStorage en modo privado estricto
    }
  }, [state]);

  const isTaxConfigModified = useMemo(
    () => JSON.stringify(state.taxConfig) !== JSON.stringify(DEFAULT_PERU_TAX_CONFIG_2026),
    [state.taxConfig],
  );

  const setViewMode = useCallback(
    (viewMode: ComparisonViewMode) => {
      commitState((prev) => ({ ...prev, viewMode }));
    },
    [commitState],
  );

  const addScenario = useCallback(
    (template?: Partial<OfferScenario>): string => {
      const id = makeId("offer");
      commitState((prev) => {
        const nextIndex = prev.scenarios.length + 1;
        const nextScenario: OfferScenario = {
          id,
          name: template?.name ?? `Oferta ${nextIndex}`,
          company: template?.company ?? "",
          isBaseline: prev.scenarios.length === 0,
          regime: template?.regime ?? "general",
          grossMonthly: template?.grossMonthly ?? 0,
          hasFamilyAllowance: template?.hasFamilyAllowance ?? false,
          pensionSystem: template?.pensionSystem ?? "afp",
          afpProvider: template?.afpProvider ?? "integra",
          afpCommissionType: template?.afpCommissionType ?? "saldo",
          healthSystem: template?.healthSystem ?? "essalud",
          epsMonthlyCopay: template?.epsMonthlyCopay ?? 0,
          annualBonus: template?.annualBonus ?? 0,
          additionalTaxDeduction: template?.additionalTaxDeduction ?? 0,
          rxhHasSuspension: template?.rxhHasSuspension ?? false,
          adjustments: template?.adjustments
            ? template.adjustments.map((a) => ({ ...a, id: makeId("adj") }))
            : [],
          expenses: template?.expenses ? template.expenses.map((e) => ({ ...e, id: makeId("exp") })) : [],
        };
        return { ...prev, scenarios: [...prev.scenarios, nextScenario] };
      });
      return id;
    },
    [commitState],
  );

  const duplicateScenario = useCallback(
    (sourceId: string): string | null => {
      const exists = scenariosRef.current.some((s) => s.id === sourceId);
      if (!exists) return null;

      const newId = makeId("offer");
      commitState((prev) => ({
        ...prev,
        scenarios: duplicateScenarioInList(prev.scenarios, sourceId, newId).nextScenarios,
      }));
      return newId;
    },
    [commitState],
  );

  const updateScenario = useCallback(
    (id: string, patch: Partial<OfferScenario>) => {
      commitState((prev) => ({
        ...prev,
        scenarios: prev.scenarios.map((s) => (s.id === id ? { ...s, ...patch } : s)),
      }));
    },
    [commitState],
  );

  const deleteScenario = useCallback(
    (id: string) => {
      commitState((prev) => ({
        ...prev,
        scenarios: deleteScenarioInList(prev.scenarios, id),
      }));
    },
    [commitState],
  );

  const setBaseline = useCallback(
    (id: string) => {
      commitState((prev) => ({
        ...prev,
        scenarios: prev.scenarios.map((s) => ({ ...s, isBaseline: s.id === id })),
      }));
    },
    [commitState],
  );

  const addExpense = useCallback(
    (scenarioId: string, expense: Omit<AssociatedExpense, "id">) => {
      const expId = makeId("exp");
      commitState((prev) => ({
        ...prev,
        scenarios: prev.scenarios.map((s) =>
          s.id === scenarioId
            ? { ...s, expenses: [...s.expenses, { ...expense, id: expId }] }
            : s,
        ),
      }));
    },
    [commitState],
  );

  const addExpenseToMany = useCallback(
    (scenarioIds: string[], expense: Omit<AssociatedExpense, "id">) => {
      if (scenarioIds.length === 0) return;
      commitState((prev) => ({
        ...prev,
        scenarios: addExpenseToManyInList(prev.scenarios, scenarioIds, expense),
      }));
    },
    [commitState],
  );

  const restoreExpense = useCallback(
    (scenarioId: string, expense: AssociatedExpense, index?: number) => {
      commitState((prev) => ({
        ...prev,
        scenarios: restoreExpenseInList(prev.scenarios, scenarioId, expense, index),
      }));
    },
    [commitState],
  );

  const updateExpense = useCallback(
    (scenarioId: string, expenseId: string, patch: Omit<AssociatedExpense, "id">) => {
      commitState((prev) => ({
        ...prev,
        scenarios: prev.scenarios.map((s) =>
          s.id === scenarioId
            ? {
                ...s,
                expenses: s.expenses.map((e) =>
                  e.id === expenseId ? { ...patch, id: expenseId } : e,
                ),
              }
            : s,
        ),
      }));
    },
    [commitState],
  );

  const deleteExpense = useCallback(
    (scenarioId: string, expenseId: string) => {
      commitState((prev) => ({
        ...prev,
        scenarios: prev.scenarios.map((s) =>
          s.id === scenarioId
            ? { ...s, expenses: s.expenses.filter((e) => e.id !== expenseId) }
            : s,
        ),
      }));
    },
    [commitState],
  );

  const addAdjustment = useCallback(
    (scenarioId: string, adjustment: Omit<OfferAdjustment, "id">) => {
      const adjId = makeId("adj");
      commitState((prev) => ({
        ...prev,
        scenarios: prev.scenarios.map((s) =>
          s.id === scenarioId
            ? { ...s, adjustments: [...(s.adjustments ?? []), { ...adjustment, id: adjId }] }
            : s,
        ),
      }));
    },
    [commitState],
  );

  const updateAdjustment = useCallback(
    (scenarioId: string, adjustmentId: string, patch: Partial<Omit<OfferAdjustment, "id">>) => {
      commitState((prev) => ({
        ...prev,
        scenarios: prev.scenarios.map((s) =>
          s.id === scenarioId
            ? {
                ...s,
                adjustments: (s.adjustments ?? []).map((a) =>
                  a.id === adjustmentId ? { ...a, ...patch } : a,
                ),
              }
            : s,
        ),
      }));
    },
    [commitState],
  );

  const deleteAdjustment = useCallback(
    (scenarioId: string, adjustmentId: string) => {
      commitState((prev) => ({
        ...prev,
        scenarios: prev.scenarios.map((s) =>
          s.id === scenarioId
            ? {
                ...s,
                adjustments: (s.adjustments ?? []).filter((a) => a.id !== adjustmentId),
              }
            : s,
        ),
      }));
    },
    [commitState],
  );

  const updateTaxConfig = useCallback(
    (taxConfig: PeruTaxConfig) => {
      commitState((prev) => ({ ...prev, taxConfig }));
    },
    [commitState],
  );

  const resetTaxConfig = useCallback(() => {
    commitState((prev) => ({
      ...prev,
      taxConfig: clonePeruConfig(DEFAULT_PERU_TAX_CONFIG_2026),
    }));
  }, [commitState]);

  const startFresh = useCallback((): string => {
    const empty = createEmptyScenarios();
    shouldPersistRef.current = false;
    clearStoredState(getSafeLocalStorage());
    setHasStoredData(false);
    setState((prev) => ({
      ...prev,
      scenarios: empty,
    }));
    return empty[0].id;
  }, []);

  const clearLocalData = useCallback((): string => {
    const fallback = createFallbackState();
    shouldPersistRef.current = false;
    clearStoredState(getSafeLocalStorage());
    setHasStoredData(false);
    setState(fallback);
    return fallback.scenarios[0].id;
  }, []);

  const resetSampleData = useCallback(() => {
    commitState({
      version: 2,
      taxConfig: clonePeruConfig(DEFAULT_PERU_TAX_CONFIG_2026),
      scenarios: DEFAULT_SAMPLE_SCENARIOS.map((s) => ({
        ...s,
        adjustments: (s.adjustments ?? []).map((a) => ({ ...a })),
        expenses: s.expenses.map((e) => ({ ...e })),
      })),
      viewMode: "monthly",
    });
  }, [commitState]);

  const exportJson = useCallback(() => {
    const payload = JSON.stringify(state, null, 2);
    const blob = new Blob([payload], { type: "application/json" });
    downloadBlob(blob, `compensa-${new Date().toISOString().slice(0, 10)}.json`);
  }, [state]);

  const importJson = useCallback(
    (rawText: string): { ok: boolean; error?: string } => {
      const validated = parseImportedJsonText(rawText);
      if (!validated.ok) {
        return { ok: false, error: validated.error };
      }
      commitState(validated.state);
      return { ok: true };
    },
    [commitState],
  );

  return {
    taxConfig: state.taxConfig,
    scenarios: state.scenarios,
    viewMode: state.viewMode,
    isTaxConfigModified,
    hasStoredData,
    setViewMode,
    addScenario,
    duplicateScenario,
    updateScenario,
    deleteScenario,
    setBaseline,
    addExpense,
    addExpenseToMany,
    restoreExpense,
    updateExpense,
    deleteExpense,
    addAdjustment,
    updateAdjustment,
    deleteAdjustment,
    updateTaxConfig,
    resetTaxConfig,
    startFresh,
    clearLocalData,
    resetSampleData,
    exportJson,
    importJson,
  };
}
