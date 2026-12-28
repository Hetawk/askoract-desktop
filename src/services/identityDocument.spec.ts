import { describe, expect, it } from "vitest";
import {
  displayName,
  documentNumberIsValid,
  maskDocumentNumber,
  residentIdIsValid,
} from "./identityDocument";

// Made-up number with a correct check digit.
const FAKE_ID = "11010519491231002X";

describe("identity documents", () => {
  it("checks the Resident Identity Card check digit", () => {
    expect(residentIdIsValid(FAKE_ID)).toBe(true);
    expect(residentIdIsValid("110105 19491231 002x")).toBe(true);
    expect(residentIdIsValid("110105194912310021")).toBe(false);
    expect(residentIdIsValid("12345")).toBe(false);
  });

  it("accepts passports and other documents loosely, and 'not provided' always", () => {
    expect(documentNumberIsValid("passport", "e12345678")).toBe(true);
    expect(documentNumberIsValid("passport", "!!")).toBe(false);
    expect(documentNumberIsValid("other", "AB12")).toBe(true);
    expect(documentNumberIsValid("not_provided", "")).toBe(true);
    expect(documentNumberIsValid(null, FAKE_ID)).toBe(false);
  });

  it("shows only the last four characters", () => {
    expect(maskDocumentNumber(FAKE_ID)).toBe("••••002X");
    expect(maskDocumentNumber("12")).toBe("");
  });

  it("prints the family name and a given-name initial, in Chinese too", () => {
    expect(displayName("Zhang", "Wei")).toBe("Zhang W.");
    expect(displayName("张", "伟")).toBe("张 伟.");
    expect(displayName("Okafor", "")).toBe("Okafor");
  });
});
