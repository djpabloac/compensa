/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";
import packageJson from "../package.json";
import readmeContent from "../README.md?raw";
import {
  APP_VERSION,
  LICENSE_NAME,
  LICENSE_SHORT,
  LICENSE_URL,
  PREVIEW_NOTICE_STORAGE_KEY,
  PREVIEW_NOTICE_VERSION,
  REPO_GITHUB_URL,
  isPreviewNoticeDismissed,
  persistPreviewNoticePreference,
  shouldShowPreviewNotice,
  type NoticeStorageLike,
} from "@/domain/disclaimer";

function createMemoryStorage(): NoticeStorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
  };
}

describe("preview notice onboarding versioning", () => {
  it("muestra el onboarding por defecto cuando no hay preferencia guardada", () => {
    const storage = createMemoryStorage();
    expect(shouldShowPreviewNotice(storage)).toBe(true);
    expect(isPreviewNoticeDismissed(storage)).toBe(false);
  });

  it("oculta el onboarding en visitas futuras cuando el usuario marca no volver a mostrar", () => {
    const storage = createMemoryStorage();
    persistPreviewNoticePreference(storage, true);

    expect(storage.store.get(PREVIEW_NOTICE_STORAGE_KEY)).toBe(PREVIEW_NOTICE_VERSION);
    expect(shouldShowPreviewNotice(storage)).toBe(false);
    expect(isPreviewNoticeDismissed(storage)).toBe(true);
  });

  it("vuelve a mostrar el onboarding si el usuario decide no ocultarlo", () => {
    const storage = createMemoryStorage();
    persistPreviewNoticePreference(storage, true);
    persistPreviewNoticePreference(storage, false);

    expect(storage.store.has(PREVIEW_NOTICE_STORAGE_KEY)).toBe(false);
    expect(shouldShowPreviewNotice(storage)).toBe(true);
  });

  it("vuelve a mostrar el onboarding a todos cuando cambia la versión del aviso", () => {
    const storage = createMemoryStorage();
    persistPreviewNoticePreference(storage, true, "2026.12.1");

    expect(shouldShowPreviewNotice(storage, "2026.12.1")).toBe(false);
    expect(shouldShowPreviewNotice(storage, "2026.12.2")).toBe(true);
  });

  it("tolera storage nulo o con errores sin lanzar excepciones", () => {
    const brokenStorage: NoticeStorageLike = {
      getItem() {
        throw new Error("QuotaExceededError");
      },
      setItem() {
        throw new Error("QuotaExceededError");
      },
      removeItem() {
        throw new Error("QuotaExceededError");
      },
    };

    expect(shouldShowPreviewNotice(null)).toBe(true);
    expect(shouldShowPreviewNotice(brokenStorage)).toBe(true);
    expect(() => persistPreviewNoticePreference(brokenStorage, true)).not.toThrow();
    expect(() => persistPreviewNoticePreference(brokenStorage, false)).not.toThrow();
  });

  it("expone metadatos de licencia MIT y repositorio público", () => {
    expect(LICENSE_SHORT).toBe("MIT");
    expect(LICENSE_NAME).toContain("MIT");
    expect(LICENSE_URL).toBe(`${REPO_GITHUB_URL}/blob/main/LICENSE`);
  });

  it("mantiene sincronizada la versión entre package.json, la app y README.md", () => {
    expect(APP_VERSION).toBe(packageJson.version);
    expect(PREVIEW_NOTICE_VERSION).toBe(packageJson.version);
    expect(readmeContent).toContain(`v${packageJson.version}`);
  });
});
