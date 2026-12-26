import { describe, expect, it } from "vitest";
import {
  acquireBodyScrollLock,
  getActiveBodyScrollLockCount,
  type BodyScrollTarget,
} from "@/utils/body-scroll-lock";

function createFakeDoc(initialOverflow = ""): BodyScrollTarget {
  return { body: { style: { overflow: initialOverflow } } };
}

describe("acquireBodyScrollLock (modales apilados)", () => {
  it("restaura el overflow original al cerrar modales apilados en orden arbitrario", () => {
    const doc = createFakeDoc("");

    // 1. Onboarding abre
    const releaseOnboarding = acquireBodyScrollLock(doc);
    expect(doc.body.style.overflow).toBe("hidden");
    expect(getActiveBodyScrollLockCount()).toBe(1);

    // 2. RegimeExplorerSheet abre encima del onboarding
    const releaseSheet = acquireBodyScrollLock(doc);
    expect(doc.body.style.overflow).toBe("hidden");
    expect(getActiveBodyScrollLockCount()).toBe(2);

    // 3. Sheet cierra: el body debe seguir bloqueado porque el onboarding sigue abierto
    releaseSheet();
    expect(doc.body.style.overflow).toBe("hidden");
    expect(getActiveBodyScrollLockCount()).toBe(1);

    // 4. Onboarding cierra: el body debe volver exactamente a ""
    releaseOnboarding();
    expect(doc.body.style.overflow).toBe("");
    expect(getActiveBodyScrollLockCount()).toBe(0);
  });

  it("es idempotente si el mismo cleanup se invoca más de una vez", () => {
    const doc = createFakeDoc("auto");
    const releaseA = acquireBodyScrollLock(doc);
    const releaseB = acquireBodyScrollLock(doc);

    releaseA();
    releaseA();
    expect(getActiveBodyScrollLockCount()).toBe(1);
    expect(doc.body.style.overflow).toBe("hidden");

    releaseB();
    expect(getActiveBodyScrollLockCount()).toBe(0);
    expect(doc.body.style.overflow).toBe("auto");
  });
});
