import { Loader2, Upload } from 'lucide-react';
import { useDropzone } from 'react-dropzone';

/** Single-PDF drop area. */
export function PdfDrop({ onFiles, loading }: { onFiles: (files: File[]) => void; loading: boolean }) {
    const { getRootProps, getInputProps, isDragActive } = useDropzone({
        onDrop: onFiles,
        accept: { 'application/pdf': ['.pdf'] },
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
                <h2 className="text-lg font-semibold">{isDragActive ? 'Drop your PDF here' : 'Drag & drop a PDF here'}</h2>
                <p className="text-sm text-muted-foreground">or click to choose a file. It never leaves your device.</p>
            </div>
        </div>
    );
}
