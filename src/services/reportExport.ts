import { invoke, isTauri } from "@tauri-apps/api/core";

export type ReportFormat = "html" | "json";

function downloadInBrowser(fileName: string, contents: string): string {
  const type = fileName.endsWith(".json") ? "application/json" : "text/html";
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return fileName;
}

/**
 * Let the person choose where to save a report, then write it there.
 * Desktop: the system save dialog (starts in Downloads/AskOrAct). Browser
 * preview: a normal download. Returns the full path (or file name), or null
 * when the dialog was cancelled. Never uploads.
 */
export async function saveReportFileAs(
  fileName: string,
  contents: string,
): Promise<string | null> {
  if (isTauri()) {
    return invoke<string | null>("save_session_report_as", { fileName, contents });
  }
  return downloadInBrowser(fileName, contents);
}

/**
 * Open the system print dialog (which also offers "Save as PDF").
 * The macOS webview ignores `window.print()` from the page, so the desktop
 * app asks the native window to print instead.
 */
export async function printReport(): Promise<void> {
  if (isTauri()) {
    await invoke("print_report");
    return;
  }
  window.print();
}
