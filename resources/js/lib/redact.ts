import { PDFDocument } from 'pdf-lib';
import { writeTraceMeta } from './doc-trace/image-meta';
import { type PdfjsDoc, openPdf, pageText, renderPage } from './doc-trace/pdf-render';
import { writeInfo } from './doc-trace/pdf-watermark';
import { embedDurable, pageMarker } from './doc-trace/robust-watermark';
import { canvasBlob } from './image-io';
import { freezePdf } from './pdf-password';
import { type Rect, type TextPiece, findInPieces } from './redact-text';

/** Position and size as fractions of the visible page. */
export interface RedactBox extends Rect {
    id: string;
    page: number;
}

const DPI = 200;
// phones refuse larger canvases (iOS Safari stops at 16.7 MP)
const MAX_PIXELS = 16_000_000;

const NOT_SAFE = 'The safety check failed, so no file was created. Please try again.';

/** Reads the finished file back: every covered spot must be solid black, otherwise nothing is handed out. */
function assertBlack(canvas: HTMLCanvasElement, boxes: Rect[]) {
    const ctx = canvas.getContext('2d')!;
    for (const b of boxes) {
        // the outermost pixels blend with their surroundings when the page is drawn at another size
        const inset = (from: number, size: number, full: number) => {
            const a = Math.ceil(from * full) + 2;
            const z = Math.floor((from + size) * full) - 2;

            return z > a ? [a, z - a] : [Math.min(full - 1, Math.floor((from + size / 2) * full)), 1];
        };
        const [x, w] = inset(b.x, b.w, canvas.width);
        const [y, h] = inset(b.y, b.h, canvas.height);
        const { data } = ctx.getImageData(x, y, w, h);
        for (let i = 0; i < data.length; i += 4) {
            // JPEG and privacy browsers shift colours by a few steps
            if (data[i] > 48 || data[i + 1] > 48 || data[i + 2] > 48 || data[i + 3] < 250) throw new Error(NOT_SAFE);
        }
    }
}

function blackOut(canvas: HTMLCanvasElement, boxes: Rect[]) {
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#000';
    for (const b of boxes) {
        // rounded outwards so no half-covered pixel row stays readable
        const x = Math.floor(b.x * canvas.width) - 1;
        const y = Math.floor(b.y * canvas.height) - 1;
        ctx.fillRect(x, y, Math.ceil((b.x + b.w) * canvas.width) + 1 - x, Math.ceil((b.y + b.h) * canvas.height) + 1 - y);
    }
}

/**
 * Every page is rebuilt as a picture in a new file, not only the pages with boxes: links, bookmarks and form fields on an
 * untouched page can point at a redacted one and would carry its original text along. The file is locked against editing,
 * then reopened and checked. `code` is the record number of a registered file.
 */
export async function redactPdf(doc: PdfjsDoc, boxes: RedactBox[], onProgress: (page: number) => void, code?: string): Promise<Uint8Array> {
    const out = await PDFDocument.create();
    const marker = code ? pageMarker(code) : null;
    for (let n = 1; n <= doc.numPages; n++) {
        onProgress(n);
        const { width, height } = (await doc.getPage(n)).getViewport({ scale: 1 });
        const canvas = await renderPage(doc, n, Math.min(DPI / 72, Math.sqrt(MAX_PIXELS / (width * height))));
        await marker?.mark(canvas); // before the boxes, so they stay pure black
        blackOut(
            canvas,
            boxes.filter((b) => b.page === n),
        );
        const image = await out.embedJpg(await (await canvasBlob(canvas, 'image/jpeg', 0.88)).arrayBuffer());
        out.addPage([width, height]).drawImage(image, { x: 0, y: 0, width, height });
        canvas.width = canvas.height = 0; // frees the memory right away on long documents
    }
    writeInfo(out, code);
    const bytes = await freezePdf(await out.save());

    const check = await openPdf(bytes.slice().buffer);
    if (check.numPages !== doc.numPages) throw new Error(NOT_SAFE);
    for (let n = 1; n <= check.numPages; n++) {
        if ((await pageText(check, n)).trim()) throw new Error(NOT_SAFE);
        const mine = boxes.filter((b) => b.page === n);
        if (mine.length) assertBlack(await renderPage(check, n, 2), mine);
    }

    return bytes;
}

/** New pixels, no metadata: the original EXIF thumbnail would still show the covered area. */
export async function redactImage(bitmap: ImageBitmap, boxes: RedactBox[], type: 'image/png' | 'image/jpeg', code?: string): Promise<Uint8Array> {
    const k = Math.min(1, Math.sqrt(MAX_PIXELS / (bitmap.width * bitmap.height)));
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(bitmap.width * k);
    canvas.height = Math.floor(bitmap.height * k);
    const ctx = canvas.getContext('2d')!;
    if (type === 'image/jpeg') {
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    if (code) await embedDurable(canvas, code);
    blackOut(canvas, boxes);

    const plain = new Uint8Array(await (await canvasBlob(canvas, type, 0.93)).arrayBuffer());
    const bytes = code ? writeTraceMeta(plain, code) : plain;

    const check = await createImageBitmap(new Blob([bytes as BlobPart], { type }));
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(check, 0, 0);
    assertBlack(canvas, boxes);

    return bytes;
}

/** Boxes for a word or number on all pages. `hasText` is false for scans, where there is nothing to search. */
export async function findText(doc: PdfjsDoc, term: string): Promise<{ boxes: RedactBox[]; hasText: boolean }> {
    const ctx = document.createElement('canvas').getContext('2d')!;
    ctx.font = '20px Helvetica, Arial, sans-serif';
    const boxes: RedactBox[] = [];
    let hasText = false;
    for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n);
        const view = page.getViewport({ scale: 1 });
        const pieces: TextPiece[] = [];
        for (const item of (await page.getTextContent()).items) {
            if (!('str' in item) || !item.str) continue;
            const [a, b, c, d, e, f] = item.transform as number[];
            const [x, y] = view.convertToViewportPoint(e, f);
            const len = Math.hypot(a, b) || 1;
            const [x2, y2] = view.convertToViewportPoint(e + (a / len) * item.width, f + (b / len) * item.width);
            const [x3, y3] = view.convertToViewportPoint(e + c, f + d);
            pieces.push({ str: item.str, x, y, along: [x2 - x, y2 - y], up: [x3 - x, y3 - y] });
        }
        hasText ||= pieces.some((p) => p.str.trim());
        for (const r of findInPieces(pieces, term, (s) => ctx.measureText(s).width)) {
            boxes.push({ id: crypto.randomUUID(), page: n, x: r.x / view.width, y: r.y / view.height, w: r.w / view.width, h: r.h / view.height });
        }
    }

    return { boxes, hasText };
}
