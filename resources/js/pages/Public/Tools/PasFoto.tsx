import { Field, Panel, Range, Segmented } from '@/components/doc-trace/fields';
import { ToolShell } from '@/components/doc-trace/tool-shell';
import { Button } from '@/components/ui/button';
import { IMAGE_ACCEPT, baseName, canvasBlob, decodeImage } from '@/lib/image-io';
import { PHOTO_SIZES, type Paper, type PhotoSize, cropRect, sheetLayout } from '@/lib/pas-foto';
import { downloadBlob } from '@/lib/pdf-utils';
import { useHandoff } from '@/lib/tool-handoff';
import { Contact, Download, Loader2, Printer, Upload } from 'lucide-react';
import { PDFDocument, rgb } from 'pdf-lib';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useDropzone } from 'react-dropzone';
import { toast } from 'sonner';

const DPI = 300;
const px = (mm: number) => Math.round((mm / 25.4) * DPI);
const pt = (mm: number) => (mm / 25.4) * 72;

export default function PasFoto() {
    const [file, setFile] = useState<File | null>(null);
    const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
    const [size, setSize] = useState<PhotoSize>('3x4');
    const [paper, setPaper] = useState<Paper>('4R');
    const [zoom, setZoom] = useState(1);
    const [pos, setPos] = useState({ x: 0.5, y: 0.2 });
    const [busy, setBusy] = useState(false);
    const canvas = useRef<HTMLCanvasElement>(null);

    const onFiles = useCallback(async ([f]: File[]) => {
        if (!f) return;
        setBusy(true);
        try {
            setBitmap(await decodeImage(f));
            setFile(f);
            setZoom(1);
            setPos({ x: 0.5, y: 0.2 });
        } catch {
            toast.error('This picture could not be read.');
        } finally {
            setBusy(false);
        }
    }, []);
    const { getRootProps, getInputProps, isDragActive } = useDropzone({ onDrop: onFiles, accept: IMAGE_ACCEPT, multiple: false, disabled: busy });
    useHandoff(onFiles);

    const { w, h } = PHOTO_SIZES[size];
    const crop = bitmap && cropRect(bitmap.width, bitmap.height, w / h, zoom, pos.x, pos.y);
    const sheet = sheetLayout(paper, size);

    // the preview canvas is the 300 dpi photo itself, so what is shown is what is saved
    useEffect(() => {
        const c = canvas.current;
        if (!c || !bitmap) return;
        const r = cropRect(bitmap.width, bitmap.height, w / h, zoom, pos.x, pos.y);
        c.width = px(w);
        c.height = px(h);
        const ctx = c.getContext('2d')!;
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(bitmap, r.x, r.y, r.w, r.h, 0, 0, c.width, c.height);
    }, [bitmap, w, h, zoom, pos]);

    const drag = (e: React.PointerEvent<HTMLCanvasElement>) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId) || !bitmap || !crop) return;
        const perPx = crop.w / e.currentTarget.clientWidth;
        const slide = (at: number, moved: number, room: number) => (room < 1 ? at : Math.min(1, Math.max(0, at - (moved * perPx) / room)));
        const { movementX, movementY } = e;
        setPos((p) => ({ x: slide(p.x, movementX, bitmap.width - crop.w), y: slide(p.y, movementY, bitmap.height - crop.h) }));
    };

    const save = async (kind: 'photo' | 'sheet') => {
        if (!canvas.current || !file) return;
        setBusy(true);
        try {
            const photo = await canvasBlob(canvas.current, 'image/jpeg', 0.95);
            if (kind === 'photo') return downloadBlob(photo, `${baseName(file)}_${size}.jpg`);
            const doc = await PDFDocument.create();
            const image = await doc.embedJpg(await photo.arrayBuffer());
            const page = doc.addPage([pt(sheet.pw), pt(sheet.ph)]);
            for (const s of sheet.spots) {
                const box = { x: pt(s.x), y: pt(sheet.ph - s.y - sheet.h), width: pt(sheet.w), height: pt(sheet.h) };
                page.drawImage(image, box);
                page.drawRectangle({ ...box, borderWidth: 0.25, borderColor: rgb(0.75, 0.75, 0.75) }); // cutting line
            }
            downloadBlob(await doc.save(), `${baseName(file)}_${size}_${paper}.pdf`);
        } catch (e) {
            toast.error('The file could not be created.');
            console.error(e);
        } finally {
            setBusy(false);
        }
    };

    return (
        <ToolShell
            title="Pas Foto Maker"
            subtitle="2x3, 3x4 and 4x6 cm, ready to print • 100% private"
            seoTitle="Pas Foto Online 2x3, 3x4, 4x6 – Free ID Photo Maker"
            description="Make a pas foto in 2x3, 3x4 or 4x6 cm and a print sheet for 4R or A4 paper in your browser. Crop, zoom and download. Your photo is never uploaded."
            url="/tools/pas-foto"
            icon={Contact}
        >
            {!bitmap || !file ? (
                <div
                    {...getRootProps()}
                    className={`flex min-h-[16rem] cursor-pointer flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed px-6 text-center transition-colors ${isDragActive ? 'border-primary bg-primary/10' : 'border-border bg-muted/30 hover:border-primary/50 hover:bg-primary/5'}`}
                >
                    <input {...getInputProps()} />
                    {busy ? <Loader2 className="h-10 w-10 animate-spin text-primary" /> : <Upload className="h-10 w-10 text-primary" />}
                    <div>
                        <h2 className="text-lg font-semibold">Drag & drop a portrait photo here</h2>
                        <p className="text-sm text-muted-foreground">JPG, PNG, WebP or HEIC. It never leaves your device.</p>
                    </div>
                </div>
            ) : (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                    <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-muted/30 p-6">
                        <canvas
                            ref={canvas}
                            role="img"
                            aria-label={`Preview of the ${size} photo`}
                            className="max-h-[60vh] w-auto max-w-full cursor-move touch-none rounded border border-border bg-white"
                            onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
                            onPointerMove={drag}
                        />
                        <p className="text-xs text-muted-foreground">Drag the photo to move it.</p>
                        {crop && crop.w < px(w) * 0.6 && (
                            <p role="status" className="text-center text-xs text-amber-600 dark:text-amber-400">
                                This part of the photo has few pixels and may print blurry. Zoom out or use a larger photo.
                            </p>
                        )}
                    </div>

                    <div className="flex flex-col gap-4">
                        <Panel
                            title="Photo"
                            aside={
                                <Button variant="outline" size="sm" onClick={() => setBitmap(null)} disabled={busy}>
                                    New photo
                                </Button>
                            }
                        >
                            <Field label="Size (cm)">
                                <Segmented
                                    value={size}
                                    onChange={setSize}
                                    options={(Object.keys(PHOTO_SIZES) as PhotoSize[]).map((value) => ({ value, label: value.replace('x', ' × ') }))}
                                />
                            </Field>
                            <Range label="Zoom" value={zoom} min={1} max={4} step={0.1} unit="×" onChange={setZoom} />
                            <Range
                                label="Left / right"
                                value={Math.round(pos.x * 100)}
                                min={0}
                                max={100}
                                unit="%"
                                onChange={(v) => setPos((p) => ({ ...p, x: v / 100 }))}
                            />
                            <Range
                                label="Up / down"
                                value={Math.round(pos.y * 100)}
                                min={0}
                                max={100}
                                unit="%"
                                onChange={(v) => setPos((p) => ({ ...p, y: v / 100 }))}
                            />
                            <Button variant="outline" onClick={() => save('photo')} disabled={busy}>
                                <Download className="mr-2 h-4 w-4" />
                                Download one photo (JPG)
                            </Button>
                        </Panel>
                        <Panel title="Print sheet">
                            <Segmented
                                value={paper}
                                onChange={setPaper}
                                options={[
                                    { value: '4R', label: '4R (10 × 15 cm)' },
                                    { value: 'A4', label: 'A4' },
                                ]}
                            />
                            <p className="text-sm text-muted-foreground">
                                {sheet.spots.length} photos per sheet with cutting lines. Print at 100% / actual size, not “fit to page”.
                            </p>
                            <Button onClick={() => save('sheet')} disabled={busy}>
                                <Printer className="mr-2 h-4 w-4" />
                                Download print sheet (PDF)
                            </Button>
                        </Panel>
                    </div>
                </div>
            )}
        </ToolShell>
    );
}
