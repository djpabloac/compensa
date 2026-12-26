import { useEffect, useId, useMemo, useRef, useState } from "react";
import { mdiCheck, mdiChevronDown, mdiChevronUp } from "@mdi/js";
import { MdiIcon } from "@/components/ui/MdiIcon";

export interface AutocompleteOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
}

interface AutocompleteSelectProps<T extends string = string> {
  value: T;
  options: AutocompleteOption<T>[];
  onChange: (value: T) => void;
  ariaLabel?: string;
  placeholder?: string;
  size?: "sm" | "md";
  className?: string;
}

function normalizeSearch(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function AutocompleteSelect<T extends string = string>({
  value,
  options,
  onChange,
  ariaLabel,
  placeholder = "Buscar o seleccionar...",
  size = "md",
  className = "",
}: AutocompleteSelectProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value],
  );

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const filteredOptions = useMemo(() => {
    const trimmed = query.trim();
    if (!trimmed) return options;
    const needle = normalizeSearch(trimmed);
    return options.filter((opt) => {
      const haystack = normalizeSearch(`${opt.label} ${opt.description ?? ""}`);
      return haystack.includes(needle);
    });
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const activeIdx = filteredOptions.findIndex((opt) => opt.value === value);
    setHighlightedIndex(activeIdx >= 0 ? activeIdx : 0);
  }, [open, filteredOptions, value]);

  const handleSelect = (opt: AutocompleteOption<T>) => {
    onChange(opt.value);
    setOpen(false);
    setQuery("");
    inputRef.current?.blur();
  };

  const openDropdown = () => {
    setOpen(true);
    setQuery("");
  };

  const heightClass =
    size === "sm"
      ? "h-10 sm:h-8 text-base sm:text-[11px] rounded-xl sm:rounded-lg"
      : "h-11 sm:h-10 text-base sm:text-xs rounded-xl";
  const inputPaddingClass = size === "sm" ? "pl-3 sm:pl-2.5 pr-9 sm:pr-8" : "pl-3 pr-9";
  const arrowRightClass = size === "sm" ? "right-2" : "right-2.5";

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div
        className={`relative flex items-center border bg-white transition-colors ${heightClass} ${
          open
            ? "border-[#0F766E] ring-2 ring-[#0F766E]/15"
            : "border-[#CBD2DF] hover:border-[#94A3B8]"
        }`}
      >
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-label={ariaLabel}
          value={open ? query : (selectedOption?.label ?? "")}
          placeholder={open ? (selectedOption?.label ?? placeholder) : placeholder}
          onFocus={openDropdown}
          onClick={() => {
            if (!open) openDropdown();
          }}
          onChange={(e) => {
            if (!open) setOpen(true);
            setQuery(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              if (!open) {
                openDropdown();
              } else if (filteredOptions.length > 0) {
                setHighlightedIndex((idx) => (idx + 1) % filteredOptions.length);
              }
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              if (!open) {
                openDropdown();
              } else if (filteredOptions.length > 0) {
                setHighlightedIndex(
                  (idx) => (idx - 1 + filteredOptions.length) % filteredOptions.length,
                );
              }
            } else if (e.key === "Enter" && open) {
              e.preventDefault();
              const target = filteredOptions[highlightedIndex];
              if (target) handleSelect(target);
            } else if (e.key === "Escape") {
              e.preventDefault();
              setOpen(false);
              setQuery("");
              inputRef.current?.blur();
            }
          }}
          className={`w-full h-full bg-transparent font-semibold text-[#0F172A] outline-none truncate placeholder:text-[#64748B] placeholder:font-medium ${inputPaddingClass}`}
        />

        <button
          type="button"
          tabIndex={-1}
          aria-label={open ? "Cerrar opciones" : "Abrir opciones"}
          onClick={() => {
            if (open) {
              setOpen(false);
              setQuery("");
            } else {
              openDropdown();
              inputRef.current?.focus();
            }
          }}
          className={`absolute ${arrowRightClass} top-1/2 -translate-y-1/2 h-6 w-6 rounded-md flex items-center justify-center text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer`}
        >
          <MdiIcon path={open ? mdiChevronUp : mdiChevronDown} className="h-4 w-4" />
        </button>
      </div>

      {open && (
        <ul
          id={listboxId}
          role="listbox"
          className="absolute left-0 right-0 mt-1 max-h-60 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-[#CBD2DF] bg-white shadow-lg py-1 z-40 min-w-[200px]"
        >
          {filteredOptions.length === 0 ? (
            <li className="px-3 py-2 text-xs text-[#64748B]">Sin resultados</li>
          ) : (
            filteredOptions.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isHighlighted = idx === highlightedIndex;
              return (
                <li
                  key={opt.value}
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setHighlightedIndex(idx)}
                  onMouseDown={(e) => {
                    // Evita perder el foco antes de seleccionar la opción
                    e.preventDefault();
                    handleSelect(opt);
                  }}
                  className={`px-3 py-2.5 sm:py-2 cursor-pointer flex items-start justify-between gap-2 transition-colors ${
                    isHighlighted ? "bg-[#F0FDFA]" : "bg-white"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <span
                      className={`block text-xs leading-snug ${
                        isSelected ? "font-bold text-[#0F766E]" : "font-semibold text-[#0F172A]"
                      }`}
                    >
                      {opt.label}
                    </span>
                    {opt.description && (
                      <span className="block text-[11px] text-[#64748B] leading-snug mt-0.5">
                        {opt.description}
                      </span>
                    )}
                  </div>
                  {isSelected && (
                    <MdiIcon
                      path={mdiCheck}
                      className="h-4 w-4 text-[#0F766E] shrink-0 mt-0.5"
                    />
                  )}
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}
