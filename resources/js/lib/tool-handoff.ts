import { router } from '@inertiajs/react';
import { useEffect, useState } from 'react';

/** One step of a file's journey through the tools, e.g. "Compressed" at 190 KB. */
export interface Stage {
    label: string;
    size: number;
}

export type ToolKind = 'pdf' | 'image' | 'media';

export const NEXT_TOOLS: { href: string; label: string; kinds: ToolKind[] }[] = [
    { href: '/tools/pdf-compress', label: 'Compress PDF', kinds: ['pdf'] },
    { href: '/tools/watermark', label: 'Watermark PDF', kinds: ['pdf'] },
    { href: '/tools/pdf-sign', label: 'Sign PDF', kinds: ['pdf'] },
    { href: '/tools/pdf-merge', label: 'Merge PDF', kinds: ['pdf'] },
    { href: '/tools/pdf-split', label: 'Split PDF', kinds: ['pdf'] },
    { href: '/tools/pdf-rotate', label: 'Rotate PDF', kinds: ['pdf'] },
    { href: '/tools/pdf-organize', label: 'Organize pages', kinds: ['pdf'] },
    { href: '/tools/pdf-page-numbers', label: 'Add page numbers', kinds: ['pdf'] },
    { href: '/tools/pdf-to-images', label: 'PDF to images', kinds: ['pdf'] },
    { href: '/tools/image-compress', label: 'Compress image', kinds: ['image'] },
    { href: '/tools/image-watermark', label: 'Watermark image', kinds: ['image'] },
    { href: '/tools/jpg-to-pdf', label: 'Images to PDF', kinds: ['image'] },
    { href: '/tools/redact', label: 'Redact', kinds: ['pdf', 'image'] },
    { href: '/tools/pdf-password', label: 'Password', kinds: ['pdf'] },
    { href: '/tools/image-to-text', label: 'Image to text', kinds: ['pdf', 'image'] },
    { href: '/tools/compress-image-to-size', label: 'Fit image to KB', kinds: ['image'] },
    { href: '/tools/pas-foto', label: 'Pas foto', kinds: ['image'] },
    { href: '/tools/remove-photo-metadata', label: 'Remove metadata', kinds: ['image'] },
    { href: '/tools/photo-editor', label: 'Edit photo', kinds: ['image'] },
    { href: '/tools/image-enhancer', label: 'Enhance image', kinds: ['image'] },
    { href: '/tools/photo-healing', label: 'Heal photo', kinds: ['image'] },
    { href: '/tools/video-converter', label: 'Convert', kinds: ['media'] },
    { href: '/tools/mp3-mp4-cutter', label: 'Cut', kinds: ['media'] },
    { href: '/tools/verify', label: 'Verify', kinds: ['pdf', 'image'] },
];

// The files live in memory only: navigation between tools is a client-side visit, so they never touch the server.
let pending: { files: File[]; trail: Stage[] } | null = null;

export function sendTo(href: string, files: File[], trail: Stage[]) {
    pending = { files, trail };
    router.visit(href);
}

/** Lets a tool page pick up files another tool handed over. `onFiles` is the same function its dropzone uses. */
export function useHandoff(onFiles: (files: File[]) => void): Stage[] {
    const [trail, setTrail] = useState<Stage[]>([]);
    useEffect(() => {
        const p = pending;
        pending = null;
        if (!p) return;
        setTrail(p.trail);
        onFiles(p.files);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once on arrival
    }, []);

    return trail;
}
