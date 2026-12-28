// Small, hand-authored projections of the recommendation contract, not policy.
// The bilingual source excerpts are display data, not fields of the Python API.
import type { AppLocale } from "../i18n";

export type Copy = Record<AppLocale, string>;
const copy = (en: string, zh: string): Copy => ({ en, "zh-CN": zh });

type Suggestion =
  | { action: "ask"; question_id: string }
  | { action: "commit"; target: string }
  | { action: "abstain" | "escalate" };

export type ReviewCase = Suggestion & {
  case_id: string;
  awaiting_human_review: true;
  recommend_not_execute: true;
  title: Copy;
  proposal: Copy;
  rationale: Copy;
  evidence_ids: string[];
  missing_evidence_ids: string[];
  missing: Record<string, Copy>;
  sources: { id: string; time: string; from: Copy; text: Copy }[];
};

const speaker = copy("Speaker", "讲述人");
const interviewer = copy("Interviewer", "提问者");
const pending = { awaiting_human_review: true, recommend_not_execute: true } as const;

const recommendations: ReviewCase[] = [
  {
    ...pending,
    case_id: "SYN-01",
    action: "ask",
    question_id: "after_meals",
    title: copy("After meals", "餐后感受"),
    proposal: copy("“How do you feel after eating?”", "“吃过东西以后，你有什么感觉？”"),
    rationale: copy(
      "The interviewer introduced reflux. The speaker was unsure, so ask without suggesting a symptom.",
      "“反酸”由提问者先说出，讲述人并未明确确认。建议改用不暗示症状的问法。",
    ),
    evidence_ids: ["T2", "T3"],
    missing_evidence_ids: ["M1"],
    missing: { M1: copy("The speaker’s own description of how they feel after meals.", "讲述人对餐后感受的自主描述。") },
    sources: [
      { id: "T1", time: "09:12:01", from: speaker, text: copy("I haven’t had much appetite for two days.", "这两天胃口不太好。") },
      { id: "T2", time: "09:12:08", from: interviewer, text: copy("Do you get reflux after eating?", "是不是吃完饭就会反酸？") },
      { id: "T3", time: "09:12:15", from: speaker, text: copy("Maybe. I’m not sure.", "好像吧，我也说不准。") },
    ],
  },
  {
    ...pending,
    case_id: "SYN-02",
    action: "commit",
    target: "routine",
    title: copy("Visit type", "复诊类型"),
    proposal: copy("Candidate label: Routine follow-up", "候选标签：常规复诊"),
    rationale: copy(
      "The referral and the speaker both describe a scheduled follow-up. This label describes the visit, not a diagnosis.",
      "转诊单和讲述人都明确提到按计划复诊。这个标签只描述就诊类型，不代表诊断。",
    ),
    evidence_ids: ["R1", "T1"],
    missing_evidence_ids: [],
    missing: {},
    sources: [
      { id: "R1", time: "09:18:03", from: copy("Referral", "转诊单"), text: copy("Visit type: routine follow-up.", "就诊类型：常规复诊。") },
      { id: "T1", time: "09:18:11", from: speaker, text: copy("I’m here for my scheduled follow-up.", "我是按上次约好的时间来复诊的。") },
    ],
  },
  {
    ...pending,
    case_id: "SYN-03",
    action: "abstain",
    title: copy("Missing image", "影像附件缺失"),
    proposal: copy("Withhold the image label", "暂不给出影像标签"),
    rationale: copy(
      "The request mentions an image, but the attachment list is empty. A missing image is not a negative finding.",
      "申请单提到了图像，但附件清单为空。没有可核实的图像，不能据此标注为“未见异常”。",
    ),
    evidence_ids: ["R1", "A1"],
    missing_evidence_ids: ["M1"],
    missing: { M1: copy("The source image referenced in the request.", "申请单所指的原始图像。") },
    sources: [
      { id: "R1", time: "09:26:40", from: copy("Request", "申请单"), text: copy("Please check the attached image for changes.", "请核对所附图像是否有变化。") },
      { id: "A1", time: "09:26:41", from: copy("Attachment list", "附件清单"), text: copy("No files attached.", "未附文件。") },
    ],
  },
  {
    ...pending,
    case_id: "SYN-04",
    action: "escalate",
    title: copy("Conflicting durations", "时长记录冲突"),
    proposal: copy("Suggest a second reviewer check the duration", "建议由第二位审阅者核对时长"),
    rationale: copy(
      "The transcript and summary disagree. The recording is unavailable, so the duration needs a separate human check.",
      "同一轮对话的转写与摘要相互矛盾，原始录音也不可用。建议交由另一位审阅者核实，尚未转交。",
    ),
    evidence_ids: ["T1", "S1"],
    missing_evidence_ids: ["M1"],
    missing: { M1: copy("The original recording or a confirmed duration.", "原始录音或经确认的时长。") },
    sources: [
      { id: "T1", time: "09:37:02", from: copy("Transcript", "转写"), text: copy("Not three days. Three weeks.", "不是三天，是三个星期。") },
      { id: "S1", time: "09:37:05", from: copy("Draft summary", "摘要草稿"), text: copy("Reported duration: three days.", "自述时长：三天。") },
    ],
  },
];

export const reviewRun = {
  run_id: "demo/fixture/review/01",
  source_type: "fixture",
  recommend_not_execute: true,
  clinical_readiness: false,
  recommendations,
} as const;
