'use client';

import { PageHeader } from '@/components/portfolio/page-header';
import { Seo } from '@/components/seo';
import GuestLayout from '@/layouts/guest-layout';
import { cn } from '@/lib/utils';
import { Tool } from '@/types/image-compressor';
import { Link } from '@inertiajs/react';
import { motion } from 'framer-motion';
import { ArrowRight, FileText, Film, ImageIcon, Palette, Scissors, Sparkles, Wand2, Zap } from 'lucide-react';

// Available tools list
const tools: Tool[] = [
    {
        id: 'image-compress',
        name: 'Image Compressor',
        description: 'Compress your images locally without uploading to any server. Adjust quality, crop, rotate, and convert formats.',
        icon: 'ImageIcon',
        href: '/tools/image-compress',
        category: 'image',
        isNew: true,
        isFeatured: true,
    },
    {
        id: 'jpg-to-pdf',
        name: 'JPG to PDF',
        description: 'Convert JPG, PNG, and other images into a PDF document. Arrange pages, set size and orientation.',
        icon: 'FileImage',
        href: '/tools/jpg-to-pdf',
        category: 'pdf',
        isNew: true,
    },
    {
        id: 'pdf-merge',
        name: 'PDF Merge',
        description: 'Combine multiple PDF files into a single document. Drag to reorder pages before merging.',
        icon: 'Merge',
        href: '/tools/pdf-merge',
        category: 'pdf',
        isNew: true,
    },
    {
        id: 'pdf-split',
        name: 'PDF Split',
        description: 'Extract specific pages or split a PDF into multiple files. Select the pages you need.',
        icon: 'Scissors',
        href: '/tools/pdf-split',
        category: 'pdf',
        isNew: true,
    },
    {
        id: 'pdf-to-images',
        name: 'PDF to Images',
        description: 'Convert each page of a PDF into high-quality JPG or PNG images. Download individually or as ZIP.',
        icon: 'ImageDown',
        href: '/tools/pdf-to-images',
        category: 'pdf',
        isNew: true,
    },
    {
        id: 'pdf-compress',
        name: 'PDF Compress',
        description: 'Reduce PDF file size by shrinking the photos inside it. Text stays searchable.',
        icon: 'FileDown',
        href: '/tools/pdf-compress',
        category: 'pdf',
        isNew: true,
    },
    {
        id: 'pdf-rotate',
        name: 'PDF Rotate',
        description: 'Rotate individual or all pages of a PDF by 90°, 180°, or 270°. Preview changes instantly.',
        icon: 'RotateCw',
        href: '/tools/pdf-rotate',
        category: 'pdf',
        isNew: true,
    },
    {
        id: 'pdf-organize',
        name: 'Organize PDF',
        description: 'Reorder pages by drag and drop and delete the ones you do not need.',
        icon: 'ListOrdered',
        href: '/tools/pdf-organize',
        category: 'pdf',
        isNew: true,
    },
    {
        id: 'pdf-page-numbers',
        name: 'PDF Page Numbers',
        description: 'Number the pages of a PDF. Choose the position, format, size and first page.',
        icon: 'Hash',
        href: '/tools/pdf-page-numbers',
        category: 'pdf',
        isNew: true,
    },
    {
        id: 'qr-code',
        name: 'QR Code Generator',
        description: 'Create a QR code for a link, text or Wi-Fi network and download it as PNG or SVG.',
        icon: 'QrCode',
        href: '/tools/qr-code',
        category: 'utility',
        isNew: true,
    },
    {
        id: 'redact',
        name: 'Redact PDF & Images',
        description: 'Black out names, ID numbers, faces and signatures in PDFs and pictures. The content is really removed.',
        icon: 'EyeOff',
        href: '/tools/redact',
        category: 'utility',
        isNew: true,
        isFeatured: true,
    },
    {
        id: 'pdf-password',
        name: 'PDF Password',
        description: 'Lock a PDF with a password, or remove a password you know.',
        icon: 'LockKeyhole',
        href: '/tools/pdf-password',
        category: 'pdf',
        isNew: true,
    },
    {
        id: 'image-to-text',
        name: 'Image to Text (OCR)',
        description: 'Read Indonesian or English text from photos, screenshots and scanned PDFs.',
        icon: 'ScanText',
        href: '/tools/image-to-text',
        category: 'converter',
        isNew: true,
    },
    {
        id: 'compress-image-to-size',
        name: 'Compress Image to Size',
        description: 'Get a photo under 100, 200 or 500 KB for job applications and online forms.',
        icon: 'Target',
        href: '/tools/compress-image-to-size',
        category: 'image',
        isNew: true,
    },
    {
        id: 'heic-to-jpg',
        name: 'HEIC to JPG',
        description: 'Convert iPhone HEIC photos to JPG, many at once.',
        icon: 'FileImage',
        href: '/tools/heic-to-jpg',
        category: 'converter',
        isNew: true,
    },
    {
        id: 'pas-foto',
        name: 'Pas Foto Maker',
        description: 'Crop a pas foto in 2x3, 3x4 or 4x6 cm and get a print sheet for 4R or A4.',
        icon: 'Contact',
        href: '/tools/pas-foto',
        category: 'image',
        isNew: true,
    },
    {
        id: 'remove-photo-metadata',
        name: 'Remove Photo Metadata',
        description: 'Delete GPS location, camera model and dates from photos without losing quality.',
        icon: 'MapPinOff',
        href: '/tools/remove-photo-metadata',
        category: 'image',
        isNew: true,
    },
    {
        id: 'watermark',
        name: 'Watermark & Trace',
        description: 'Watermark a PDF with custom text, tilt and spacing, a different mark per page, and trace shared copies back to their source.',
        icon: 'Stamp',
        href: '/tools/watermark',
        category: 'pdf',
        isNew: true,
        isFeatured: true,
    },
    {
        id: 'image-watermark',
        name: 'Image Watermark',
        description: 'Watermark photos and scans, and hide an invisible code in the pixels so a leaked copy can be traced.',
        icon: 'Stamp',
        href: '/tools/image-watermark',
        category: 'image',
        isNew: true,
    },
    {
        id: 'pdf-sign',
        name: 'Sign PDF',
        description: 'Place a PNG or hand-drawn signature anywhere on a PDF, with an optional integrity seal and QR.',
        icon: 'PenLine',
        href: '/tools/pdf-sign',
        category: 'pdf',
        isNew: true,
    },
    {
        id: 'verify',
        name: 'Verify Document',
        description: 'Check whether a PDF or picture is an authentic registered copy, who it was prepared for, and whether it was altered.',
        icon: 'FileSearch',
        href: '/tools/verify',
        category: 'utility',
        isNew: true,
    },
    {
        id: 'photo-editor',
        name: 'Photo Editor',
        description: 'Crop, turn and resize a photo, adjust its colours and add text.',
        icon: 'SlidersHorizontal',
        href: '/tools/photo-editor',
        category: 'image',
        isNew: true,
    },
    {
        id: 'image-enhancer',
        name: 'Image Enhancer',
        description: 'Sharpen a photo, remove noise and enlarge it 2x or 4x with AI in your browser.',
        icon: 'Sparkles',
        href: '/tools/image-enhancer',
        category: 'image',
        isNew: true,
    },
    {
        id: 'photo-healing',
        name: 'Photo Healing',
        description: 'Brush over scratches, spots or unwanted objects and AI fills in the background.',
        icon: 'WandSparkles',
        href: '/tools/photo-healing',
        category: 'image',
        isNew: true,
    },
    {
        id: 'video-converter',
        name: 'Video Converter',
        description: 'Turn MOV, WebM or MKV into MP4, or save the sound of a video as MP3.',
        icon: 'FileVideo',
        href: '/tools/video-converter',
        category: 'media',
        isNew: true,
    },
    {
        id: 'mp3-mp4-cutter',
        name: 'MP3 & MP4 Cutter',
        description: 'Keep only the part of a song or video you need. MP3 is cut without quality loss.',
        icon: 'Scissors',
        href: '/tools/mp3-mp4-cutter',
        category: 'media',
        isNew: true,
    },
];

const categoryColors: Record<string, string> = {
    image: 'from-blue-500/20 to-cyan-500/20 dark:from-blue-900/30 dark:to-cyan-900/30',
    text: 'from-purple-500/20 to-pink-500/20 dark:from-purple-900/30 dark:to-pink-900/30',
    utility: 'from-green-500/20 to-emerald-500/20 dark:from-green-900/30 dark:to-emerald-900/30',
    converter: 'from-orange-500/20 to-amber-500/20 dark:from-orange-900/30 dark:to-amber-900/30',
    media: 'from-violet-500/20 to-indigo-500/20 dark:from-violet-900/30 dark:to-indigo-900/30',
    pdf: 'from-red-500/20 to-rose-500/20 dark:from-red-900/30 dark:to-rose-900/30',
};

const categoryIcons: Record<string, React.ElementType> = {
    image: ImageIcon,
    text: FileText,
    utility: Wand2,
    converter: Scissors,
    media: Film,
    pdf: FileText,
};

function ToolCard({ tool, index }: { tool: Tool; index: number }) {
    const CategoryIcon = categoryIcons[tool.category];

    return (
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: index * 0.1 }}>
            <Link
                href={tool.href}
                className={cn(
                    'group relative flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-card p-6 transition-all duration-300',
                    'hover:-translate-y-1 hover:border-primary/50 hover:shadow-xl hover:shadow-primary/5',
                )}
            >
                {/* Gradient background */}
                <div
                    className={cn(
                        'absolute inset-0 bg-gradient-to-br opacity-0 transition-opacity duration-500 group-hover:opacity-100',
                        categoryColors[tool.category],
                    )}
                />

                {/* Badges */}
                <div className="relative mb-4 flex items-center gap-2">
                    {tool.isNew && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-green-500/10 px-2.5 py-0.5 text-xs font-medium text-green-600 dark:text-green-400">
                            <Sparkles className="h-3 w-3" />
                            New
                        </span>
                    )}
                    {tool.isFeatured && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-600 dark:text-amber-400">
                            <Zap className="h-3 w-3" />
                            Featured
                        </span>
                    )}
                </div>

                {/* Icon */}
                <div className="relative mb-4">
                    <div className="inline-flex h-14 w-14 items-center justify-center rounded-xl bg-primary/10 text-primary transition-transform duration-300 group-hover:scale-110">
                        <CategoryIcon className="h-7 w-7" />
                    </div>
                </div>

                {/* Content */}
                <div className="relative flex-1">
                    <h3 className="font-heading text-xl font-semibold text-foreground transition-colors group-hover:text-primary">{tool.name}</h3>
                    <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{tool.description}</p>
                </div>

                {/* Footer */}
                <div className="relative mt-4 flex items-center text-sm font-medium text-primary opacity-0 transition-opacity duration-300 group-hover:opacity-100">
                    <span>Get Started</span>
                    <ArrowRight className="ml-1 h-4 w-4 transition-transform group-hover:translate-x-1" />
                </div>

                {/* Decorative corner gradient */}
                <div className="absolute -right-10 -bottom-10 h-32 w-32 rounded-full bg-gradient-to-tl from-primary/10 to-transparent opacity-0 transition-opacity duration-500 group-hover:opacity-100" />
            </Link>
        </motion.div>
    );
}

export default function ToolsIndex() {
    return (
        <GuestLayout>
            <Seo
                title="Free Online Tools – Image Compressor, PDF Merge, Split & More"
                description="Collection of free online tools for image compression, PDF merging, splitting, rotating, compressing and converting. All tools work 100% locally in your browser — no uploads, no data leaves your device."
                url="/tools"
                jsonLd={[
                    {
                        '@context': 'https://schema.org',
                        '@type': 'CollectionPage',
                        name: 'Free Online Tools',
                        description:
                            'Collection of free online tools for image compression, PDF merging, splitting, rotating, compressing and converting. All processing happens locally in your browser.',
                        url: 'https://aryagading.com/tools',
                        isPartOf: {
                            '@type': 'WebSite',
                            name: 'Arya Gading Prinandika',
                            url: 'https://aryagading.com',
                        },
                        mainEntity: {
                            '@type': 'ItemList',
                            itemListElement: tools.map((tool, i) => ({
                                '@type': 'ListItem',
                                position: i + 1,
                                name: tool.name,
                                url: `https://aryagading.com${tool.href}`,
                            })),
                        },
                    },
                    {
                        '@context': 'https://schema.org',
                        '@type': 'BreadcrumbList',
                        itemListElement: [
                            { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://aryagading.com' },
                            { '@type': 'ListItem', position: 2, name: 'Tools', item: 'https://aryagading.com/tools' },
                        ],
                    },
                ]}
            />

            <div className="mx-auto w-full max-w-6xl px-4 pt-28 sm:px-6 md:pt-36">
                <PageHeader
                    title="Online Tools"
                    description="Free to use, and your files never leave the browser. Helping me, helping you and helping everyone else."
                />
            </div>

            {/* Tools Grid */}
            <section className="pb-24">
                <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
                    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                        {tools.map((tool, index) => (
                            <ToolCard key={tool.id} tool={tool} index={index} />
                        ))}

                        {/* Coming Soon Card */}
                        <motion.div
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.5, delay: tools.length * 0.1 }}
                            className="relative flex h-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border bg-muted/30 p-8 text-center"
                        >
                            <div className="mb-4 inline-flex h-14 w-14 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                                <Palette className="h-7 w-7" />
                            </div>
                            <h3 className="font-heading text-lg font-semibold text-muted-foreground">More Tools Coming Soon</h3>
                            <p className="mt-2 text-sm text-muted-foreground/70">New tools will be available soon. Stay tuned!</p>
                        </motion.div>
                    </div>
                </div>
            </section>
        </GuestLayout>
    );
}
