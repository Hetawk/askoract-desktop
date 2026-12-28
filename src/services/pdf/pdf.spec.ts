import { describe, expect, it } from "vitest";
import { buildPdfFromJpegs } from "./pdfDocument";
import { A4_PAGE, FONT_SIZE, layoutReport, wrapText, type Measure, type ReportBlock } from "./reportLayout";

// Every character is half its font size wide: enough to test wrapping and paging.
const measure: Measure = (text, style) => Array.from(text).length * FONT_SIZE[style] * 0.5;
const width = A4_PAGE.width - A4_PAGE.marginX * 2;

describe("report layout", () => {
  it("wraps Latin text by words and Chinese by characters", () => {
    const latin = wrapText("word ".repeat(60).trim(), "body", width, measure);
    expect(latin.length).toBeGreaterThan(1);
    expect(latin.every((line) => measure(line, "body") <= width)).toBe(true);
    expect(latin.every((line) => !line.startsWith(" ") && !line.endsWith(" "))).toBe(true);
    const chinese = wrapText("头".repeat(200), "body", width, measure);
    expect(chinese.length).toBeGreaterThan(1);
    expect(chinese.join("")).toBe("头".repeat(200));
    expect(wrapText("a\nb", "body", width, measure)).toEqual(["a", "b"]);
  });

  it("never cuts a turn in half when it fits on a page", () => {
    const turn = (n: number): ReportBlock => ({
      keepTogether: true,
      parts: [
        { style: "label", text: `Turn ${n}` },
        { style: "body", text: "line\n".repeat(11).trim() },
      ],
    });
    const pages = layoutReport(Array.from({ length: 9 }, (_, i) => turn(i + 1)), measure);
    expect(pages.length).toBeGreaterThan(1);
    for (const page of pages) {
      const labels = page.filter((line) => line.style === "label").length;
      const bodies = page.filter((line) => line.style === "body").length;
      expect(bodies).toBe(labels * 11);
      expect(page.every((line) => line.y <= A4_PAGE.height - A4_PAGE.bottom)).toBe(true);
    }
  });

  it("splits a turn only when it is longer than a whole page", () => {
    const huge: ReportBlock = {
      keepTogether: true,
      parts: [{ style: "body", text: "line\n".repeat(120).trim() }],
    };
    const pages = layoutReport([huge], measure);
    expect(pages.length).toBeGreaterThan(1);
    expect(pages.flat()).toHaveLength(120);
  });
});

describe("pdf writer", () => {
  const page = { jpeg: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), width: 1240, height: 1754 };
  const text = (bytes: Uint8Array) => Array.from(bytes, (b) => String.fromCharCode(b)).join("");

  it("writes a valid structure with one image per page", () => {
    const pdf = text(buildPdfFromJpegs([page, page]));
    expect(pdf.startsWith("%PDF-1.4")).toBe(true);
    expect(pdf.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(pdf).toContain("/Count 2");
    expect(pdf.match(/\/Subtype \/Image/g)).toHaveLength(2);
    expect(pdf).toContain("/Filter /DCTDecode /Length 4");
    expect(pdf).toContain("/MediaBox [0 0 595.28 841.89]");
  });

  it("points the cross-reference table at the real object offsets", () => {
    const bytes = buildPdfFromJpegs([page]);
    const pdf = text(bytes);
    const xref = Number(/startxref\n(\d+)/.exec(pdf)?.[1]);
    expect(pdf.slice(xref, xref + 4)).toBe("xref");
    const entries = [...pdf.slice(xref).matchAll(/(\d{10}) 00000 n /g)].map((m) => Number(m[1]));
    expect(entries).toHaveLength(5);
    entries.forEach((offset, index) => {
      expect(pdf.slice(offset, offset + `${index + 1} 0 obj`.length)).toBe(`${index + 1} 0 obj`);
    });
  });

  it("refuses an empty document", () => {
    expect(() => buildPdfFromJpegs([])).toThrow();
  });
});
