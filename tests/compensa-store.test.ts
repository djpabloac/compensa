import { describe, expect, it } from "vitest";
import { DEFAULT_PERU_TAX_CONFIG_2026, DEFAULT_SAMPLE_SCENARIOS } from "@/domain/peru-defaults";
import { calculateScenario } from "@/domain/calculator";
import {
  MAX_IMPORT_BYTES,
  OBSOLETE_STORAGE_KEYS,
  STORAGE_KEY,
  addExpenseToManyInList,
  clearStoredState,
  deleteScenarioInList,
  duplicateScenarioInList,
  isExactSampleScenarioSet,
  loadInitialStateFromStorage,
  loadInitialStateWithMeta,
  parseImportedJsonText,
  parsePersistedState,
  restoreExpenseInList,
  type StorageLike,
} from "@/state/compensa-state";
import type { AssociatedExpense } from "@/domain/types";

function createMemoryStorage(entries: Record<string, string>): StorageLike & {
  data: Record<string, string>;
} {
  const data = { ...entries };
  return {
    data,
    getItem: (key: string) => (Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null),
    removeItem: (key: string) => {
      delete data[key];
    },
  };
}

describe("parsePersistedState y loadInitialStateFromStorage", () => {
  it("elimina las claves obsoletas de localStorage sin migrar datos viejos", () => {
    const oldPayload = JSON.stringify({
      version: 1,
      taxConfig: { ...DEFAULT_PERU_TAX_CONFIG_2026, uit: 5600 },
      scenarios: DEFAULT_SAMPLE_SCENARIOS,
      viewMode: "annual",
    });

    const storage = createMemoryStorage({
      [OBSOLETE_STORAGE_KEYS[0]]: oldPayload,
      [OBSOLETE_STORAGE_KEYS[1]]: oldPayload,
    });

    const loaded = loadInitialStateFromStorage(storage);

    expect(storage.data[OBSOLETE_STORAGE_KEYS[0]]).toBeUndefined();
    expect(storage.data[OBSOLETE_STORAGE_KEYS[1]]).toBeUndefined();
    expect(loaded.version).toBe(2);
    expect(loaded.viewMode).toBe("monthly");
    expect(loaded.taxConfig.uit).toBe(DEFAULT_PERU_TAX_CONFIG_2026.uit);
    expect(loaded.scenarios).toHaveLength(2);
    expect(loaded.scenarios.every((s) => s.grossMonthly === 0)).toBe(true);
  });

  it("conserva el estado válido de compensa:state:v2 y elimina las claves obsoletas", () => {
    const currentPayload = JSON.stringify({
      version: 2,
      taxConfig: DEFAULT_PERU_TAX_CONFIG_2026,
      scenarios: [DEFAULT_SAMPLE_SCENARIOS[0]],
      viewMode: "annual",
    });
    const oldPayload = JSON.stringify({
      version: 1,
      taxConfig: DEFAULT_PERU_TAX_CONFIG_2026,
      scenarios: DEFAULT_SAMPLE_SCENARIOS,
      viewMode: "monthly",
    });

    const storage = createMemoryStorage({
      [STORAGE_KEY]: currentPayload,
      [OBSOLETE_STORAGE_KEYS[0]]: oldPayload,
    });

    const loaded = loadInitialStateFromStorage(storage);

    expect(storage.data[OBSOLETE_STORAGE_KEYS[0]]).toBeUndefined();
    expect(loaded.scenarios).toHaveLength(1);
    expect(loaded.viewMode).toBe("annual");
  });

  it("rechaza respaldos JSON parciales o corruptos en modo import sin romper la app", () => {
    expect(
      parsePersistedState({ scenarios: [{ id: "1", name: "Incompleta" }] }, "import").ok,
    ).toBe(false);

    expect(
      parsePersistedState(
        {
          scenarios: DEFAULT_SAMPLE_SCENARIOS,
          taxConfig: { afps: null, taxBrackets: null },
        },
        "import",
      ).ok,
    ).toBe(false);

    expect(
      parsePersistedState(
        {
          scenarios: [{ ...DEFAULT_SAMPLE_SCENARIOS[0], regime: "otro" }],
        },
        "import",
      ).ok,
    ).toBe(false);

    expect(
      parsePersistedState(
        {
          scenarios: [
            {
              ...DEFAULT_SAMPLE_SCENARIOS[0],
              expenses: [{ id: "e1", label: "Mal", category: "invalida", amountCents: 100, frequency: "monthly" }],
            },
          ],
        },
        "import",
      ).ok,
    ).toBe(false);
  });

  it("cae al estado fallback seguro cuando localStorage contiene datos dañados o malformados", () => {
    const corrupt = loadInitialStateFromStorage(
      createMemoryStorage({ [STORAGE_KEY]: "{not-json" }),
    );
    expect(corrupt.scenarios).toHaveLength(2);
    expect(corrupt.scenarios[0].isBaseline).toBe(true);

    const partial = loadInitialStateFromStorage(
      createMemoryStorage({
        [STORAGE_KEY]: JSON.stringify({
          scenarios: [{ id: "1", name: "Oferta dañada", regime: "otro", expenses: null }],
          taxConfig: { afps: null, taxBrackets: null },
        }),
      }),
    );

    // El estado hidratado debe poder calcularse sin lanzar TypeError
    expect(partial.scenarios.length).toBeGreaterThan(0);
    expect(() => calculateScenario(partial.scenarios[0], partial.taxConfig)).not.toThrow();
  });

  it("acepta respaldos válidos incluso con campos legacy eliminados y garantiza un único baseline e IDs únicos", () => {
    const raw = {
      version: 1,
      taxConfig: { ...DEFAULT_PERU_TAX_CONFIG_2026, onpMinimumContribution: 160 },
      scenarios: [
        { ...DEFAULT_SAMPLE_SCENARIOS[0], id: "dup", isBaseline: false },
        { ...DEFAULT_SAMPLE_SCENARIOS[1], id: "dup", isBaseline: false },
      ],
      viewMode: "monthly",
    };

    const res = parsePersistedState(raw, "import");
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.state.scenarios[0].id).not.toBe(res.state.scenarios[1].id);
    expect(res.state.scenarios.filter((s) => s.isBaseline)).toHaveLength(1);
    expect(res.state.scenarios[0].isBaseline).toBe(true);
  });

  it("clearStoredState elimina la clave actual y las obsoletas y loadInitialStateWithMeta reporta hasStoredData", () => {
    const storage = createMemoryStorage({
      [STORAGE_KEY]: JSON.stringify({
        version: 2,
        taxConfig: DEFAULT_PERU_TAX_CONFIG_2026,
        scenarios: [DEFAULT_SAMPLE_SCENARIOS[0]],
        viewMode: "monthly",
      }),
      [OBSOLETE_STORAGE_KEYS[0]]: "old",
    });

    expect(loadInitialStateWithMeta(storage).hasStoredData).toBe(true);

    clearStoredState(storage);
    expect(storage.data[STORAGE_KEY]).toBeUndefined();
    expect(storage.data[OBSOLETE_STORAGE_KEYS[0]]).toBeUndefined();
    expect(loadInitialStateWithMeta(storage).hasStoredData).toBe(false);
  });

  it("parseImportedJsonText rechaza archivos que superan el límite de 512 KB", () => {
    const oversized = "x".repeat(MAX_IMPORT_BYTES + 1);
    const res = parseImportedJsonText(oversized);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toContain("512 KB");
  });
});

describe("operaciones puras de escenarios y gastos", () => {
  it("duplicateScenarioInList clona con nuevos IDs, sin baseline y retorna el nuevo ID síncronamente", () => {
    let seq = 0;
    const idGen = (prefix: string) => `${prefix}-${++seq}`;
    const { nextScenarios, createdId } = duplicateScenarioInList(
      DEFAULT_SAMPLE_SCENARIOS,
      "offer-actual",
      "offer-copy-1",
      idGen,
    );

    expect(createdId).toBe("offer-copy-1");
    expect(nextScenarios).toHaveLength(DEFAULT_SAMPLE_SCENARIOS.length + 1);
    expect(nextScenarios[1].id).toBe("offer-copy-1");
    expect(nextScenarios[1].isBaseline).toBe(false);
    expect(nextScenarios[1].name).toContain("(copia)");
    expect(nextScenarios[1].expenses[0].id).not.toBe(DEFAULT_SAMPLE_SCENARIOS[0].expenses[0].id);

    const missing = duplicateScenarioInList(DEFAULT_SAMPLE_SCENARIOS, "no-existe", "offer-x", idGen);
    expect(missing.createdId).toBeNull();
    expect(missing.nextScenarios).toBe(DEFAULT_SAMPLE_SCENARIOS);
  });

  it("deleteScenarioInList protege el último escenario y reasigna isBaseline si se elimina la base", () => {
    const afterDeleteBase = deleteScenarioInList(DEFAULT_SAMPLE_SCENARIOS, "offer-actual");
    expect(afterDeleteBase).toHaveLength(DEFAULT_SAMPLE_SCENARIOS.length - 1);
    expect(afterDeleteBase[0].isBaseline).toBe(true);

    const single = [DEFAULT_SAMPLE_SCENARIOS[0]];
    expect(deleteScenarioInList(single, single[0].id)).toEqual(single);
  });

  it("addExpenseToManyInList inserta el gasto con ID único en cada oferta destino", () => {
    let seq = 0;
    const idGen = (prefix: string) => `${prefix}-${++seq}`;
    const updated = addExpenseToManyInList(
      DEFAULT_SAMPLE_SCENARIOS,
      ["offer-actual", "offer-b"],
      {
        label: "Café oficina",
        category: "alimentacion",
        expression: "150",
        amountCents: 15000,
        frequency: "monthly",
        amortizeMonths: 12,
        note: "",
      },
      idGen,
    );

    const expActual = updated[0].expenses[updated[0].expenses.length - 1];
    const expB = updated[2].expenses[updated[2].expenses.length - 1];
    expect(expActual.label).toBe("Café oficina");
    expect(expB.label).toBe("Café oficina");
    expect(expActual.id).not.toBe(expB.id);
    expect(updated[1].expenses).toHaveLength(DEFAULT_SAMPLE_SCENARIOS[1].expenses.length);
  });

  it("restoreExpenseInList restaura en la posición original y evita duplicados por ID", () => {
    const removed: AssociatedExpense = {
      id: "exp-restored",
      label: "Estacionamiento",
      category: "transporte",
      expression: "250",
      amountCents: 25000,
      frequency: "monthly",
      amortizeMonths: 12,
      note: "",
    };

    const restored = restoreExpenseInList(DEFAULT_SAMPLE_SCENARIOS, "offer-a", removed, 1);
    expect(restored[1].expenses[1]).toEqual(removed);

    const idempotent = restoreExpenseInList(restored, "offer-a", removed, 1);
    expect(idempotent[1].expenses).toHaveLength(restored[1].expenses.length);
  });

  it("isExactSampleScenarioSet detecta ejemplos intactos y deja de marcar ejemplo al editar datos", () => {
    const cloned = DEFAULT_SAMPLE_SCENARIOS.map((s) => ({
      ...s,
      expenses: s.expenses.map((e) => ({ ...e })),
      adjustments: s.adjustments?.map((a) => ({ ...a })),
    }));
    expect(isExactSampleScenarioSet(cloned)).toBe(true);

    const editedSalary = cloned.map((s, idx) =>
      idx === 0 ? { ...s, grossMonthly: 9000 } : s,
    );
    expect(isExactSampleScenarioSet(editedSalary)).toBe(false);

    const editedExpense = cloned.map((s, idx) =>
      idx === 1 ? { ...s, expenses: [] } : s,
    );
    expect(isExactSampleScenarioSet(editedExpense)).toBe(false);
  });
});
