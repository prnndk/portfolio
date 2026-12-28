import { PreviewDialog, PreviewThumb } from '@/components/file-preview';
import { SendTo } from '@/components/tool-send';
import { Button } from '@/components/ui/button';
import { downloadAsZip, downloadBlob, formatFileSize } from '@/lib/pdf-utils';
import { useHandoff } from '@/lib/tool-handoff';
import { Columns2, Download, Loader2, Package, Trash2, Upload } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { type Accept, useDropzone } from 'react-dropzone';
import { toast } from 'sonner';

const MAX_FILES = 30;

export interface BatchResult {
    file: File;
    note?: string;
}

interface Item {
    id: string;
    file: File;
    result?: BatchResult;
    error?: string;
}

/** Shared flow of the simple photo tools: add pictures, run one step on each, download them singly or as a ZIP. */
export function ImageBatch({
    accept,
    formats,
    action,
    doneLabel,
    current,
    settingsKey = '',
    run,
    children,
}: {
    accept: Accept;
    formats: string;
    action: string;
    doneLabel: string;
    current: string;
    /** Changes whenever a setting changes, which makes earlier results outdated. */
    settingsKey?: string;
    run: (file: File) => Promise<BatchResult>;
    children?: ReactNode;
}) {
    const [items, setItems] = useState<Item[]>([]);
    const [busy, setBusy] = useState(false);
    const [viewing, setViewing] = useState<string | null>(null);

    const onFiles = useCallback((files: File[]) => {
        setItems((cur) => {
            if (cur.length + files.length > MAX_FILES) toast.info(`Up to ${MAX_FILES} pictures at once.`);

            return [...cur, ...files.map((file) => ({ id: crypto.randomUUID(), file }))].slice(0, MAX_FILES);
        });
    }, []);
    const { getRootProps, getInputProps, isDragActive } = useDropzone({
        onDrop: onFiles,
        accept,
        disabled: busy,
        onDropRejected: () => toast.error(`Only ${formats} files work here.`),
    });
    const trail = useHandoff(onFiles);

    useEffect(() => {
        setItems((cur) => cur.map(({ id, file }) => ({ id, file })));
    }, [settingsKey]);

    const start = async () => {
        setBusy(true);
        // one at a time: a phone runs out of memory when it decodes many photos together
        for (const { id, file } of items.filter((i) => !i.result)) {
            let patch: Partial<Item>;
            try {
                patch = { result: await run(file), error: undefined };
            } catch (e) {
                console.error(e);
                patch = { error: (e as Error)?.message || 'This picture could not be read.' };
            }
            setItems((cur) => cur.map((i) => (i.id === id ? { ...i, ...patch } : i)));
        }
        setBusy(false);
    };

    const viewed = items.find((i) => i.id === viewing);
    const done = items.flatMap((i) => (i.result ? [i.result.file] : []));
    const finished = items.filter((i) => i.result);
    const zip = () => {
        // two pictures may share a name; a ZIP would silently keep only the last
        const seen = new Map<string, number>();
        const files = done.map((f) => {
            const n = seen.get(f.name) ?? 0;
            seen.set(f.name, n + 1);

            return { name: n ? f.name.replace(/(\.[^.]+)$/, `_${n + 1}$1`) : f.name, data: f as Blob };
        });
        downloadAsZip(files, 'pictures.zip').catch(() => toast.error('The ZIP could not be created.'));
    };

    return (
        <div className="flex flex-col gap-6">
            <div
                {...getRootProps()}
                className={`flex min-h-[12rem] cursor-pointer flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed px-6 text-center transition-colors ${isDragActive ? 'border-primary bg-primary/10' : 'border-border bg-muted/30 hover:border-primary/50 hover:bg-primary/5'}`}
            >
                <input {...getInputProps()} />
                <Upload className="h-10 w-10 text-primary" />
                <div>
                    <h2 className="text-lg font-semibold">{isDragActive ? 'Drop your pictures here' : 'Drag & drop pictures here'}</h2>
                    <p className="text-sm text-muted-foreground">{formats}. They never leave your device.</p>
                </div>
            </div>

            {children && (
                <fieldset disabled={busy} className="contents">
                    {children}
                </fieldset>
            )}

            {items.length > 0 && (
                <>
                    <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
                        {items.map((i) => (
                            <li key={i.id} className="flex flex-wrap items-center gap-3 p-4">
                                <PreviewThumb file={i.file} onOpen={() => setViewing(i.id)} />
                                <div className="min-w-0 flex-1 basis-40">
                                    <p className="truncate text-sm font-medium">{i.file.name}</p>
                                    <p className="text-xs text-muted-foreground">
                                        {formatFileSize(i.file.size)}
                                        {i.result && ` → ${formatFileSize(i.result.file.size)}`}
                                        {i.result?.note && ` · ${i.result.note}`}
                                    </p>
                                    {i.error && <p className="text-xs text-red-600 dark:text-red-400">{i.error}</p>}
                                </div>
                                {i.result && (
                                    <>
                                        <Button size="sm" variant="outline" onClick={() => setViewing(i.id)}>
                                            <Columns2 className="mr-2 h-4 w-4" />
                                            Compare
                                        </Button>
                                        <Button size="sm" variant="outline" onClick={() => downloadBlob(i.result!.file, i.result!.file.name)}>
                                            <Download className="mr-2 h-4 w-4" />
                                            Download
                                        </Button>
                                    </>
                                )}
                                <Button
                                    size="icon"
                                    variant="ghost"
                                    aria-label={`Remove ${i.file.name}`}
                                    disabled={busy}
                                    onClick={() => setItems((cur) => cur.filter((x) => x.id !== i.id))}
                                >
                                    <Trash2 className="h-4 w-4" />
                                </Button>
                            </li>
                        ))}
                    </ul>

                    <div className="flex flex-wrap gap-3">
                        <Button size="lg" onClick={start} disabled={busy || done.length === items.length}>
                            {busy && <Loader2 className="mr-2 h-5 w-5 animate-spin" />}
                            {busy ? 'Working…' : action}
                        </Button>
                        {done.length > 1 && (
                            <Button size="lg" variant="outline" onClick={zip} disabled={busy}>
                                <Package className="mr-2 h-5 w-5" />
                                Download all (ZIP)
                            </Button>
                        )}
                    </div>

                    {!busy && done.length > 0 && (
                        <SendTo
                            kind="image"
                            current={current}
                            trail={trail}
                            inputSize={finished.reduce((n, i) => n + i.file.size, 0)}
                            output={{ label: doneLabel, size: done.reduce((n, f) => n + f.size, 0) }}
                            getFiles={() => done}
                        />
                    )}
                </>
            )}

            {viewed && (
                <PreviewDialog
                    title={viewed.file.name}
                    items={[{ label: 'Original', file: viewed.file }, ...(viewed.result ? [{ label: doneLabel, file: viewed.result.file }] : [])]}
                    onClose={() => setViewing(null)}
                    onDownload={viewed.result && (() => downloadBlob(viewed.result!.file, viewed.result!.file.name))}
                />
            )}
        </div>
    );
}
