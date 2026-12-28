// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

const tauri = vi.hoisted(() => ({ isTauri: vi.fn(), invoke: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => tauri);

import { printReport, saveReportFileAs } from "./reportExport";

describe("report export in the desktop window", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tauri.isTauri.mockReturnValue(true);
  });

  it("prints through the native window, because the webview ignores window.print()", async () => {
    const pagePrint = vi.spyOn(window, "print").mockImplementation(() => {});
    tauri.invoke.mockResolvedValue(undefined);
    await printReport();
    expect(tauri.invoke).toHaveBeenCalledWith("print_report");
    expect(pagePrint).not.toHaveBeenCalled();
  });

  it("surfaces a print failure instead of staying silent", async () => {
    tauri.invoke.mockRejectedValue("print_failed");
    await expect(printReport()).rejects.toBe("print_failed");
  });

  it("saves through the system dialog and returns the chosen path", async () => {
    tauri.invoke.mockResolvedValue("/Users/demo/Documents/report.json");
    await expect(saveReportFileAs("report.json", "{}")).resolves.toBe(
      "/Users/demo/Documents/report.json",
    );
    expect(tauri.invoke).toHaveBeenCalledWith("save_session_report_as", {
      fileName: "report.json",
      contents: "{}",
    });
  });

  it("returns null when the save dialog is cancelled", async () => {
    tauri.invoke.mockResolvedValue(null);
    await expect(saveReportFileAs("report.html", "<p>")).resolves.toBeNull();
  });
});

describe("report export in the browser preview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tauri.isTauri.mockReturnValue(false);
  });

  it("uses the page print dialog and a normal download", async () => {
    const pagePrint = vi.spyOn(window, "print").mockImplementation(() => {});
    URL.createObjectURL = vi.fn(() => "blob:test");
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    await printReport();
    expect(pagePrint).toHaveBeenCalledTimes(1);
    await expect(saveReportFileAs("report.json", "{}")).resolves.toBe("report.json");
    expect(click).toHaveBeenCalledTimes(1);
    expect(tauri.invoke).not.toHaveBeenCalled();
  });
});
