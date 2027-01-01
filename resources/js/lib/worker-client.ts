export class StoppedError extends Error {}

type Reply<R> = { progress: number; label?: string } | { done: R } | { error: string };

/**
 * Runs one job at a time in a module worker that is loaded by URL. That matters: a worker loaded by URL follows its own
 * response headers, while the page (and blob workers made by it) has a CSP that forbids WebAssembly.
 */
export class WorkerClient<Job, Result> {
    private worker: Worker | null = null;
    private cancel: (() => void) | null = null;

    constructor(private url: string) {}

    run(job: Job, onProgress: (fraction: number, label?: string) => void = () => {}, transfer: Transferable[] = []): Promise<Result> {
        this.worker ??= this.start();
        const worker = this.worker;

        return new Promise<Result>((resolve, reject) => {
            this.cancel = () => reject(new StoppedError('Stopped.'));
            worker.onmessage = ({ data }: MessageEvent<Reply<Result>>) => {
                if ('progress' in data) return onProgress(data.progress, data.label);
                this.cancel = null;
                if ('done' in data) resolve(data.done);
                else reject(new Error(data.error));
            };
            worker.onerror = (e) => {
                console.error(e);
                this.stop();
                reject(new Error('This tool could not start. Check your connection and reload the page.'));
            };
            worker.postMessage(job, transfer);
        });
    }

    /** Ends the running job and frees all memory; the next job starts a fresh worker. */
    stop() {
        this.worker?.terminate();
        this.worker = null;
        this.cancel?.();
        this.cancel = null;
    }

    private start() {
        // in development Vite serves scripts from another port, and a worker must come from the page's own origin
        const url = import.meta.env.DEV
            ? URL.createObjectURL(new Blob([`import ${JSON.stringify(new URL(this.url, import.meta.url).href)}`], { type: 'text/javascript' }))
            : this.url;

        return new Worker(url, { type: 'module' });
    }
}
