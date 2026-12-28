import { ref } from "vue";
import {
  NO_VISION_MODEL,
  fetchVisionStatus,
  requestPictureDescription,
  type VisionStatus,
} from "../services/vision";

export type PictureStage = "preview" | "attached";
export type PictureError = "" | "no_vision_model" | "vision_failed";

/**
 * One captured picture for the current conversation. It lives in memory only:
 * it is never saved, and it leaves this computer only when the user presses
 * "Ask about this picture" and our own vision model is running.
 */
export function usePictureCapture(language: () => "en" | "zh-CN") {
  const dataUrl = ref("");
  const stage = ref<PictureStage>("preview");
  const visionStatus = ref<VisionStatus | null>(null);
  const asking = ref(false);
  const answer = ref("");
  const answerModel = ref("");
  const error = ref<PictureError>("");
  let requestId = 0;

  function resetAnswer() {
    requestId += 1;
    asking.value = false;
    answer.value = "";
    answerModel.value = "";
    error.value = "";
  }

  async function refreshVisionStatus() {
    visionStatus.value = await fetchVisionStatus();
  }

  function onCaptured(nextDataUrl: string) {
    resetAnswer();
    dataUrl.value = nextDataUrl;
    stage.value = "preview";
    void refreshVisionStatus();
  }

  function usePicture() {
    if (dataUrl.value) {
      stage.value = "attached";
    }
  }

  function removePicture() {
    resetAnswer();
    dataUrl.value = "";
    stage.value = "preview";
  }

  async function ask(question: string) {
    if (!dataUrl.value || asking.value) {
      return;
    }
    resetAnswer();
    const current = ++requestId;
    asking.value = true;
    try {
      const result = await requestPictureDescription(dataUrl.value, question, language());
      if (current !== requestId) return;
      answer.value = result.description;
      answerModel.value = result.model;
    } catch (cause) {
      if (current !== requestId) return;
      error.value =
        cause instanceof Error && cause.message === NO_VISION_MODEL
          ? "no_vision_model"
          : "vision_failed";
      void refreshVisionStatus();
    } finally {
      if (current === requestId) asking.value = false;
    }
  }

  return {
    dataUrl,
    stage,
    visionStatus,
    asking,
    answer,
    answerModel,
    error,
    onCaptured,
    usePicture,
    removePicture,
    ask,
    refreshVisionStatus,
  };
}
