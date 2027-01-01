import { useEffect, useState } from 'react';

/** A temporary address for a file, released when the file changes or the page closes. */
export function useObjectUrl(file: Blob | null): string | null {
    const [url, setUrl] = useState<string | null>(null);
    useEffect(() => {
        if (!file) return setUrl(null);
        const next = URL.createObjectURL(file);
        setUrl(next);

        return () => URL.revokeObjectURL(next);
    }, [file]);

    return url;
}
