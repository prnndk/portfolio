import { Field, Panel, Range, Segmented, inputCls } from '@/components/doc-trace/fields';
import { ToolShell } from '@/components/doc-trace/tool-shell';
import { FileDrop } from '@/components/file-drop';
import { SendTo } from '@/components/tool-send';
import { Button } from '@/components/ui/button';
import { IMAGE_ACCEPT, baseName, canvasBlob, decodeForEditing, maxPixels } from '@/lib/image-io';
import { downloadBlob } from '@/lib/pdf-utils';
import {
    type Edits,
    FULL,
    NO_EDITS,
    type TextItem,
    cropTo,
    dragCorner,
    mirror,
    moveCrop,
    outputSize,
    renderEdits,
    turnRight,
} from '@/lib/photo-edit';
import { useHandoff } from '@/lib/tool-handoff';
import { cn } from '@/lib/utils';
import { Download, FlipHorizontal2, Loader2, Plus, Redo2, RotateCw, SlidersHorizontal, Trash2, Undo2 } from 'lucide-react';
import { type KeyboardEvent, type PointerEvent, useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

const PREVIEW = 1400;
const RATIOS = { free: null, '1:1': 1, '4:5': 4 / 5, '3:2': 3 / 2, '16:9': 16 / 9 } as const;
const CORNERS = [
    { x: -1, y: -1, name: 'top left', cls: 'top-0 left-0 cursor-nwse-resize' },
    { x: 1, y: -1, name: 'top right', cls: 'top-0 left-full cursor-nesw-resize' },
    { x: -1, y: 1, name: 'bottom left', cls: 'top-full left-0 cursor-nesw-resize' },
    { x: 1, y: 1, name: 'bottom right', cls: 'top-full left-full cursor-nwse-resize' },
] as const;
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] };

/** Steps back and forward; quick changes of the same kind, such as dragging a slider, count as one step. */
function useEdits() {
    const [history, setHistory] = useState<{ list: Edits[]; at: number }>({ list: [NO_EDITS], at: 0 });
    const group = useRef({ kind: '', time: 0 });
    const set = useCallback((kind: string, next: (e: Edits) => Edits) => {
        const same = group.current.kind === kind && Date.now() - group.current.time < 800;
        group.current = { kind, time: Date.now() };
        setHistory(({ list, at }) => {
            const kept = list.slice(0, same && at > 0 ? at : at + 1);

            return { list: [...kept, next(list[at])], at: kept.length };
        });
    }, []);
    const go = (by: 1 | -1) => {
        group.current.kind = '';
        setHistory(({ list, at }) => ({ list, at: Math.min(list.length - 1, Math.max(0, at + by)) }));
    };
    const reset = useCallback(() => setHistory({ list: [NO_EDITS], at: 0 }), []);

    return { edits: history.list[history.at], set, go, reset, canUndo: history.at > 0, canRedo: history.at < history.list.length - 1 };
}

export default function PhotoEditor() {
    const [file, setFile] = useState<File | null>(null);
    const [photo, setPhoto] = useState<ImageBitmap | null>(null);
    const [loading, setLoading] = useState(false);
    const [tab, setTab] = useState<'crop' | 'color' | 'text' | 'save'>('crop');
    const [ratio, setRatio] = useState<keyof typeof RATIOS>('free');
    const [format, setFormat] = useState<'image/jpeg' | 'image/png' | 'image/webp'>('image/jpeg');
    const [selected, setSelected] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [result, setResult] = useState<File | null>(null);
    const { edits, set, go, reset, canUndo, canRedo } = useEdits();
    const canvas = useRef<HTMLCanvasElement>(null);
    const stage = useRef<HTMLDivElement>(null);
    const drag = useRef<{ x: number; y: number; apply: (dx: number, dy: number) => void } | null>(null);

    const pick = useCallback(
        async ([next]: File[]) => {
            if (!next) return;
            setLoading(true);
            try {
                const { photo, shrunk } = await decodeForEditing(next);
                if (shrunk) toast.info(`This photo is very large. It will be edited at ${photo.width} × ${photo.height}.`);
                setPhoto(photo);
                setFile(next);
                setFormat(next.type === 'image/png' ? 'image/png' : 'image/jpeg');
                setRatio('free');
                reset();
            } catch (e) {
                toast.error((e as Error).message);
            } finally {
                setLoading(false);
            }
        },
        [reset],
    );
    const trail = useHandoff(pick);
    useEffect(() => () => photo?.close(), [photo]);

    // while cropping, the whole photo stays visible and the texts would be in the wrong place
    const shown: Edits = tab === 'crop' ? { ...edits, crop: FULL, width: null, texts: [] } : { ...edits, width: null };
    const size = photo && outputSize(shown, photo.width, photo.height);
    const final = photo && outputSize(edits, photo.width, photo.height);
    const aspect = size ? size.width / size.height : 1;

    useEffect(() => {
        setResult(null);
        if (!photo) return;
        const frame = requestAnimationFrame(() => {
            const c = canvas.current;
            if (!c) return;
            const drawn = renderEdits(photo, shown, PREVIEW);
            c.width = drawn.width;
            c.height = drawn.height;
            c.getContext('2d')!.drawImage(drawn, 0, 0);
        });

        return () => cancelAnimationFrame(frame);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- `shown` is made from these two
    }, [photo, edits, tab]);

    const grab = (e: PointerEvent, apply: (dx: number, dy: number) => void) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        stage.current!.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, y: e.clientY, apply };
    };
    const move = (e: PointerEvent) => {
        if (!drag.current) return;
        const r = stage.current!.getBoundingClientRect();
        drag.current.apply((e.clientX - drag.current.x) / r.width, (e.clientY - drag.current.y) / r.height);
    };
    const arrows = (e: KeyboardEvent, apply: (dx: number, dy: number) => void) => {
        const step = ARROWS[e.key];
        if (!step) return;
        e.preventDefault();
        e.stopPropagation();
        apply(...step);
    };
    const { crop } = edits;
    const corner = (c: (typeof CORNERS)[number]) => (dx: number, dy: number) =>
        set('crop', (e) => ({ ...e, crop: dragCorner(crop, c.x, c.y, dx, dy, RATIOS[ratio], aspect) }));
    const slide = (dx: number, dy: number) => set('crop', (e) => ({ ...e, crop: moveCrop(crop, dx, dy) }));
    const chooseRatio = (r: keyof typeof RATIOS) => {
        setRatio(r);
        const value = RATIOS[r];
        set('ratio', (e) => ({ ...e, crop: value ? cropTo(value, aspect) : FULL }));
    };
    const patchText = (id: string, patch: Partial<TextItem>) =>
        set(`text-${id}`, (e) => ({ ...e, texts: e.texts.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));
    const moveText = (t: TextItem) => (dx: number, dy: number) =>
        patchText(t.id, { x: Math.min(1, Math.max(0, t.x + dx)), y: Math.min(1, Math.max(0, t.y + dy)) });
    const addText = () => {
        const id = crypto.randomUUID();
        set('add', (e) => ({ ...e, texts: [...e.texts, { id, text: 'Your text', x: 0.5, y: 0.5, size: 8, color: '#ffffff' }] }));
        setSelected(id);
    };
    const active = edits.texts.find((t) => t.id === selected);
    const largest = final ? Math.floor(Math.sqrt((maxPixels() * final.width) / final.height)) : 0;

    const save = async () => {
        setSaving(true);
        try {
            const drawn = renderEdits(photo!, edits);
            if (format === 'image/jpeg') {
                // JPG has no transparency; without this, clear areas turn black
                const ctx = drawn.getContext('2d')!;
                ctx.globalCompositeOperation = 'destination-over';
                ctx.fillStyle = '#fff';
                ctx.fillRect(0, 0, drawn.width, drawn.height);
            }
            const blob = await canvasBlob(drawn, format, 0.92);
            // Safari cannot write WebP and answers with PNG
            const name = `${baseName(file!)}_edited.${blob.type.replace('image/', '').replace('jpeg', 'jpg')}`;
            setResult(new File([blob], name, { type: blob.type }));
            downloadBlob(blob, name);
        } catch (e) {
            toast.error((e as Error).message);
        } finally {
            setSaving(false);
        }
    };

    return (
        <ToolShell
            title="Photo Editor"
            subtitle="Crop, turn, colour, text and resize • 100% private"
            seoTitle="Free Online Photo Editor – Crop, Adjust, Add Text, No Upload"
            description="Crop, rotate and resize a photo, adjust brightness, contrast and colour, and add text. Runs in your browser, no upload, no sign-up, no watermark."
            url="/tools/photo-editor"
            icon={SlidersHorizontal}
        >
            {!file || !photo || !final ? (
                <FileDrop accept={IMAGE_ACCEPT} what="a photo" formats="JPG, PNG, WebP or HEIC" loading={loading} onFiles={pick} />
            ) : (
                <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
                    <div className="flex min-w-0 flex-col gap-4">
                        <div className="flex items-center justify-center rounded-2xl border border-border bg-muted/40 p-4 sm:p-6">
                            <div
                                ref={stage}
                                className="relative w-full select-none"
                                style={{ aspectRatio: aspect, maxWidth: `calc(65vh * ${aspect})`, containerType: 'size' }}
                                onPointerMove={move}
                                onPointerUp={() => (drag.current = null)}
                                onPointerCancel={() => (drag.current = null)}
                            >
                                <canvas ref={canvas} role="img" aria-label="Edited photo" className="block h-full w-full" />
                                {tab === 'crop' && (
                                    <div className="absolute inset-0 overflow-hidden">
                                        <div
                                            className="absolute shadow-[0_0_0_9999px_rgb(0_0_0/0.55)]"
                                            style={{
                                                left: `${crop.x * 100}%`,
                                                top: `${crop.y * 100}%`,
                                                width: `${crop.w * 100}%`,
                                                height: `${crop.h * 100}%`,
                                            }}
                                        />
                                    </div>
                                )}
                                {tab === 'crop' && (
                                    <div
                                        role="group"
                                        tabIndex={0}
                                        aria-label="Part to keep. Arrow keys move it."
                                        className="absolute cursor-move touch-none border-2 border-white outline-offset-2 focus-visible:outline-2 focus-visible:outline-primary"
                                        style={{
                                            left: `${crop.x * 100}%`,
                                            top: `${crop.y * 100}%`,
                                            width: `${crop.w * 100}%`,
                                            height: `${crop.h * 100}%`,
                                        }}
                                        onPointerDown={(e) => grab(e, slide)}
                                        onKeyDown={(e) => arrows(e, slide)}
                                    >
                                        {CORNERS.map((c) => (
                                            <button
                                                key={c.name}
                                                type="button"
                                                aria-label={`Corner ${c.name}. Arrow keys move it.`}
                                                className={cn(
                                                    'absolute flex size-11 -translate-x-1/2 -translate-y-1/2 touch-none items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-primary',
                                                    c.cls,
                                                )}
                                                onPointerDown={(e) => grab(e, corner(c))}
                                                onKeyDown={(e) => arrows(e, corner(c))}
                                            >
                                                <span className="size-4 rounded-full border-2 border-primary bg-white" />
                                            </button>
                                        ))}
                                    </div>
                                )}
                                {tab === 'text' &&
                                    edits.texts.map((t) => (
                                        <button
                                            key={t.id}
                                            type="button"
                                            aria-label={`Text "${t.text}". Arrow keys move it.`}
                                            aria-pressed={selected === t.id}
                                            className={cn(
                                                // same font and size as on the canvas, so the frame fits the drawn text
                                                "absolute -translate-x-1/2 -translate-y-1/2 cursor-move touch-none font-['Inter',sans-serif] leading-tight font-bold whitespace-pre text-transparent outline-offset-4 focus-visible:outline-2 focus-visible:outline-primary",
                                                selected === t.id && 'outline-2 outline-primary outline-dashed',
                                            )}
                                            style={{ left: `${t.x * 100}%`, top: `${t.y * 100}%`, fontSize: `${t.size}cqh` }}
                                            onPointerDown={(e) => {
                                                setSelected(t.id);
                                                grab(e, moveText(t));
                                            }}
                                            onFocus={() => setSelected(t.id)}
                                            onKeyDown={(e) => arrows(e, moveText(t))}
                                        >
                                            {t.text || ' '}
                                        </button>
                                    ))}
                            </div>
                        </div>
                        {result && (
                            <SendTo
                                kind="image"
                                current="/tools/photo-editor"
                                trail={trail}
                                inputSize={file.size}
                                output={{ label: 'Edited', size: result.size }}
                                getFiles={() => [result]}
                            />
                        )}
                    </div>

                    <div className="flex flex-col gap-4">
                        <div className="grid grid-cols-2 gap-2">
                            <Button variant="outline" onClick={() => go(-1)} disabled={!canUndo}>
                                <Undo2 className="mr-2 h-4 w-4" />
                                Undo
                            </Button>
                            <Button variant="outline" onClick={() => go(1)} disabled={!canRedo}>
                                <Redo2 className="mr-2 h-4 w-4" />
                                Redo
                            </Button>
                        </div>
                        <Segmented
                            value={tab}
                            onChange={setTab}
                            options={[
                                { value: 'crop', label: 'Crop' },
                                { value: 'color', label: 'Colour' },
                                { value: 'text', label: 'Text' },
                                { value: 'save', label: 'Save' },
                            ]}
                        />
                        {tab === 'crop' && (
                            <Panel title="Crop and turn">
                                <div className="flex flex-wrap gap-2">
                                    {(Object.keys(RATIOS) as (keyof typeof RATIOS)[]).map((r) => (
                                        <Button
                                            key={r}
                                            size="sm"
                                            variant={ratio === r ? 'default' : 'outline'}
                                            aria-pressed={ratio === r}
                                            onClick={() => chooseRatio(r)}
                                        >
                                            {r === 'free' ? 'Free' : r}
                                        </Button>
                                    ))}
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                    <Button
                                        variant="outline"
                                        onClick={() => {
                                            // the kept part turns along, so a fixed shape no longer matches
                                            setRatio('free');
                                            set('turn', turnRight);
                                        }}
                                    >
                                        <RotateCw className="mr-2 h-4 w-4" />
                                        Turn right
                                    </Button>
                                    <Button variant="outline" onClick={() => set('mirror', mirror)}>
                                        <FlipHorizontal2 className="mr-2 h-4 w-4" />
                                        Mirror
                                    </Button>
                                </div>
                            </Panel>
                        )}
                        {tab === 'color' && (
                            <Panel title="Colour">
                                {(['brightness', 'contrast', 'saturation', 'warmth'] as const).map((k) => (
                                    <Range
                                        key={k}
                                        label={k}
                                        value={edits[k]}
                                        min={-100}
                                        max={100}
                                        onChange={(v) => set(k, (e) => ({ ...e, [k]: v }))}
                                    />
                                ))}
                                <Button
                                    variant="ghost"
                                    onClick={() => set('plain', (e) => ({ ...e, brightness: 0, contrast: 0, saturation: 0, warmth: 0 }))}
                                >
                                    Back to original colours
                                </Button>
                            </Panel>
                        )}
                        {tab === 'text' && (
                            <Panel
                                title="Text"
                                aside={
                                    <Button size="sm" onClick={addText}>
                                        <Plus className="mr-2 h-4 w-4" />
                                        Add text
                                    </Button>
                                }
                            >
                                {active ? (
                                    <>
                                        <Field label="Text">
                                            <input
                                                value={active.text}
                                                onChange={(e) => patchText(active.id, { text: e.target.value })}
                                                className={inputCls}
                                            />
                                        </Field>
                                        <Range
                                            label="Size"
                                            value={active.size}
                                            min={2}
                                            max={40}
                                            unit="%"
                                            onChange={(size) => patchText(active.id, { size })}
                                        />
                                        <Field label="Colour">
                                            <input
                                                type="color"
                                                value={active.color}
                                                onChange={(e) => patchText(active.id, { color: e.target.value })}
                                                className={`${inputCls} p-1`}
                                            />
                                        </Field>
                                        <Button
                                            variant="outline"
                                            onClick={() => set('remove', (e) => ({ ...e, texts: e.texts.filter((t) => t.id !== active.id) }))}
                                        >
                                            <Trash2 className="mr-2 h-4 w-4" />
                                            Remove this text
                                        </Button>
                                    </>
                                ) : (
                                    <p className="text-sm text-muted-foreground">
                                        {edits.texts.length ? 'Choose a text on the photo to change it.' : 'Add a text, then drag it into place.'}
                                    </p>
                                )}
                            </Panel>
                        )}
                        {tab === 'save' && (
                            <Panel title="Save">
                                <Field label="Width in pixels" hint={`Saved at ${final.width} × ${final.height}. Leave empty to keep every pixel.`}>
                                    <input
                                        type="number"
                                        min={1}
                                        max={largest}
                                        inputMode="numeric"
                                        placeholder={String(final.width)}
                                        value={edits.width ?? ''}
                                        onChange={(e) => {
                                            const v = Math.floor(Number(e.target.value));
                                            set('width', (cur) => ({ ...cur, width: v > 0 ? Math.min(v, largest) : null }));
                                        }}
                                        className={inputCls}
                                    />
                                </Field>
                                <Segmented
                                    value={format}
                                    onChange={(f) => {
                                        setFormat(f);
                                        setResult(null);
                                    }}
                                    options={[
                                        { value: 'image/jpeg', label: 'JPG' },
                                        { value: 'image/png', label: 'PNG' },
                                        { value: 'image/webp', label: 'WebP' },
                                    ]}
                                />
                            </Panel>
                        )}
                        <Button size="lg" onClick={save} disabled={saving}>
                            {saving ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <Download className="mr-2 h-5 w-5" />}
                            Download photo
                        </Button>
                        <Button variant="ghost" onClick={() => setPhoto(null)}>
                            Choose another photo
                        </Button>
                    </div>
                </div>
            )}
        </ToolShell>
    );
}
