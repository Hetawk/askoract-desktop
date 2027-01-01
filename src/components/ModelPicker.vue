<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import type { ChatModel } from "../services/modelPreferences";
import { modelName, type ModelStatus } from "../services/modelStatus";

/**
 * Which model answers. Lists only the models that passed the format check,
 * says which one is running, and how to start one that is not. The app never
 * starts or stops a model on the Spark itself.
 */
const props = defineProps<{
  chatModel: ChatModel;
  modelStatus: ModelStatus | null;
}>();
const emit = defineEmits<{ "update:chatModel": [value: ChatModel] }>();
const { t } = useI18n();

/** The two models with their own Spark services, offered until the API sends its list. */
const ALWAYS = ["qwen3-8b", "qwen3-32b"].map((id) => ({
  id,
  name: modelName(id, null),
  reachable: false,
}));

const options = computed(() => {
  const listed = props.modelStatus?.models.length ? props.modelStatus.models : ALWAYS;
  const ids = listed.map((model) => model.id);
  // Keep the current choice visible while the list is not known yet.
  if (props.chatModel !== "configured" && !ids.includes(props.chatModel)) {
    return [{ id: props.chatModel, name: modelName(props.chatModel, props.modelStatus), reachable: false }, ...listed];
  }
  return listed;
});

const selectedRunning = computed(
  () => props.modelStatus?.reachable[props.chatModel] === true,
);
const showExternal = computed(
  () => props.modelStatus?.externalModelEnabled || props.chatModel === "configured",
);

function label(model: { id: string; name: string; reachable: boolean }): string {
  const parts = [model.name];
  if (model.id === props.modelStatus?.defaultModel) parts.push(t("modelPicker.defaultTag"));
  if (props.modelStatus) {
    parts.push(model.reachable ? t("modelPicker.running") : t("modelPicker.notStarted"));
  }
  return parts.join(" · ");
}
</script>

<template>
  <section class="rounded-xl border border-slate-200 bg-white p-3 shadow-sm" data-testid="model-picker">
    <label class="block text-sm font-bold text-slate-800" for="model-picker-select">
      {{ t("modelPicker.title") }}
    </label>
    <select
      id="model-picker-select"
      class="mt-2 min-h-10 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
      data-testid="chat-model"
      :value="chatModel"
      @change="emit('update:chatModel', ($event.target as HTMLSelectElement).value)"
    >
      <option v-for="model in options" :key="model.id" :value="model.id">{{ label(model) }}</option>
      <option v-if="showExternal" value="configured" data-testid="chat-model-external">
        {{ t("advanced.configuredChatModel") }}
      </option>
    </select>

    <p
      v-if="!modelStatus"
      class="m-0 mt-2 text-xs leading-5 text-slate-600"
      data-testid="model-picker-checking"
    >
      {{ t("modelPicker.checking") }}
    </p>
    <p
      v-else-if="chatModel !== 'configured' && selectedRunning"
      class="m-0 mt-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-800"
      role="status"
      data-testid="model-picker-running"
    >
      <span class="h-1.5 w-1.5 rounded-full bg-emerald-600" aria-hidden="true" />
      {{ t("modelPicker.runningNow", { model: modelName(chatModel, modelStatus) }) }}
    </p>
    <div
      v-else-if="chatModel !== 'configured'"
      class="mt-2 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs leading-5 text-amber-950"
      role="status"
      data-testid="model-picker-not-started"
    >
      <p class="m-0 font-semibold">
        {{ t("modelPicker.notStartedNow", { model: modelName(chatModel, modelStatus) }) }}
      </p>
      <p class="m-0 mt-1">{{ t("modelPicker.startHint") }}</p>
      <code class="mt-1 block break-all rounded bg-white px-2 py-1 text-[0.7rem] text-slate-900">
        ops/spark-models/serve-chat-model.sh start {{ chatModel }}
      </code>
    </div>
    <p v-if="modelStatus?.tested" class="m-0 mt-2 text-[0.7rem] leading-4 text-slate-500">
      {{ t("modelPicker.tested", { date: modelStatus.tested }) }}
    </p>
  </section>
</template>
