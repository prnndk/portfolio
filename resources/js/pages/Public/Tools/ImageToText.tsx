import { Field, Panel, Segmented, inputCls } from '@/components/doc-trace/fields';
import { ToolShell } from '@/components/doc-trace/tool-shell';
import { RedactCanvas } from '@/components/redact-canvas';
import { Button } from '@/components/ui/button';
import { type PdfjsDoc, openPdf, renderPage } from '@/lib/doc-trace/pdf-render';
import { IMAGE_ACCEPT, baseName, decodeImage } from '@/lib/image-io';
import { type OcrLang, type OcrLine, createOcr, readLines } from '@/lib/ocr';
import { downloadBlob, formatFileSize } from '@/lib/pdf-utils';
import type { RedactBox } from '@/lib/redact';
import type { Rect } from '@/lib/redact-text';
import { useHandoff } from '@/lib/tool-handoff';
import { cn } from '@/lib/utils';
import { ChevronLeft, ChevronRight, Copy, Download, Loader2, Plus, ScanText, Trash2, Upload } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useDropzone } from 'react-dropzone';
import { toast } from 'sonner';

const MAX_PIXELS = 16_000_000;

/** Upright canvas for the reader: a photo at its own size, a PDF page at about 200 dpi. */
async function toCanvas(source: ImageBitmap | PdfjsDoc, n: number): Promise<HTMLCanvasElement> {
    if (!(source instanceof ImageBitmap)) {
        const { width, height } = (await source.getPage(n)).getViewport({ scale: 1 });

        return renderPage(source, n, Math.min(200 / 72, Math.sqrt(MAX_PIXELS / (width * height))));
    }
    const k = Math.min(1, Math.sqrt(MAX_PIXELS / (source.width * source.height)));
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(source.width * k);
    canvas.height = Math.floor(source.height * k);
    canvas.getContext('2d')!.drawImage(source, 0, 0, canvas.width, canvas.height);

    return canvas;
}

type Line = OcrLine & { page: number };

const place = (r: Rect) => ({ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` });

export default function ImageToText() {
    const [file, setFile] = useState<File | null>(null);
    const [source, setSource] = useState<PdfjsDoc | ImageBitmap | null>(null);
    const [boxes, setBoxes] = useState<RedactBox[]>([]);
    const [selected, setSelected] = useState<string | null>(null);
    const [lines, setLines] = useState<Line[]>([]);
    const [active, setActive] = useState<Line | null>(null);
    /** The area being read right now. */
    const [reading, setReading] = useState<(Rect & { page: number }) | null>(null);
    const [lang, setLang] = useState<'ind' | 'eng' | 'both'>('ind');
    const [status, setStatus] = useState<string | null>(null);
    const [text, setText] = useState('');
    const [ran, setRan] = useState(false);
    const [page, setPage] = useState(1);
    const worker = useRef<Awaited<ReturnType<typeof createOcr>> | null>(null);
    const alive = useRef(true);

    useEffect(() => {
        alive.current = true;

        return () => {
            alive.current = false;
            worker.current?.terminate();
        };
    }, []);

    const clearResult = () => {
        setText('');
        setLines([]);
        setActive(null);
        setRan(false);
    };

    const onFiles = useCallback(async ([f]: File[]) => {
        if (!f) return;
        setStatus('Opening…');
        try {
            const next = /\.pdf$/i.test(f.name) || f.type === 'application/pdf' ? await openPdf(f) : await decodeImage(f);
            if (!alive.current) return;
            setSource(next);
            setFile(f);
            setPage(1);
            setBoxes([]);
            setSelected(null);
            clearResult();
        } catch (e) {
            toast.error('This file could not be read. It may be password protected or damaged.');
            console.error(e);
        } finally {
            if (alive.current) setStatus(null);
        }
    }, []);
    const { getRootProps, getInputProps, isDragActive } = useDropzone({
        onDrop: onFiles,
        accept: { ...IMAGE_ACCEPT, 'application/pdf': ['.pdf'] },
        multiple: false,
        disabled: !!status,
    });
    useHandoff(onFiles);

    const pages = source && !(source instanceof ImageBitmap) ? source.numPages : 1;
    const add = (box: RedactBox) => {
        setBoxes((cur) => [...cur, box]);
        setSelected(box.id);
    };
    const remove = (id: string) => {
        setBoxes((cur) => cur.filter((b) => b.id !== id));
        setSelected(null);
    };

    const start = async () => {
        if (!source) return;
        clearResult();
        setSelected(null);
        setStatus('Loading the reader…');
        try {
            // page by page, and on each page in the order the areas are numbered
            const jobs: { page: number; box?: RedactBox }[] = boxes.length
                ? [...boxes].sort((a, b) => a.page - b.page).map((box) => ({ page: box.page, box }))
                : Array.from({ length: pages }, (_, i) => ({ page: i + 1 }));
            let label = '';
            const ocr = await createOcr(lang === 'both' ? ['ind', 'eng'] : ([lang] as OcrLang[]), (f) => {
                if (alive.current) setStatus(`Reading ${label}: ${Math.round(f * 100)}%`);
            });
            worker.current = ocr;
            let canvas: HTMLCanvasElement | null = null;
            let drawn = 0;
            for (const [i, job] of jobs.entries()) {
                if (!alive.current) return;
                label = job.box ? `area ${i + 1} of ${jobs.length}` : `page ${job.page} of ${pages}`;
                setStatus(`Reading ${label}…`);
                setPage(job.page); // the preview follows the page being read
                setReading(job.box ?? { page: job.page, x: 0, y: 0, w: 1, h: 1 });
                if (!canvas || drawn !== job.page) canvas = await toCanvas(source, job.page);
                drawn = job.page;
                const found = (await readLines(ocr, canvas, job.box)).map((l) => ({ ...l, page: job.page }));
                if (!alive.current || !found.length) continue;
                setLines((cur) => [...cur, ...found]);
                const part = found.map((l) => l.text).join('\n');
                setText((t) => (t ? `${t}\n\n${part}` : part));
            }
            if (alive.current) setRan(true);
        } catch (e) {
            console.error(e);
            if (alive.current) toast.error((e as Error)?.message || 'The text could not be read from this file.');
        } finally {
            worker.current?.terminate();
            worker.current = null;
            if (alive.current) {
                setStatus(null);
                setReading(null);
            }
        }
    };

    return (
        <ToolShell
            title="Image to Text"
            subtitle="Read text from photos and scanned PDFs • 100% private"
            seoTitle="Image to Text (OCR) – Indonesian & English, Free, No Upload"
            description="Extract text from photos, screenshots and scanned PDFs in Indonesian or English. The text recognition runs in your browser, so your file is never uploaded."
            url="/tools/image-to-text"
            icon={ScanText}
        >
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-24 lg:self-start">
                    {source && (
                        <>
                            <RedactCanvas
                                outline
                                source={source}
                                page={page}
                                boxes={boxes.filter((b) => b.page === page)}
                                selected={selected}
                                disabled={!!status}
                                onSelect={setSelected}
                                onAdd={add}
                                onChange={(box) => setBoxes((cur) => cur.map((b) => (b.id === box.id ? box : b)))}
                                onDelete={remove}
                            >
                                {reading?.page === page && (
                                    <div
                                        className="pointer-events-none absolute bg-primary/20 outline-2 outline-primary motion-safe:animate-pulse"
                                        style={place(reading)}
                                    />
                                )}
                                {lines.map(
                                    (l, i) =>
                                        l.page === page && (
                                            <div
                                                key={i}
                                                className={cn(
                                                    'pointer-events-none absolute rounded-[2px] outline-1',
                                                    l === active
                                                        ? 'bg-amber-400/40 outline-2 outline-amber-500'
                                                        : 'bg-emerald-500/10 outline-emerald-600/60',
                                                )}
                                                style={place(l)}
                                            />
                                        ),
                                )}
                            </RedactCanvas>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex gap-2">
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        disabled={!!status}
                                        onClick={() => add({ id: crypto.randomUUID(), page, x: 0.2, y: 0.4, w: 0.6, h: 0.1 })}
                                    >
                                        <Plus className="mr-2 h-4 w-4" />
                                        Add area
                                    </Button>
                                    <Button size="sm" variant="outline" disabled={!selected || !!status} onClick={() => selected && remove(selected)}>
                                        <Trash2 className="mr-2 h-4 w-4" />
                                        Delete
                                    </Button>
                                </div>
                                {pages > 1 && (
                                    <div className="flex items-center gap-2">
                                        <Button
                                            size="icon"
                                            variant="outline"
                                            aria-label="Previous page"
                                            disabled={page <= 1}
                                            onClick={() => setPage(page - 1)}
                                        >
                                            <ChevronLeft className="h-4 w-4" />
                                        </Button>
                                        <span className="font-mono text-sm tabular-nums">
                                            {page} / {pages}
                                        </span>
                                        <Button
                                            size="icon"
                                            variant="outline"
                                            aria-label="Next page"
                                            disabled={page >= pages}
                                            onClick={() => setPage(page + 1)}
                                        >
                                            <ChevronRight className="h-4 w-4" />
                                        </Button>
                                    </div>
                                )}
                            </div>
                            <p className="text-sm text-muted-foreground">
                                {boxes.length
                                    ? `Only the ${boxes.length} marked area${boxes.length === 1 ? ' is' : 's are'} read. Delete ${boxes.length === 1 ? 'it' : 'them'} to read everything.`
                                    : 'Drag over the page to read only that part. Without a marked area, everything is read.'}
                            </p>
                        </>
                    )}
                    <div
                        {...getRootProps()}
                        className={`flex ${file ? 'min-h-24 py-4' : 'min-h-[16rem]'} cursor-pointer flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed px-6 text-center transition-colors ${isDragActive ? 'border-primary bg-primary/10' : 'border-border bg-muted/30 hover:border-primary/50 hover:bg-primary/5'}`}
                    >
                        <input {...getInputProps()} />
                        <Upload className="h-10 w-10 text-primary" />
                        <div className="max-w-full min-w-0">
                            <h2 className="truncate text-lg font-semibold">{file ? file.name : 'Drag & drop a picture or PDF here'}</h2>
                            <p className="text-sm text-muted-foreground">
                                {file
                                    ? `${formatFileSize(file.size)} · click to change`
                                    : 'JPG, PNG, WebP, HEIC or PDF. It never leaves your device.'}
                            </p>
                        </div>
                    </div>
                </div>

                <div className="flex min-w-0 flex-col gap-4">
                    <Panel title="Language">
                        <Segmented
                            value={lang}
                            onChange={setLang}
                            options={[
                                { value: 'ind', label: 'Indonesian' },
                                { value: 'eng', label: 'English' },
                                { value: 'both', label: 'Both' },
                            ]}
                        />
                        <p className="text-xs text-muted-foreground">The first run downloads the reader (about 5 to 8 MB).</p>
                    </Panel>
                    <Button size="lg" onClick={start} disabled={!source || !!status}>
                        {status ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <ScanText className="mr-2 h-5 w-5" />}
                        <span role="status">
                            {status ?? (boxes.length ? `Read ${boxes.length} marked area${boxes.length === 1 ? '' : 's'}` : 'Read all text')}
                        </span>
                    </Button>

                    {lines.length > 0 && (
                        <Panel title="Where it was read">
                            <ul className="-mx-2 flex max-h-72 flex-col overflow-y-auto overscroll-contain">
                                {lines.map((l, i) => {
                                    const show = () => {
                                        setActive(l);
                                        if (!status) setPage(l.page);
                                    };

                                    return (
                                        <li key={i}>
                                            <button
                                                type="button"
                                                onClick={show}
                                                onFocus={show}
                                                onMouseEnter={show}
                                                className={cn(
                                                    'flex min-h-9 w-full items-baseline gap-3 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted',
                                                    l === active && 'bg-amber-400/20',
                                                )}
                                            >
                                                {pages > 1 && <span className="shrink-0 font-mono text-xs text-muted-foreground">p. {l.page}</span>}
                                                <span className="min-w-0 break-words">{l.text}</span>
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                            <p className="text-xs text-muted-foreground">Point at a line to see its place on the page.</p>
                        </Panel>
                    )}

                    <Panel title="Text">
                        <Field
                            label="Result"
                            hint="Check names and numbers: text recognition makes mistakes, more so on blurry or handwritten pages."
                        >
                            <textarea
                                value={text}
                                onChange={(e) => setText(e.target.value)}
                                rows={16}
                                placeholder={ran ? 'No text was found.' : 'The text appears here and can be edited.'}
                                className={`${inputCls} h-auto py-2`}
                            />
                        </Field>
                        <div className="grid grid-cols-2 gap-3">
                            <Button
                                variant="outline"
                                disabled={!text}
                                onClick={() =>
                                    navigator.clipboard.writeText(text).then(
                                        () => toast.success('Copied.'),
                                        () => toast.error('Copying was blocked by the browser.'),
                                    )
                                }
                            >
                                <Copy className="mr-2 h-4 w-4" />
                                Copy
                            </Button>
                            <Button
                                disabled={!text || !file}
                                onClick={() => file && downloadBlob(new Blob([text], { type: 'text/plain;charset=utf-8' }), `${baseName(file)}.txt`)}
                            >
                                <Download className="mr-2 h-4 w-4" />
                                Download .txt
                            </Button>
                        </div>
                    </Panel>
                </div>
            </div>
        </ToolShell>
    );
}
