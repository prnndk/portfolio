import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import { geometry } from './doc-trace/geometry';

export type NumberFormat = 'n' | 'n-of-total' | 'page-n';

export interface PageNumberOptions {
    vertical: 'top' | 'bottom';
    align: 'left' | 'center' | 'right';
    format: NumberFormat;
    /** Font size in points. */
    size: number;
    /** Pages before this one stay unnumbered, e.g. 2 skips a cover. */
    firstPage: number;
    /** Number printed on `firstPage`. */
    startAt: number;
}

export function pageLabel(format: NumberFormat, n: number, last: number): string {
    if (format === 'n-of-total') return `${n} / ${last}`;

    return format === 'page-n' ? `Page ${n}` : String(n);
}

/** Draws the numbers as real text, upright on the visible page even when the page is rotated or cropped. */
export async function addPageNumbers(bytes: ArrayBuffer | Uint8Array, o: PageNumberOptions): Promise<Uint8Array> {
    const doc = await PDFDocument.load(bytes);
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const pages = doc.getPages();
    const last = o.startAt + pages.length - o.firstPage;
    const margin = 28;

    pages.slice(o.firstPage - 1).forEach((page, i) => {
        const { VW, VH, R, map } = geometry(page);
        const text = pageLabel(o.format, o.startAt + i, last);
        const width = font.widthOfTextAtSize(text, o.size);
        const vx = o.align === 'left' ? margin : o.align === 'right' ? VW - margin - width : (VW - width) / 2;
        const vy = o.vertical === 'bottom' ? margin : VH - margin - o.size * 0.72;
        const [x, y] = map(vx, vy);
        page.drawText(text, { x, y, size: o.size, font, color: rgb(0.2, 0.2, 0.2), rotate: degrees(R) });
    });

    return doc.save();
}
