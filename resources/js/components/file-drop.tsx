import { Loader2, Upload } from 'lucide-react';
import { type Accept, useDropzone } from 'react-dropzone';
import { toast } from 'sonner';

/** Drop area for one file. */
export function FileDrop({
    accept,
    what,
    formats,
    loading,
    onFiles,
}: {
    accept: Accept;
    /** With article: "a photo". */
    what: string;
    formats: string;
    loading: boolean;
    onFiles: (files: File[]) => void;
}) {
    const { getRootProps, getInputProps, isDragActive } = useDropzone({
        onDropAccepted: onFiles,
        onDropRejected: (r) => toast.error(r.length > 1 ? 'One file at a time, please.' : `Only ${formats} files work here.`),
        accept,
        multiple: false,
        disabled: loading,
    });

    return (
        <div
            {...getRootProps()}
            className={`flex min-h-[16rem] cursor-pointer flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed px-6 text-center transition-colors ${isDragActive ? 'border-primary bg-primary/10' : 'border-border bg-muted/30 hover:border-primary/50 hover:bg-primary/5'}`}
        >
            <input {...getInputProps()} />
            {loading ? <Loader2 className="h-10 w-10 animate-spin text-primary" /> : <Upload className="h-10 w-10 text-primary" />}
            <div>
                <h2 className="text-lg font-semibold">{isDragActive ? 'Drop it here' : `Drag & drop ${what} here`}</h2>
                <p className="text-sm text-muted-foreground">or click to choose. {formats}. It never leaves your device.</p>
            </div>
        </div>
    );
}
