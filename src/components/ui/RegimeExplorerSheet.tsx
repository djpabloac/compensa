import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  mdiArrowLeft,
  mdiBeach,
  mdiCheckCircleOutline,
  mdiChevronLeft,
  mdiChevronRight,
  mdiClose,
  mdiGiftOutline,
  mdiOpenInNew,
  mdiPiggyBankOutline,
  mdiReceiptTextOutline,
} from "@mdi/js";
import {
  REFERENCE_REGIME_GROSS_MONTHLY,
  previewReferenceRegimeAmounts,
  previewRegimeRealAmounts,
} from "@/domain/calculator";
import { formatPEN } from "@/domain/format";
import { REGIME_META } from "@/domain/peru-defaults";
import type { ComparisonViewMode, LaborRegime, OfferScenario, PeruTaxConfig } from "@/domain/types";
import { MdiIcon } from "@/components/ui/MdiIcon";
import { acquireBodyScrollLock } from "@/utils/body-scroll-lock";

export const REMYPE_LOOKUP_URL = "https://apps.trabajo.gob.pe/consultas-remype/";

interface RegimeExplorerSheetProps {
  open: boolean;
  mode: "onboarding" | "offer";
  offerName?: string;
  scenario?: OfferScenario | null;
  currentRealAmount?: number | null;
  taxConfig: PeruTaxConfig;
  viewMode: ComparisonViewMode;
  onSelectRegime?: (regime: LaborRegime) => void;
  onClose: () => void;
}

interface RegimeSlideSpec {
  regime: LaborRegime;
  tag: string;
  tagClass: string;
  summary: string;
  gratification: string;
  cts: string;
  vacations: string;
  payment: string;
  monthlyCaption: string;
  annualCaption: string;
  howToConfirm: string;
}

const REGIME_SLIDES: RegimeSlideSpec[] = [
  {
    regime: "general",
    tag: "Planilla completa",
    tagClass: "bg-[#CCFBF1] text-[#115E59] border-[#99F6E4]",
    summary: "Aplica a empresas medianas, grandes y a toda empresa que no figure en REMYPE.",
    gratification: "2 sueldos al año (jul y dic) + bonif. 9%/6.75%",
    cts: "Completa (~1 sueldo al año en 2 depósitos)",
    vacations: "30 días pagados al año",
    payment: "Boleta con AFP/ONP y EsSalud o EPS",
    monthlyCaption: "Te queda libre aprox. (incl. grati y CTS prorrateados)",
    annualCaption: "Total libre aprox. al año (incl. grati y CTS)",
    howToConfirm: "Si el RUC de la empresa NO aparece en REMYPE, por ley te corresponde este régimen.",
  },
  {
    regime: "pequena",
    tag: "REMYPE · Pequeña",
    tagClass: "bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]",
    summary: "Empresas formales acreditadas como Pequeña Empresa en el registro REMYPE del MTPE.",
    gratification: "Medio sueldo en jul y medio en dic + bonif.",
    cts: "Media CTS (~½ sueldo al año)",
    vacations: "15 días pagados al año",
    payment: "Boleta con AFP/ONP y EsSalud o EPS",
    monthlyCaption: "Te queda libre aprox. (incl. ½ grati y ½ CTS prorrateados)",
    annualCaption: "Total libre aprox. al año (incl. ½ grati y ½ CTS)",
    howToConfirm: "Verifica el RUC en REMYPE (MTPE): debe figurar acreditada como Pequeña Empresa.",
  },
  {
    regime: "micro",
    tag: "REMYPE · Micro",
    tagClass: "bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]",
    summary: "Empresas acreditadas como Microempresa en REMYPE; el sueldo bruto engaña sin grati ni CTS.",
    gratification: "No incluye gratificación obligatoria",
    cts: "No incluye depósito de CTS",
    vacations: "15 días pagados al año",
    payment: "12 sueldos en boleta con AFP/ONP",
    monthlyCaption: "Te queda libre aprox. al mes (12 sueldos, sin grati ni CTS)",
    annualCaption: "Total libre aprox. al año (12 sueldos, sin grati ni CTS)",
    howToConfirm: "Verifica el RUC en REMYPE (MTPE): debe figurar acreditada como Microempresa.",
  },
  {
    regime: "rxh",
    tag: "Independiente · 4ta",
    tagClass: "bg-[#F1F5F9] text-[#334155] border-[#CBD2DF]",
    summary: "Locación de servicios / freelancer: emites recibo por honorarios desde tu Clave SOL.",
    gratification: "No incluye gratificación",
    cts: "No incluye CTS",
    vacations: "Sin vacaciones pagadas ni seguro laboral",
    payment: "Recibo SUNAT (retención 8% si > S/ 1,500 sin susp.)",
    monthlyCaption: "Te queda libre aprox. al mes tras IR 4ta (sin planilla)",
    annualCaption: "Total libre aprox. al año tras IR 4ta (sin planilla)",
    howToConfirm: "Si te piden emitir recibo por honorarios cada mes en SUNAT, elige esta opción.",
  },
];

export function computeRegimeSlideDiff(params: {
  regime: LaborRegime;
  previewVal: number | null;
  useOfferSalary: boolean;
  isCurrent: boolean;
  currentRealAmount: number | null | undefined;
  generalPreviewVal: number | null;
}): number | null {
  const { regime, previewVal, useOfferSalary, isCurrent, currentRealAmount, generalPreviewVal } =
    params;
  if (previewVal === null) return null;

  if (useOfferSalary) {
    if (isCurrent || currentRealAmount === null || currentRealAmount === undefined) return null;
    return previewVal - currentRealAmount;
  }

  if (regime === "general" || generalPreviewVal === null) return null;
  return previewVal - generalPreviewVal;
}

interface RegimeSlideCardProps {
  slide: RegimeSlideSpec;
  slideRef: (el: HTMLElement | null) => void;
  isCurrent: boolean;
  useOfferSalary: boolean;
  offerGrossMonthly: number;
  isAnnual: boolean;
  previewVal: number | null;
  diffVal: number | null;
}

function RegimeSlideCard({
  slide,
  slideRef,
  isCurrent,
  useOfferSalary,
  offerGrossMonthly,
  isAnnual,
  previewVal,
  diffVal,
}: RegimeSlideCardProps) {
  const unitSuffix = isAnnual ? "/año" : "/mes";
  const diffColorClass =
    diffVal !== null && diffVal > 0
      ? "text-[#0F766E]"
      : diffVal !== null && diffVal < 0
        ? "text-[#DC2626]"
        : "text-[#64748B]";

  return (
    <article
      ref={slideRef}
      aria-label={REGIME_META[slide.regime].label}
      className="w-[88%] sm:w-full shrink-0 snap-center rounded-2xl border border-[#E2E6EE] bg-white p-4 shadow-2xs space-y-3"
    >
      <div className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span
            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${slide.tagClass}`}
          >
            {slide.tag}
          </span>
          {isCurrent && (
            <span className="inline-flex items-center rounded-full bg-[#CCFBF1] px-2 py-0.5 text-[10px] font-bold text-[#115E59]">
              Actual en esta oferta
            </span>
          )}
        </div>
        <h3 className="text-base font-extrabold text-[#0F172A] leading-snug">
          {REGIME_META[slide.regime].label}
        </h3>
        <p className="text-xs text-[#475569] leading-snug">{slide.summary}</p>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl border border-[#EEF1F5] bg-[#F8FAFC] p-2.5 space-y-0.5">
          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-[#64748B]">
            <MdiIcon path={mdiGiftOutline} className="h-3.5 w-3.5 text-[#0F766E]" />
            Gratificación
          </span>
          <p className="text-xs font-semibold text-[#0F172A] leading-snug">{slide.gratification}</p>
        </div>

        <div className="rounded-xl border border-[#EEF1F5] bg-[#F8FAFC] p-2.5 space-y-0.5">
          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-[#64748B]">
            <MdiIcon path={mdiPiggyBankOutline} className="h-3.5 w-3.5 text-[#0F766E]" />
            CTS
          </span>
          <p className="text-xs font-semibold text-[#0F172A] leading-snug">{slide.cts}</p>
        </div>

        <div className="rounded-xl border border-[#EEF1F5] bg-[#F8FAFC] p-2.5 space-y-0.5">
          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-[#64748B]">
            <MdiIcon path={mdiBeach} className="h-3.5 w-3.5 text-[#0F766E]" />
            Vacaciones
          </span>
          <p className="text-xs font-semibold text-[#0F172A] leading-snug">{slide.vacations}</p>
        </div>

        <div className="rounded-xl border border-[#EEF1F5] bg-[#F8FAFC] p-2.5 space-y-0.5">
          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-[#64748B]">
            <MdiIcon path={mdiReceiptTextOutline} className="h-3.5 w-3.5 text-[#0F766E]" />
            Cómo te pagan
          </span>
          <p className="text-xs font-semibold text-[#0F172A] leading-snug">{slide.payment}</p>
        </div>
      </div>

      {previewVal !== null && (
        <div className="rounded-xl border border-[#0F766E]/25 bg-[#F0FDFA] px-3 py-2.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="block text-[10px] font-bold uppercase tracking-wide text-[#115E59]">
              {useOfferSalary
                ? `Con tu bruto de ${formatPEN(offerGrossMonthly, { decimals: 0 })}/mes`
                : `Ejemplo con ${formatPEN(REFERENCE_REGIME_GROSS_MONTHLY, { decimals: 0 })} brutos`}
            </span>
            <span className="block text-[11px] text-[#134E4A] leading-snug">
              {isAnnual ? slide.annualCaption : slide.monthlyCaption}
            </span>
          </div>
          <div className="text-right shrink-0 tabular-nums">
            <span className="block text-sm sm:text-base font-extrabold text-[#0F766E]">
              {formatPEN(previewVal, { decimals: 0 })}
              <span className="text-xs font-semibold text-[#115E59]">{unitSuffix}</span>
            </span>
            {diffVal !== null && (
              <span className={`block text-[10px] font-bold ${diffColorClass}`}>
                {formatPEN(diffVal, { signed: true, decimals: 0 })}{" "}
                {useOfferSalary ? "vs actual" : "vs General"}
              </span>
            )}
          </div>
        </div>
      )}

      <p className="text-[11px] text-[#475569] leading-snug">
        <strong className="text-[#0F172A]">¿Cómo confirmarlo?</strong> {slide.howToConfirm}
      </p>
    </article>
  );
}

export function RegimeExplorerSheet({
  open,
  mode,
  offerName,
  scenario,
  currentRealAmount,
  taxConfig,
  viewMode,
  onSelectRegime,
  onClose,
}: RegimeExplorerSheetProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const activeIndexRef = useRef(0);
  const trackRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const slideRefs = useRef<Array<HTMLElement | null>>([]);
  const programmaticTargetLeftRef = useRef<number | null>(null);
  const programmaticTimerRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const isOfferMode = mode === "offer" && Boolean(scenario);
  const useOfferSalary = Boolean(isOfferMode && scenario && scenario.grossMonthly > 0);
  const effectiveViewMode: ComparisonViewMode = isOfferMode ? viewMode : "monthly";
  const isAnnual = effectiveViewMode === "annual";

  const previewAmounts = useMemo(() => {
    if (!open) return null;
    if (useOfferSalary && scenario) {
      return previewRegimeRealAmounts(scenario, taxConfig, effectiveViewMode);
    }
    return previewReferenceRegimeAmounts(taxConfig, effectiveViewMode);
  }, [open, useOfferSalary, scenario, taxConfig, effectiveViewMode]);

  const clearProgrammaticLock = useCallback(() => {
    programmaticTargetLeftRef.current = null;
    if (programmaticTimerRef.current !== null) {
      window.clearTimeout(programmaticTimerRef.current);
      programmaticTimerRef.current = null;
    }
  }, []);

  const scrollToSlide = useCallback(
    (index: number, behavior: ScrollBehavior = "smooth") => {
      const clamped = Math.max(0, Math.min(REGIME_SLIDES.length - 1, index));
      activeIndexRef.current = clamped;
      setActiveIndex(clamped);

      const target = slideRefs.current[clamped];
      const track = trackRef.current;
      if (!target || !track) return;

      const left = Math.max(0, target.offsetLeft - (track.clientWidth - target.clientWidth) / 2);
      clearProgrammaticLock();
      if (behavior === "smooth") {
        // Evita que los eventos onScroll intermedios sobreescriban activeIndex durante la animación.
        programmaticTargetLeftRef.current = left;
        programmaticTimerRef.current = window.setTimeout(clearProgrammaticLock, 450);
      }
      track.scrollTo({ left, behavior });
    },
    [clearProgrammaticLock],
  );

  useEffect(() => {
    if (!open) return;
    return acquireBodyScrollLock();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const initialIdx =
      isOfferMode && scenario
        ? Math.max(
            0,
            REGIME_SLIDES.findIndex((item) => item.regime === scenario.regime),
          )
        : 0;
    activeIndexRef.current = initialIdx;
    setActiveIndex(initialIdx);
    const frame = window.requestAnimationFrame(() => {
      scrollToSlide(initialIdx, "instant");
      sheetRef.current?.focus();
    });
    return () => {
      window.cancelAnimationFrame(frame);
      clearProgrammaticLock();
    };
  }, [open, isOfferMode, scenario?.id, scenario?.regime, scrollToSlide, clearProgrammaticLock]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        scrollToSlide(activeIndexRef.current + 1);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        scrollToSlide(activeIndexRef.current - 1);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, scrollToSlide]);

  if (!open) return null;

  const activeSlide = REGIME_SLIDES[activeIndex] ?? REGIME_SLIDES[0];
  const isAlreadySelected = Boolean(isOfferMode && scenario?.regime === activeSlide.regime);

  const handleTrackScroll = () => {
    const track = trackRef.current;
    if (!track) return;

    const lockedTarget = programmaticTargetLeftRef.current;
    if (lockedTarget !== null) {
      if (Math.abs(track.scrollLeft - lockedTarget) <= 2) {
        clearProgrammaticLock();
      }
      return;
    }

    const center = track.scrollLeft + track.clientWidth / 2;
    let closestIdx = activeIndexRef.current;
    let closestDist = Infinity;
    slideRefs.current.forEach((el, idx) => {
      if (!el) return;
      const dist = Math.abs(el.offsetLeft + el.clientWidth / 2 - center);
      if (dist < closestDist) {
        closestDist = dist;
        closestIdx = idx;
      }
    });
    if (closestIdx !== activeIndexRef.current) {
      activeIndexRef.current = closestIdx;
      setActiveIndex(closestIdx);
    }
  };

  const handlePrimaryAction = () => {
    if (isOfferMode && onSelectRegime && !isAlreadySelected) {
      onSelectRegime(activeSlide.regime);
    }
    onClose();
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-[#0F172A]/60 backdrop-blur-[2px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="regime-explorer-title"
    >
      <div
        ref={sheetRef}
        tabIndex={-1}
        className="w-full sm:max-w-xl max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-[#E2E6EE] bg-white shadow-2xl overflow-hidden outline-none"
      >
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center shrink-0">
          <span className="h-1 w-10 rounded-full bg-[#CBD2DF]" />
        </div>

        <div className="px-4 sm:px-5 pt-2 sm:pt-4 pb-3 border-b border-[#EEF1F5] space-y-2.5 shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2
                id="regime-explorer-title"
                className="text-base font-extrabold tracking-tight text-[#0F172A]"
              >
                Tipos de régimen laboral en Perú
              </h2>
              <p className="text-xs text-[#64748B] truncate">
                {isOfferMode && offerName
                  ? `Para: ${offerName} · desliza o toca un régimen`
                  : "Conoce en qué se diferencian antes de comparar"}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar guía de regímenes"
              className="h-9 w-9 rounded-xl flex items-center justify-center text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A] shrink-0 cursor-pointer"
            >
              <MdiIcon path={mdiClose} className="h-5 w-5" />
            </button>
          </div>

          <div
            role="tablist"
            aria-label="Regímenes laborales"
            className="grid grid-cols-4 gap-1 rounded-xl bg-[#EEF1F5] p-1"
          >
            {REGIME_SLIDES.map((slide, idx) => {
              const isActive = idx === activeIndex;
              const isCurrent = Boolean(isOfferMode && scenario?.regime === slide.regime);
              return (
                <button
                  key={slide.regime}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => scrollToSlide(idx)}
                  className={`rounded-lg px-1.5 py-1.5 text-[11px] font-bold transition-colors truncate cursor-pointer ${
                    isActive
                      ? "bg-white text-[#0F766E] shadow-2xs"
                      : "text-[#475569] hover:text-[#0F172A]"
                  }`}
                >
                  {REGIME_META[slide.regime].shortLabel}
                  {isCurrent && !isActive ? " •" : ""}
                </button>
              );
            })}
          </div>
        </div>

        <div className="relative flex-1 min-h-0 overflow-y-auto py-3.5 sm:py-4 bg-[#F8FAFC]">
          <div
            ref={trackRef}
            onScroll={handleTrackScroll}
            className="flex gap-3 overflow-x-auto snap-x snap-mandatory no-scrollbar px-4 sm:px-5"
          >
            {REGIME_SLIDES.map((slide, idx) => {
              const isCurrent = Boolean(isOfferMode && scenario?.regime === slide.regime);
              const previewVal = previewAmounts ? previewAmounts[slide.regime] : null;
              const diffVal = computeRegimeSlideDiff({
                regime: slide.regime,
                previewVal,
                useOfferSalary,
                isCurrent,
                currentRealAmount,
                generalPreviewVal: previewAmounts ? previewAmounts.general : null,
              });

              return (
                <RegimeSlideCard
                  key={slide.regime}
                  slide={slide}
                  slideRef={(el) => {
                    slideRefs.current[idx] = el;
                  }}
                  isCurrent={isCurrent}
                  useOfferSalary={useOfferSalary}
                  offerGrossMonthly={scenario?.grossMonthly ?? 0}
                  isAnnual={isAnnual}
                  previewVal={previewVal}
                  diffVal={diffVal}
                />
              );
            })}
          </div>
        </div>

        <div className="px-4 sm:px-5 py-3 border-t border-[#E2E6EE] bg-white space-y-2.5 shrink-0 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
            <a
              href={REMYPE_LOOKUP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-bold text-[#0F766E] hover:underline"
            >
              <span>Consultar gratis por RUC en REMYPE (MTPE)</span>
              <MdiIcon path={mdiOpenInNew} className="h-3.5 w-3.5 shrink-0" />
            </a>
            <span className="text-[#64748B]">
              ¿En entrevista? Pregunta: <em>«¿Régimen general o REMYPE?»</em>
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={activeIndex === 0}
                onClick={() => scrollToSlide(activeIndex - 1)}
                aria-label="Régimen anterior"
                className="h-10 w-10 sm:h-9 sm:w-9 rounded-xl border border-[#CBD2DF] bg-white flex items-center justify-center text-[#334155] hover:border-[#0F766E] hover:text-[#0F766E] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <MdiIcon path={mdiChevronLeft} className="h-5 w-5" />
              </button>
              <span className="text-xs font-bold text-[#64748B] tabular-nums min-w-[2.25rem] text-center">
                {activeIndex + 1}/{REGIME_SLIDES.length}
              </span>
              <button
                type="button"
                disabled={activeIndex === REGIME_SLIDES.length - 1}
                onClick={() => scrollToSlide(activeIndex + 1)}
                aria-label="Siguiente régimen"
                className="h-10 w-10 sm:h-9 sm:w-9 rounded-xl border border-[#CBD2DF] bg-white flex items-center justify-center text-[#334155] hover:border-[#0F766E] hover:text-[#0F766E] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <MdiIcon path={mdiChevronRight} className="h-5 w-5" />
              </button>
            </div>

            <button
              type="button"
              onClick={handlePrimaryAction}
              className="flex-1 h-10 sm:h-9 rounded-xl bg-[#0F766E] px-4 inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-bold text-white hover:bg-[#115E59] active:bg-[#134E4A] transition-colors cursor-pointer"
            >
              {isOfferMode ? (
                <>
                  <MdiIcon path={mdiCheckCircleOutline} className="h-4 w-4 shrink-0" />
                  <span className="truncate">
                    {isAlreadySelected
                      ? `Mantener ${REGIME_META[activeSlide.regime].shortLabel}`
                      : `Usar ${REGIME_META[activeSlide.regime].shortLabel}`}
                  </span>
                </>
              ) : (
                <>
                  <MdiIcon path={mdiArrowLeft} className="h-4 w-4 shrink-0" />
                  <span>Volver al aviso</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
