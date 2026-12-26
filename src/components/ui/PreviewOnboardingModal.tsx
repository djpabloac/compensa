import { useEffect, useState } from "react";
import {
  mdiAccountCheckOutline,
  mdiCheckCircleOutline,
  mdiChevronRight,
  mdiClose,
  mdiCompassOutline,
  mdiGithub,
  mdiInformationOutline,
  mdiLicense,
  mdiScaleBalance,
  mdiShieldLockOutline,
  mdiTuneVariant,
} from "@mdi/js";
import {
  LICENSE_NAME,
  LICENSE_URL,
  PREVIEW_BADGE_SHORT,
  PREVIEW_DISCLAIMER_BODY,
  PREVIEW_DISCLAIMER_TITLE,
  PREVIEW_NOTICE_VERSION,
  PRIVACY_LOCAL_TEXT,
  PRIVACY_LOCAL_TITLE,
  REPO_GITHUB_DISPLAY,
  REPO_GITHUB_URL,
} from "@/domain/disclaimer";
import { CompensaMark } from "@/components/ui/CompensaMark";
import { MdiIcon } from "@/components/ui/MdiIcon";
import { acquireBodyScrollLock } from "@/utils/body-scroll-lock";

interface PreviewOnboardingModalProps {
  open: boolean;
  initialDontShowAgain: boolean;
  suspended?: boolean;
  onOpenRegimeGuide?: () => void;
  onConfirm: (dontShowAgain: boolean) => void;
}

const KEY_POINTS = [
  {
    icon: mdiShieldLockOutline,
    title: PRIVACY_LOCAL_TITLE,
    text: PRIVACY_LOCAL_TEXT,
  },
  {
    icon: mdiTuneVariant,
    title: "Cálculos referenciales y editables",
    text: "Usa tus montos y parámetros tributarios generales que puedes ajustar en Reglas Perú.",
  },
  {
    icon: mdiScaleBalance,
    title: "No reemplaza asesoría ni boleta real",
    text: "No constituye asesoría legal, laboral ni tributaria ni sustituye la liquidación ante SUNAT.",
  },
  {
    icon: mdiAccountCheckOutline,
    title: "La decisión final siempre es tuya",
    text: "Es una guía para comparar propuestas; valida siempre las condiciones reales con el empleador.",
  },
];

export function PreviewOnboardingModal({
  open,
  initialDontShowAgain,
  suspended = false,
  onOpenRegimeGuide,
  onConfirm,
}: PreviewOnboardingModalProps) {
  const [dontShowAgain, setDontShowAgain] = useState(initialDontShowAgain);

  useEffect(() => {
    if (!open) return;
    setDontShowAgain(initialDontShowAgain);
  }, [open, initialDontShowAgain]);

  useEffect(() => {
    if (!open) return;
    return acquireBodyScrollLock();
  }, [open]);

  useEffect(() => {
    if (!open || suspended) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onConfirm(dontShowAgain);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, suspended, dontShowAgain, onConfirm]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0F172A]/55 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="preview-onboarding-title"
    >
      <div className="w-full sm:max-w-lg max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-[#E2E6EE] bg-white shadow-2xl overflow-hidden">
        {/* Cabecera */}
        <div className="px-4 sm:px-5 pt-4 pb-3 border-b border-[#EEF1F5] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <CompensaMark className="h-9 w-9 shrink-0 rounded-xl shadow-2xs" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-base font-extrabold tracking-tight text-[#0F172A]">
                  Compensa
                </span>
                <span className="inline-flex items-center rounded-full bg-[#EFF6FF] border border-[#BFDBFE] px-2 py-0.5 text-[10px] font-extrabold text-[#1D4ED8]">
                  {PREVIEW_BADGE_SHORT}
                </span>
                <span className="text-[10px] font-semibold text-[#64748B] tabular-nums">
                  v{PREVIEW_NOTICE_VERSION}
                </span>
              </div>
              <p className="text-[11px] text-[#64748B]">
                Antes de empezar, revisa este aviso
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onConfirm(dontShowAgain)}
            aria-label="Cerrar aviso"
            className="h-9 w-9 rounded-xl flex items-center justify-center text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A] shrink-0 cursor-pointer"
          >
            <MdiIcon path={mdiClose} className="h-5 w-5" />
          </button>
        </div>

        {/* Contenido desplazable compacto */}
        <div className="px-4 sm:px-5 py-3.5 space-y-3 overflow-y-auto">
          <div className="rounded-xl border border-[#0F766E]/25 bg-[#F0FDFA] p-3 space-y-1.5">
            <p className="text-xs font-extrabold text-[#115E59]">¿Qué comparas aquí?</p>
            <p className="text-xs text-[#134E4A] leading-snug">
              Compara tus trabajos u ofertas para ver cuánto <strong>te queda libre al mes</strong>{" "}
              (sueldo real) tras impuestos, pensión y gastos del trabajo, promediando grati y CTS.
            </p>
            {onOpenRegimeGuide && (
              <button
                type="button"
                onClick={onOpenRegimeGuide}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#0F766E]/30 bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#0F766E] hover:bg-[#CCFBF1]/40 transition-colors cursor-pointer"
              >
                <MdiIcon path={mdiCompassOutline} className="h-3.5 w-3.5 shrink-0" />
                <span>Conoce los 4 tipos de régimen</span>
                <MdiIcon path={mdiChevronRight} className="h-3.5 w-3.5 shrink-0" />
              </button>
            )}
          </div>

          <h2
            id="preview-onboarding-title"
            className="text-xs sm:text-sm font-extrabold text-[#0F172A] flex items-center gap-1.5"
          >
            <MdiIcon path={mdiInformationOutline} className="h-4 w-4 text-[#1D4ED8] shrink-0" />
            <span>{PREVIEW_DISCLAIMER_TITLE}</span>
          </h2>

          <ul className="space-y-1.5">
            {KEY_POINTS.map((point) => (
              <li
                key={point.title}
                className="flex items-start gap-2 rounded-xl border border-[#EEF1F5] bg-[#F8FAFC] px-3 py-2"
              >
                <MdiIcon
                  path={point.icon}
                  className="h-4 w-4 text-[#1D4ED8] shrink-0 mt-0.5"
                />
                <p className="text-xs text-[#475569] leading-snug">
                  <strong className="text-[#0F172A]">{point.title}:</strong> {point.text}
                </p>
              </li>
            ))}
          </ul>

          <p className="text-[11px] text-[#64748B] leading-relaxed">
            {PREVIEW_DISCLAIMER_BODY}
          </p>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
            <a
              href={LICENSE_URL}
              target="_blank"
              rel="noopener noreferrer"
              title={`Código abierto bajo ${LICENSE_NAME}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#0F766E]/25 bg-[#F0FDFA] px-2.5 py-1 font-semibold text-[#115E59] hover:border-[#0F766E] transition-colors"
            >
              <MdiIcon path={mdiLicense} className="h-3.5 w-3.5 text-[#0F766E]" />
              <span>Código abierto · {LICENSE_NAME}</span>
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

        {/* Pie fijo siempre visible con checkbox destacado y botón principal */}
        <div className="px-4 sm:px-5 py-3 border-t border-[#E2E6EE] bg-[#F8FAFC] space-y-2.5 shrink-0 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <label className="flex items-start gap-2.5 rounded-xl border border-[#CBD2DF] bg-white px-3 py-2.5 cursor-pointer select-none hover:border-[#0F766E] transition-colors">
            <input
              type="checkbox"
              checked={dontShowAgain}
              onChange={(e) => setDontShowAgain(e.target.checked)}
              className="mt-0.5 h-4.5 w-4.5 rounded border-[#94A3B8] accent-[#0F766E] shrink-0 cursor-pointer"
            />
            <span className="text-xs text-[#334155] leading-snug">
              <strong className="font-bold text-[#0F172A]">
                No volver a mostrar este aviso
              </strong>
              <span className="block text-[11px] text-[#64748B]">
                Sin marcar, se mostrará siempre al entrar. Si lo marcas, solo volverá si
                actualizamos la versión.
              </span>
            </span>
          </label>

          <button
            type="button"
            onClick={() => onConfirm(dontShowAgain)}
            className="w-full h-11 rounded-xl bg-[#0F766E] px-4 inline-flex items-center justify-center gap-2 text-sm font-bold text-white hover:bg-[#115E59] active:bg-[#134E4A] transition-colors cursor-pointer"
          >
            <MdiIcon path={mdiCheckCircleOutline} className="h-4.5 w-4.5" />
            Entendido, continuar
          </button>
        </div>
      </div>
    </div>
  );
}
