import { StoppedError, WorkerClient } from '@/lib/worker-client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';

/** Runs jobs in a worker and tracks their progress. `run` gives null when the job failed or was stopped. */
export function useWorkerJob<Job, Result>(url: string) {
    const client = useMemo(() => new WorkerClient<Job, Result>(url), [url]);
    const [progress, setProgress] = useState<{ fraction: number; label?: string } | null>(null);
    const latest = useRef(0);
    useEffect(() => () => client.stop(), [client]);

    const run = useCallback(
        async (job: Job, transfer?: Transferable[]) => {
            const id = ++latest.current;
            setProgress({ fraction: 0 });
            try {
                return await client.run(job, (fraction, label) => setProgress({ fraction, label }), transfer);
            } catch (e) {
                if (!(e instanceof StoppedError)) {
                    console.error(e);
                    toast.error((e as Error).message);
                }

                return null;
            } finally {
                // a stopped job ends after the next one has started
                if (id === latest.current) setProgress(null);
            }
        },
        [client],
    );
    const stop = useCallback(() => client.stop(), [client]);

    return { run, stop, progress };
}
