import { useRef } from "react";
import { mdiCalculatorVariantOutline } from "@mdi/js";
import { evaluateAmountInput, formatExpressionPretty } from "@/domain/math-amount";
import { formatCentsPEN } from "@/domain/format";
import { MdiIcon } from "@/components/ui/MdiIcon";

interface AmountInputProps {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  variant?: "hero" | "compact";
  showOpsBar?: boolean;
  preserveFormulaHint?: boolean;
  onEnter?: () => void;
  ariaLabel?: string;
}

export function AmountInput({
  value,
  onChange,
  placeholder = "Ej. 18*2*12",
  autoFocus = false,
  variant = "hero",
  showOpsBar = true,
  preserveFormulaHint = true,
  onEnter,
  ariaLabel = "Monto u operación en soles",
}: AmountInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const evalRes = evaluateAmountInput(value);
  const hasError = Boolean(value.trim() && evalRes.error);

  const insertToken = (token: string) => {
    const el = inputRef.current;
    if (!el) {
      onChange(`${value}${token}`);
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const next = `${value.slice(0, start)}${token}${value.slice(end)}`;
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      const cursor = start + token.length;
      el.setSelectionRange(cursor, cursor);
    });
  };

  if (variant === "hero") {
    return (
      <div className="flex flex-col">
        <div
          className={`flex items-baseline justify-center gap-1.5 rounded-2xl border px-4 py-3 w-full transition-colors ${
            hasError
              ? "border-[#DC2626] bg-[#FEF2F2]"
              : "border-[#CBD2DF] bg-[#F6F7F9] focus-within:border-[#0F766E] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#0F766E]/15"
          }`}
        >
          <span className="text-xl font-semibold text-[#64748B] select-none">S/</span>
          <input
            ref={inputRef}
            type="text"
            inputMode="text"
            autoFocus={autoFocus}
            aria-label={ariaLabel}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && onEnter) {
                e.preventDefault();
                onEnter();
              }
            }}
            placeholder={placeholder}
            className="w-full bg-transparent text-center text-[28px] leading-[36px] font-bold tracking-tight text-[#0F172A] tabular-nums outline-none placeholder:text-[#94A3B8] placeholder:font-medium placeholder:text-xl"
          />
        </div>

        <div className="mt-2 min-h-[26px] flex items-center justify-center">
          {hasError ? (
            <span className="text-xs font-medium text-[#DC2626]">{evalRes.error}</span>
          ) : evalRes.valid && evalRes.cents !== null ? (
            <div className="inline-flex flex-wrap items-center justify-center gap-1.5 rounded-full bg-[#CCFBF1] px-3 py-1 text-xs font-semibold text-[#115E59] tabular-nums">
              <MdiIcon path={mdiCalculatorVariantOutline} className="h-3.5 w-3.5 shrink-0" />
              {evalRes.isExpression ? (
                <>
                  <span className="font-mono text-[11px] opacity-85">
                    {formatExpressionPretty(value)}
                  </span>
                  <span>=</span>
                  <span>{formatCentsPEN(evalRes.cents)}</span>
                </>
              ) : (
                <span>Total: {formatCentsPEN(evalRes.cents)}</span>
              )}
            </div>
          ) : (
            <span className="text-[11px] text-[#64748B] text-center">
              {preserveFormulaHint
                ? "Escribe operaciones como 18*2*12 o 120+45; guardaremos la fórmula y el total."
                : "Acepta operaciones con + - × ÷ ( )"}
            </span>
          )}
        </div>

        {showOpsBar && (
          <div className="mt-2 grid grid-cols-6 gap-1.5 w-full sm:hidden">
            {(["+", "-", "×", "÷", "(", ")"] as const).map((op) => (
              <button
                key={op}
                type="button"
                onClick={() => insertToken(op)}
                className="h-10 rounded-xl bg-[#EEF1F5] text-base font-semibold text-[#0F172A] hover:bg-[#E2E6EE] active:scale-95 transition-all cursor-pointer"
              >
                {op}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="w-full">
      <div
        className={`flex items-center gap-1.5 rounded-xl border h-11 px-3 transition-colors ${
          hasError
            ? "border-[#DC2626] bg-[#FEF2F2]"
            : "border-[#CBD2DF] bg-white focus-within:border-[#0F766E] focus-within:ring-2 focus-within:ring-[#0F766E]/15"
        }`}
      >
        <span className="text-sm font-semibold text-[#64748B] select-none">S/</span>
        <input
          ref={inputRef}
          type="text"
          inputMode="text"
          autoFocus={autoFocus}
          aria-label={ariaLabel}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && onEnter) {
              e.preventDefault();
              onEnter();
            }
          }}
          placeholder={placeholder}
          className="w-full bg-transparent text-base font-semibold text-[#0F172A] tabular-nums outline-none placeholder:text-[#94A3B8]"
        />
        {evalRes.isExpression && evalRes.valid && evalRes.cents !== null && (
          <span className="shrink-0 rounded-full bg-[#CCFBF1] px-2 py-0.5 text-xs font-semibold text-[#115E59] tabular-nums">
            = {formatCentsPEN(evalRes.cents, { noSymbol: true })}
          </span>
        )}
      </div>
      {hasError && <p className="mt-1 text-xs font-medium text-[#DC2626]">{evalRes.error}</p>}
    </div>
  );
}
