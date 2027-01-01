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

/** Phones silently draw nothing on a canvas above 4096 x 4096 pixels. */
export const maxPixels = () => (matchMedia('(pointer: coarse)').matches ? 4096 * 4096 : 36_000_000);

/** Decodes a photo and, when it is larger than this device can edit, makes it smaller. */
export async function decodeForEditing(file: File): Promise<{ photo: ImageBitmap; shrunk: boolean }> {
    const photo = await decodeImage(file).catch(() => {
        throw new Error('This picture could not be read.');
    });
    const k = Math.sqrt(maxPixels() / (photo.width * photo.height));
    if (k >= 1) return { photo, shrunk: false };
    const small = await createImageBitmap(photo, {
        resizeWidth: Math.floor(photo.width * k),
        resizeHeight: Math.floor(photo.height * k),
        resizeQuality: 'high',
    });
    photo.close();

    return { photo: small, shrunk: true };
}
