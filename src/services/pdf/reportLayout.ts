/**
 * Page layout for a printed report, as pure logic: text blocks in, pages of
 * positioned lines out. A turn (what was said plus the recommendation) is
 * kept on one page whenever it fits on a page at all.
 */
export type LineStyle = "title" | "meta" | "label" | "body" | "notice";

export interface ReportBlock {
  /** Lines of a block stay together when they fit on one page. */
  keepTogether: boolean;
  parts: Array<{ style: LineStyle; text: string }>;
}

export interface PlacedLine {
  style: LineStyle;
  text: string;
  x: number;
  y: number;
}

export interface PageGeometry {
  width: number;
  height: number;
  marginX: number;
  top: number;
  bottom: number;
}

/** A4 at 150 dots per inch. */
export const A4_PAGE: PageGeometry = { width: 1240, height: 1754, marginX: 100, top: 170, bottom: 150 };

export const FONT_SIZE: Record<LineStyle, number> = {
  title: 40,
  meta: 22,
  label: 18,
  body: 24,
  notice: 20,
};
const LINE_HEIGHT = 1.45;
const BLOCK_GAP = 26;

export type Measure = (text: string, style: LineStyle) => number;

const CJK = /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/;

/** Break into pieces that may wrap: words for Latin text, single characters for Chinese. */
function tokens(text: string): string[] {
  const out: string[] = [];
  let word = "";
  for (const char of Array.from(text)) {
    if (CJK.test(char)) {
      if (word) out.push(word);
      word = "";
      out.push(char);
    } else if (char === " ") {
      out.push(`${word} `);
      word = "";
    } else {
      word += char;
    }
  }
  if (word) out.push(word);
  return out;
}

export function wrapText(text: string, style: LineStyle, maxWidth: number, measure: Measure): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const token of tokens(paragraph)) {
      if (line && measure((line + token).trimEnd(), style) > maxWidth) {
        lines.push(line.trimEnd());
        line = token.trimStart();
      } else {
        line += token;
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

export function layoutReport(
  blocks: ReportBlock[],
  measure: Measure,
  page: PageGeometry = A4_PAGE,
): PlacedLine[][] {
  const maxWidth = page.width - page.marginX * 2;
  const usable = page.height - page.top - page.bottom;
  const pages: PlacedLine[][] = [[]];
  let y = page.top;

  const newPage = () => {
    pages.push([]);
    y = page.top;
  };

  for (const block of blocks) {
    const lines = block.parts.flatMap((part) =>
      wrapText(part.text, part.style, maxWidth, measure).map((text) => ({ style: part.style, text })),
    );
    const height = lines.reduce((sum, line) => sum + FONT_SIZE[line.style] * LINE_HEIGHT, 0);
    const startedPage = y === page.top;
    if (block.keepTogether && !startedPage && y + height > page.height - page.bottom && height <= usable) {
      newPage();
    }
    for (const line of lines) {
      const lineHeight = FONT_SIZE[line.style] * LINE_HEIGHT;
      if (y + lineHeight > page.height - page.bottom) {
        newPage();
      }
      pages[pages.length - 1].push({ ...line, x: page.marginX, y: y + FONT_SIZE[line.style] });
      y += lineHeight;
    }
    y += BLOCK_GAP;
  }
  return pages;
}
