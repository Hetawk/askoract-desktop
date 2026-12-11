<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  fetchClassificationTasks,
  requestImageClassification,
  type ClassificationPrediction,
  type ClassificationResult,
  type ClassificationTask,
  type ClassificationTaskId,
} from "../services/imagingClassification";
import { useKioskLocale } from "../i18n/kiosk";

const props = defineProps<{
  open: boolean;
  image: string;
  title: string;
}>();

const emit = defineEmits<{
  close: [];
}>();

const { locale } = useKioskLocale();

const FALLBACK_TASKS: ClassificationTask[] = [
  {
    id: "lung_ct",
    label: "Chest CT lung tumour subtype",
    modality: "CT",
    labels: [],
    dataset: "ccts",
    available: false,
  },
  {
    id: "skin",
    label: "Skin lesion classification",
    modality: "dermoscopy",
    labels: [],
    dataset: "scisic",
    available: false,
  },
  {
    id: "histopathology",
    label: "Multi-cancer histopathology",
    modality: "pathology",
    labels: [],
    dataset: "multic",
    available: false,
  },
  {
    id: "oct",
    label: "Retinal OCT classification",
    modality: "OCT",
    labels: [],
    dataset: "roct",
    available: false,
  },
  {
    id: "endoscopy",
    label: "GI endoscopy lesion classification",
    modality: "endoscopy",
    labels: [],
    dataset: "kvasir",
    available: false,
  },
  {
    id: "chest_xray",
    label: "Chest X-ray classification",
    modality: "X-ray",
    labels: [],
    dataset: "chest_xray",
    available: false,
  },
];

const TASK_LABELS_ZH: Record<ClassificationTaskId, string> = {
  lung_ct: "胸部 CT 肺肿瘤亚型",
  skin: "皮肤病变",
  histopathology: "多癌种病理",
  oct: "视网膜 OCT",
  endoscopy: "胃肠镜病变",
  chest_xray: "胸部 X 光",
};

const tasks = ref<ClassificationTask[]>(FALLBACK_TASKS);
const selectedTask = ref<ClassificationTaskId>("lung_ct");
const state = ref<"idle" | "loading" | "done">("idle");
const message = ref("");
const result = ref<ClassificationResult | null>(null);
const predictions = ref<ClassificationPrediction[]>([]);

const selectedTaskLabel = computed(() => {
  const task = tasks.value.find((item) => item.id === selectedTask.value);
  if (locale.value === "en") {
    return task?.label ?? selectedTask.value;
  }
  return TASK_LABELS_ZH[selectedTask.value];
});

watch(
  () => props.open,
  (open) => {
    if (!open) {
      return;
    }
    state.value = "idle";
    message.value = "";
    result.value = null;
    predictions.value = [];
    void loadTasks();
  },
);

async function loadTasks() {
  try {
    const catalog = await fetchClassificationTasks();
    if (catalog.tasks.length > 0) {
      tasks.value = catalog.tasks;
    }
  } catch {
    tasks.value = FALLBACK_TASKS;
  }
}

async function runClassification() {
  state.value = "loading";
  message.value = "";
  result.value = null;
  predictions.value = [];
  try {
    const response = await requestImageClassification(
      selectedTask.value,
      props.image,
    );
    result.value = response;
    state.value = "done";
    if (response.available) {
      predictions.value = response.top_k.length
        ? response.top_k
        : response.predictions;
      message.value = "";
    } else {
      message.value = "分类模型未接入，请医生判断。";
    }
  } catch {
    state.value = "done";
    message.value = "无法连接分类服务，请医生判断。";
  }
}

function percentage(value: number): string {
  return `${Math.round(value * 1000) / 10}%`;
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

      <div class="mb-3">
        <label class="mb-1 block text-sm font-bold text-slate-800" for="classification-task">
          选择影像类型
        </label>
        <select
          id="classification-task"
          v-model="selectedTask"
          class="min-h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm"
          :disabled="state === 'loading'"
        >
          <option v-for="task in tasks" :key="task.id" :value="task.id">
            {{ locale === "en" ? task.label : TASK_LABELS_ZH[task.id] }}
          </option>
        </select>
        <p class="mb-0 mt-1 text-xs text-slate-500">
          当前选择：{{ selectedTaskLabel }}
        </p>
      </div>

      <button
        type="button"
        class="min-h-10 rounded-lg bg-cyan-900 px-4 text-sm font-bold text-white disabled:opacity-60"
        data-testid="kiosk-classify"
        :disabled="state === 'loading'"
        @click="runClassification"
      >
        {{ state === "loading" ? "分类中…" : "开始分类" }}
      </button>

      <p
        v-if="message"
        class="mb-0 mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600"
        role="status"
      >
        {{ message }}
      </p>

      <div v-if="predictions.length > 0" class="mt-3" data-testid="kiosk-classification-result">
        <h3 class="mb-2 text-sm font-bold text-slate-900">分类结果</h3>
        <ul class="mb-2 space-y-1">
          <li
            v-for="prediction in predictions"
            :key="prediction.label"
            class="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-2 py-1.5 text-sm"
          >
            <span class="text-slate-700">
              {{ prediction.label_zh || prediction.label }}
            </span>
            <span class="font-bold text-slate-900">{{ percentage(prediction.probability) }}</span>
          </li>
        </ul>
        <p class="mb-0 text-xs text-slate-500">
          {{ result?.model_version ? `模型：${result.model_version}` : "" }}
          需医生确认；分类不是诊断。
        </p>
      </div>

      <p class="mb-0 mt-3 text-xs leading-5 text-slate-500">
        辅助分类仅用于医生参考，不用于患者自行诊断或用药。
      </p>
    </div>
  </div>
</template>