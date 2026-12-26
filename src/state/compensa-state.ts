import {
  DEFAULT_PERU_TAX_CONFIG_2026,
  DEFAULT_SAMPLE_SCENARIOS,
  EXPENSE_CATEGORY_META,
  REGIME_META,
  clonePeruConfig,
} from "@/domain/peru-defaults";
import type {
  AdjustmentDirection,
  AdjustmentFrequency,
  AfpCommissionType,
  AfpProvider,
  AfpRateConfig,
  AssociatedExpense,
  ComparisonViewMode,
  ExpenseCategory,
  ExpenseFrequency,
  HealthSystem,
  LaborRegime,
  OfferAdjustment,
  OfferScenario,
  OpportunityExpenseMeta,
  PensionSystem,
  PeruTaxConfig,
  TaxBracket,
} from "@/domain/types";

// Nueva clave de almacenamiento; las claves anteriores se purgan al iniciar porque contenían
// ejemplos y esquemas previos que ya no corresponden a la versión actual.
export const STORAGE_KEY = "compensa:state:v2";
export const OBSOLETE_STORAGE_KEYS = ["compensa:state:v1", "sueldoreal:state:v2"] as const;
// Tope defensivo de tamaño para importaciones JSON (evita congelar el navegador con archivos enormes).
export const MAX_IMPORT_BYTES = 512 * 1024;

export interface PersistedState {
  version: 2;
  taxConfig: PeruTaxConfig;
  scenarios: OfferScenario[];
  viewMode: ComparisonViewMode;
}

export interface StorageLike {
  getItem(key: string): string | null;
  removeItem?(key: string): void;
}

export type ParsePersistedResult =
  | { ok: true; state: PersistedState }
  | { ok: false; error: string };

const VALID_REGIMES = new Set<string>(Object.keys(REGIME_META));
const VALID_CATEGORIES = new Set<string>(Object.keys(EXPENSE_CATEGORY_META));
const VALID_PENSION_SYSTEMS = new Set<string>(["afp", "onp", "none"]);
const VALID_AFP_PROVIDERS = new Set<string>(["habitat", "integra", "prima", "profuturo"]);
const VALID_AFP_COMMISSIONS = new Set<string>(["saldo", "flujo"]);
const VALID_HEALTH_SYSTEMS = new Set<string>(["essalud", "eps"]);
const VALID_EXPENSE_FREQUENCIES = new Set<string>(["monthly", "annual", "one_time"]);
const VALID_ADJUSTMENT_DIRECTIONS = new Set<string>(["addition", "deduction"]);
const VALID_ADJUSTMENT_FREQUENCIES = new Set<string>(["monthly", "annual"]);

export function makeId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function createEmptyScenarios(idGen: (prefix: string) => string = makeId): OfferScenario[] {
  return [
    {
      id: idGen("offer"),
      name: "Trabajo actual",
      company: "",
      isBaseline: true,
      regime: "general",
      grossMonthly: 0,
      hasFamilyAllowance: false,
      pensionSystem: "afp",
      afpProvider: "integra",
      afpCommissionType: "saldo",
      healthSystem: "essalud",
      epsMonthlyCopay: 0,
      annualBonus: 0,
      additionalTaxDeduction: 0,
      rxhHasSuspension: false,
      adjustments: [],
      expenses: [],
    },
    {
      id: idGen("offer"),
      name: "Oferta remota",
      company: "",
      isBaseline: false,
      regime: "general",
      grossMonthly: 0,
      hasFamilyAllowance: false,
      pensionSystem: "afp",
      afpProvider: "integra",
      afpCommissionType: "saldo",
      healthSystem: "essalud",
      epsMonthlyCopay: 0,
      annualBonus: 0,
      additionalTaxDeduction: 0,
      rxhHasSuspension: false,
      adjustments: [],
      expenses: [],
    },
  ];
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isFinitePositive(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function sanitizeNumber(value: unknown, fallback: number, min = 0): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(min, value);
}

function parseEnum<T extends string>(
  value: unknown,
  validSet: Set<string>,
  fallback: T,
): { valid: boolean; value: T } {
  if (typeof value === "string" && validSet.has(value)) {
    return { valid: true, value: value as T };
  }
  return { valid: false, value: fallback };
}

function sanitizeList<T>(
  raw: unknown,
  itemParser: (item: unknown) => T | null,
  strict: boolean,
): T[] | null {
  if (!Array.isArray(raw)) return strict ? null : [];
  const items: T[] = [];
  for (const entry of raw) {
    const parsed = itemParser(entry);
    if (!parsed) {
      if (strict) return null;
      continue;
    }
    items.push(parsed);
  }
  return items;
}

function sanitizeOpportunityMeta(raw: unknown): OpportunityExpenseMeta | undefined {
  if (!isPlainObject(raw)) return undefined;
  const foregoneMonthly = sanitizeNumber(raw.foregoneMonthly, 0);
  const waitingMonths = sanitizeNumber(raw.waitingMonths, 0);
  const extraSearchMonthly = sanitizeNumber(raw.extraSearchMonthly, 0);
  const sourceOfferId =
    typeof raw.sourceOfferId === "string" && raw.sourceOfferId.trim()
      ? raw.sourceOfferId
      : undefined;
  return {
    ...(sourceOfferId ? { sourceOfferId } : {}),
    foregoneMonthly,
    waitingMonths,
    extraSearchMonthly,
  };
}

function sanitizeExpense(
  raw: unknown,
  strict: boolean,
  idGen: (prefix: string) => string,
): AssociatedExpense | null {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.label !== "string") return null;
  if (!isFiniteNonNegative(raw.amountCents)) return null;

  const categoryValid = typeof raw.category === "string" && VALID_CATEGORIES.has(raw.category);
  const frequencyValid =
    typeof raw.frequency === "string" && VALID_EXPENSE_FREQUENCIES.has(raw.frequency);

  if (strict && (!categoryValid || !frequencyValid)) return null;

  const id = typeof raw.id === "string" && raw.id.trim() ? raw.id : idGen("exp");
  const amountCents = Math.round(raw.amountCents);
  const expression =
    typeof raw.expression === "string" && raw.expression.trim()
      ? raw.expression
      : String(amountCents / 100);
  const amortizeMonths = Math.max(1, Math.round(sanitizeNumber(raw.amortizeMonths, 12, 1)));
  const opportunityMeta = sanitizeOpportunityMeta(raw.opportunityMeta);

  return {
    id,
    label: raw.label,
    category: (categoryValid ? raw.category : "otros") as ExpenseCategory,
    expression,
    amountCents,
    frequency: (frequencyValid ? raw.frequency : "monthly") as ExpenseFrequency,
    amortizeMonths,
    note: typeof raw.note === "string" ? raw.note : "",
    ...(opportunityMeta ? { opportunityMeta } : {}),
  };
}

function sanitizeAdjustment(
  raw: unknown,
  strict: boolean,
  idGen: (prefix: string) => string,
): OfferAdjustment | null {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.label !== "string") return null;
  if (!isFiniteNonNegative(raw.amountCents)) return null;

  const directionValid =
    typeof raw.direction === "string" && VALID_ADJUSTMENT_DIRECTIONS.has(raw.direction);
  const frequencyValid =
    typeof raw.frequency === "string" && VALID_ADJUSTMENT_FREQUENCIES.has(raw.frequency);

  if (strict && (!directionValid || !frequencyValid)) return null;

  const id = typeof raw.id === "string" && raw.id.trim() ? raw.id : idGen("adj");
  const amountCents = Math.round(raw.amountCents);
  const expression =
    typeof raw.expression === "string" && raw.expression.trim()
      ? raw.expression
      : String(amountCents / 100);

  return {
    id,
    label: raw.label,
    direction: (directionValid ? raw.direction : "addition") as AdjustmentDirection,
    expression,
    amountCents,
    frequency: (frequencyValid ? raw.frequency : "monthly") as AdjustmentFrequency,
    taxable: typeof raw.taxable === "boolean" ? raw.taxable : false,
  };
}

export function sanitizeScenario(
  raw: unknown,
  strict: boolean,
  idGen: (prefix: string) => string = makeId,
): OfferScenario | null {
  if (!isPlainObject(raw) || typeof raw.name !== "string" || !raw.name.trim()) return null;

  const regime = parseEnum<LaborRegime>(raw.regime, VALID_REGIMES, "general");
  const pension = parseEnum<PensionSystem>(raw.pensionSystem, VALID_PENSION_SYSTEMS, "afp");
  const afpProvider = parseEnum<AfpProvider>(raw.afpProvider, VALID_AFP_PROVIDERS, "integra");
  const afpCommission = parseEnum<AfpCommissionType>(
    raw.afpCommissionType,
    VALID_AFP_COMMISSIONS,
    "saldo",
  );
  const health = parseEnum<HealthSystem>(raw.healthSystem, VALID_HEALTH_SYSTEMS, "essalud");

  if (strict && (!regime.valid || !pension.valid || !isFiniteNonNegative(raw.grossMonthly))) {
    return null;
  }

  const expenses = sanitizeList(
    raw.expenses,
    (item) => sanitizeExpense(item, strict, idGen),
    strict,
  );
  const adjustments =
    raw.adjustments === undefined
      ? []
      : sanitizeList(raw.adjustments, (item) => sanitizeAdjustment(item, strict, idGen), strict);

  if (!expenses || !adjustments) return null;

  return {
    id: typeof raw.id === "string" && raw.id.trim() ? raw.id : idGen("offer"),
    name: raw.name.trim(),
    company: typeof raw.company === "string" ? raw.company : "",
    isBaseline: Boolean(raw.isBaseline),
    regime: regime.value,
    grossMonthly: sanitizeNumber(raw.grossMonthly, 0),
    hasFamilyAllowance: Boolean(raw.hasFamilyAllowance),
    pensionSystem: pension.value,
    afpProvider: afpProvider.value,
    afpCommissionType: afpCommission.value,
    healthSystem: health.value,
    epsMonthlyCopay: sanitizeNumber(raw.epsMonthlyCopay, 0),
    annualBonus: sanitizeNumber(raw.annualBonus, 0),
    additionalTaxDeduction: sanitizeNumber(raw.additionalTaxDeduction, 0),
    rxhHasSuspension: Boolean(raw.rxhHasSuspension),
    adjustments,
    expenses,
  };
}

function sanitizeAfpEntry(item: unknown): AfpRateConfig | null {
  if (!isPlainObject(item)) return null;
  if (
    typeof item.id !== "string" ||
    !VALID_AFP_PROVIDERS.has(item.id) ||
    typeof item.name !== "string" ||
    !item.name.trim() ||
    !isFiniteNonNegative(item.flowRate) ||
    !isFiniteNonNegative(item.balanceRate)
  ) {
    return null;
  }
  return {
    id: item.id as AfpProvider,
    name: item.name,
    flowRate: item.flowRate,
    balanceRate: item.balanceRate,
  };
}

function sanitizeBracketEntry(item: unknown): TaxBracket | null {
  if (!isPlainObject(item)) return null;
  const validUpper = item.upToUit === null || isFinitePositive(item.upToUit);
  if (!validUpper || !isFiniteNonNegative(item.rate) || item.rate > 1) return null;
  return {
    upToUit: item.upToUit as number | null,
    rate: item.rate,
  };
}

function resolveNonEmptyList<T>(
  raw: unknown,
  parser: (item: unknown) => T | null,
  fallback: T[],
  strict: boolean,
): T[] | null {
  if (raw === undefined) return fallback;
  const parsed = sanitizeList(raw, parser, strict);
  if (!parsed || parsed.length === 0) return strict ? null : fallback;
  return parsed;
}

export function sanitizeTaxConfig(raw: unknown, strict: boolean): PeruTaxConfig | null {
  const base = clonePeruConfig(DEFAULT_PERU_TAX_CONFIG_2026);
  if (raw === undefined) return base;
  if (!isPlainObject(raw)) return strict ? null : base;

  const invalidStrictNumbers =
    (raw.uit !== undefined && !isFinitePositive(raw.uit)) ||
    (raw.rmv !== undefined && !isFiniteNonNegative(raw.rmv));
  if (strict && invalidStrictNumbers) return null;

  const afps = resolveNonEmptyList(raw.afps, sanitizeAfpEntry, base.afps, strict);
  const taxBrackets = resolveNonEmptyList(
    raw.taxBrackets,
    sanitizeBracketEntry,
    base.taxBrackets,
    strict,
  );
  if (!afps || !taxBrackets) return null;

  return {
    label: typeof raw.label === "string" && raw.label.trim() ? raw.label : base.label,
    uit: isFinitePositive(raw.uit) ? raw.uit : base.uit,
    rmv: sanitizeNumber(raw.rmv, base.rmv),
    familyAllowanceRate: sanitizeNumber(raw.familyAllowanceRate, base.familyAllowanceRate),
    onpRate: sanitizeNumber(raw.onpRate, base.onpRate),
    afpMandatoryRate: sanitizeNumber(raw.afpMandatoryRate, base.afpMandatoryRate),
    afpInsuranceRate: sanitizeNumber(raw.afpInsuranceRate, base.afpInsuranceRate),
    afpMaxInsurableSalary: sanitizeNumber(raw.afpMaxInsurableSalary, base.afpMaxInsurableSalary),
    afps,
    essaludRate: sanitizeNumber(raw.essaludRate, base.essaludRate),
    epsBonusRate: sanitizeNumber(raw.epsBonusRate, base.epsBonusRate),
    fixedDeductionUit: sanitizeNumber(raw.fixedDeductionUit, base.fixedDeductionUit),
    maxAdditionalDeductionUit: sanitizeNumber(
      raw.maxAdditionalDeductionUit,
      base.maxAdditionalDeductionUit,
    ),
    fourthCategoryDeductionRate: sanitizeNumber(
      raw.fourthCategoryDeductionRate,
      base.fourthCategoryDeductionRate,
    ),
    fourthCategoryMaxDeductionUit: sanitizeNumber(
      raw.fourthCategoryMaxDeductionUit,
      base.fourthCategoryMaxDeductionUit,
    ),
    fourthCategoryRetentionRate: sanitizeNumber(
      raw.fourthCategoryRetentionRate,
      base.fourthCategoryRetentionRate,
    ),
    fourthCategoryReceiptThreshold: sanitizeNumber(
      raw.fourthCategoryReceiptThreshold,
      base.fourthCategoryReceiptThreshold,
    ),
    fourthCategoryAnnualSuspensionLimit: sanitizeNumber(
      raw.fourthCategoryAnnualSuspensionLimit,
      base.fourthCategoryAnnualSuspensionLimit,
    ),
    taxBrackets,
  };
}

function normalizeScenarioList(
  scenarios: OfferScenario[],
  idGen: (prefix: string) => string,
): OfferScenario[] {
  const seenIds = new Set<string>();
  let baselineAssigned = false;

  const deduped = scenarios.map((scenario) => {
    const id = seenIds.has(scenario.id) ? idGen("offer") : scenario.id;
    seenIds.add(id);
    const isBaseline = scenario.isBaseline && !baselineAssigned;
    if (isBaseline) baselineAssigned = true;
    return { ...scenario, id, isBaseline };
  });

  if (!baselineAssigned && deduped.length > 0) {
    deduped[0] = { ...deduped[0], isBaseline: true };
  }
  return deduped;
}

export function parsePersistedState(
  raw: unknown,
  mode: "import" | "storage",
  idGen: (prefix: string) => string = makeId,
): ParsePersistedResult {
  const strict = mode === "import";
  if (!isPlainObject(raw) || !Array.isArray(raw.scenarios) || raw.scenarios.length === 0) {
    return { ok: false, error: "El archivo no contiene escenarios válidos." };
  }

  const taxConfig = sanitizeTaxConfig(raw.taxConfig, strict);
  if (!taxConfig) {
    return { ok: false, error: "La configuración tributaria del archivo es inválida." };
  }

  const scenarios: OfferScenario[] = [];
  for (const item of raw.scenarios) {
    const parsed = sanitizeScenario(item, strict, idGen);
    if (!parsed) {
      if (strict) {
        return {
          ok: false,
          error: "Uno o más escenarios del archivo están incompletos o tienen datos inválidos.",
        };
      }
      continue;
    }
    scenarios.push(parsed);
  }

  if (scenarios.length === 0) {
    return { ok: false, error: "El archivo no contiene escenarios válidos." };
  }

  return {
    ok: true,
    state: {
      version: 2,
      taxConfig,
      scenarios: normalizeScenarioList(scenarios, idGen),
      viewMode: raw.viewMode === "annual" ? "annual" : "monthly",
    },
  };
}

export function createFallbackState(idGen: (prefix: string) => string = makeId): PersistedState {
  return {
    version: 2,
    taxConfig: clonePeruConfig(DEFAULT_PERU_TAX_CONFIG_2026),
    scenarios: createEmptyScenarios(idGen),
    viewMode: "monthly",
  };
}

export function parseImportedJsonText(
  rawText: string,
  idGen: (prefix: string) => string = makeId,
): ParsePersistedResult {
  const byteSize =
    typeof TextEncoder !== "undefined" ? new TextEncoder().encode(rawText).length : rawText.length;
  if (byteSize > MAX_IMPORT_BYTES) {
    return { ok: false, error: "El archivo supera el límite permitido de 512 KB." };
  }
  try {
    const parsed = JSON.parse(rawText) as unknown;
    return parsePersistedState(parsed, "import", idGen);
  } catch {
    return { ok: false, error: "No se pudo leer el archivo JSON." };
  }
}

export function clearStoredState(storage: StorageLike | null | undefined): void {
  if (!storage?.removeItem) return;
  for (const key of [STORAGE_KEY, ...OBSOLETE_STORAGE_KEYS]) {
    try {
      storage.removeItem(key);
    } catch {
      // Ignorar si el navegador restringe localStorage
    }
  }
}

export function purgeObsoleteStorageKeys(storage: StorageLike | null | undefined): void {
  if (!storage?.removeItem) return;
  for (const oldKey of OBSOLETE_STORAGE_KEYS) {
    try {
      storage.removeItem(oldKey);
    } catch {
      // Ignorar si el navegador restringe localStorage
    }
  }
}

export function loadInitialStateWithMeta(
  storage: StorageLike | null | undefined,
  idGen: (prefix: string) => string = makeId,
): { state: PersistedState; hasStoredData: boolean } {
  const fallback = createFallbackState(idGen);
  if (!storage) return { state: fallback, hasStoredData: false };

  purgeObsoleteStorageKeys(storage);

  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return { state: fallback, hasStoredData: false };
    const parsed = JSON.parse(raw) as unknown;
    const validated = parsePersistedState(parsed, "storage", idGen);
    if (validated.ok) {
      return { state: validated.state, hasStoredData: true };
    }
    return { state: fallback, hasStoredData: false };
  } catch {
    return { state: fallback, hasStoredData: false };
  }
}

export function loadInitialStateFromStorage(
  storage: StorageLike | null | undefined,
  idGen: (prefix: string) => string = makeId,
): PersistedState {
  return loadInitialStateWithMeta(storage, idGen).state;
}

export function duplicateScenarioInList(
  scenarios: OfferScenario[],
  sourceId: string,
  newId: string,
  idGen: (prefix: string) => string = makeId,
): { nextScenarios: OfferScenario[]; createdId: string | null } {
  const idx = scenarios.findIndex((s) => s.id === sourceId);
  if (idx === -1) return { nextScenarios: scenarios, createdId: null };

  const source = scenarios[idx];
  const copy: OfferScenario = {
    ...source,
    id: newId,
    name: `${source.name} (copia)`,
    isBaseline: false,
    adjustments: (source.adjustments ?? []).map((a) => ({ ...a, id: idGen("adj") })),
    expenses: source.expenses.map((e) => ({ ...e, id: idGen("exp") })),
  };
  const nextScenarios = [...scenarios];
  nextScenarios.splice(idx + 1, 0, copy);
  return { nextScenarios, createdId: newId };
}

export function deleteScenarioInList(
  scenarios: OfferScenario[],
  id: string,
): OfferScenario[] {
  if (scenarios.length <= 1) return scenarios;
  const remaining = scenarios.filter((s) => s.id !== id);
  if (remaining.length === scenarios.length) return scenarios;
  const hasBaseline = remaining.some((s) => s.isBaseline);
  if (!hasBaseline && remaining.length > 0) {
    remaining[0] = { ...remaining[0], isBaseline: true };
  }
  return remaining;
}

export function addExpenseToManyInList(
  scenarios: OfferScenario[],
  scenarioIds: string[],
  expense: Omit<AssociatedExpense, "id">,
  idGen: (prefix: string) => string = makeId,
): OfferScenario[] {
  if (scenarioIds.length === 0) return scenarios;
  const targetSet = new Set(scenarioIds);
  return scenarios.map((s) =>
    targetSet.has(s.id)
      ? { ...s, expenses: [...s.expenses, { ...expense, id: idGen("exp") }] }
      : s,
  );
}

export function restoreExpenseInList(
  scenarios: OfferScenario[],
  scenarioId: string,
  expense: AssociatedExpense,
  index?: number,
): OfferScenario[] {
  return scenarios.map((s) => {
    if (s.id !== scenarioId) return s;
    if (s.expenses.some((e) => e.id === expense.id)) return s;
    const next = [...s.expenses];
    const insertAt =
      typeof index === "number" && index >= 0 && index <= next.length ? index : next.length;
    next.splice(insertAt, 0, expense);
    return { ...s, expenses: next };
  });
}

function sameExpenses(a: AssociatedExpense[], b: AssociatedExpense[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((exp, i) => {
    const other = b[i];
    return (
      exp.id === other.id &&
      exp.label === other.label &&
      exp.category === other.category &&
      exp.expression === other.expression &&
      exp.amountCents === other.amountCents &&
      exp.frequency === other.frequency &&
      exp.amortizeMonths === other.amortizeMonths &&
      exp.note === other.note
    );
  });
}

function sameAdjustments(
  a: OfferAdjustment[] | undefined,
  b: OfferAdjustment[] | undefined,
): boolean {
  const left = a ?? [];
  const right = b ?? [];
  if (left.length !== right.length) return false;
  return left.every((adj, i) => {
    const other = right[i];
    return (
      adj.id === other.id &&
      adj.label === other.label &&
      adj.direction === other.direction &&
      adj.expression === other.expression &&
      adj.amountCents === other.amountCents &&
      adj.frequency === other.frequency &&
      adj.taxable === other.taxable
    );
  });
}

export function isExactSampleScenarioSet(scenarios: OfferScenario[]): boolean {
  if (scenarios.length !== DEFAULT_SAMPLE_SCENARIOS.length) return false;
  return scenarios.every((s, idx) => {
    const sample = DEFAULT_SAMPLE_SCENARIOS[idx];
    return (
      s.id === sample.id &&
      s.name === sample.name &&
      s.company === sample.company &&
      s.isBaseline === sample.isBaseline &&
      s.regime === sample.regime &&
      s.grossMonthly === sample.grossMonthly &&
      s.hasFamilyAllowance === sample.hasFamilyAllowance &&
      s.pensionSystem === sample.pensionSystem &&
      s.afpProvider === sample.afpProvider &&
      s.afpCommissionType === sample.afpCommissionType &&
      s.healthSystem === sample.healthSystem &&
      s.epsMonthlyCopay === sample.epsMonthlyCopay &&
      s.annualBonus === sample.annualBonus &&
      s.additionalTaxDeduction === sample.additionalTaxDeduction &&
      s.rxhHasSuspension === sample.rxhHasSuspension &&
      sameExpenses(s.expenses, sample.expenses) &&
      sameAdjustments(s.adjustments, sample.adjustments)
    );
  });
}
