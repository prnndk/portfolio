import { ToolShell } from '@/components/doc-trace/tool-shell';
import { PreviewDialog } from '@/components/file-preview';
import { PdfDrop } from '@/components/pdf-drop';
import { SendTo } from '@/components/tool-send';
import { Button } from '@/components/ui/button';
import { downloadBlob, formatFileSize, getPdfPages, splitPdf } from '@/lib/pdf-utils';
import { useHandoff } from '@/lib/tool-handoff';
import { cn } from '@/lib/utils';
import type { PdfPage } from '@/types/pdf-tools';
import { ChevronLeft, ChevronRight, Download, ListOrdered, Loader2, Trash2 } from 'lucide-react';
import { useCallback, useState } from 'react';
import { toast } from 'sonner';

export default function PdfOrganize() {
    const [file, setFile] = useState<File | null>(null);
    const [original, setOriginal] = useState<PdfPage[]>([]);
    const [pages, setPages] = useState<PdfPage[]>([]);
    const [loading, setLoading] = useState(false);
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState<Uint8Array | null>(null);
    const [viewedPage, setViewedPage] = useState<number | null>(null);
    const [dragged, setDragged] = useState<number | null>(null);

    const onFiles = useCallback(async ([f]: File[]) => {
        if (!f) return;
        setLoading(true);
        try {
            const list = await getPdfPages(f, 0.3);
            setFile(f);
            setOriginal(list);
            setPages(list);
            setResult(null);
        } catch {
            toast.error('This PDF could not be read. It may be password protected or damaged.');
        } finally {
            setLoading(false);
        }
    }, []);
    const trail = useHandoff(onFiles);

    // every edit drops the previous result, so an outdated file can never be downloaded
    const edit = (next: PdfPage[]) => {
        setPages(next);
        setResult(null);
    };
    const move = (from: number, to: number) => {
        if (from === to || to < 0 || to >= pages.length) return;
        const next = [...pages];
        next.splice(to, 0, ...next.splice(from, 1));
        edit(next);
    };

    const changed = pages.length !== original.length || pages.some((p, i) => p !== original[i]);
    const outName = `${file?.name.replace(/\.pdf$/i, '')}_organized.pdf`;

    const save = async () => {
        if (!file) return;
        setBusy(true);
        try {
            const bytes = await splitPdf(
                file,
                pages.map((p) => p.pageNumber),
            );
            setResult(bytes);
            downloadBlob(bytes, outName);
            toast.success('PDF downloaded.');
        } catch (e) {
            toast.error('The PDF could not be saved.');
            console.error(e);
        } finally {
            setBusy(false);
        }
    };

    return (
        <ToolShell
            title="Organize PDF"
            subtitle="Reorder and delete pages • 100% private"
            seoTitle="Reorder & Delete PDF Pages Online – Free, No Upload"
            description="Rearrange PDF pages by drag and drop and delete the ones you do not need. Runs in your browser, no upload, no sign-up."
            url="/tools/pdf-organize"
            icon={ListOrdered}
        >
            {!file ? (
                <PdfDrop onFiles={onFiles} loading={loading} />
            ) : (
                <div className="flex flex-col gap-6">
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
                        <div className="min-w-0">
                            <p className="truncate text-sm font-medium">{file.name}</p>
                            <p className="text-xs text-muted-foreground">
                                {pages.length} of {original.length} pages · {formatFileSize(file.size)}
                            </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            <Button variant="outline" onClick={() => setFile(null)} disabled={busy}>
                                New file
                            </Button>
                            <Button variant="outline" onClick={() => edit(original)} disabled={!changed || busy}>
                                Reset
                            </Button>
                            <Button onClick={save} disabled={!changed || busy}>
                                {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
                                Save & download
                            </Button>
                        </div>
                    </div>

                    {result && (
                        <SendTo
                            kind="pdf"
                            current="/tools/pdf-organize"
                            trail={trail}
                            inputSize={file.size}
                            output={{ label: 'Organized', size: result.byteLength }}
                            getFiles={() => [new File([result as BlobPart], outName, { type: 'application/pdf' })]}
                        />
                    )}

                    <p className="text-sm text-muted-foreground">
                        Drag a page to a new place, or use the arrows below it. Click a page to enlarge it.
                    </p>
                    <ol className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                        {pages.map((p, i) => (
                            <li
                                key={p.pageNumber}
                                draggable={!busy}
                                onDragStart={() => setDragged(i)}
                                onDragEnd={() => setDragged(null)}
                                onDragOver={(e) => e.preventDefault()}
                                onDrop={(e) => {
                                    e.preventDefault();
                                    if (dragged !== null) move(dragged, i);
                                    setDragged(null);
                                }}
                                className={cn(
                                    'cursor-grab overflow-hidden rounded-xl border border-border bg-card transition-opacity',
                                    dragged === i && 'opacity-40',
                                )}
                            >
                                <button
                                    type="button"
                                    onClick={() => setViewedPage(p.pageNumber)}
                                    aria-label={`Enlarge original page ${p.pageNumber}`}
                                    className="flex aspect-[3/4] w-full cursor-zoom-in items-center justify-center bg-muted focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none focus-visible:ring-inset"
                                >
                                    {p.thumbnail && (
                                        <img
                                            src={p.thumbnail}
                                            alt={`Original page ${p.pageNumber}`}
                                            draggable={false}
                                            className="max-h-full max-w-full object-contain"
                                        />
                                    )}
                                </button>
                                <p className="pt-2 text-center text-xs">
                                    <span className="font-medium">{i + 1}</span>
                                    {p.pageNumber !== i + 1 && <span className="text-muted-foreground"> (was {p.pageNumber})</span>}
                                </p>
                                <div className="flex justify-center gap-1 p-2">
                                    <Button
                                        size="icon"
                                        variant="ghost"
                                        aria-label={`Move page ${i + 1} earlier`}
                                        disabled={i === 0 || busy}
                                        onClick={() => move(i, i - 1)}
                                    >
                                        <ChevronLeft className="h-4 w-4" />
                                    </Button>
                                    <Button
                                        size="icon"
                                        variant="ghost"
                                        aria-label={`Delete page ${i + 1}`}
                                        disabled={pages.length === 1 || busy}
                                        onClick={() => edit(pages.filter((x) => x !== p))}
                                    >
                                        <Trash2 className="h-4 w-4" />
                                    </Button>
                                    <Button
                                        size="icon"
                                        variant="ghost"
                                        aria-label={`Move page ${i + 1} later`}
                                        disabled={i === pages.length - 1 || busy}
                                        onClick={() => move(i, i + 1)}
                                    >
                                        <ChevronRight className="h-4 w-4" />
                                    </Button>
                                </div>
                            </li>
                        ))}
                    </ol>
                    {viewedPage && (
                        <PreviewDialog
                            title={file.name}
                            items={[{ label: 'Original', file }]}
                            page={viewedPage}
                            onClose={() => setViewedPage(null)}
                        />
                    )}
                </div>
            )}
        </ToolShell>
    );
}
