import { invoke, isTauri } from "@tauri-apps/api/core";

/**
 * Save a report on this computer. Desktop: into Downloads/AskOrAct through one
 * narrow command. Browser preview: a normal file download. Never uploads.
 * Returns where it went (a path, or the file name in the browser).
 */
export async function saveReportFile(fileName: string, contents: string): Promise<string> {
  if (isTauri()) {
    return invoke<string>("save_session_report", { fileName, contents });
  }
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
