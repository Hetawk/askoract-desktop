/** Local checks for identity documents, so a typing mistake is caught at the kiosk. */
export type DocumentType = "resident_id" | "passport" | "other" | "not_provided";

const WEIGHTS = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
const CHECK = "10X98765432";

export function normaliseDocumentNumber(raw: string): string {
  return raw.replace(/\s+/g, "").toUpperCase();
}

/** 18-character Resident Identity Card (身份证) number with its check digit. */
export function residentIdIsValid(raw: string): boolean {
  const number = normaliseDocumentNumber(raw);
  if (!/^\d{17}[\dX]$/.test(number)) return false;
  const total = WEIGHTS.reduce((sum, weight, index) => sum + Number(number[index]) * weight, 0);
  return CHECK[total % 11] === number[17];
}

export function documentNumberIsValid(type: DocumentType | null, raw: string): boolean {
  const number = normaliseDocumentNumber(raw);
  switch (type) {
    case "not_provided":
      return true;
    case "resident_id":
      return residentIdIsValid(number);
    case "passport":
      return /^[A-Z0-9]{5,12}$/.test(number);
    case "other":
      return /^[A-Z0-9]{4,32}$/.test(number);
    default:
      return false;
  }
}

/** What may be shown on screen or paper: all hidden but the last four. */
export function maskDocumentNumber(raw: string): string {
  const number = normaliseDocumentNumber(raw);
  return number.length >= 4 ? `••••${number.slice(-4)}` : "";
}

/** Family name plus the first character of the given name. */
export function displayName(familyName: string, givenName: string): string {
  const family = familyName.trim();
  const initial = Array.from(givenName.trim())[0];
  return initial ? `${family} ${initial}.` : family;
}
