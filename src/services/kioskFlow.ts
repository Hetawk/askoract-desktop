/**
 * The patient kiosk as one guided flow: one question per step.
 * Pure state logic, so the order of steps and what is asked can be tested
 * without a screen. Nothing here sends anything anywhere.
 */
export type KioskPath = "hospital" | "referral";
export type VisitType = "first" | "followup";
export type ImagingAnswer = "yes" | "no" | "unsure";
export type DocumentAnswer = "photo" | "upload" | "none";
import { documentNumberIsValid, type DocumentType } from "./identityDocument";

export type KioskStepId =
  | "path"
  | "visitType"
  | "problem"
  | "document"
  | "imaging"
  | "identity"
  | "review"
  | "done";

export interface KioskAnswers {
  path: KioskPath | null;
  visitType: VisitType | null;
  problem: string;
  document: DocumentAnswer | null;
  /** Name of the photo or file kept in memory (never uploaded by the kiosk). */
  documentName: string;
  imaging: ImagingAnswer | null;
  /** Identity, used for the visit slip and the staff queue (test mode: made-up only). */
  familyName: string;
  givenName: string;
  birthDate: string;
  documentType: DocumentType | null;
  documentNumber: string;
  documentCountry: string;
}

export function emptyAnswers(): KioskAnswers {
  return {
    path: null,
    visitType: null,
    problem: "",
    document: null,
    documentName: "",
    imaging: null,
    familyName: "",
    givenName: "",
    birthDate: "",
    documentType: null,
    documentNumber: "",
    documentCountry: "",
  };
}

/** Steps for the chosen path. Before a path is chosen only the first step is known. */
export function stepsFor(answers: KioskAnswers): KioskStepId[] {
  if (answers.path === "hospital") {
    return answers.visitType === "followup"
      ? ["path", "visitType", "problem", "document", "identity", "review", "done"]
      : ["path", "visitType", "problem", "identity", "review", "done"];
  }
  if (answers.path === "referral") {
    return ["path", "document", "imaging", "problem", "identity", "review", "done"];
  }
  return ["path"];
}

/** A typed or spoken problem needs a few real characters, in any language. */
export const MIN_PROBLEM_CHARS = 4;

export function stepIsAnswered(step: KioskStepId, answers: KioskAnswers): boolean {
  switch (step) {
    case "path":
      return answers.path !== null;
    case "visitType":
      return answers.visitType !== null;
    case "problem":
      return Array.from(answers.problem.trim()).length >= MIN_PROBLEM_CHARS;
    case "document":
      return (
        answers.document === "none" ||
        (answers.document !== null && answers.documentName !== "")
      );
    case "imaging":
      return answers.imaging !== null;
    case "identity":
      // A family name is needed; the document is optional ("I do not have it with me").
      return (
        answers.familyName.trim() !== "" &&
        answers.documentType !== null &&
        documentNumberIsValid(answers.documentType, answers.documentNumber)
      );
    case "review":
    case "done":
      return true;
  }
}

export function nextStep(current: KioskStepId, answers: KioskAnswers): KioskStepId {
  const steps = stepsFor(answers);
  const index = steps.indexOf(current);
  if (index < 0 || !stepIsAnswered(current, answers)) {
    return current;
  }
  return steps[Math.min(index + 1, steps.length - 1)];
}

export function previousStep(current: KioskStepId, answers: KioskAnswers): KioskStepId {
  const steps = stepsFor(answers);
  const index = steps.indexOf(current);
  return index > 0 ? steps[index - 1] : "path";
}

/** "Step 2 of 4" numbers; the closing screen is not counted as a question. */
export function progressFor(
  current: KioskStepId,
  answers: KioskAnswers,
): { current: number; total: number } {
  const steps: KioskStepId[] = stepsFor(answers).filter((step) => step !== "done");
  // Until a path is chosen the rest is unknown; show the shortest real flow.
  const total = answers.path === null ? 5 : steps.length;
  const index = steps.indexOf(current);
  return { current: index < 0 ? total : index + 1, total };
}

/** Choosing another path or visit type clears answers that no longer apply. */
export function withPath(answers: KioskAnswers, path: KioskPath): KioskAnswers {
  return answers.path === path ? answers : { ...emptyAnswers(), path };
}

export function withVisitType(answers: KioskAnswers, visitType: VisitType): KioskAnswers {
  if (answers.visitType === visitType) return answers;
  return visitType === "first"
    ? { ...answers, visitType, document: null, documentName: "" }
    : { ...answers, visitType };
}
