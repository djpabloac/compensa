import {
  buildComparisonHtmlFilename,
  buildComparisonHtmlReport,
  type ComparisonHtmlInput,
} from "@/domain/html-report";
import {
  buildComparisonPdf,
  buildComparisonPdfFilename,
  type ComparisonPdfInput,
} from "@/domain/pdf-export";

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  // Diferir la revocación evita cancelar la descarga antes de iniciarla en Safari/Firefox.
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

export function exportComparisonHtmlReport(input: ComparisonHtmlInput): string {
  const generatedAt = input.generatedAt ?? new Date();
  const filename = buildComparisonHtmlFilename(generatedAt);
  const html = buildComparisonHtmlReport({ ...input, generatedAt });
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  downloadBlob(blob, filename);
  return filename;
}

export function exportComparisonPdf(input: ComparisonPdfInput): string {
  const generatedAt = input.generatedAt ?? new Date();
  const filename = buildComparisonPdfFilename(generatedAt);
  const doc = buildComparisonPdf({ ...input, generatedAt });
  doc.save(filename);
  return filename;
}
