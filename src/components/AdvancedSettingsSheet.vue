<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import type {
  ChatModel,
  SpeechInputModel,
  SpeechOutputEngine,
  SparkVoice,
} from "../services/modelPreferences";
import type { ModelStatus } from "../services/modelStatus";
import type { SpeechLanguage } from "../services/speechLanguage";

const props = defineProps<{
  autoSpeakEnabled: boolean;
  bargeInEnabled: boolean;
  speechLanguage: SpeechLanguage;
  chatModel: ChatModel;
  modelStatus?: ModelStatus | null;
  speechInputModel: SpeechInputModel;
  speechOutputEngine: SpeechOutputEngine;
  /** Engine that speaks now (resolved from the preference); null = none. */
  activeSpeechEngine?: "system" | "kokoro-spark" | null;
  speechOutputVoice: string;
  systemSpeechVoice: string;
  systemVoices: Array<{ id: string; label: string }>;
  sparkVoices: SparkVoice[];
  sparkWhisperAvailable: boolean;
  sparkKokoroAvailable: boolean;
  nativeApp: boolean;
}>();

const emit = defineEmits<{
  "update:autoSpeakEnabled": [value: boolean];
  "update:bargeInEnabled": [value: boolean];
  "update:speechLanguage": [value: SpeechLanguage];
  "update:chatModel": [value: ChatModel];
  "update:speechInputModel": [value: SpeechInputModel];
  "update:speechOutputEngine": [value: SpeechOutputEngine];
  "update:speechOutputVoice": [value: string];
  "update:systemSpeechVoice": [value: string];
}>();

const { t } = useI18n();
const open = ref(false);

function sparkModelLabel(model: "qwen3-8b" | "qwen3-32b", name: string): string {
  const offline = props.modelStatus && !props.modelStatus.reachable[model];
  return offline ? t("advanced.sparkModelOffline", { model: name }) : `${name} · Spark`;
}
</script>

<template>
  <section
    class="rounded-xl border border-slate-200 bg-white shadow-sm"
    data-testid="advanced-settings"
  >
    <button
      class="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm font-bold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
      type="button"
      :aria-expanded="open"
      data-testid="advanced-settings-toggle"
      @click="open = !open"
    >
      <span>{{ t("advanced.title") }}</span>
      <span class="text-xs font-semibold text-slate-500">
        {{ open ? t("advanced.hide") : t("advanced.show") }}
      </span>
    </button>

    <div
      v-if="open"
      class="space-y-3 border-t border-slate-100 px-3 py-3"
      data-testid="advanced-settings-body"
    >
      <p class="m-0 text-xs leading-5 text-slate-600">
        {{ t("advanced.intro") }}
      </p>

      <label class="flex items-center justify-between gap-3 text-sm text-slate-800">
        <span>
          <span class="font-bold">{{ t("advanced.autoSpeak") }}</span>
          <span class="mt-0.5 block text-xs font-medium text-slate-500">
            {{ t("advanced.autoSpeakHint") }}
          </span>
        </span>
        <input
          class="h-4 w-4 accent-cyan-800"
          type="checkbox"
          data-testid="advanced-auto-speak"
          :checked="autoSpeakEnabled"
          @change="
            emit(
              'update:autoSpeakEnabled',
              ($event.target as HTMLInputElement).checked,
            )
          "
        />
      </label>

      <label class="flex items-center justify-between gap-3 text-sm text-slate-800">
        <span>
          <span class="font-bold">{{ t("advanced.bargeIn") }}</span>
          <span class="mt-0.5 block text-xs font-medium text-slate-500">
            {{ t("advanced.bargeInHint") }}
          </span>
        </span>
        <input
          class="h-4 w-4 accent-cyan-800"
          type="checkbox"
          data-testid="advanced-barge-in"
          :checked="bargeInEnabled"
          @change="
            emit(
              'update:bargeInEnabled',
              ($event.target as HTMLInputElement).checked,
            )
          "
        />
      </label>

      <div>
        <p class="mb-1.5 text-xs font-bold text-slate-800">
          {{ t("advanced.speechLanguage") }}
        </p>
        <p class="mb-2 text-xs leading-5 text-slate-500">
          {{ t("advanced.speechLanguageHint") }}
        </p>
        <div
          class="flex flex-wrap gap-1.5"
          role="group"
          :aria-label="t('advanced.speechLanguage')"
        >
          <button
            v-for="opt in [
              { id: 'en' as const, label: t('advanced.speechEn') },
              { id: 'zh-CN' as const, label: t('advanced.speechZh') },
              { id: 'fr' as const, label: t('advanced.speechFr') },
            ]"
            :key="opt.id"
            class="min-h-9 rounded-md border px-2.5 text-xs font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
            :class="
              speechLanguage === opt.id
                ? 'border-cyan-800 bg-cyan-900 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            "
            type="button"
            :data-testid="`speech-lang-${opt.id}`"
            :aria-pressed="speechLanguage === opt.id"
            @click="emit('update:speechLanguage', opt.id)"
          >
            {{ opt.label }}
          </button>
        </div>
      </div>

      <label class="block text-sm text-slate-800">
        <span class="font-bold">{{ t("advanced.chatModel") }}</span>
        <span class="mt-0.5 block text-xs font-medium text-slate-500">
          {{ t("advanced.chatModelHint") }}
        </span>
        <select
          class="mt-2 min-h-10 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
          data-testid="chat-model"
          :value="chatModel"
          @change="
            emit(
              'update:chatModel',
              ($event.target as HTMLSelectElement).value as ChatModel,
            )
          "
        >
          <option value="qwen3-8b">{{ sparkModelLabel("qwen3-8b", "Qwen3-8B") }}</option>
          <option value="qwen3-32b">{{ sparkModelLabel("qwen3-32b", "Qwen3-32B") }}</option>
          <option
            v-if="modelStatus?.externalModelEnabled || chatModel === 'configured'"
            value="configured"
            data-testid="chat-model-external"
          >
            {{ t("advanced.configuredChatModel") }}
          </option>
        </select>
      </label>

      <label class="block text-sm text-slate-800">
        <span class="font-bold">{{ t("advanced.speechInputModel") }}</span>
        <span class="mt-0.5 block text-xs font-medium text-slate-500">
          {{ t("advanced.speechInputModelHint") }}
        </span>
        <select
          class="mt-2 min-h-10 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
          data-testid="speech-input-model"
          :value="speechInputModel"
          @change="
            emit(
              'update:speechInputModel',
              ($event.target as HTMLSelectElement).value as SpeechInputModel,
            )
          "
        >
          <option value="whisper-tiny">{{ t("advanced.whisperTiny") }}</option>
          <option
            value="whisper-base-spark"
            :disabled="!nativeApp || !sparkWhisperAvailable"
          >
            {{
              sparkWhisperAvailable
                ? t("advanced.whisperBaseSpark")
                : t("advanced.whisperBaseSparkUnavailable")
            }}
          </option>
        </select>
      </label>

      <div>
        <label class="block text-sm text-slate-800">
          <span class="font-bold">{{ t("advanced.speechOutputEngine") }}</span>
          <span class="mt-0.5 block text-xs font-medium text-slate-500">
            {{ t("advanced.speechOutputEngineHint") }}
          </span>
          <select
            class="mt-2 min-h-10 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
            data-testid="speech-output-engine"
            :value="speechOutputEngine"
            @change="
              emit(
                'update:speechOutputEngine',
                ($event.target as HTMLSelectElement).value as SpeechOutputEngine,
              )
            "
          >
            <option value="auto">
              {{
                t("advanced.autoSpeech", {
                  engine:
                    activeSpeechEngine === "kokoro-spark"
                      ? t("advanced.kokoroSpark")
                      : activeSpeechEngine === "system"
                        ? t("advanced.systemSpeech")
                        : t("advanced.noSpeechEngine"),
                })
              }}
            </option>
            <option value="system">{{ t("advanced.systemSpeech") }}</option>
            <option
              value="kokoro-spark"
              :disabled="!nativeApp || !sparkKokoroAvailable"
            >
              {{
                sparkKokoroAvailable
                  ? t("advanced.kokoroSpark")
                  : t("advanced.kokoroSparkUnavailable")
              }}
            </option>
          </select>
        </label>

        <label
          v-if="speechOutputEngine === 'system' || (speechOutputEngine === 'auto' && activeSpeechEngine !== 'kokoro-spark')"
          class="mt-3 block text-sm text-slate-800"
        >
          <span class="font-bold">{{ t("advanced.speechVoice") }}</span>
          <select
            class="mt-2 min-h-10 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
            data-testid="system-speech-voice"
            :value="systemSpeechVoice"
            @change="
              emit(
                'update:systemSpeechVoice',
                ($event.target as HTMLSelectElement).value,
              )
            "
          >
            <option value="">{{ t("advanced.systemVoiceDefault") }}</option>
            <option v-for="voice in systemVoices" :key="voice.id" :value="voice.id">
              {{ voice.label }}
            </option>
          </select>
        </label>

        <label v-else class="mt-3 block text-sm text-slate-800">
          <span class="font-bold">{{ t("advanced.speechVoice") }}</span>
          <span class="mt-0.5 block text-xs font-medium text-slate-500">
            {{ sparkVoices.length ? t("advanced.sparkVoiceHint") : t("advanced.sparkVoicesUnavailable") }}
          </span>
          <select
            class="mt-2 min-h-10 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800 disabled:cursor-not-allowed disabled:bg-slate-100"
            data-testid="spark-speech-voice"
            :value="speechOutputVoice"
            :disabled="sparkVoices.length === 0"
            @change="
              emit(
                'update:speechOutputVoice',
                ($event.target as HTMLSelectElement).value,
              )
            "
          >
            <option v-for="voice in sparkVoices" :key="voice.id" :value="voice.id">
              {{ voice.id }} · {{ voice.language }}
            </option>
          </select>
        </label>
      </div>

    </div>
  </section>
</template>
