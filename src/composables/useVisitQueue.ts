import { onBeforeUnmount, ref } from "vue";
import { fetchTodayVisits, setVisitStatus, type QueueVisit, type VisitStatus } from "../services/visits";

export type QueueState = "loading" | "ready" | "unavailable";

/**
 * Today's visit queue, refreshed every few seconds so new arrivals appear
 * without a manual refresh. One instance is shared by the sidebar badge and
 * the Incoming patients view.
 */
export function useVisitQueue(intervalMs = 8000) {
  const visits = ref<QueueVisit[]>([]);
  const state = ref<QueueState>("loading");
  let timer: ReturnType<typeof setInterval> | undefined;
  let busy = false;

  async function refresh() {
    if (busy) return;
    busy = true;
    try {
      visits.value = await fetchTodayVisits();
      state.value = "ready";
    } catch {
      state.value = "unavailable";
    } finally {
      busy = false;
    }
  }

  async function changeStatus(visitId: string, status: VisitStatus) {
    await setVisitStatus(visitId, status);
    visits.value = visits.value.map((visit) =>
      visit.visitId === visitId ? { ...visit, status } : visit,
    );
  }

  function start() {
    void refresh();
    timer ??= setInterval(() => void refresh(), intervalMs);
  }

  function stop() {
    if (timer !== undefined) clearInterval(timer);
    timer = undefined;
  }

  onBeforeUnmount(stop);
  return { visits, state, refresh, changeStatus, start, stop };
}
