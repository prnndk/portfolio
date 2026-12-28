import { Field, Panel, inputCls } from '@/components/doc-trace/fields';
import { ToolShell } from '@/components/doc-trace/tool-shell';
import { EMPTY_TRACE, TraceForm, type TraceFormValues, traceProblem } from '@/components/doc-trace/trace-form';
import { type TraceReceipt, TraceResult } from '@/components/doc-trace/trace-result';
import { RedactCanvas } from '@/components/redact-canvas';
import { SendTo } from '@/components/tool-send';
import { Button } from '@/components/ui/button';
import { type PdfjsDoc, openPdf } from '@/lib/doc-trace/pdf-render';
import { DEFAULT_SETTINGS } from '@/lib/doc-trace/template';
import { createTrace, finalizeTrace } from '@/lib/doc-trace/trace-api';
import { PIXEL_LAYER, extractFromFile } from '@/lib/doc-trace/verify';
import { IMAGE_ACCEPT, baseName, decodeImage } from '@/lib/image-io';
import { downloadBlob, formatFileSize } from '@/lib/pdf-utils';
import { type RedactBox, findText, redactImage, redactPdf } from '@/lib/redact';
import { useHandoff } from '@/lib/tool-handoff';
import { ChevronLeft, ChevronRight, EyeOff, Loader2, Plus, Search, Trash2, Upload } from 'lucide-react';
import { type FormEvent, useCallback, useState } from 'react';
import { useDropzone } from 'react-dropzone';
import { toast } from 'sonner';

export default function Redact() {
    const [file, setFile] = useState<File | null>(null);
    const [source, setSource] = useState<PdfjsDoc | ImageBitmap | null>(null);
    const [page, setPage] = useState(1);
    const [boxes, setBoxes] = useState<RedactBox[]>([]);
    const [selected, setSelected] = useState<string | null>(null);
    const [term, setTerm] = useState('');
    const [busy, setBusy] = useState<string | null>(null);
    const [result, setResult] = useState<{ file: File; receipt: TraceReceipt | null } | null>(null);
    const [trace, setTrace] = useState<TraceFormValues>(EMPTY_TRACE);

    const onFiles = useCallback(async ([f]: File[]) => {
        if (!f) return;
        setBusy('Opening…');
        try {
            const isPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
            setSource(isPdf ? await openPdf(f) : await decodeImage(f));
            setFile(f);
            setPage(1);
            setBoxes([]);
            setSelected(null);
            setResult(null);
            setTrace(EMPTY_TRACE);
        } catch (e) {
            toast.error('This file could not be read. It may be password protected or damaged.');
            console.error(e);
        } finally {
            setBusy(null);
        }
    }, []);
    const { getRootProps, getInputProps, isDragActive } = useDropzone({
        onDrop: onFiles,
        accept: { 'application/pdf': ['.pdf'], ...IMAGE_ACCEPT },
        multiple: false,
        disabled: !!busy,
    });
    const trail = useHandoff(onFiles);

    // any edit drops the finished file, so an outdated one can never be sent on
    const edit = (next: (cur: RedactBox[]) => RedactBox[]) => {
        setBoxes(next);
        setResult(null);
    };
    const add = (box: RedactBox) => {
        edit((cur) => [...cur, box]);
        setSelected(box.id);
    };
    const remove = (id: string) => {
        edit((cur) => cur.filter((b) => b.id !== id));
        setSelected(null);
    };

    const doc = source && !(source instanceof ImageBitmap) ? source : null;
    const pages = doc?.numPages ?? 1;
    const chosen = boxes.find((b) => b.id === selected);

    const search = async (e: FormEvent) => {
        e.preventDefault();
        if (!doc || !term.trim()) return;
        setBusy('Searching…');
        try {
            const found = await findText(doc, term);
            if (!found.hasText) return toast.info('This PDF is a scan without searchable text. Draw the boxes by hand.');
            if (!found.boxes.length) return toast.info('Not found. Text inside pictures cannot be searched.');
            edit((cur) => [...cur, ...found.boxes]);
            setPage(found.boxes[0].page);
            toast.success(`${found.boxes.length} place${found.boxes.length === 1 ? '' : 's'} covered. Check every page.`);
        } catch (err) {
            toast.error('The search failed. Draw the boxes by hand.');
            console.error(err);
        } finally {
            setBusy(null);
        }
    };

    const save = async () => {
        if (!file || !source) return;
        const problem = trace.enabled && (traceProblem(trace) ?? (pages > 500 ? 'Documents of more than 500 pages cannot be registered.' : null));
        if (problem) return toast.error(problem);
        setBusy('Redacting…');
        try {
            const record = trace.enabled
                ? await createTrace({
                      kind: doc ? 'pdf' : 'image',
                      mode: 'hidden',
                      pages,
                      recipient: trace.recipient.trim(),
                      issuer: trace.issuer.trim(),
                      details: { purpose: trace.purpose, note: trace.note, issuerContact: trace.issuerContact },
                      passphrase: trace.passphrase,
                      settings: DEFAULT_SETTINGS,
                  })
                : null;
            const type = doc ? 'application/pdf' : file.type === 'image/png' ? 'image/png' : 'image/jpeg';
            const bytes = doc
                ? await redactPdf(doc, boxes, (n) => setBusy(`Redacting page ${n} of ${pages}…`), record?.code)
                : await redactImage(source as ImageBitmap, boxes, type as 'image/png' | 'image/jpeg', record?.code);
            const ext = doc ? 'pdf' : type === 'image/png' ? 'png' : 'jpg';
            const out = new File([bytes as BlobPart], `${baseName(file)}_redacted.${ext}`, { type });

            let receipt: TraceReceipt | null = null;
            if (record) {
                setBusy('Sealing…');
                const fp = await extractFromFile(out);
                if (!fp.layers.includes(PIXEL_LAYER)) toast.warning('The hidden mark could not be placed. A compressed copy may not be traceable.');
                const { seal } = await finalizeTrace(record.code, record.token, fp.sha256, fp.phashes);
                receipt = { code: record.code, verifyUrl: record.verifyUrl, sha256: fp.sha256, seal, pageCodes: record.pageCodes };
            }
            setResult({ file: out, receipt });
            downloadBlob(out, out.name);
            toast.success('Checked and downloaded.');
        } catch (e) {
            toast.error((e as Error)?.message || 'The file could not be redacted.');
            console.error(e);
        } finally {
            setBusy(null);
        }
    };

    return (
        <ToolShell
            title="Redact"
            subtitle="Black out private details in PDFs and pictures • 100% private"
            seoTitle="Redact PDF & Images Online – Permanent, Free, No Upload"
            description="Black out names, ID numbers, faces and signatures in a PDF or picture. The covered content is really removed, not just hidden. Runs in your browser, no upload."
            url="/tools/redact"
            icon={EyeOff}
        >
            {!file || !source ? (
                <div
                    {...getRootProps()}
                    className={`flex min-h-[16rem] cursor-pointer flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed px-6 text-center transition-colors ${isDragActive ? 'border-primary bg-primary/10' : 'border-border bg-muted/30 hover:border-primary/50 hover:bg-primary/5'}`}
                >
                    <input {...getInputProps()} />
                    {busy ? <Loader2 className="h-10 w-10 animate-spin text-primary" /> : <Upload className="h-10 w-10 text-primary" />}
                    <div>
                        <h2 className="text-lg font-semibold">Drag & drop a PDF or picture here</h2>
                        <p className="text-sm text-muted-foreground">PDF, JPG, PNG, WebP or HEIC. It never leaves your device.</p>
                    </div>
                </div>
            ) : (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
                    <div className="flex flex-col gap-3">
                        <RedactCanvas
                            source={source}
                            page={page}
                            boxes={boxes.filter((b) => b.page === page)}
                            selected={selected}
                            disabled={!!busy}
                            onSelect={setSelected}
                            onAdd={add}
                            onChange={(box) => edit((cur) => cur.map((b) => (b.id === box.id ? box : b)))}
                            onDelete={remove}
                        />
                        {pages > 1 && (
                            <div className="flex items-center justify-center gap-3">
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
                                    Page {page} / {pages}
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

                    <div className="flex flex-col gap-4">
                        <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-3">
                            <div className="min-w-0">
                                <p className="truncate text-sm font-medium">{file.name}</p>
                                <p className="text-xs text-muted-foreground">{formatFileSize(file.size)}</p>
                            </div>
                            <Button variant="outline" size="sm" onClick={() => setSource(null)} disabled={!!busy}>
                                New file
                            </Button>
                        </div>

                        {doc && (
                            <form onSubmit={search}>
                                <Panel title="Find and cover">
                                    <Field label="Word, name or number" hint="Covers every match on all pages.">
                                        <input value={term} onChange={(e) => setTerm(e.target.value)} className={inputCls} />
                                    </Field>
                                    <Button type="submit" variant="outline" disabled={!!busy || !term.trim()}>
                                        <Search className="mr-2 h-4 w-4" />
                                        Find
                                    </Button>
                                </Panel>
                            </form>
                        )}

                        <Panel title="Boxes">
                            <p className="text-sm text-muted-foreground">
                                Drag over the page to cover something. {boxes.length} box{boxes.length === 1 ? '' : 'es'}
                                {pages > 1 && ` on ${new Set(boxes.map((b) => b.page)).size} of ${pages} pages`}.
                            </p>
                            <div className="flex flex-wrap gap-2">
                                <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={!!busy}
                                    onClick={() => add({ id: crypto.randomUUID(), page, x: 0.35, y: 0.45, w: 0.3, h: 0.05 })}
                                >
                                    <Plus className="mr-2 h-4 w-4" />
                                    Add box
                                </Button>
                                <Button size="sm" variant="outline" disabled={!chosen || !!busy} onClick={() => chosen && remove(chosen.id)}>
                                    <Trash2 className="mr-2 h-4 w-4" />
                                    Delete
                                </Button>
                                {pages > 1 && (
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        disabled={!chosen || !!busy}
                                        onClick={() =>
                                            chosen &&
                                            edit((cur) => [
                                                ...cur,
                                                ...Array.from({ length: pages }, (_, i) => i + 1)
                                                    .filter((n) => n !== chosen.page)
                                                    .map((n) => ({ ...chosen, id: crypto.randomUUID(), page: n })),
                                            ])
                                        }
                                    >
                                        Repeat on all pages
                                    </Button>
                                )}
                            </div>
                        </Panel>

                        <TraceForm
                            value={trace}
                            onChange={(v) => {
                                setTrace(v);
                                setResult(null);
                            }}
                        />

                        {result ? (
                            <>
                                <TraceResult
                                    receipt={result.receipt}
                                    files={[result.file]}
                                    onDownload={() => downloadBlob(result.file, result.file.name)}
                                    onReset={() => setSource(null)}
                                />
                                {/* a locked PDF cannot go through the editing tools; a registered one can still be verified */}
                                {(!doc || result.receipt) && (
                                    <SendTo
                                        kind={doc ? 'pdf' : 'image'}
                                        sealed={!!result.receipt}
                                        current="/tools/redact"
                                        trail={trail}
                                        inputSize={file.size}
                                        output={{ label: 'Redacted', size: result.file.size }}
                                        getFiles={() => [result.file]}
                                    />
                                )}
                            </>
                        ) : (
                            <Button size="lg" onClick={save} disabled={!!busy || !boxes.length}>
                                {busy ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <EyeOff className="mr-2 h-5 w-5" />}
                                {busy ?? 'Redact & download'}
                            </Button>
                        )}
                        <div className="flex flex-col gap-2 text-xs text-muted-foreground">
                            <p>
                                <strong>Cannot be undone.</strong> The covered content is deleted, and the finished file is checked before you get it.
                                Keep your original.
                            </p>
                            <p>
                                {doc
                                    ? 'The PDF is locked against editing and its pages become pictures, so do steps such as merging or compressing first. '
                                    : 'A picture cannot be locked against editing. '}
                                Special software can still change any file. Register it above and Verify will show whether a copy was altered.
                            </p>
                            <p>Cover a little more than the word itself: the size of a box can hint at what was under it.</p>
                        </div>
                    </div>
                </div>
            )}
        </ToolShell>
    );
}
