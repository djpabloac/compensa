import { version as PACKAGE_VERSION } from "../../package.json";

/**
 * Textos centralizados de estado preview, descargo de responsabilidad y firma de autoría.
 * Se reutilizan en la interfaz web, el reporte PDF y el reporte HTML descargable
 * para asegurar consistencia en todos los canales de salida.
 */
export const PREVIEW_BADGE_SHORT = "Preview";

export const PREVIEW_BADGE_LABEL = "PREVIEW · SIMULACIÓN REFERENCIAL";

export const PREVIEW_SHORT_NOTICE =
  "Versión preview con cálculos referenciales. No constituye asesoría legal, laboral ni tributaria y no determina ni sustituye la decisión humana.";

export const PREVIEW_DISCLAIMER_TITLE =
  "Aviso de versión preview y descargo de responsabilidad";

export const PREVIEW_DISCLAIMER_BODY =
  "Compensa se encuentra en versión preview de simulación referencial. Los resultados se calculan únicamente con los datos ingresados por el usuario y parámetros tributarios generales editables; no constituyen asesoría legal, laboral, contable, tributaria ni financiera, ni garantizan exactitud frente a la boleta de pago real, políticas del empleador o liquidación ante SUNAT. Esta herramienta no determina, justifica ni reemplaza el criterio ni la decisión humana final: cualquier aceptación, rechazo o negociación laboral basada en esta simulación es responsabilidad exclusiva de quien decide. Valida siempre las condiciones reales con el empleador o un profesional especializado.";

// Fuente única de verdad: sincronizada con package.json (y el tag Git v<version>).
// Cambiar la versión en package.json fuerza a que el onboarding vuelva a mostrarse.
export const APP_VERSION = PACKAGE_VERSION;
export const PREVIEW_NOTICE_VERSION = APP_VERSION;
export const PREVIEW_NOTICE_STORAGE_KEY = "compensa:preview-notice:version";

export const AUTHOR_GITHUB_HANDLE = "@djpabloac";
export const AUTHOR_GITHUB_URL = "https://github.com/djpabloac";
export const AUTHOR_GITHUB_DISPLAY = "github.com/djpabloac";
export const REPO_GITHUB_URL = "https://github.com/djpabloac/compensa";
export const REPO_GITHUB_DISPLAY = "github.com/djpabloac/compensa";
export const LICENSE_SHORT = "MIT";
export const LICENSE_NAME = "Licencia MIT";
export const LICENSE_URL = "https://github.com/djpabloac/compensa/blob/main/LICENSE";
export const AUTHOR_SIGNATURE_LINE = `${REPO_GITHUB_DISPLAY} · v${APP_VERSION} · ${LICENSE_NAME}`;

export const PRIVACY_LOCAL_TITLE = "Tus datos se quedan en tu navegador";
export const PRIVACY_LOCAL_TEXT =
  "Sin servidor ni telemetría: tus cifras se guardan solo en el localStorage de este navegador cuando editas una oferta. En equipos compartidos usa «Borrar datos del navegador» al terminar.";

export interface NoticeStorageLike {
  getItem(key: string): string | null;
  setItem?(key: string, value: string): void;
  removeItem?(key: string): void;
}

export function isPreviewNoticeDismissed(
  storage: NoticeStorageLike | null | undefined,
  currentVersion: string = PREVIEW_NOTICE_VERSION,
): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(PREVIEW_NOTICE_STORAGE_KEY) === currentVersion;
  } catch {
    return false;
  }
}

export function shouldShowPreviewNotice(
  storage: NoticeStorageLike | null | undefined,
  currentVersion: string = PREVIEW_NOTICE_VERSION,
): boolean {
  return !isPreviewNoticeDismissed(storage, currentVersion);
}

export function persistPreviewNoticePreference(
  storage: NoticeStorageLike | null | undefined,
  dontShowAgain: boolean,
  currentVersion: string = PREVIEW_NOTICE_VERSION,
): void {
  if (!storage) return;
  try {
    if (dontShowAgain) {
      storage.setItem?.(PREVIEW_NOTICE_STORAGE_KEY, currentVersion);
    } else {
      storage.removeItem?.(PREVIEW_NOTICE_STORAGE_KEY);
    }
  } catch {
    // Ignorar si el navegador bloquea almacenamiento local en modo privado estricto
  }
}
