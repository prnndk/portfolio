/** Accept map for tools that take photos, HEIC included. */
export const IMAGE_ACCEPT = { 'image/jpeg': [], 'image/png': [], 'image/webp': [], 'image/heic': ['.heic'], 'image/heif': ['.heif'] };

export const isHeic = (file: File) => /\.(heic|heif)$/i.test(file.name) || /hei[cf]/i.test(file.type);

export const baseName = (file: File) => file.name.replace(/\.[^.]+$/, '');

/** The `csp` build decodes without eval, which the site's CSP forbids. */
export async function heicToJpeg(file: File, quality = 0.95): Promise<Blob> {
    const { heicTo } = await import('heic-to/csp');

    return heicTo({ blob: file, type: 'image/jpeg', quality });
}

/** Decodes a photo upright (EXIF rotation applied), HEIC included. */
export async function decodeImage(file: File): Promise<ImageBitmap> {
    return createImageBitmap(isHeic(file) ? await heicToJpeg(file) : file);
}

export function canvasBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
    return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Could not export the picture.'))), type, quality));
}
