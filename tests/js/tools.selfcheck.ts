// Run: npm run test:tools   (bundles with esbuild, runs on Node; no browser needed)
import assert from 'node:assert/strict';
import { PDFDocument, degrees } from 'pdf-lib';
import { PermissionFlag, getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PAD, TILE, contextOf, groupBoxes, readTile, writeTile } from '../../resources/js/lib/ai/regions';
import { fitToBytes } from '../../resources/js/lib/fit-image';
import { formatTime, parseTime } from '../../resources/js/lib/media/time';
import { cropRect, sheetLayout } from '../../resources/js/lib/pas-foto';
import { type PageNumberOptions, addPageNumbers, pageLabel } from '../../resources/js/lib/pdf-page-numbers';
import { freezePdf, isLocked, lockPdf, unlockPdf } from '../../resources/js/lib/pdf-password';
import { type Crop, type Edits, NO_EDITS, adjustPixels, cropOnSource, cropTo, dragCorner, mirror, outputSize, turnRight } from '../../resources/js/lib/photo-edit';
import { wifiPayload } from '../../resources/js/lib/qr-payload';
import { findInPieces } from '../../resources/js/lib/redact-text';
import { jpegOrientation, stripMetadata } from '../../resources/js/lib/strip-metadata';

assert.equal(wifiPayload('Cafe; "5G"', 'a\\b:c,d', 'WPA', true), 'WIFI:T:WPA;S:Cafe\\; \\"5G\\";P:a\\\\b\\:c\\,d;H:true;;');
assert.equal(wifiPayload('Open', 'ignored', 'nopass', false), 'WIFI:T:nopass;S:Open;;');
assert.equal(pageLabel('n-of-total', 2, 9), '2 / 9');

// one page per rotation: every number must land at the visible bottom centre, reading left to right
const src = await PDFDocument.create();
for (const r of [0, 90, 180, 270]) src.addPage([400, 600]).setRotation(degrees(r));
const base: PageNumberOptions = { vertical: 'bottom', align: 'center', format: 'n-of-total', size: 12, firstPage: 1, startAt: 1 };

async function read(bytes: Uint8Array) {
    const doc = await getDocument({ data: bytes }).promise;
    const out = [];
    for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const view = page.getViewport({ scale: 1 });
        const item = (await page.getTextContent()).items.find((t) => 'str' in t && t.str.trim());
        if (!item || !('str' in item)) {
            out.push(null);
            continue;
        }
        const [a, b, , , e, f] = item.transform;
        const [x, y] = view.convertToViewportPoint(e, f);
        const [x2, y2] = view.convertToViewportPoint(e + a, f + b);
        out.push({ str: item.str, centre: x + item.width / 2 - view.width / 2, fromBottom: view.height - y, dx: x2 - x, dy: y2 - y });
    }
    return out;
}

const numbered = await read(await addPageNumbers(await src.save(), base));
numbered.forEach((t, i) => {
    assert.ok(t, `page ${i + 1} has a number`);
    assert.equal(t.str, `${i + 1} / 4`);
    assert.ok(Math.abs(t.centre) < 1 && Math.abs(t.fromBottom - 28) < 1, `page ${i + 1} position ${JSON.stringify(t)}`);
    assert.ok(t.dx > 0 && Math.abs(t.dy) < 0.01, `page ${i + 1} reads left to right`);
});

const skipped = await read(await addPageNumbers(await src.save(), { ...base, firstPage: 2, startAt: 5 }));
assert.deepEqual(
    skipped.map((t) => t?.str ?? null),
    [null, '5 / 7', '6 / 7', '7 / 7'],
);

console.log('tools self-check OK');

// ── size fitting: never over the limit, full dimensions whenever quality alone is enough
{
    const encode = async (q: number, s: number) => ({ size: Math.round(1_000_000 * q * s * s), q });
    const easy = await fitToBytes(encode, 700_000);
    assert.ok(easy && easy.scale === 1 && easy.out.size <= 700_000 && easy.out.size > 650_000, JSON.stringify(easy));
    const hard = await fitToBytes(encode, 50_000);
    assert.ok(hard && hard.scale < 1 && hard.out.size <= 50_000 && hard.out.size > 35_000, JSON.stringify(hard));
    assert.equal((await fitToBytes(encode, 5_000_000))!.out.q, 0.95);
    assert.equal(await fitToBytes(async () => ({ size: 999 }), 10), null, 'impossible limit ends instead of looping');
}

// ── metadata: private fields gone, picture data and rotation kept
{
    const bin = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
    const cat = (...p: (Uint8Array | number[])[]) => Uint8Array.from(p.flatMap((x) => [...x]));
    const seg = (m: number, d: Uint8Array) => cat([0xff, m, (d.length + 2) >> 8, (d.length + 2) & 255], d);
    const entry = (tag: number, type: number, v: number) => [tag & 255, tag >> 8, type, 0, 1, 0, 0, 0, v, 0, 0, 0];
    const tiff = cat(
        bin('II'),
        [42, 0, 8, 0, 0, 0, 3, 0],
        entry(0x112, 3, 6),
        entry(0x110, 2, 65),
        entry(0x8825, 4, 50),
        [0, 0, 0, 0],
        bin('SECRETGPS'),
    );
    const icc = seg(0xe2, bin('ICC_PROFILE\0\x01\x01profile'));
    const scan = cat(seg(0xda, new Uint8Array([1, 2, 3])), [1, 0xff, 0, 2, 0xff, 0xd0, 3]);
    const jpeg = cat(
        [0xff, 0xd8],
        seg(0xe1, cat(bin('Exif\0\0'), tiff)),
        icc,
        seg(0xfe, bin('SECRETNOTE')),
        scan,
        seg(0xc4, bin('t')),
        scan,
        [0xff, 0xd9],
        bin('SECRETVIDEO'),
    );
    assert.equal(jpegOrientation(jpeg), 6);
    assert.equal(jpegOrientation(cat([0xff, 0xd8], icc, scan)), 1);
    const r = stripMetadata(jpeg)!;
    const text = Buffer.from(r.bytes).toString('latin1');
    assert.ok(!text.includes('SECRET'), 'no private bytes left');
    assert.ok(text.includes('ICC_PROFILE') && text.split(Buffer.from(scan).toString('latin1')).length === 3, 'colour profile and both scans kept');
    assert.deepEqual(r.found, ['Camera or phone model', 'GPS location', 'Comment', 'Data hidden after the picture']);
    const again = stripMetadata(r.bytes)!;
    assert.deepEqual([...again.bytes], [...r.bytes], 'rotation flag survives and the result is stable');
    assert.equal(r.bytes[2 + 10 + 18], 6);
    assert.throws(() => stripMetadata(jpeg.subarray(0, 30)));

    const chunk = (t: string, d: Uint8Array) => cat([0, 0, 0, d.length], bin(t), d, [0, 0, 0, 0]);
    const png = cat(
        [0x89],
        bin('PNG\r\n\x1a\n'),
        chunk('IHDR', bin('h')),
        chunk('tEXt', bin('SECRET')),
        chunk('caBX', bin('SECRET')),
        chunk('IDAT', bin('px')),
        chunk('IEND', bin('')),
    );
    const cleanPng = Buffer.from(stripMetadata(png)!.bytes).toString('latin1');
    assert.ok(!cleanPng.includes('SECRET') && cleanPng.includes('IDATpx') && cleanPng.includes('IEND'));

    const part = (t: string, d: Uint8Array) => cat(bin(t), [d.length, 0, 0, 0], d, d.length % 2 ? [0] : []);
    const body = cat(
        part('VP8X', new Uint8Array([0x2c, 0, 0, 0, 0, 0, 0, 0, 0, 0])),
        part('VP8 ', bin('pixels')),
        part('EXIF', bin('SECRET')),
        part('XMP ', bin('SECRET!')),
    );
    const webp = stripMetadata(cat(bin('RIFF'), [body.length + 4, 0, 0, 0], bin('WEBP'), body))!.bytes;
    assert.ok(!Buffer.from(webp).toString('latin1').includes('SECRET'));
    assert.equal(webp[20], 0x20, 'EXIF and XMP flags cleared');
    assert.equal(webp[4], webp.length - 8, 'RIFF size matches');
    assert.equal(stripMetadata(bin('GIF89a')), null);
}

// ── pas foto
{
    for (const paper of ['4R', 'A4'] as const)
        for (const size of ['2x3', '3x4', '4x6'] as const) {
            const s = sheetLayout(paper, size);
            assert.ok(s.spots.length >= 4, `${paper} ${size}: ${s.spots.length}`);
            for (const p of s.spots) assert.ok(p.x >= 5 && p.y >= 5 && p.x + s.w <= s.pw - 5 && p.y + s.h <= s.ph - 5, 'inside the margins');
        }
    assert.deepEqual(cropRect(1000, 1000, 0.75, 1, 0.5, 0), { x: 125, y: 0, w: 750, h: 1000 });
    const c = cropRect(4000, 1000, 2 / 3, 2, 1, 1);
    assert.ok(Math.abs(c.x + c.w - 4000) < 1e-6 && Math.abs(c.y + c.h - 1000) < 1e-6 && Math.abs(c.w / c.h - 2 / 3) < 1e-9);
}

// ── redaction search: split words, spaces and case, box covers the whole match
{
    const piece = (str: string, x: number) => ({ str, x, y: 100, along: [str.length * 10, 0] as [number, number], up: [0, -10] as [number, number] });
    const len = (s: string) => s.length;
    const [hit, ...none] = findInPieces([piece('Name: Budi Santoso.', 0)], 'budi  SANTOSO', len);
    assert.equal(none.length, 0);
    assert.ok(hit.x <= 60 && hit.x + hit.w >= 180 && hit.y <= 90 && hit.y + hit.h >= 103, JSON.stringify(hit));
    assert.equal(findInPieces([piece('Bu', 0), piece('di', 20)], 'Budi', len).length, 2, 'both halves of a split word');
    assert.equal(findInPieces([piece('aa aa', 0)], 'aa', len).length, 3, 'overlapping hits are not skipped');
    assert.equal(findInPieces([piece('abc', 0)], ' ', len).length, 0);
}

// ── password: a second, independent reader must agree
{
    const doc = await PDFDocument.create();
    doc.addPage([300, 300]).drawText('Confidential');
    const plain = await doc.save();
    const locked = await lockPdf(plain, 'pä55 word');
    assert.ok(!(await isLocked(plain)) && (await isLocked(locked)));
    assert.ok(Buffer.from(locked).toString('latin1').includes('/AESV3'), 'AES-256');
    await assert.rejects(getDocument({ data: locked.slice() }).promise, { name: 'PasswordException' });
    await assert.rejects(unlockPdf(locked, 'wrong'));
    const text = async (data: Uint8Array, password?: string) => {
        const page = await (await getDocument({ data, password }).promise).getPage(1);

        return (await page.getTextContent()).items.map((i) => ('str' in i ? i.str : '')).join('');
    };
    assert.equal(await text(locked.slice(), 'pä55 word'), 'Confidential');
    assert.equal(await text(await unlockPdf(locked, 'pä55 word')), 'Confidential');
}

// ── edit lock: opens and prints freely, every kind of change refused, different key each time
{
    const doc = await PDFDocument.create();
    doc.addPage([300, 300]).drawText('Final');
    const plain = await doc.save();
    const frozen = await freezePdf(plain);
    const reader = await getDocument({ data: frozen.slice() }).promise;
    assert.equal(reader.numPages, 1, 'no password needed to read');
    const allowed = await reader.getPermissions();
    assert.ok(allowed?.has(PermissionFlag.PRINT), 'printing stays possible');
    for (const p of ['MODIFY_CONTENTS', 'COPY', 'MODIFY_ANNOTATIONS', 'FILL_INTERACTIVE_FORMS', 'ASSEMBLE'] as const)
        assert.ok(!allowed.has(PermissionFlag[p]), `${p} must be refused`);
    await assert.rejects(PDFDocument.load(frozen), 'our own editing tools refuse it too');
    await assert.rejects(unlockPdf(frozen, 'guess'));
}

console.log('image, redaction and password self-check OK');

// ── cutter times
{
    assert.equal(formatTime(75.25), '1:15.25');
    assert.equal(formatTime(59.999), '1:00.00', 'rounding carries into the minute');
    assert.equal(formatTime(3723.5), '1:02:03.50');
    assert.equal(parseTime('1:02:03.5'), 3723.5);
    assert.equal(parseTime('1:15,5'), 75.5);
    for (const bad of ['', 'abc', '1:', '1:2:3:4', '-5']) assert.equal(parseTime(bad), null, bad);
}

// ── photo editor geometry
{
    const near = (a: Crop, b: Crop) => (['x', 'y', 'w', 'h'] as const).forEach((k) => assert.ok(Math.abs(a[k] - b[k]) < 1e-9, JSON.stringify([a, b])));
    const start = { ...NO_EDITS, crop: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 } };
    near([0, 0, 0, 0].reduce((e) => turnRight(e), start as Edits).crop, start.crop);
    near(turnRight(start).crop, { x: 0.4, y: 0.1, w: 0.4, h: 0.3 });
    assert.deepEqual(outputSize(turnRight(NO_EDITS), 400, 300), { width: 300, height: 400 });
    near(mirror(mirror(turnRight(start))).crop, turnRight(start).crop);
    // a fixed shape holds in pixels and never leaves the picture, however far the corner is dragged
    for (const [sx, sy] of [
        [1, 1],
        [-1, 1],
        [1, -1],
        [-1, -1],
    ] as const) {
        for (const d of [-2, -0.1, 0.1, 2]) {
            const c = dragCorner(cropTo(1, 1.5), sx, sy, d, d, 1, 1.5);
            assert.ok(c.x > -1e-9 && c.y > -1e-9 && c.x + c.w < 1 + 1e-9 && c.y + c.h < 1 + 1e-9 && c.w > 0, JSON.stringify(c));
            assert.ok(Math.abs((c.w * 1.5) / c.h - 1) < 1e-9, 'shape kept');
        }
    }
    // what is cropped on the turned, flipped view must be the same pixels on the original
    near(cropOnSource({ x: 0, y: 0, w: 1, h: 0.5 }, 1, false, false), { x: 0, y: 0, w: 0.5, h: 1 });
    near(cropOnSource({ x: 0, y: 0, w: 1, h: 0.5 }, 3, false, false), { x: 0.5, y: 0, w: 0.5, h: 1 });
    near(cropOnSource({ x: 0, y: 0, w: 0.3, h: 0.2 }, 0, true, true), { x: 0.7, y: 0.8, w: 0.3, h: 0.2 });
    const px = new Uint8ClampedArray([200, 100, 50, 77]);
    adjustPixels(px, { ...NO_EDITS, saturation: -100 });
    assert.ok(px[0] === px[1] && px[1] === px[2] && px[3] === 77, 'grey, transparency untouched');
}

// ── AI regions: joined marks, context inside the picture, tiles that line up
{
    assert.equal(
        groupBoxes([
            { x: 0, y: 0, w: 10, h: 10 },
            { x: 30, y: 0, w: 10, h: 10 },
            { x: 5, y: 0, w: 30, h: 10 },
        ]).length,
        1,
        'a mark that links two others joins all three',
    );
    assert.deepEqual(contextOf({ x: 900, y: 700, w: 50, h: 50 }, 1000, 800), { x: 488, y: 288, w: 512, h: 512 });
    assert.deepEqual(contextOf({ x: 5, y: 5, w: 50, h: 50 }, 300, 200), { x: 0, y: 0, w: 300, h: 200 });
    const rgba = new Uint8ClampedArray(4 * 4 * 4).map((_, i) => (i % 4 === 0 ? (i / 4) * 10 : 255));
    const tile = readTile(rgba, 4, 4, 0, 0);
    const n = TILE + 2 * PAD;
    assert.ok(Math.abs(tile[PAD * n + PAD + 1] * 255 - 10) < 1e-3 && tile[0] === 0 && Math.abs(tile[n * n - 1] * 255 - 150) < 1e-3);
    const big = new Float32Array(3 * (n * 4) ** 2);
    big[PAD * 4 * n * 4 + PAD * 4] = 1; // first visible pixel, red
    assert.equal(writeTile(big, 4)[0], 255);
    assert.equal(writeTile(big, 2)[0], 64);
    assert.equal(writeTile(big, 1).length, TILE * TILE * 4);
}
