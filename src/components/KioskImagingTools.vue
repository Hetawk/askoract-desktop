<script setup lang="ts">
import { ref, watch } from "vue";
import {
  requestDrugResponsePrediction,
  requestLesionSegmentation,
  type ToolAvailability,
} from "../services/clinicalTools";

const props = defineProps<{
  open: boolean;
  image: string;
  title: string;
}>();

const emit = defineEmits<{
  close: [];
}>();

const DEMO_DRUGS = ["演示药物 A", "演示药物 B", "演示药物 C"];

const segmentationState = ref<"idle" | "loading" | "done">("idle");
const segmentationMessage = ref("");
const selectedDrugs = ref<string[]>([DEMO_DRUGS[0]]);
const predictionState = ref<"idle" | "loading" | "done">("idle");
const predictionMessage = ref("");
const predictionItems = ref<{ drug: string; message: string }[]>([]);

watch(
  () => props.open,
  (open) => {
    if (!open) {
      return;
    }
    segmentationState.value = "idle";
    segmentationMessage.value = "";
    predictionState.value = "idle";
    predictionMessage.value = "";
    predictionItems.value = [];
  },
);

function toggleDrug(drug: string) {
  if (selectedDrugs.value.includes(drug)) {
    selectedDrugs.value = selectedDrugs.value.filter((item) => item !== drug);
  } else {
    selectedDrugs.value = [...selectedDrugs.value, drug];
  }
}

function imagePayload(): { base64: string; mimeType: string } | null {
  const comma = props.image.indexOf(",");
  if (comma < 0) {
    return null;
  }
  const header = props.image.slice(0, comma);
  const mimeType = header.startsWith("data:")
    ? header.slice(5, header.indexOf(";"))
    : "image/png";
  return { base64: props.image.slice(comma + 1), mimeType };
}

function unavailableText(result: ToolAvailability, fallback: string): string {
  if (result.available) {
    return result.message || fallback;
  }
  return result.reason === "model_not_configured"
    ? "模型未接入，未生成结果。"
    : `${fallback}（${result.reason}）`;
}

async function runSegmentation() {
  const payload = imagePayload();
  if (!payload) {
    segmentationMessage.value = "影像读取失败，请重新上传。";
    return;
  }
  segmentationState.value = "loading";
  try {
    const result = await requestLesionSegmentation({
      source: "upload",
      imageBase64: payload.base64,
      mimeType: payload.mimeType,
    });
    segmentationState.value = "done";
    segmentationMessage.value = unavailableText(
      result,
      "病灶分割完成。",
    );
  } catch {
    segmentationState.value = "done";
    segmentationMessage.value = "无法连接本地影像服务。";
  }
}

async function runPrediction() {
  if (selectedDrugs.value.length === 0) {
    predictionMessage.value = "请至少选择一种药物。";
    return;
  }
  predictionState.value = "loading";
  try {
    const result = await requestDrugResponsePrediction({
      drugs: selectedDrugs.value,
      horizonDays: 30,
    });
    predictionState.value = "done";
    predictionMessage.value = result.available
      ? result.message
      : "模型未接入，未生成预测图像。";
    predictionItems.value = selectedDrugs.value.map((drug) => ({
      drug,
      message: result.available
        ? "预测完成。"
        : "预测图像：模型未接入",
    }));
  } catch {
    predictionState.value = "done";
    predictionMessage.value = "无法连接本地预测服务。";
    predictionItems.value = [];
  }
}

function close() {
  emit("close");
}
</script>

<template>
  <div
    v-if="open"
    class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3"
    role="dialog"
    aria-modal="true"
    :aria-label="title"
  >
    <div class="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-4 shadow-xl">
      <div class="mb-2 flex items-center justify-between gap-3">
        <h2 class="mb-0 text-lg font-bold text-slate-900">{{ title }}</h2>
        <button
          type="button"
          class="min-h-9 rounded-lg border border-slate-300 px-3 text-sm font-bold text-slate-700"
          @click="close"
        >
          关闭
        </button>
      </div>

      <div class="mb-3 rounded-xl border border-slate-200 bg-slate-50 p-2">
        <img :src="image" alt="上传的影像" class="mx-auto max-h-64 object-contain" />
      </div>

      <section class="mb-3 rounded-xl border border-slate-200 p-3">
        <h3 class="mb-1 text-sm font-bold text-slate-900">病灶区域分割</h3>
        <p class="mb-2 text-xs leading-5 text-slate-600">
          对上传影像做病灶分割；分割模型未接入时不会生成掩膜。
        </p>
        <button
          type="button"
          class="min-h-10 rounded-lg bg-cyan-900 px-4 text-sm font-bold text-white disabled:opacity-60"
          data-testid="kiosk-segment"
          :disabled="segmentationState === 'loading'"
          @click="runSegmentation"
        >
          {{ segmentationState === "loading" ? "分割中…" : "开始分割" }}
        </button>
        <p
          v-if="segmentationMessage"
          class="mb-0 mt-2 text-xs leading-5 text-slate-600"
          role="status"
        >
          {{ segmentationMessage }}
        </p>
      </section>

      <section class="rounded-xl border border-slate-200 p-3">
        <h3 class="mb-1 text-sm font-bold text-slate-900">不同用药选择的预测图像</h3>
        <p class="mb-2 text-xs leading-5 text-slate-600">
          选择药物后生成对应预测图像；预测模型未接入时只显示占位状态。
        </p>

        <div class="mb-2 flex flex-wrap gap-2">
          <label
            v-for="drug in DEMO_DRUGS"
            :key="drug"
            class="flex min-h-9 cursor-pointer items-center rounded-lg border border-slate-300 px-2 text-xs font-bold text-slate-700 has-[:checked]:border-cyan-800 has-[:checked]:bg-cyan-50"
          >
            <input
              type="checkbox"
              class="mr-1.5"
              :checked="selectedDrugs.includes(drug)"
              @change="toggleDrug(drug)"
            />
            {{ drug }}
          </label>
        </div>

        <button
          type="button"
          class="min-h-10 rounded-lg bg-cyan-900 px-4 text-sm font-bold text-white disabled:opacity-60"
          data-testid="kiosk-predict"
          :disabled="predictionState === 'loading' || selectedDrugs.length === 0"
          @click="runPrediction"
        >
          {{ predictionState === "loading" ? "预测中…" : "生成预测图像" }}
        </button>
        <p
          v-if="predictionMessage"
          class="mb-0 mt-2 text-xs leading-5 text-slate-600"
          role="status"
        >
          {{ predictionMessage }}
        </p>

        <div v-if="predictionItems.length > 0" class="mt-2 grid gap-2 sm:grid-cols-3">
          <div
            v-for="item in predictionItems"
            :key="item.drug"
            class="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3"
          >
            <p class="mb-1 text-xs font-bold text-slate-700">{{ item.drug }}</p>
            <p class="mb-0 text-[0.7rem] leading-4 text-slate-500">
              {{ item.message }}
            </p>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>