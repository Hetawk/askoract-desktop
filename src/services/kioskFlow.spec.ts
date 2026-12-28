import { describe, expect, it } from "vitest";
import {
  emptyAnswers,
  nextStep,
  previousStep,
  progressFor,
  stepIsAnswered,
  stepsFor,
  withPath,
  withVisitType,
  type KioskAnswers,
} from "./kioskFlow";

describe("kiosk guided flow", () => {
  it("asks one thing per step, in a fixed order for each path", () => {
    expect(stepsFor(emptyAnswers())).toEqual(["path"]);
    const hospital = withPath(emptyAnswers(), "hospital");
    expect(stepsFor(withVisitType(hospital, "first"))).toEqual([
      "path", "visitType", "problem", "identity", "review", "done",
    ]);
    expect(stepsFor(withVisitType(hospital, "followup"))).toEqual([
      "path", "visitType", "problem", "document", "identity", "review", "done",
    ]);
    expect(stepsFor(withPath(emptyAnswers(), "referral"))).toEqual([
      "path", "document", "imaging", "problem", "identity", "review", "done",
    ]);
  });

  it("does not move on until the step is answered", () => {
    let answers = emptyAnswers();
    expect(nextStep("path", answers)).toBe("path");
    answers = withPath(answers, "referral");
    expect(nextStep("path", answers)).toBe("document");
    expect(nextStep("document", answers)).toBe("document");
    answers = { ...answers, document: "photo" };
    expect(stepIsAnswered("document", answers)).toBe(false);
    answers = { ...answers, documentName: "photo-1" };
    expect(nextStep("document", answers)).toBe("imaging");
    expect(nextStep("document", { ...answers, document: "none", documentName: "" })).toBe("imaging");
  });

  it("accepts a short problem in Chinese or English, not an empty one", () => {
    const base = withVisitType(withPath(emptyAnswers(), "hospital"), "first");
    expect(stepIsAnswered("problem", { ...base, problem: "  " })).toBe(false);
    expect(stepIsAnswered("problem", { ...base, problem: "头痛两天" })).toBe(true);
    expect(stepIsAnswered("problem", { ...base, problem: "Cough" })).toBe(true);
  });

  it("needs a family name; the document is optional but must be valid if given", () => {
    const base = withVisitType(withPath(emptyAnswers(), "hospital"), "first");
    expect(stepIsAnswered("identity", base)).toBe(false);
    const named = { ...base, familyName: "Zhang" };
    expect(stepIsAnswered("identity", named)).toBe(false);
    expect(stepIsAnswered("identity", { ...named, documentType: "not_provided" })).toBe(true);
    const withId: KioskAnswers = { ...named, documentType: "resident_id", documentNumber: "110105194912310021" };
    expect(stepIsAnswered("identity", withId)).toBe(false);
    expect(stepIsAnswered("identity", { ...withId, documentNumber: "11010519491231002x" })).toBe(true);
  });

  it("goes back one step and never before the first", () => {
    const answers = withPath(emptyAnswers(), "referral");
    expect(previousStep("imaging", answers)).toBe("document");
    expect(previousStep("path", answers)).toBe("path");
  });

  it("counts questions only, not the closing screen", () => {
    const first = withVisitType(withPath(emptyAnswers(), "hospital"), "first");
    expect(progressFor("path", emptyAnswers())).toEqual({ current: 1, total: 5 });
    expect(progressFor("problem", first)).toEqual({ current: 3, total: 5 });
    expect(progressFor("review", withPath(emptyAnswers(), "referral"))).toEqual({
      current: 6,
      total: 6,
    });
  });

  it("clears answers that no longer apply when the path or visit type changes", () => {
    let answers: KioskAnswers = { ...withPath(emptyAnswers(), "referral"), imaging: "yes", problem: "x" };
    expect(withPath(answers, "referral")).toBe(answers);
    answers = withPath(answers, "hospital");
    expect(answers.imaging).toBeNull();
    expect(answers.problem).toBe("");
    const followup: KioskAnswers = { ...withVisitType(answers, "followup"), document: "photo", documentName: "p" };
    expect(withVisitType(followup, "first").documentName).toBe("");
  });
});
