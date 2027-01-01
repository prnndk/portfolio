import { crc32 } from './doc-trace/image-meta';

export interface Stripped {
    bytes: Uint8Array;
    /** Plain names of what was removed. */
    found: string[];
}

const ascii = (b: Uint8Array, from: number, len: number) => String.fromCharCode(...b.subarray(from, from + len));

function join(parts: Uint8Array[]): Uint8Array {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
        out.set(p, at);
        at += p.length;
    }

    return out;
}

/** Reads the rotation flag and names the private fields. A damaged block is still removed, it just cannot be described. */
function readTiff(t: Uint8Array): { orientation: number; found: string[] } {
    const found: string[] = [];
    let orientation = 1;
    try {
        const dv = new DataView(t.buffer, t.byteOffset, t.byteLength);
        const le = ascii(t, 0, 2) === 'II';
        const ifd = dv.getUint32(4, le);
        const count = dv.getUint16(ifd, le);
        for (let i = 0; i < count; i++) {
            const at = ifd + 2 + i * 12;
            const tag = dv.getUint16(at, le);
            if (tag === 0x0112) orientation = dv.getUint16(at + 8, le);
            if (tag === 0x8825) found.push('GPS location');
            if (tag === 0x010f || tag === 0x0110) found.push('Camera or phone model');
            if (tag === 0x0132) found.push('Date and time');
            if (tag === 0x013b || tag === 0x8298) found.push('Author');
        }
    } catch {
        // truncated EXIF
    }

    return { orientation: orientation >= 1 && orientation <= 8 ? orientation : 1, found: found.length ? found : ['EXIF data'] };
}

/** EXIF holding nothing but the rotation flag, without which a phone photo would turn sideways. */
const orientationTiff = (o: number) => new Uint8Array([0x49, 0x49, 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, o, 0, 0, 0, 0, 0, 0, 0]);

/** Rotation flag of a JPEG, 1 (upright) when it has none. */
export function jpegOrientation(b: Uint8Array): number {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    for (let p = 2; p + 10 < b.length && b[p] === 0xff && b[p + 1] !== 0xda; p += 2 + dv.getUint16(p + 2)) {
        if (b[p + 1] === 0xe1 && ascii(b, p + 4, 5) === 'Exif\0') return readTiff(b.subarray(p + 10, p + 2 + dv.getUint16(p + 2))).orientation;
    }

    return 1;
}

function stripJpeg(b: Uint8Array): Stripped {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const kept: Uint8Array[] = [];
    const found: string[] = [];
    let orientation = 1;
    let p = 2;
    let ended = false;
    while (p + 1 < b.length) {
        if (b[p] !== 0xff) throw new Error('Damaged JPEG.');
        const m = b[p + 1];
        if (m === 0xff) {
            p++;
            continue;
        }
        if (m === 0xd9) {
            // anything after the end marker (second pictures, motion-photo video) is dropped
            if (p + 2 < b.length) found.push('Data hidden after the picture');
            ended = true;
            break;
        }
        const end = p + 2 + dv.getUint16(p + 2);
        if (end > b.length) throw new Error('Damaged JPEG.');
        const seg = b.subarray(p, end);
        if (m === 0xda) {
            let q = end;
            while (q + 1 < b.length && !(b[q] === 0xff && b[q + 1] !== 0 && b[q + 1] !== 0xff && !(b[q + 1] >= 0xd0 && b[q + 1] <= 0xd7))) q++;
            if (q + 1 >= b.length) q = b.length;
            kept.push(b.subarray(p, q));
            p = q;
            continue;
        }
        const isApp = m >= 0xe0 && m <= 0xef;
        const id = ascii(seg, 4, Math.min(12, seg.length - 4));
        const needed =
            (m === 0xe0 && id.startsWith('JFIF\0')) || (m === 0xe2 && id.startsWith('ICC_PROFILE')) || (m === 0xee && id.startsWith('Adobe'));
        if ((!isApp && m !== 0xfe) || needed) kept.push(seg);
        else if (m === 0xe1 && id.startsWith('Exif\0')) {
            const exif = readTiff(seg.subarray(10));
            orientation = exif.orientation;
            found.push(...exif.found);
        } else found.push(m === 0xfe ? 'Comment' : m === 0xe1 ? 'XMP edit history' : 'App data');
        p = end;
    }
    if (!ended && !kept.some((s) => s[1] === 0xda)) throw new Error('Damaged JPEG.');
    const head = [new Uint8Array([0xff, 0xd8])];
    if (orientation > 1) head.push(new Uint8Array([0xff, 0xe1, 0, 34, 0x45, 0x78, 0x69, 0x66, 0, 0]), orientationTiff(orientation));

    return { bytes: join([...head, ...kept, new Uint8Array([0xff, 0xd9])]), found };
}

// allow-list: an unknown chunk may carry private data, so it goes
const PNG_KEEP = new Set('IHDR PLTE IDAT IEND tRNS gAMA cHRM sRGB iCCP sBIT bKGD pHYs hIST sPLT cICP mDCV cLLI acTL fcTL fdAT'.split(' '));

function stripPng(b: Uint8Array): Stripped {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const kept: Uint8Array[] = [b.subarray(0, 8)];
    const found: string[] = [];
    let p = 8;
    for (; p + 12 <= b.length; ) {
        const end = p + 12 + dv.getUint32(p);
        if (end > b.length) throw new Error('Damaged PNG.');
        const type = ascii(b, p + 4, 4);
        if (PNG_KEEP.has(type)) kept.push(b.subarray(p, end));
        else if (type === 'eXIf') {
            const exif = readTiff(b.subarray(p + 8, end - 4));
            found.push(...exif.found);
            if (exif.orientation > 1) {
                const chunk = new Uint8Array(38);
                new DataView(chunk.buffer).setUint32(0, 26);
                chunk.set([0x65, 0x58, 0x49, 0x66], 4);
                chunk.set(orientationTiff(exif.orientation), 8);
                new DataView(chunk.buffer).setUint32(34, crc32(chunk.subarray(4, 34)));
                kept.push(chunk);
            }
        } else found.push(type === 'tIME' ? 'Date and time' : /^[tzi][TE]X[tT]$/i.test(type) ? 'Text notes' : 'App data');
        p = end;
        if (type === 'IEND') break;
    }
    if (p < b.length) found.push('Data hidden after the picture');

    return { bytes: join(kept), found };
}

function stripWebp(b: Uint8Array): Stripped {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const kept: Uint8Array[] = [];
    const found: string[] = [];
    let vp8x: Uint8Array | null = null;
    for (let p = 12; p + 8 <= b.length; ) {
        const len = dv.getUint32(p + 4, true);
        const end = Math.min(b.length, p + 8 + len + (len & 1));
        if (p + 8 + len > b.length) throw new Error('Damaged WebP.');
        const type = ascii(b, p, 4);
        if (type === 'VP8X') kept.push((vp8x = b.slice(p, end)));
        else if (['VP8 ', 'VP8L', 'ALPH', 'ANIM', 'ANMF', 'ICCP'].includes(type)) kept.push(b.subarray(p, end));
        else if (type === 'EXIF') {
            const raw = b.subarray(p + 8, p + 8 + len);
            const exif = readTiff(ascii(raw, 0, 4) === 'Exif' ? raw.subarray(6) : raw);
            found.push(...exif.found);
            if (exif.orientation > 1) kept.push(join([new Uint8Array([0x45, 0x58, 0x49, 0x46, 26, 0, 0, 0]), orientationTiff(exif.orientation)]));
        } else found.push(type === 'XMP ' ? 'XMP edit history' : 'App data');
        p = end;
    }
    // header flags must match the chunks that are left: 0x08 EXIF, 0x04 XMP
    if (vp8x) vp8x[8] = (vp8x[8] & ~0x0c) | (kept.some((c) => ascii(c, 0, 4) === 'EXIF') ? 0x08 : 0);
    const body = join(kept);
    const head = b.slice(0, 12);
    new DataView(head.buffer).setUint32(4, body.length + 4, true);

    return { bytes: join([head, body]), found };
}

/** Removes metadata without touching the pixels. Returns null for formats it does not know. */
export function stripMetadata(b: Uint8Array): Stripped | null {
    const run = b[0] === 0xff && b[1] === 0xd8 ? stripJpeg : ascii(b, 1, 3) === 'PNG' ? stripPng : ascii(b, 8, 4) === 'WEBP' ? stripWebp : null;
    if (!run) return null;
    const r = run(b);

    return { bytes: r.bytes, found: [...new Set(r.found)] };
}
