<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { PictureError, PictureStage } from "../composables/usePictureCapture";
import type { VisionStatus } from "../services/vision";

const props = defineProps<{
  dataUrl: string;
  stage: PictureStage;
  visionStatus: VisionStatus | null;
  asking: boolean;
  answer: string;
  answerModel: string;
  error: PictureError;
}>();

const emit = defineEmits<{
  retake: [];
  use: [];
  remove: [];
  ask: [question: string];
}>();

const { t } = useI18n();
const question = ref("");
const root = ref<HTMLElement | null>(null);

/** Bring the picture into view: the transcript may be scrolled to older turns. */
function reveal() {
  void nextTick(() => root.value?.scrollIntoView?.({ block: "nearest" }));
}
onMounted(reveal);
watch(() => [props.dataUrl, props.stage, props.answer, props.error], reveal);
const visionReady = computed(() => props.visionStatus?.reachable === true);
const showNoModel = computed(
  () => props.error === "no_vision_model" || (!visionReady.value && !props.asking),
);
const BUTTON =
  "min-h-10 rounded-md px-3 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:cursor-not-allowed disabled:opacity-60";
</script>

<template>
  <section
    ref="root"
    class="rounded-xl border border-cyan-200 bg-white p-3 shadow-sm"
    :aria-label="t('picture.title')"
    data-testid="captured-picture"
  >
    <div class="flex flex-wrap items-start gap-3">
      <img
        :src="dataUrl"
        :alt="t('picture.alt')"
        class="max-h-40 w-auto max-w-[16rem] rounded-lg border border-slate-200 object-contain"
        data-testid="captured-picture-image"
      />
      <div class="min-w-0 flex-1 basis-64 space-y-2">
        <p class="m-0 text-sm font-bold text-slate-900">
          {{ stage === "preview" ? t("picture.previewTitle") : t("picture.attachedTitle") }}
        </p>
        <p class="m-0 text-xs leading-5 text-slate-600">{{ t("picture.localNote") }}</p>

        <div v-if="stage === 'preview'" class="flex flex-wrap gap-2">
          <button
            type="button"
            :class="[BUTTON, 'bg-cyan-900 text-white hover:bg-cyan-950']"
            data-testid="picture-use"
            @click="emit('use')"
          >
            {{ t("picture.use") }}
          </button>
          <button
            type="button"
            :class="[BUTTON, 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50']"
            data-testid="picture-retake"
            @click="emit('retake')"
          >
            {{ t("picture.retake") }}
          </button>
        </div>

        <template v-else>
          <label class="block text-xs font-bold text-slate-700">
            {{ t("picture.questionLabel") }}
            <input
              v-model="question"
              type="text"
              maxlength="500"
              class="mt-1 min-h-10 w-full rounded-md border border-slate-300 px-2.5 text-sm font-normal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
              :placeholder="t('picture.questionPlaceholder')"
              data-testid="picture-question"
            />
          </label>
          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              :class="[BUTTON, 'bg-cyan-900 text-white hover:bg-cyan-950']"
              :disabled="!visionReady || asking"
              data-testid="picture-ask"
              @click="emit('ask', question)"
            >
              {{ asking ? t("picture.asking") : t("picture.ask") }}
            </button>
            <button
              type="button"
              :class="[BUTTON, 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50']"
              data-testid="picture-remove"
              @click="emit('remove')"
            >
              {{ t("picture.remove") }}
            </button>
          </div>
          <p
            v-if="showNoModel"
            class="m-0 rounded-md bg-slate-100 px-2.5 py-2 text-xs font-medium leading-5 text-slate-700"
            role="status"
            data-testid="picture-no-model"
          >
            {{ t("picture.noModel") }}
          </p>
          <p
            v-else-if="error === 'vision_failed'"
            class="m-0 rounded-md bg-rose-50 px-2.5 py-2 text-xs font-medium leading-5 text-rose-900"
            role="alert"
            data-testid="picture-error"
          >
            {{ t("picture.failed") }}
          </p>
          <div
            v-if="answer"
            class="rounded-md border border-cyan-100 bg-cyan-50 px-2.5 py-2"
            data-testid="picture-answer"
          >
            <p class="m-0 text-[0.7rem] font-bold uppercase tracking-wide text-cyan-900">
              {{ t("picture.answerLabel", { model: answerModel }) }}
            </p>
            <p class="m-0 mt-1 text-sm leading-6 text-slate-900">{{ answer }}</p>
            <p class="m-0 mt-1 text-[0.7rem] leading-4 text-slate-600">
              {{ t("picture.notDiagnosis") }}
            </p>
          </div>
        </template>
      </div>
    </div>
  </section>
</template>
