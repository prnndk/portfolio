import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { type PdfjsDoc, openPdf, renderPage } from '@/lib/doc-trace/pdf-render';
import { decodeImage } from '@/lib/image-io';
import { formatFileSize } from '@/lib/pdf-utils';
import { cn } from '@/lib/utils';
import { ChevronLeft, ChevronRight, Download, ImageOff, LockKeyhole, Maximize2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

const drop = (s: PdfjsDoc | ImageBitmap) => (s instanceof ImageBitmap ? s.close() : void s.loadingTask.destroy());

/**
 * A picture or PDF page drawn on a canvas. Phones do not show PDFs inside an iframe, and browsers other than Safari cannot
 * show HEIC, so both go through our own decoders. Pass the same `File` object between renders: a new one is loaded again.
 */
export function FilePreview({
    file,
    label,
    page: givenPage,
    onPage,
    large = false,
    className,
}: {
    file: File;
    label: string;
    /** Set both to control the page from outside, for example to turn two previews together. */
    page?: number;
    onPage?: (page: number) => void;
    /** Used in the dialog: more detail, no enlarge button. */
    large?: boolean;
    className?: string;
}) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const [source, setSource] = useState<PdfjsDoc | ImageBitmap | null>(null);
    const [pages, setPages] = useState(1);
    const [ownPage, setOwnPage] = useState(1);
    const [state, setState] = useState<'loading' | 'ready' | 'locked' | 'failed'>('loading');
    const [enlarged, setEnlarged] = useState(false);
    const page = Math.min(pages, Math.max(1, givenPage ?? ownPage));
    const turn = onPage ?? setOwnPage;

    useEffect(() => {
        let alive = true;
        let opened: PdfjsDoc | ImageBitmap | null = null;
        setSource(null);
        setState('loading');
        setOwnPage(1);
        (isPdf(file) ? openPdf(file) : decodeImage(file)).then(
            (s) => {
                if (!alive) return drop(s);
                opened = s;
                setPages(s instanceof ImageBitmap ? 1 : s.numPages);
                setSource(s);
            },
            (e) => alive && setState((e as Error)?.name === 'PasswordException' ? 'locked' : 'failed'),
        );

        return () => {
            alive = false;
            if (opened) drop(opened);
        };
    }, [file]);

    useEffect(() => {
        if (!source) return;
        let alive = true;
        (async () => {
            let picture: ImageBitmap | HTMLCanvasElement;
            if (source instanceof ImageBitmap) picture = source;
            else {
                const { width } = (await source.getPage(page)).getViewport({ scale: 1 });
                picture = await renderPage(source, page, Math.min(large ? 3 : 2, (large ? 1800 : 1200) / width));
            }
            const c = canvas.current;
            if (!alive || !c) return;
            const k = Math.min(1, (large ? 2400 : 1200) / Math.max(picture.width, picture.height));
            c.width = Math.max(1, Math.round(picture.width * k));
            c.height = Math.max(1, Math.round(picture.height * k));
            c.getContext('2d')!.drawImage(picture, 0, 0, c.width, c.height);
            setState('ready');
        })().catch(() => alive && setState('failed'));

        return () => {
            alive = false;
        };
    }, [source, page, large]);

    const failed = state === 'locked' || state === 'failed';

    return (
        <figure className={cn('flex min-w-0 flex-col gap-2', className)}>
            <div
                className={cn(
                    'relative flex min-h-64 items-center justify-center overflow-hidden rounded-2xl border border-border bg-muted/40 p-3',
                    state === 'loading' && 'motion-safe:animate-pulse',
                )}
                aria-busy={state === 'loading'}
            >
                <canvas
                    ref={canvas}
                    // starts at 0 so an empty canvas takes no room; the previous page stays visible while the next one loads
                    width={0}
                    height={0}
                    role="img"
                    aria-label={pages > 1 ? `${label}, page ${page} of ${pages}` : label}
                    className={cn('max-w-full rounded-sm shadow-sm', !(large && pdfOf(source)) && 'max-h-[65vh]', failed && 'hidden')}
                />
                {failed && (
                    <p className="flex flex-col items-center gap-2 px-4 text-center text-sm text-muted-foreground" role="status">
                        {state === 'locked' ? <LockKeyhole className="h-8 w-8" /> : <ImageOff className="h-8 w-8" />}
                        {state === 'locked' ? 'Password protected, so there is nothing to show yet.' : 'No preview for this file.'}
                    </p>
                )}
                {!large && state === 'ready' && (
                    <Button
                        type="button"
                        size="icon"
                        variant="secondary"
                        aria-label={`Enlarge: ${label}`}
                        title="Enlarge"
                        onClick={() => setEnlarged(true)}
                        className="absolute right-3 bottom-3 size-11 rounded-full shadow-md"
                    >
                        <Maximize2 className="h-4 w-4" />
                    </Button>
                )}
            </div>
            <figcaption
                className={cn(
                    'flex min-h-11 flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground',
                    // a full-size page is taller than the dialog, so the page buttons stay above it
                    large && 'sticky top-0 z-10 order-first bg-background',
                )}
            >
                <span>
                    <span className="font-medium text-foreground">{label}</span> · {formatFileSize(file.size)}
                </span>
                {pages > 1 && !failed && (
                    <span className="flex items-center gap-2">
                        <Button
                            type="button"
                            size="icon"
                            variant="outline"
                            className="size-11"
                            aria-label={`Previous page: ${label}`}
                            disabled={page <= 1}
                            onClick={() => turn(page - 1)}
                        >
                            <ChevronLeft className="h-4 w-4" />
                        </Button>
                        <span className="font-mono tabular-nums" aria-live="polite">
                            {page} / {pages}
                        </span>
                        <Button
                            type="button"
                            size="icon"
                            variant="outline"
                            className="size-11"
                            aria-label={`Next page: ${label}`}
                            disabled={page >= pages}
                            onClick={() => turn(page + 1)}
                        >
                            <ChevronRight className="h-4 w-4" />
                        </Button>
                    </span>
                )}
            </figcaption>
            {!large && enlarged && <PreviewDialog title={file.name} items={[{ label, file }]} page={page} onClose={() => setEnlarged(false)} />}
        </figure>
    );
}

const pdfOf = (s: PdfjsDoc | ImageBitmap | null) => !!s && !(s instanceof ImageBitmap);

export interface PreviewItem {
    label: string;
    file: File;
}

/** Large view of one file, or of two next to each other. Mount it to open it. */
export function PreviewDialog({
    title,
    items,
    page: firstPage = 1,
    onClose,
    onDownload,
}: {
    title: string;
    items: PreviewItem[];
    page?: number;
    onClose: () => void;
    onDownload?: () => void;
}) {
    const [page, setPage] = useState(firstPage);

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="flex max-h-[92dvh] flex-col gap-4 overflow-hidden p-4 sm:max-w-5xl sm:p-6">
                <div className="flex flex-wrap items-center gap-3 pr-10">
                    <DialogTitle className="min-w-0 flex-1 truncate leading-normal">{title}</DialogTitle>
                    {onDownload && (
                        <Button size="sm" onClick={onDownload}>
                            <Download className="mr-2 h-4 w-4" />
                            Download
                        </Button>
                    )}
                </div>
                <DialogDescription className="sr-only">Large preview. Press Escape to close.</DialogDescription>
                <div className={cn('grid min-h-0 gap-4 overflow-y-auto overscroll-contain', items.length > 1 && 'sm:grid-cols-2')}>
                    {items.map((i) => (
                        <FilePreview key={i.label} large file={i.file} label={i.label} page={page} onPage={setPage} />
                    ))}
                </div>
            </DialogContent>
        </Dialog>
    );
}

// one at a time: a phone runs out of memory when it decodes many photos together
let queue: Promise<unknown> = Promise.resolve();

function thumbnail(file: File, wanted: () => boolean): Promise<string | null> {
    const job = queue.then(async () => {
        if (!wanted()) return null;
        const photo = await decodeImage(file);
        const k = 160 / Math.min(photo.width, photo.height);
        const c = document.createElement('canvas');
        c.width = c.height = 160;
        c.getContext('2d')!.drawImage(photo, (160 - photo.width * k) / 2, (160 - photo.height * k) / 2, photo.width * k, photo.height * k);
        photo.close();

        return c.toDataURL('image/webp', 0.8);
    });
    queue = job.catch(() => undefined);

    return job;
}

/** Small square picture that opens the large view. */
export function PreviewThumb({ file, onOpen }: { file: File; onOpen: () => void }) {
    const [src, setSrc] = useState<string | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let alive = true;
        thumbnail(file, () => alive).then(
            (s) => alive && setSrc(s),
            () => alive && setFailed(true),
        );

        return () => {
            alive = false;
        };
    }, [file]);

    return (
        <button
            type="button"
            onClick={onOpen}
            disabled={failed}
            aria-label={failed ? `No preview for ${file.name}` : `Preview ${file.name}`}
            className={cn(
                'flex size-16 shrink-0 cursor-zoom-in items-center justify-center overflow-hidden rounded-lg border border-border bg-muted transition-colors hover:border-primary focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none disabled:cursor-default disabled:hover:border-border',
                !src && !failed && 'motion-safe:animate-pulse',
            )}
        >
            {src && <img src={src} alt="" className="h-full w-full object-cover" />}
            {failed && <ImageOff className="h-5 w-5 text-muted-foreground" />}
        </button>
    );
}
