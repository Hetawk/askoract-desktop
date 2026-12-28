<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import EvidenceSourcesPanel from "../components/EvidenceSourcesPanel.vue";
import KioskCameraDialog from "../components/KioskCameraDialog.vue";
import KioskFaceCamera from "../components/KioskFaceCamera.vue";
import KioskClassificationTool from "../components/KioskClassificationTool.vue";
import KioskVoiceInput from "../components/KioskVoiceInput.vue";
import { useKioskLocale } from "../i18n/kiosk";
import { useKioskDomTranslation } from "../i18n/kioskDom";
import {
  IDENTITY_UPLOAD_ENABLED,
  requestIdentityVerification,
} from "../services/identity";
import { switchSurfaceMode } from "../services/surfaceMode";
import {
  fetchOnDutyRoster,
  requestTriageSuggestion,
  type OnDutyDepartment,
} from "../services/referrals";

const { locale: appLocale } = useI18n();
const { locale, setLocale } = useKioskLocale();
const kioskRoot = ref<HTMLElement | null>(null);
useKioskDomTranslation(kioskRoot, locale);
watch(
  locale,
  (value) => {
    appLocale.value = value;
  },
  { immediate: true },
);

function toggleLocale() {
  setLocale(locale.value === "en" ? "zh-CN" : "en");
}

type Screen =
  | "start"
  | "in-hospital"
  | "first-visit"
  | "follow-up"
  | "external"
  | "evidence";

interface TriageSummary {
  department: string | null;
  departmentId: string | null;
  urgent: boolean;
  triageRequired: boolean;
  matchedTerms: string[];
}

const screen = ref<Screen>("start");

const firstComplaint = ref("");
const firstDuration = ref("");
const firstError = ref("");
const firstSubmitted = ref(false);
const firstTriage = ref<TriageSummary | null>(null);
const firstDepartments = ref<OnDutyDepartment[]>([]);
const firstDoctorChoice = ref("");
const firstScheduleError = ref("");

const previousRecord = ref("");
const previousPdfName = ref("");
const previousImage = ref("");
const newImage = ref("");
const followupError = ref("");
const followupSubmitted = ref(false);

const externalRecord = ref("");
const externalPdfName = ref("");
const externalHasImaging = ref<"yes" | "no" | null>(null);
const externalImage = ref("");
const externalError = ref("");
const externalSubmitted = ref(false);

const classificationOpen = ref(false);
const classificationImage = ref("");
const identityMessage = ref("");
const faceCameraPaused = ref(false);
const imageCameraTarget = ref<"previous" | "new" | "external" | null>(null);

const imageCameraTitle = computed(() => {
  if (imageCameraTarget.value === "previous") {
    return "拍摄上次影像";
  }
  if (imageCameraTarget.value === "new") {
    return "拍摄本次新影像";
  }
  return "拍摄外院影像";
});

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_PDF_BYTES = 10 * 1024 * 1024;

function go(next: Screen) {
  screen.value = next;
}

function back() {
  switch (screen.value) {
    case "start":
      return;
    case "in-hospital":
      screen.value = "start";
      return;
    case "first-visit":
    case "follow-up":
      screen.value = "in-hospital";
      return;
    case "external":
      screen.value = "start";
      return;
    case "evidence":
      screen.value = "start";
      return;
  }
}

async function onFaceCaptured(dataUrl: string) {
  if (!IDENTITY_UPLOAD_ENABLED) {
    identityMessage.value = "人脸识别未启用：照片未离开本机，也未保存。请人工核验。";
    return;
  }
  identityMessage.value = "正在识别人脸…";
  try {
    const result = await requestIdentityVerification(dataUrl);
    identityMessage.value = result.available
      ? "人脸识别完成。"
      : "人脸识别模型未接入，请人工核验；照片未保存。";
  } catch {
    identityMessage.value = "人脸识别服务不可用，请人工核验。";
  }
}

function onImageCaptured(targetId: string, dataUrl: string) {
  if (targetId === "previous") {
    previousImage.value = dataUrl;
    followupError.value = "";
  } else if (targetId === "new") {
    newImage.value = dataUrl;
    followupError.value = "";
  } else if (targetId === "external") {
    externalImage.value = dataUrl;
    externalError.value = "";
  }
}

function openImageCamera(target: "previous" | "new" | "external") {
  faceCameraPaused.value = true;
  window.setTimeout(() => {
    imageCameraTarget.value = target;
  }, 350);
}

function closeImageCamera() {
  imageCameraTarget.value = null;
  window.setTimeout(() => {
    faceCameraPaused.value = false;
  }, 300);
}

function onImageCameraCaptured(dataUrl: string) {
  const target = imageCameraTarget.value;
  if (target) {
    onImageCaptured(target, dataUrl);
  }
  closeImageCamera();
}

function openClassification(image: string) {
  classificationImage.value = image;
  classificationOpen.value = true;
}

function readImage(file: File, target: typeof previousImage): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!["image/png", "image/jpeg"].includes(file.type) || file.size > MAX_IMAGE_BYTES) {
      reject(new Error("请选择 8 MB 以内的 PNG/JPEG 图片。"));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("图片读取失败，请重试。"));
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      if (!result) {
        reject(new Error("图片读取失败，请重试。"));
        return;
      }
      target.value = result;
      resolve();
    };
    reader.readAsDataURL(file);
  });
}

async function onPreviousImage(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  try {
    await readImage(file, previousImage);
    followupError.value = "";
  } catch (error) {
    followupError.value = (error as Error).message;
  }
}

async function onNewImage(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  try {
    await readImage(file, newImage);
    followupError.value = "";
  } catch (error) {
    followupError.value = (error as Error).message;
  }
}

async function onExternalImage(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  try {
    await readImage(file, externalImage);
    externalError.value = "";
  } catch (error) {
    externalError.value = (error as Error).message;
  }
}

function onPreviousPdf(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  if (file.type !== "application/pdf" || file.size > MAX_PDF_BYTES) {
    followupError.value = "请选择 10 MB 以内的 PDF 文件。";
    return;
  }
  previousPdfName.value = file.name;
  followupError.value = "";
}

function onExternalPdf(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  if (file.type !== "application/pdf" || file.size > MAX_PDF_BYTES) {
    externalError.value = "请选择 10 MB 以内的 PDF 文件。";
    return;
  }
  externalPdfName.value = file.name;
  externalError.value = "";
}

async function submitFirstVisit() {
  firstError.value = "";
  if (!firstComplaint.value.trim()) {
    firstError.value = "请先描述您的不适或病因。";
    return;
  }
  firstSubmitted.value = true;
  try {
    const suggestion = await requestTriageSuggestion(firstComplaint.value);
    firstTriage.value = {
      department: suggestion.department?.name ?? null,
      departmentId: suggestion.department?.id ?? null,
      urgent: suggestion.urgent,
      triageRequired: suggestion.triage_required,
      matchedTerms: suggestion.matched_terms,
    };
    try {
      const roster = await fetchOnDutyRoster();
      firstDepartments.value = suggestion.department?.id
        ? roster.departments.filter(
            (department) => department.id === suggestion.department?.id,
          )
        : roster.departments;
      firstScheduleError.value = "";
    } catch {
      firstDepartments.value = [];
      firstScheduleError.value = "暂时无法获取今日排班，请到分诊台。";
    }
  } catch {
    firstTriage.value = null;
    firstDepartments.value = [];
    firstScheduleError.value = "暂时无法获取分诊与排班，请到分诊台。";
  }
}

function submitFollowUp() {
  followupError.value = "";
  if (!previousRecord.value.trim() && !previousPdfName.value) {
    followupError.value = "请填写上次病历摘要，或上传上次病历 PDF。";
    return;
  }
  if (!newImage.value) {
    followupError.value = "请上传本次新影像（PNG/JPEG）。";
    return;
  }
  followupSubmitted.value = true;
}

function submitExternal() {
  externalError.value = "";
  if (!externalRecord.value.trim() && !externalPdfName.value) {
    externalError.value = "请填写病历/病理报告摘要，或上传 PDF。";
    return;
  }
  if (externalHasImaging.value === null) {
    externalError.value = "请选择是否有影像资料。";
    return;
  }
  if (externalHasImaging.value === "yes" && !externalImage.value) {
    externalError.value = "请上传影像图片（PNG/JPEG）。";
    return;
  }
  externalSubmitted.value = true;
}

function resetFirst() {
  firstSubmitted.value = false;
  firstTriage.value = null;
  firstDepartments.value = [];
  firstDoctorChoice.value = "";
  firstScheduleError.value = "";
}

function resetFollowup() {
  followupSubmitted.value = false;
}

function resetExternal() {
  externalSubmitted.value = false;
}
</script>

<template>
  <div ref="kioskRoot" class="min-h-dvh bg-slate-100 px-3 py-4 text-slate-900 sm:px-6 sm:py-8">
    <div class="mx-auto w-full max-w-[110rem]">
      <header class="mb-4 flex items-center justify-between gap-3">
        <div class="min-w-0">
          <p class="mb-0.5 text-xs font-bold uppercase tracking-[0.18em] text-cyan-800">
            AskOrAct 自助就诊
          </p>
          <h1 class="mb-0 truncate text-xl font-bold tracking-tight sm:text-2xl">
            请选择就诊方式
          </h1>
        </div>
        <div class="flex shrink-0 items-center gap-2">
          <button
            type="button"
            class="min-h-10 rounded-lg border border-cyan-700 bg-white px-3 text-sm font-bold text-cyan-900 hover:bg-cyan-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
            data-testid="kiosk-locale-toggle"
            :aria-label="locale === 'en' ? '切换到中文' : 'Switch to English'"
            @click="toggleLocale"
          >
            {{ locale === "en" ? "中文" : "EN" }}
          </button>
          <button
            type="button"
            class="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-bold text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
            data-testid="kiosk-exit"
            @click="switchSurfaceMode('workspace')"
          >
            返回工作台
          </button>
          <button
            type="button"
            class="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-bold text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
            data-testid="kiosk-evidence"
            @click="go('evidence')"
          >
            来源出处
          </button>
          <button
            v-if="screen !== 'start' && screen !== 'evidence'"
            type="button"
            class="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-bold text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
            @click="back"
          >
            返回
          </button>
        </div>
      </header>

      <p class="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">
        本机为演示/研究原型，不是临床诊断系统；请只使用演示或已获授权的资料。所有诊断、用药和影像结论都需医生判断。
      </p>

      <!-- Start -->
      <section v-if="screen === 'start'" class="grid gap-4 sm:grid-cols-2" aria-label="就诊方式">
        <div class="flex justify-center sm:col-span-2">
          <KioskFaceCamera
            :status="identityMessage"
            :paused="faceCameraPaused"
            @face-captured="onFaceCaptured"
          />
        </div>
        <button
          type="button"
          class="flex min-h-48 flex-col items-start justify-between rounded-2xl border-2 border-cyan-800 bg-white p-5 text-left shadow-sm transition hover:bg-cyan-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
          data-testid="kiosk-in-hospital"
          @click="go('in-hospital')"
        >
          <span class="text-2xl font-bold text-cyan-950">本院就诊</span>
          <span class="text-sm leading-6 text-slate-600">已在本院就诊，选择初诊或复诊。</span>
          <span class="text-sm font-bold text-cyan-800">进入 →</span>
        </button>
        <button
          type="button"
          class="flex min-h-48 flex-col items-start justify-between rounded-2xl border-2 border-slate-300 bg-white p-5 text-left shadow-sm transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
          data-testid="kiosk-external"
          @click="go('external')"
        >
          <span class="text-2xl font-bold text-slate-900">外院转诊</span>
          <span class="text-sm leading-6 text-slate-600">携带外院病历、病理报告或影像，提交给本院医生。</span>
          <span class="text-sm font-bold text-slate-700">进入 →</span>
        </button>
      </section>

      <!-- In-hospital branch -->
      <section v-else-if="screen === 'in-hospital'" class="grid gap-4 sm:grid-cols-2" aria-label="本院就诊类型">
        <button
          type="button"
          class="flex min-h-40 flex-col items-start justify-between rounded-2xl border-2 border-cyan-800 bg-white p-5 text-left shadow-sm hover:bg-cyan-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
          data-testid="kiosk-first-visit"
          @click="go('first-visit')"
        >
          <span class="text-xl font-bold text-cyan-950">初诊</span>
          <span class="text-sm leading-6 text-slate-600">第一次就诊，描述病因并获取初步建议。</span>
          <span class="text-sm font-bold text-cyan-800">开始 →</span>
        </button>
        <button
          type="button"
          class="flex min-h-40 flex-col items-start justify-between rounded-2xl border-2 border-slate-300 bg-white p-5 text-left shadow-sm hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
          data-testid="kiosk-follow-up"
          @click="go('follow-up')"
        >
          <span class="text-xl font-bold text-slate-900">复诊</span>
          <span class="text-sm leading-6 text-slate-600">上传上次病历与影像，以及本次新影像。</span>
          <span class="text-sm font-bold text-slate-700">开始 →</span>
        </button>
      </section>

      <!-- First visit -->
      <section
        v-else-if="screen === 'first-visit'"
        class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"
        aria-labelledby="first-visit-title"
      >
        <h2 id="first-visit-title" class="mb-1 text-xl font-bold">初诊：描述病因</h2>
        <p class="mb-4 text-sm leading-6 text-slate-600">
          可用语音或文字描述您的不适、持续时间和诱因。语音在本地转写，不会上传音频。
        </p>

        <div class="mb-3 flex justify-center">
          <KioskFaceCamera
            :status="identityMessage"
            :paused="faceCameraPaused"
            @face-captured="onFaceCaptured"
          />
        </div>

        <KioskVoiceInput
          v-model="firstComplaint"
          label="请描述您的不适和病因"
          placeholder="例如：咳嗽三天，伴发热，夜间加重……"
          :disabled="firstSubmitted"
        />
        <label class="mt-3 block text-sm font-bold text-slate-800" for="first-duration">
          症状持续多久（可选）
        </label>
        <input
          id="first-duration"
          v-model="firstDuration"
          class="mt-1 min-h-10 w-full rounded-xl border border-slate-300 px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
          placeholder="例如：3 天"
        />

        <p v-if="firstError" class="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800" role="alert">
          {{ firstError }}
        </p>

        <div v-if="!firstSubmitted" class="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            class="min-h-11 rounded-xl bg-cyan-900 px-5 text-sm font-bold text-white hover:bg-cyan-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
            data-testid="kiosk-first-submit"
            @click="submitFirstVisit"
          >
            生成初步建议
          </button>
          <button
            type="button"
            class="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-50"
            @click="back"
          >
            返回
          </button>
        </div>

        <div v-else class="mt-4" data-testid="kiosk-first-result">
          <h3 class="mb-2 text-lg font-bold">初步结果</h3>
          <div class="grid gap-2 sm:grid-cols-3">
            <div class="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p class="mb-1 text-xs font-bold text-slate-500">初步评估</p>
              <p class="mb-0 text-sm font-bold text-slate-800">模型未接入，请医生判断。</p>
            </div>
            <div class="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p class="mb-1 text-xs font-bold text-slate-500">用药建议</p>
              <p class="mb-0 text-sm font-bold text-slate-800">模型未接入，请医生判断。</p>
            </div>
            <div class="rounded-xl border border-cyan-200 bg-cyan-50 p-3">
              <p class="mb-1 text-xs font-bold text-cyan-800">推荐科室</p>
              <p class="mb-0 text-sm font-bold text-cyan-950">
                {{ firstTriage?.department || "请到分诊台" }}
              </p>
              <p v-if="firstTriage?.urgent" class="mb-0 mt-1 text-xs font-bold text-rose-700">
                出现红旗症状，请立即到急诊科/分诊台。
              </p>
            </div>
          </div>
          <p v-if="firstTriage?.matchedTerms.length" class="mt-2 mb-0 text-xs text-slate-500">
            分诊依据：{{ firstTriage.matchedTerms.join("、") }}（演示关键词规则，不是诊断）
          </p>

          <div
            class="mt-3 rounded-xl border border-slate-200 bg-white p-3"
            data-testid="kiosk-doctor-list"
          >
            <h3 class="mb-1 text-sm font-bold text-slate-900">
              今日坐诊医生（演示排班）
            </h3>
            <p class="mb-2 text-xs leading-5 text-slate-500">
              可选择一位医生；实际排班以医院当日信息为准。
            </p>
            <p v-if="firstScheduleError" class="mb-2 text-xs text-rose-700" role="alert">
              {{ firstScheduleError }}
            </p>
            <div v-for="department in firstDepartments" :key="department.id" class="mb-2">
              <p class="mb-1 text-xs font-bold text-slate-700">{{ department.name }}</p>
              <label
                v-for="doctor in department.doctors"
                :key="doctor.name + doctor.room"
                class="mb-1 flex min-h-9 cursor-pointer items-center rounded-lg border border-slate-200 px-2 text-xs text-slate-600 has-[:checked]:border-cyan-800 has-[:checked]:bg-cyan-50"
              >
                <input
                  v-model="firstDoctorChoice"
                  type="radio"
                  name="first-doctor"
                  class="mr-2"
                  :value="`${department.name} · ${doctor.name}`"
                />
                {{ doctor.name }} · {{ doctor.title }} · 诊室 {{ doctor.room }} · {{ doctor.hours }}
              </label>
            </div>
            <p v-if="firstDoctorChoice" class="mb-0 text-xs font-bold text-cyan-900">
              已选择：{{ firstDoctorChoice }}
            </p>
            <p class="mb-0 mt-2 text-[0.68rem] leading-4 text-slate-500">
              演示排班，仅用于界面演示；实际请以医院当日排班为准。
            </p>
          </div>

          <p class="mt-2 mb-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs leading-5 text-slate-600">
            本次流程已完成（演示版，仅本次会话，未保存）。医生后台查看和正式队列需要后续接入。
          </p>
          <div class="mt-3 flex flex-wrap gap-2">
            <button type="button" class="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-bold" @click="resetFirst">
              修改信息
            </button>
            <button type="button" class="min-h-10 rounded-lg bg-cyan-900 px-3 text-sm font-bold text-white" @click="go('start')">
              返回首页
            </button>
          </div>
        </div>
      </section>

      <!-- Follow-up -->
      <section
        v-else-if="screen === 'follow-up'"
        class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"
        aria-labelledby="follow-up-title"
      >
        <h2 id="follow-up-title" class="mb-1 text-xl font-bold">复诊：上传上次资料与本次新影像</h2>
        <p class="mb-4 text-sm leading-6 text-slate-600">
          请上传上次病历（文字或 PDF）和上次影像（如有），以及本次新影像。影像只保存在本次会话内存，不会上传外部服务。
        </p>

        <div class="mb-3 flex justify-center">
          <KioskFaceCamera
            :status="identityMessage"
            :paused="faceCameraPaused"
            @face-captured="onFaceCaptured"
          />
        </div>

        <label class="block text-sm font-bold text-slate-800" for="prev-record">上次病历摘要</label>
        <textarea
          id="prev-record"
          v-model="previousRecord"
          rows="3"
          class="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm leading-6 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-800"
          placeholder="上次诊断、症状、用药……"
          :disabled="followupSubmitted"
        ></textarea>
        <label class="mt-2 block text-xs font-bold text-slate-600" for="prev-pdf">或上传上次病历 PDF（可选）</label>
        <input id="prev-pdf" type="file" accept="application/pdf" class="mt-1 block text-xs" :disabled="followupSubmitted" @change="onPreviousPdf" />
        <p v-if="previousPdfName" class="mb-0 mt-1 text-xs text-slate-600">已选择：{{ previousPdfName }}</p>

        <div class="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <label class="block text-sm font-bold text-slate-800" for="prev-image">上次影像（可选，PNG/JPEG）</label>
            <input id="prev-image" type="file" accept="image/png,image/jpeg" class="mt-1 block text-xs" :disabled="followupSubmitted" @change="onPreviousImage" />
            <button type="button" class="mt-1 min-h-8 rounded-lg border border-cyan-700 bg-white px-2 text-xs font-bold text-cyan-900 disabled:opacity-60" :disabled="followupSubmitted" @click="openImageCamera('previous')">
              拍摄上次影像
            </button>
            <img v-if="previousImage" :src="previousImage" alt="上次影像预览" class="mt-2 max-h-40 rounded-xl border border-slate-200 object-contain" />
          </div>
          <div>
            <label class="block text-sm font-bold text-slate-800" for="new-image">本次新影像（必填，PNG/JPEG）</label>
            <input id="new-image" type="file" accept="image/png,image/jpeg" class="mt-1 block text-xs" :disabled="followupSubmitted" @change="onNewImage" />
            <button type="button" class="mt-1 min-h-8 rounded-lg border border-cyan-700 bg-white px-2 text-xs font-bold text-cyan-900 disabled:opacity-60" :disabled="followupSubmitted" @click="openImageCamera('new')">
              拍摄本次新影像
            </button>
            <img v-if="newImage" :src="newImage" alt="本次影像预览" class="mt-2 max-h-40 rounded-xl border border-slate-200 object-contain" />
          </div>
        </div>

        

        <p v-if="followupError" class="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800" role="alert">
          {{ followupError }}
        </p>

        <div v-if="!followupSubmitted" class="mt-4 flex flex-wrap gap-2">
          <button type="button" class="min-h-11 rounded-xl bg-cyan-900 px-5 text-sm font-bold text-white" data-testid="kiosk-followup-submit" @click="submitFollowUp">
            生成复诊建议
          </button>
          <button type="button" class="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700" @click="back">
            返回
          </button>
        </div>

        <div v-else class="mt-4" data-testid="kiosk-followup-result">
          <h3 class="mb-2 text-lg font-bold">复诊结果</h3>
          <div v-if="previousImage" class="mb-3 grid gap-2 sm:grid-cols-2">
            <figure class="rounded-xl border border-slate-200 bg-slate-50 p-2">
              <img :src="previousImage" alt="上次影像" class="max-h-48 w-full object-contain" />
              <figcaption class="mt-1 text-xs text-slate-500">上次影像</figcaption>
            </figure>
            <figure class="rounded-xl border border-slate-200 bg-slate-50 p-2">
              <img :src="newImage" alt="本次影像" class="max-h-48 w-full object-contain" />
              <figcaption class="mt-1 text-xs text-slate-500">本次影像</figcaption>
            </figure>
          </div>
          <div v-else class="mb-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">
            未提供上次影像，无法展示前后对比；本次影像已保留在本次会话中。
          </div>
          <div class="grid gap-2 sm:grid-cols-2">
            <div class="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p class="mb-1 text-xs font-bold text-slate-500">影像辅助分类</p>
              <p class="mb-0 text-sm font-bold text-slate-800">模型未接入，请医生判断。</p>
            </div>
            <div class="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p class="mb-1 text-xs font-bold text-slate-500">后续处理</p>
              <p class="mb-0 text-sm font-bold text-slate-800">请医生结合两次影像和病史判断。</p>
            </div>
          </div>
          <button
            type="button"
            class="mt-2 min-h-10 rounded-lg border border-cyan-700 bg-white px-3 text-sm font-bold text-cyan-900 hover:bg-cyan-50"
            data-testid="kiosk-followup-classification"
            @click="openClassification(newImage)"
          >
            影像辅助分类
          </button>
          <p class="mt-2 mb-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs leading-5 text-slate-600">
            本次流程已完成（演示版，仅本次会话，未保存）。
          </p>
          <div class="mt-3 flex flex-wrap gap-2">
            <button type="button" class="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-bold" @click="resetFollowup">修改信息</button>
            <button type="button" class="min-h-10 rounded-lg bg-cyan-900 px-3 text-sm font-bold text-white" @click="go('start')">返回首页</button>
          </div>
        </div>
      </section>

      <!-- Evidence sources -->
      <section
        v-else-if="screen === 'evidence'"
        class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"
        aria-labelledby="evidence-page-title"
        data-testid="kiosk-evidence-page"
      >
        <h2 id="evidence-page-title" class="mb-1 text-xl font-bold">
          用药建议与辅助诊疗建议的来源
        </h2>
        <p class="mb-3 text-sm leading-6 text-slate-600">
          这里将展示每条用药建议、辅助诊疗意见对应的指南、文献、药品说明书和数据集。当前数据集未接入，只显示接口状态。
        </p>
        <EvidenceSourcesPanel />
        <button
          type="button"
          class="mt-3 min-h-10 rounded-lg bg-cyan-900 px-4 text-sm font-bold text-white"
          @click="go('start')"
        >
          返回首页
        </button>
      </section>

      <!-- External referral -->
      <section
        v-else
        class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"
        aria-labelledby="external-title"
      >
        <h2 id="external-title" class="mb-1 text-xl font-bold">外院转诊</h2>
        <p class="mb-4 text-sm leading-6 text-slate-600">
          请填写外院病历/病理报告摘要，或上传 PDF；如有影像资料请一并上传。提交后由本院医生判断。
        </p>

        <div class="mb-3 flex justify-center">
          <KioskFaceCamera
            :status="identityMessage"
            :paused="faceCameraPaused"
            @face-captured="onFaceCaptured"
          />
        </div>

        <KioskVoiceInput
          v-model="externalRecord"
          label="外院病历 / 病理报告摘要"
          placeholder="例如：外院诊断、病理结果、目前用药……"
          :disabled="externalSubmitted"
        />

        <label class="mt-3 block text-xs font-bold text-slate-600" for="external-pdf">或上传病历/病理报告 PDF（可选）</label>
        <input id="external-pdf" type="file" accept="application/pdf" class="mt-1 block text-xs" :disabled="externalSubmitted" @change="onExternalPdf" />
        <p v-if="externalPdfName" class="mb-0 mt-1 text-xs text-slate-600">已选择：{{ externalPdfName }}</p>

        <fieldset class="mt-4">
          <legend class="mb-1 text-sm font-bold text-slate-800">是否有影像资料？</legend>
          <div class="flex gap-2">
            <label class="flex min-h-10 flex-1 cursor-pointer items-center justify-center rounded-xl border border-slate-300 text-sm font-bold has-[:checked]:border-cyan-800 has-[:checked]:bg-cyan-50">
              <input v-model="externalHasImaging" type="radio" value="yes" class="sr-only" :disabled="externalSubmitted" />
              有
            </label>
            <label class="flex min-h-10 flex-1 cursor-pointer items-center justify-center rounded-xl border border-slate-300 text-sm font-bold has-[:checked]:border-cyan-800 has-[:checked]:bg-cyan-50">
              <input v-model="externalHasImaging" type="radio" value="no" class="sr-only" :disabled="externalSubmitted" />
              没有
            </label>
          </div>
        </fieldset>

        <div v-if="externalHasImaging === 'yes'" class="mt-3">
          <label class="block text-sm font-bold text-slate-800" for="external-image">影像图片（PNG/JPEG）</label>
          <input id="external-image" type="file" accept="image/png,image/jpeg" class="mt-1 block text-xs" :disabled="externalSubmitted" @change="onExternalImage" />
          <button type="button" class="mt-1 min-h-8 rounded-lg border border-cyan-700 bg-white px-2 text-xs font-bold text-cyan-900 disabled:opacity-60" :disabled="externalSubmitted" @click="openImageCamera('external')">
            拍摄外院影像
          </button>
          <img v-if="externalImage" :src="externalImage" alt="外院影像预览" class="mt-2 max-h-48 rounded-xl border border-slate-200 object-contain" />
        </div>

        <p v-if="externalHasImaging === 'no'" class="mt-2 mb-0 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600">
          没有影像时，将根据病历/病理报告给出辅助意见并分流到医生；是否进行影像检查由医生决定。
        </p>

        <p v-if="externalError" class="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800" role="alert">
          {{ externalError }}
        </p>

        <div v-if="!externalSubmitted" class="mt-4 flex flex-wrap gap-2">
          <button type="button" class="min-h-11 rounded-xl bg-cyan-900 px-5 text-sm font-bold text-white" data-testid="kiosk-external-submit" @click="submitExternal">
            确认信息（演示）
          </button>
          <button type="button" class="min-h-11 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700" @click="back">
            返回
          </button>
        </div>

        <div v-else class="mt-4" data-testid="kiosk-external-result">
          <h3 class="mb-2 text-lg font-bold">转诊结果</h3>
          <div v-if="externalHasImaging === 'yes'" class="grid gap-2 sm:grid-cols-2">
            <div class="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p class="mb-1 text-xs font-bold text-slate-500">影像辅助分类</p>
              <p class="mb-0 text-sm font-bold text-slate-800">模型未接入，请医生判断。</p>
            </div>
            <div class="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p class="mb-1 text-xs font-bold text-slate-500">辅助诊疗意见</p>
              <p class="mb-0 text-sm font-bold text-slate-800">模型未接入，请医生判断。</p>
            </div>
          </div>
          <button
            v-if="externalHasImaging === 'yes'"
            type="button"
            class="mt-2 min-h-10 rounded-lg border border-cyan-700 bg-white px-3 text-sm font-bold text-cyan-900 hover:bg-cyan-50"
            data-testid="kiosk-external-classification"
            @click="openClassification(externalImage)"
          >
            影像辅助分类
          </button>
          <div v-else class="grid gap-2 sm:grid-cols-2">
            <div class="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p class="mb-1 text-xs font-bold text-slate-500">辅助诊疗意见</p>
              <p class="mb-0 text-sm font-bold text-slate-800">模型未接入，请医生判断。</p>
            </div>
            <div class="rounded-xl border border-cyan-200 bg-cyan-50 p-3">
              <p class="mb-1 text-xs font-bold text-cyan-800">分流</p>
              <p class="mb-0 text-sm font-bold text-cyan-950">演示版未发送给医生。请把资料交给导诊台；是否影像检查由医生决定。</p>
            </div>
          </div>
          <p class="mt-2 mb-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs leading-5 text-slate-600">
            演示版：本次信息没有发送，也没有保存。请携带资料到导诊台，由医生处理。
          </p>
          <div class="mt-3 flex flex-wrap gap-2">
            <button type="button" class="min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-bold" @click="resetExternal">修改信息</button>
            <button type="button" class="min-h-10 rounded-lg bg-cyan-900 px-3 text-sm font-bold text-white" @click="go('start')">返回首页</button>
          </div>
        </div>
      </section>
    </div>

    <KioskCameraDialog
      :open="imageCameraTarget !== null"
      :title="imageCameraTitle"
      @captured="onImageCameraCaptured"
      @close="closeImageCamera"
    />
    <KioskClassificationTool
      :open="classificationOpen"
      :image="classificationImage"
      title="影像辅助分类"
      @close="classificationOpen = false"
    />
  </div>
</template>