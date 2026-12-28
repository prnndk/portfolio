import { Field, Panel, Range, Segmented, inputCls } from '@/components/doc-trace/fields';
import { ToolShell } from '@/components/doc-trace/tool-shell';
import { FilePreview } from '@/components/file-preview';
import { PdfDrop } from '@/components/pdf-drop';
import { SendTo } from '@/components/tool-send';
import { Button } from '@/components/ui/button';
import { type PageNumberOptions, addPageNumbers } from '@/lib/pdf-page-numbers';
import { downloadBlob, formatFileSize, getPdfInfo, readFileAsArrayBuffer } from '@/lib/pdf-utils';
import { useHandoff } from '@/lib/tool-handoff';
import { Download, Hash } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';

const DEFAULTS: PageNumberOptions = { vertical: 'bottom', align: 'center', format: 'n', size: 11, firstPage: 1, startAt: 1 };

export default function PdfPageNumbers() {
    const [file, setFile] = useState<File | null>(null);
    const [pageCount, setPageCount] = useState(0);
    const [options, setOptions] = useState(DEFAULTS);
    const [loading, setLoading] = useState(false);
    const [result, setResult] = useState<Uint8Array | null>(null);
    // stays on the last finished version while the next one is being built
    const [preview, setPreview] = useState<File | null>(null);
    const [page, setPage] = useState(1);

    const set = (patch: Partial<PageNumberOptions>) => setOptions((o) => ({ ...o, ...patch }));

    const onFiles = useCallback(async ([f]: File[]) => {
        if (!f) return;
        setLoading(true);
        try {
            setPageCount((await getPdfInfo(f)).pageCount);
            setOptions((o) => ({ ...o, firstPage: 1 }));
            setPreview(null);
            setPage(1);
            setFile(f);
        } catch {
            toast.error('This PDF could not be read. It may be password protected or damaged.');
        } finally {
            setLoading(false);
        }
    }, []);
    const trail = useHandoff(onFiles);

    // rebuilt shortly after each change: the preview is the real output file
    useEffect(() => {
        setResult(null);
        if (!file) return;
        let alive = true;
        const timer = setTimeout(async () => {
            try {
                const bytes = await addPageNumbers(await readFileAsArrayBuffer(file), options);
                if (!alive) return;
                setResult(bytes);
                setPreview(new File([bytes as BlobPart], file.name, { type: 'application/pdf' }));
            } catch (e) {
                if (alive) toast.error('Page numbers could not be added. The PDF may be protected against editing.');
                console.error(e);
            }
        }, 300);

        return () => {
            alive = false;
            clearTimeout(timer);
        };
    }, [file, options]);

    const outName = `${file?.name.replace(/\.pdf$/i, '')}_numbered.pdf`;

    return (
        <ToolShell
            title="PDF Page Numbers"
            subtitle="Number the pages of a PDF • 100% private"
            seoTitle="Add Page Numbers to PDF Online – Free, No Upload"
            description="Number the pages of a PDF in your browser. Choose the position, format, size and first page. Text stays selectable, files never leave your device."
            url="/tools/pdf-page-numbers"
            icon={Hash}
        >
            {!file ? (
                <PdfDrop onFiles={onFiles} loading={loading} />
            ) : (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
                    <FilePreview file={preview ?? file} label={preview ? 'With page numbers' : 'Your file'} page={page} onPage={setPage} />

                    <div className="flex flex-col gap-4">
                        <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-3">
                            <div className="min-w-0">
                                <p className="truncate text-sm font-medium">{file.name}</p>
                                <p className="text-xs text-muted-foreground">
                                    {pageCount} pages · {formatFileSize(file.size)}
                                </p>
                            </div>
                            <Button variant="outline" size="sm" onClick={() => setFile(null)}>
                                New file
                            </Button>
                        </div>

                        <Panel title="Numbering">
                            <Segmented
                                value={options.vertical}
                                onChange={(vertical) => set({ vertical })}
                                options={[
                                    { value: 'top', label: 'Top' },
                                    { value: 'bottom', label: 'Bottom' },
                                ]}
                            />
                            <Segmented
                                value={options.align}
                                onChange={(align) => set({ align })}
                                options={[
                                    { value: 'left', label: 'Left' },
                                    { value: 'center', label: 'Center' },
                                    { value: 'right', label: 'Right' },
                                ]}
                            />
                            <Segmented
                                value={options.format}
                                onChange={(format) => set({ format })}
                                options={[
                                    { value: 'n', label: '1' },
                                    { value: 'n-of-total', label: '1 / 9' },
                                    { value: 'page-n', label: 'Page 1' },
                                ]}
                            />
                            <Range label="Size" value={options.size} min={7} max={24} unit=" pt" onChange={(size) => set({ size })} />
                            <Field label="First numbered page" hint="Set 2 to leave a cover page without a number.">
                                <input
                                    type="number"
                                    min={1}
                                    max={pageCount}
                                    value={options.firstPage}
                                    onChange={(e) => set({ firstPage: Math.min(pageCount, Math.max(1, Math.trunc(Number(e.target.value)) || 1)) })}
                                    className={inputCls}
                                />
                            </Field>
                            <Field label="Start counting at">
                                <input
                                    type="number"
                                    min={0}
                                    max={99999}
                                    value={options.startAt}
                                    onChange={(e) => set({ startAt: Math.min(99999, Math.max(0, Math.trunc(Number(e.target.value)) || 0)) })}
                                    className={inputCls}
                                />
                            </Field>
                        </Panel>

                        <Button size="lg" disabled={!result} onClick={() => result && downloadBlob(result, outName)}>
                            <Download className="mr-2 h-5 w-5" />
                            Download
                        </Button>
                        {result && (
                            <SendTo
                                kind="pdf"
                                current="/tools/pdf-page-numbers"
                                trail={trail}
                                inputSize={file.size}
                                output={{ label: 'Numbered', size: result.byteLength }}
                                getFiles={() => [new File([result as BlobPart], outName, { type: 'application/pdf' })]}
                            />
                        )}
                    </div>
                </div>
            )}
        </ToolShell>
    );
}
