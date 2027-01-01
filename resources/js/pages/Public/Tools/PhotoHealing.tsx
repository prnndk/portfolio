import { Panel, Range, Segmented } from '@/components/doc-trace/fields';
import { ToolShell } from '@/components/doc-trace/tool-shell';
import { FileDrop } from '@/components/file-drop';
import { JobProgress } from '@/components/job-progress';
import { SendTo } from '@/components/tool-send';
import { Button } from '@/components/ui/button';
import { useWorkerJob } from '@/hooks/use-worker-job';
import type { AiJob, AiResult } from '@/lib/ai/ai.worker';
import aiWorkerUrl from '@/lib/ai/ai.worker?worker&url';
import type { Box } from '@/lib/ai/regions';
import { IMAGE_ACCEPT, baseName, canvasBlob, decodeForEditing } from '@/lib/image-io';
import { downloadBlob } from '@/lib/pdf-utils';
import { useHandoff } from '@/lib/tool-handoff';
import { Download, Eraser, Undo2, WandSparkles } from 'lucide-react';
import { type KeyboardEvent, type PointerEvent, useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

const MAX_UNDO = 10;

interface Patch {
    x: number;
    y: number;
    image: ImageData;
}

export default function PhotoHealing() {
    const { run, stop, progress } = useWorkerJob<AiJob, AiResult>(aiWorkerUrl);
    const [file, setFile] = useState<File | null>(null);
    const [photo, setPhoto] = useState<ImageBitmap | null>(null);
    const [loading, setLoading] = useState(false);
    const [brush, setBrush] = useState(5);
    const [zoom, setZoom] = useState<'1' | '2' | '4'>('1');
    const [marks, setMarks] = useState<Box[]>([]);
    const [undo, setUndo] = useState<Patch[][]>([]);
    const [result, setResult] = useState<File | null>(null);
    const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
    const picture = useRef<HTMLCanvasElement>(null);
    const mask = useRef<HTMLCanvasElement>(null);
    const last = useRef<{ x: number; y: number } | null>(null);
    const busy = !!progress;

    const pick = useCallback(async ([next]: File[]) => {
        if (!next) return;
        setLoading(true);
        try {
            const { photo, shrunk } = await decodeForEditing(next);
            if (shrunk) toast.info(`This photo is very large. It will be worked on at ${photo.width} × ${photo.height}.`);
            setPhoto(photo);
            setFile(next);
            setMarks([]);
            setUndo([]);
            setResult(null);
        } catch (e) {
            toast.error((e as Error).message);
        } finally {
            setLoading(false);
        }
    }, []);
    const trail = useHandoff(pick);

    useEffect(() => {
        const c = picture.current;
        const m = mask.current;
        if (!photo || !c || !m) return;
        c.width = m.width = photo.width;
        c.height = m.height = photo.height;
        c.getContext('2d')!.drawImage(photo, 0, 0);

        return () => photo.close();
    }, [photo]);

    // brush size in photo pixels, so it covers the same part of the photo at every zoom
    const size = photo ? Math.max(4, (brush / 100) * Math.max(photo.width, photo.height)) : 0;

    const paint = (from: { x: number; y: number }, to: { x: number; y: number }) => {
        const ctx = mask.current!.getContext('2d')!;
        ctx.lineCap = 'round';
        ctx.lineWidth = size;
        ctx.strokeStyle = '#ef4444';
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.stroke();
        const r = size / 2 + 1;
        const x = Math.min(from.x, to.x) - r;
        const y = Math.min(from.y, to.y) - r;
        setMarks((cur) => [...cur, { x, y, w: Math.abs(from.x - to.x) + 2 * r, h: Math.abs(from.y - to.y) + 2 * r }]);
    };
    const at = (e: PointerEvent) => {
        const r = mask.current!.getBoundingClientRect();

        return { x: ((e.clientX - r.left) / r.width) * photo!.width, y: ((e.clientY - r.top) / r.height) * photo!.height };
    };
    const down = (e: PointerEvent) => {
        if (busy || e.button !== 0 || !e.isPrimary) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        last.current = at(e);
        paint(last.current, last.current);
    };
    const move = (e: PointerEvent) => {
        const p = at(e);
        setCursor(p);
        if (!last.current || !e.isPrimary) return;
        paint(last.current, p);
        last.current = p;
    };
    const key = (e: KeyboardEvent) => {
        if (busy || !photo) return;
        const p = cursor ?? { x: photo.width / 2, y: photo.height / 2 };
        const d = size / 2;
        const [dx, dy] = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }[e.key] ?? [0, 0];
        if (e.key === ' ') paint(p, p);
        else if (!dx && !dy) return;
        setCursor({ x: Math.min(photo.width, Math.max(0, p.x + dx)), y: Math.min(photo.height, Math.max(0, p.y + dy)) });
        e.preventDefault();
    };
    const clearMarks = () => {
        mask.current!.getContext('2d')!.clearRect(0, 0, mask.current!.width, mask.current!.height);
        setMarks([]);
    };

    const heal = async () => {
        const [image, maskImage] = await Promise.all([createImageBitmap(picture.current!), createImageBitmap(mask.current!)]);
        const done = await run({ task: 'heal', image, mask: maskImage, marks }, [image, maskImage]);
        if (!done || !('patches' in done)) return;
        const ctx = picture.current!.getContext('2d')!;
        const before = done.patches.map((p) => ({ x: p.x, y: p.y, image: ctx.getImageData(p.x, p.y, p.image.width, p.image.height) }));
        for (const p of done.patches) {
            ctx.drawImage(p.image, p.x, p.y);
            p.image.close();
        }
        setUndo((cur) => [...cur, before].slice(-MAX_UNDO));
        setResult(null);
        clearMarks();
    };
    const back = () => {
        const ctx = picture.current!.getContext('2d')!;
        // areas may overlap, so the last one goes back first
        for (const p of [...undo[undo.length - 1]].reverse()) ctx.putImageData(p.image, p.x, p.y);
        setUndo((cur) => cur.slice(0, -1));
        setResult(null);
    };
    const finish = async () => {
        try {
            const png = file!.type === 'image/png';
            const blob = await canvasBlob(picture.current!, png ? 'image/png' : 'image/jpeg', 0.95);
            setResult(new File([blob], `${baseName(file!)}_healed.${png ? 'png' : 'jpg'}`, { type: blob.type }));
            downloadBlob(blob, `${baseName(file!)}_healed.${png ? 'png' : 'jpg'}`);
        } catch (e) {
            toast.error((e as Error).message);
        }
    };

    return (
        <ToolShell
            title="Photo Healing"
            subtitle="Brush away scratches, spots and objects • 100% private"
            seoTitle="Remove Objects & Scratches from Photos – Free, No Upload"
            description="Brush over a scratch, spot or unwanted object and AI fills in the background. Runs in your browser, no upload, no sign-up, no watermark."
            url="/tools/photo-healing"
            icon={WandSparkles}
        >
            {!file || !photo ? (
                <FileDrop accept={IMAGE_ACCEPT} what="a photo" formats="JPG, PNG, WebP or HEIC" loading={loading} onFiles={pick} />
            ) : (
                <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
                    <div className="flex min-w-0 flex-col gap-4">
                        <div className="max-h-[75vh] overflow-auto rounded-2xl border border-border bg-muted/40">
                            <div
                                className="relative mx-auto"
                                style={{
                                    aspectRatio: photo.width / photo.height,
                                    width: `calc(min(100%, 75vh * ${photo.width / photo.height}) * ${zoom})`,
                                }}
                            >
                                <canvas ref={picture} className="absolute inset-0 h-full w-full" />
                                <canvas
                                    ref={mask}
                                    tabIndex={0}
                                    role="application"
                                    aria-label="Photo. Brush over what should disappear. With the keyboard: arrow keys move the brush, Space paints."
                                    // one finger paints, two fingers scroll and zoom
                                    className="absolute inset-0 h-full w-full cursor-none touch-pinch-zoom opacity-55 focus-visible:outline-2 focus-visible:outline-primary"
                                    onPointerDown={down}
                                    onPointerMove={move}
                                    onPointerUp={() => (last.current = null)}
                                    onPointerCancel={() => (last.current = null)}
                                    onPointerLeave={() => setCursor(null)}
                                    onKeyDown={key}
                                />
                                {cursor && !busy && (
                                    <div
                                        className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.6)]"
                                        style={{
                                            left: `${(cursor.x / photo.width) * 100}%`,
                                            top: `${(cursor.y / photo.height) * 100}%`,
                                            width: `${(size / photo.width) * 100}%`,
                                            aspectRatio: 1,
                                        }}
                                    />
                                )}
                            </div>
                        </div>
                        {progress && <JobProgress label={progress.label ?? 'Starting'} fraction={progress.fraction} onStop={stop} />}
                        {result && (
                            <SendTo
                                kind="image"
                                current="/tools/photo-healing"
                                trail={trail}
                                inputSize={file.size}
                                output={{ label: 'Healed', size: result.size }}
                                getFiles={() => [result]}
                            />
                        )}
                    </div>
                    <div className="flex flex-col gap-4">
                        <fieldset disabled={busy} className="contents">
                            <Panel title="Brush">
                                <Range label="Size" value={brush} min={0.5} max={20} step={0.5} unit="%" onChange={setBrush} />
                                <Segmented
                                    value={zoom}
                                    onChange={setZoom}
                                    options={[
                                        { value: '1', label: 'Fit' },
                                        { value: '2', label: '2x' },
                                        { value: '4', label: '4x' },
                                    ]}
                                />
                                <p className="text-xs text-muted-foreground">
                                    Cover the whole object without gaps, and a little around it, shadow included. Small areas give the best result.
                                </p>
                            </Panel>
                            <Button size="lg" onClick={heal} disabled={!marks.length}>
                                <WandSparkles className="mr-2 h-5 w-5" />
                                Heal marked areas
                            </Button>
                            <div className="grid grid-cols-2 gap-2">
                                <Button variant="outline" onClick={clearMarks} disabled={!marks.length}>
                                    <Eraser className="mr-2 h-4 w-4" />
                                    Clear marks
                                </Button>
                                <Button variant="outline" onClick={back} disabled={!undo.length}>
                                    <Undo2 className="mr-2 h-4 w-4" />
                                    Undo
                                </Button>
                            </div>
                            <Button size="lg" variant={undo.length ? 'default' : 'outline'} onClick={finish} disabled={!undo.length}>
                                <Download className="mr-2 h-5 w-5" />
                                Download photo
                            </Button>
                            <Button variant="ghost" onClick={() => setPhoto(null)}>
                                Choose another photo
                            </Button>
                        </fieldset>
                        <p className="text-xs text-muted-foreground">
                            The first heal downloads the AI (about 45 MB). Later ones take a few seconds, or up to half a minute without a graphics
                            card.
                        </p>
                    </div>
                </div>
            )}
        </ToolShell>
    );
}
