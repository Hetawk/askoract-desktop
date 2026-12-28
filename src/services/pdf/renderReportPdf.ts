import { buildPdfFromJpegs, type PdfPageImage } from "./pdfDocument";
import {
  A4_PAGE,
  FONT_SIZE,
  layoutReport,
  type LineStyle,
  type ReportBlock,
} from "./reportLayout";

export interface PageFurniture {
  /** Top left of every page, for example the clinic name. */
  header: string;
  /** Top right of every page, for example the report title and date. */
  headerRight: string;
  /** Bottom left of every page: software version and the research notice. */
  footer: string;
  /** Bottom right, with {page} and {pages} filled in. */
  pageLabel: (page: number, pages: number) => string;
}

const FAMILY = '"Inter", "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif';
const COLOR: Record<LineStyle, string> = {
  title: "#0f172a",
  meta: "#475569",
  label: "#155e75",
  body: "#0f172a",
  notice: "#334155",
};

function font(style: LineStyle): string {
  const weight = style === "title" || style === "label" ? "700" : "400";
  return `${weight} ${FONT_SIZE[style]}px ${FAMILY}`;
}

function jpegBytes(canvas: HTMLCanvasElement): Uint8Array {
  const base64 = canvas.toDataURL("image/jpeg", 0.85).split(",")[1] ?? "";
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

/** Draw the report on canvases with the system fonts and wrap the pages in a PDF. */
export function renderReportPdf(blocks: ReportBlock[], furniture: PageFurniture): Uint8Array {
  const canvas = document.createElement("canvas");
  canvas.width = A4_PAGE.width;
  canvas.height = A4_PAGE.height;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("canvas_unavailable");
  }
  const measure = (text: string, style: LineStyle) => {
    context.font = font(style);
    return context.measureText(text).width;
  };
  const pages = layoutReport(blocks, measure);
  const images: PdfPageImage[] = pages.map((lines, index) => {
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.textBaseline = "alphabetic";

    // Header and footer rules, the same on every page.
    context.strokeStyle = "#cbd5e1";
    context.lineWidth = 2;
    for (const ruleY of [118, A4_PAGE.height - 112]) {
      context.beginPath();
      context.moveTo(A4_PAGE.marginX, ruleY);
      context.lineTo(A4_PAGE.width - A4_PAGE.marginX, ruleY);
      context.stroke();
    }
    context.font = `700 22px ${FAMILY}`;
    context.fillStyle = "#0f172a";
    context.textAlign = "left";
    context.fillText(furniture.header, A4_PAGE.marginX, 96);
    context.font = `400 18px ${FAMILY}`;
    context.fillStyle = "#475569";
    context.textAlign = "right";
    context.fillText(furniture.headerRight, A4_PAGE.width - A4_PAGE.marginX, 96);
    context.fillText(furniture.pageLabel(index + 1, pages.length), A4_PAGE.width - A4_PAGE.marginX, A4_PAGE.height - 70);
    context.textAlign = "left";
    context.fillText(furniture.footer, A4_PAGE.marginX, A4_PAGE.height - 70, A4_PAGE.width - A4_PAGE.marginX * 2 - 160);

    for (const line of lines) {
      context.font = font(line.style);
      context.fillStyle = COLOR[line.style];
      context.fillText(line.style === "label" ? line.text.toUpperCase() : line.text, line.x, line.y);
    }
    return { jpeg: jpegBytes(canvas), width: canvas.width, height: canvas.height };
  });
  return buildPdfFromJpegs(images);
}
