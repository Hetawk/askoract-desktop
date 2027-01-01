<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import type { ChatModel } from "../services/modelPreferences";
import {
  modelName,
  reachableAlternative,
  selectedModelUnreachable,
  type ModelStatus,
} from "../services/modelStatus";

const props = defineProps<{
  chatModel: ChatModel;
  status: ModelStatus | null;
  checking: boolean;
}>();

const emit = defineEmits<{
  checkAgain: [];
  useModel: [model: ChatModel];
}>();

const { t } = useI18n();

const visible = computed(() =>
  selectedModelUnreachable(props.chatModel, props.status),
);
const alternative = computed(() =>
  reachableAlternative(props.chatModel, props.status),
);
</script>

<template>
  <section
    v-if="visible"
    class="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-amber-950"
    role="alert"
    data-testid="spark-status-notice"
  >
    <div class="min-w-0 flex-1 basis-64">
      <p class="m-0 text-sm font-bold">
        {{ t("spark.unreachableTitle", { model: modelName(chatModel, status) }) }}
      </p>
      <p class="m-0 mt-0.5 text-xs font-medium leading-5">
        {{
          alternative
            ? t("spark.alternativeBody", { model: modelName(alternative, status) })
            : t("spark.unreachableBody")
        }}
      </p>
    </div>
    <button
      v-if="alternative"
      class="min-h-10 rounded-md bg-amber-900 px-3 text-sm font-bold text-white hover:bg-amber-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-950"
      type="button"
      data-testid="spark-use-alternative"
      @click="emit('useModel', alternative)"
    >
      {{ t("spark.useModel", { model: modelName(alternative, status) }) }}
    </button>
    <button
      class="min-h-10 rounded-md border border-amber-700 bg-white px-3 text-sm font-bold text-amber-950 hover:bg-amber-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-950 disabled:opacity-60"
      type="button"
      :disabled="checking"
      data-testid="spark-check-again"
      @click="emit('checkAgain')"
    >
      {{ checking ? t("spark.checking") : t("spark.checkAgain") }}
    </button>
  </section>
</template>
