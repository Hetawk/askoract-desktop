/** Small remembered choices for the app frame. */
export type AppView =
  | "conversation"
  | "incoming"
  | "sessions"
  | "sources"
  | "connections"
  | "help";

export const SIDEBAR_COLLAPSED_KEY = "askoract.desktop.sidebarCollapsed";
export const TOUR_SEEN_KEY = "askoract.desktop.tourSeen.v1";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Keep working with the in-memory value.
  }
}

export function readSidebarCollapsed(): boolean {
  return read(SIDEBAR_COLLAPSED_KEY) === "1";
}

export function persistSidebarCollapsed(collapsed: boolean): void {
  write(SIDEBAR_COLLAPSED_KEY, collapsed ? "1" : "0");
}

export function hasSeenTour(): boolean {
  return read(TOUR_SEEN_KEY) === "1";
}

export function markTourSeen(): void {
  write(TOUR_SEEN_KEY, "1");
}
