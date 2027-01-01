'use client';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cropOnSource } from '@/lib/photo-edit';
import { cn } from '@/lib/utils';
import { CompressedImage, CropData } from '@/types/image-compressor';
import {
    Check,
    Crop,
    FlipHorizontal,
    FlipVertical,
    Monitor,
    Move,
    RectangleHorizontal,
    RotateCcw,
    RotateCw,
    Smartphone,
    Square,
    X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

const aspectRatios = [
    { id: 'free', label: 'Free', icon: Move, ratio: null },
    { id: '1:1', label: '1:1', icon: Square, ratio: 1 },
    { id: '4:3', label: '4:3', icon: RectangleHorizontal, ratio: 4 / 3 },
    { id: '16:9', label: '16:9', icon: Monitor, ratio: 16 / 9 },
    { id: '9:16', label: '9:16', icon: Smartphone, ratio: 9 / 16 },
    { id: '3:2', label: '3:2', icon: RectangleHorizontal, ratio: 3 / 2 },
];

interface ImageEditorModalProps {
    image: CompressedImage | null;
    isOpen: boolean;
    onClose: () => void;
    onSave: (updates: { cropData?: CropData; rotation: number; flipHorizontal: boolean; flipVertical: boolean }) => void;
}

interface CropBox {
    x: number;
    y: number;
    width: number;
    height: number;
}

export function ImageEditorModal({ image, isOpen, onClose, onSave }: ImageEditorModalProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const imageRef = useRef<HTMLImageElement>(null);
    const cropBoxRef = useRef<CropBox | null>(null);

    // Local edit state
    const [rotation, setRotation] = useState(0);
    const [flipHorizontal, setFlipHorizontal] = useState(false);
    const [flipVertical, setFlipVertical] = useState(false);

    // Crop state
    const [isCropping, setIsCropping] = useState(false);
    const [selectedRatio, setSelectedRatio] = useState<string>('free');
    const [cropBox, setCropBox] = useState<CropBox | null>(null);
    cropBoxRef.current = cropBox;
    const [isDragging, setIsDragging] = useState(false);
    const [dragType, setDragType] = useState<'move' | 'resize' | null>(null);
    const [dragStart, setDragStart] = useState<{ x: number; y: number; box: CropBox } | null>(null);
    const [resizeHandle, setResizeHandle] = useState<string | null>(null);
    const [imageLoaded, setImageLoaded] = useState(false);
    const [naturalSize, setNaturalSize] = useState({ width: 0, height: 0 });

    // Reset state when image changes
    useEffect(() => {
        if (image) {
            setRotation(image.rotation);
            setFlipHorizontal(image.flipHorizontal);
            setFlipVertical(image.flipVertical);
            setIsCropping(false);
            setCropBox(null);
            setSelectedRatio('free');
            setImageLoaded(false);
        }
    }, [image]);

    // size of the picture as it is shown, turned
    const sideways = rotation % 180 !== 0;
    const shownWidth = (sideways ? naturalSize.height : naturalSize.width) || 1;
    const shownHeight = (sideways ? naturalSize.width : naturalSize.height) || 1;
    const shape = shownWidth / shownHeight;

    // Initialize crop box when enabling crop mode
    const initializeCropBox = useCallback(() => {
        if (!imageRef.current) return;

        const img = imageRef.current;
        const rect = img.getBoundingClientRect();

        // Set initial crop box to 80% of image
        const ratio = aspectRatios.find((r) => r.id === selectedRatio)?.ratio;
        let width = rect.width * 0.8;
        let height = rect.height * 0.8;

        if (ratio) {
            // Adjust to maintain aspect ratio
            if (width / height > ratio) {
                width = height * ratio;
            } else {
                height = width / ratio;
            }
        }

        const x = (rect.width - width) / 2;
        const y = (rect.height - height) / 2;

        setCropBox({ x, y, width, height });
    }, [selectedRatio]);

    // When entering crop mode, changing ratio or turning the picture
    useEffect(() => {
        if (isCropping && imageLoaded) {
            initializeCropBox();
        }
    }, [isCropping, imageLoaded, initializeCropBox, sideways]);

    // Update crop box when ratio changes
    useEffect(() => {
        if (isCropping && cropBoxRef.current && imageRef.current) {
            const ratio = aspectRatios.find((r) => r.id === selectedRatio)?.ratio;
            if (ratio) {
                const img = imageRef.current;
                const rect = img.getBoundingClientRect();
                const currentBox = cropBoxRef.current;

                // Adjust current box to new ratio
                let newWidth = currentBox.width;
                let newHeight = currentBox.width / ratio;

                // Make sure it fits within image
                if (newHeight > rect.height * 0.9) {
                    newHeight = rect.height * 0.9;
                    newWidth = newHeight * ratio;
                }

                const x = Math.max(0, Math.min(currentBox.x, rect.width - newWidth));
                const y = Math.max(0, Math.min(currentBox.y, rect.height - newHeight));

                setCropBox({ x, y, width: newWidth, height: newHeight });
            }
        }
    }, [selectedRatio, isCropping]);

    const handleRotateCW = () => setRotation((r) => (r + 90) % 360);
    const handleRotateCCW = () => setRotation((r) => (r - 90 + 360) % 360);
    const handleFlipH = () => setFlipHorizontal((f) => !f);
    const handleFlipV = () => setFlipVertical((f) => !f);

    const getTransformStyle = () => {
        const transforms: string[] = ['translate(-50%, -50%)'];
        if (rotation !== 0) {
            transforms.push(`rotate(${rotation}deg)`);
        }
        if (flipHorizontal) {
            transforms.push('scaleX(-1)');
        }
        if (flipVertical) {
            transforms.push('scaleY(-1)');
        }
        return transforms.join(' ');
    };

    // Pointer handlers for crop: mouse, touch and pen
    const handlePointerDown = (e: React.PointerEvent, type: 'move' | 'resize', handle?: string) => {
        if (!cropBox) return;
        e.preventDefault();
        e.stopPropagation();
        containerRef.current?.setPointerCapture(e.pointerId);

        setIsDragging(true);
        setDragType(type);
        setResizeHandle(handle || null);
        setDragStart({
            x: e.clientX,
            y: e.clientY,
            box: { ...cropBox },
        });
    };

    const handlePointerMove = useCallback(
        (e: React.PointerEvent) => {
            if (!isDragging || !dragStart || !cropBox || !imageRef.current) return;

            const img = imageRef.current;
            const rect = img.getBoundingClientRect();
            const ratio = aspectRatios.find((r) => r.id === selectedRatio)?.ratio;

            const dx = e.clientX - dragStart.x;
            const dy = e.clientY - dragStart.y;

            const newBox = { ...dragStart.box };

            if (dragType === 'move') {
                newBox.x = Math.max(0, Math.min(dragStart.box.x + dx, rect.width - cropBox.width));
                newBox.y = Math.max(0, Math.min(dragStart.box.y + dy, rect.height - cropBox.height));
            } else if (dragType === 'resize' && resizeHandle) {
                // Handle resize based on which corner/edge is being dragged
                switch (resizeHandle) {
                    case 'se': // Bottom-right
                        newBox.width = Math.max(50, dragStart.box.width + dx);
                        if (ratio) {
                            newBox.height = newBox.width / ratio;
                        } else {
                            newBox.height = Math.max(50, dragStart.box.height + dy);
                        }
                        break;
                    case 'sw': {
                        // Bottom-left
                        const newWidthSW = Math.max(50, dragStart.box.width - dx);
                        newBox.x = dragStart.box.x + (dragStart.box.width - newWidthSW);
                        newBox.width = newWidthSW;
                        if (ratio) {
                            newBox.height = newBox.width / ratio;
                        } else {
                            newBox.height = Math.max(50, dragStart.box.height + dy);
                        }
                        break;
                    }
                    case 'ne': // Top-right
                        newBox.width = Math.max(50, dragStart.box.width + dx);
                        if (ratio) {
                            const newHeightNE = newBox.width / ratio;
                            newBox.y = dragStart.box.y + (dragStart.box.height - newHeightNE);
                            newBox.height = newHeightNE;
                        } else {
                            const newHeightNE = Math.max(50, dragStart.box.height - dy);
                            newBox.y = dragStart.box.y + (dragStart.box.height - newHeightNE);
                            newBox.height = newHeightNE;
                        }
                        break;
                    case 'nw': {
                        // Top-left
                        const newWidthNW = Math.max(50, dragStart.box.width - dx);
                        newBox.x = dragStart.box.x + (dragStart.box.width - newWidthNW);
                        newBox.width = newWidthNW;
                        if (ratio) {
                            const newHeightNW = newBox.width / ratio;
                            newBox.y = dragStart.box.y + (dragStart.box.height - newHeightNW);
                            newBox.height = newHeightNW;
                        } else {
                            const newHeightNW = Math.max(50, dragStart.box.height - dy);
                            newBox.y = dragStart.box.y + (dragStart.box.height - newHeightNW);
                            newBox.height = newHeightNW;
                        }
                        break;
                    }
                }

                // Constrain to image bounds
                newBox.x = Math.max(0, newBox.x);
                newBox.y = Math.max(0, newBox.y);
                newBox.width = Math.min(newBox.width, rect.width - newBox.x);
                newBox.height = Math.min(newBox.height, rect.height - newBox.y);
            }

            setCropBox(newBox);
        },
        [isDragging, dragStart, cropBox, dragType, resizeHandle, selectedRatio],
    );

    const handlePointerUp = () => {
        setIsDragging(false);
        setDragType(null);
        setDragStart(null);
        setResizeHandle(null);
    };

    const handleImageLoad = () => {
        if (imageRef.current) {
            setNaturalSize({
                width: imageRef.current.naturalWidth,
                height: imageRef.current.naturalHeight,
            });
            setImageLoaded(true);
        }
    };

    const clearCrop = () => {
        setCropBox(null);
        setIsCropping(false);
    };

    const handleSave = () => {
        let cropData: CropData | undefined;

        if (cropBox && imageRef.current) {
            const img = imageRef.current;
            const rect = img.getBoundingClientRect();

            const part = cropOnSource(
                { x: cropBox.x / rect.width, y: cropBox.y / rect.height, w: cropBox.width / rect.width, h: cropBox.height / rect.height },
                rotation / 90,
                flipHorizontal,
                flipVertical,
            );

            cropData = {
                x: Math.round(part.x * naturalSize.width),
                y: Math.round(part.y * naturalSize.height),
                width: Math.max(1, Math.round(part.w * naturalSize.width)),
                height: Math.max(1, Math.round(part.h * naturalSize.height)),
            };
        }

        onSave({
            cropData,
            rotation,
            flipHorizontal,
            flipVertical,
        });
        onClose();
    };

    const handleReset = () => {
        setRotation(0);
        setFlipHorizontal(false);
        setFlipVertical(false);
        setCropBox(null);
        setIsCropping(false);
        setSelectedRatio('free');
    };

    if (!image) return null;

    return (
        <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="flex h-[90vh] max-w-4xl flex-col gap-0 p-0">
                <DialogHeader className="border-b p-4">
                    <DialogDescription className="sr-only">Edit image crop, rotation, and flip settings</DialogDescription>
                    <DialogTitle className="flex items-center justify-between">
                        <span>Edit Image</span>
                        <span className="max-w-[200px] truncate text-sm font-normal text-muted-foreground">{image.originalFile.name}</span>
                    </DialogTitle>
                </DialogHeader>

                {/* Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/30 p-3">
                    <div className="flex items-center gap-1">
                        <Button size="sm" variant={isCropping ? 'default' : 'outline'} onClick={() => setIsCropping(!isCropping)}>
                            <Crop className="mr-1 h-4 w-4" />
                            Crop
                        </Button>
                        {cropBox && (
                            <Button size="sm" variant="ghost" onClick={clearCrop}>
                                <X className="mr-1 h-4 w-4" />
                                Clear
                            </Button>
                        )}
                    </div>

                    <div className="flex items-center gap-1">
                        <Button size="icon" variant="outline" className="h-8 w-8" onClick={handleRotateCCW} title="Rotate Left">
                            <RotateCcw className="h-4 w-4" />
                        </Button>
                        <Button size="icon" variant="outline" className="h-8 w-8" onClick={handleRotateCW} title="Rotate Right">
                            <RotateCw className="h-4 w-4" />
                        </Button>
                        <div className="mx-1 h-6 w-px bg-border" />
                        <Button
                            size="icon"
                            className="h-8 w-8"
                            variant={flipHorizontal ? 'default' : 'outline'}
                            onClick={handleFlipH}
                            title="Flip Horizontal"
                        >
                            <FlipHorizontal className="h-4 w-4" />
                        </Button>
                        <Button
                            size="icon"
                            className="h-8 w-8"
                            variant={flipVertical ? 'default' : 'outline'}
                            onClick={handleFlipV}
                            title="Flip Vertical"
                        >
                            <FlipVertical className="h-4 w-4" />
                        </Button>
                    </div>

                    <Button size="sm" variant="ghost" onClick={handleReset}>
                        Reset
                    </Button>
                </div>

                {/* Aspect Ratio Selector - Only show when cropping */}
                {isCropping && (
                    <div className="flex items-center gap-1 overflow-x-auto border-b bg-muted/20 p-2">
                        <span className="mr-2 text-xs whitespace-nowrap text-muted-foreground">Aspect Ratio:</span>
                        {aspectRatios.map((ar) => (
                            <button
                                key={ar.id}
                                onClick={() => setSelectedRatio(ar.id)}
                                className={cn(
                                    'flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-all',
                                    selectedRatio === ar.id
                                        ? 'bg-primary text-primary-foreground'
                                        : 'bg-muted text-muted-foreground hover:bg-muted/80',
                                )}
                            >
                                <ar.icon className="h-3 w-3" />
                                {ar.label}
                            </button>
                        ))}
                    </div>
                )}

                {/* Image Preview Area */}
                <div
                    ref={containerRef}
                    className="flex flex-1 items-center justify-center overflow-hidden bg-[repeating-conic-gradient(#80808020_0%_25%,transparent_0%_50%)] bg-[length:16px_16px] p-4"
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                >
                    <div className="relative" style={{ aspectRatio: shape, width: `min(100%, 50vh * ${shape}, ${shownWidth}px)` }}>
                        <img
                            ref={imageRef}
                            src={image.preview}
                            alt={image.originalFile.name}
                            className="absolute top-1/2 left-1/2 max-w-none"
                            style={{
                                transform: getTransformStyle(),
                                width: sideways ? `${100 / shape}%` : '100%',
                                height: sideways ? `${100 * shape}%` : '100%',
                            }}
                            draggable={false}
                            onLoad={handleImageLoad}
                        />

                        {/* Crop Overlay */}
                        {isCropping && cropBox && (
                            <>
                                {/* Darkened areas outside crop */}
                                <div className="pointer-events-none absolute inset-0">
                                    {/* Top */}
                                    <div
                                        className="absolute bg-black/50"
                                        style={{
                                            top: 0,
                                            left: 0,
                                            right: 0,
                                            height: cropBox.y,
                                        }}
                                    />
                                    {/* Bottom */}
                                    <div
                                        className="absolute bg-black/50"
                                        style={{
                                            top: cropBox.y + cropBox.height,
                                            left: 0,
                                            right: 0,
                                            bottom: 0,
                                        }}
                                    />
                                    {/* Left */}
                                    <div
                                        className="absolute bg-black/50"
                                        style={{
                                            top: cropBox.y,
                                            left: 0,
                                            width: cropBox.x,
                                            height: cropBox.height,
                                        }}
                                    />
                                    {/* Right */}
                                    <div
                                        className="absolute bg-black/50"
                                        style={{
                                            top: cropBox.y,
                                            right: 0,
                                            left: cropBox.x + cropBox.width,
                                            height: cropBox.height,
                                        }}
                                    />
                                </div>

                                {/* Crop Box */}
                                <div
                                    className="absolute cursor-move touch-none border-2 border-white"
                                    style={{
                                        left: cropBox.x,
                                        top: cropBox.y,
                                        width: cropBox.width,
                                        height: cropBox.height,
                                    }}
                                    onPointerDown={(e) => handlePointerDown(e, 'move')}
                                >
                                    {/* Grid lines */}
                                    <div className="pointer-events-none absolute inset-0">
                                        <div className="absolute top-0 bottom-0 left-1/3 w-px bg-white/50" />
                                        <div className="absolute top-0 bottom-0 left-2/3 w-px bg-white/50" />
                                        <div className="absolute top-1/3 right-0 left-0 h-px bg-white/50" />
                                        <div className="absolute top-2/3 right-0 left-0 h-px bg-white/50" />
                                    </div>

                                    {/* Resize Handles */}
                                    {/* Corners */}
                                    <div
                                        className="absolute -top-2 -left-2 h-4 w-4 cursor-nw-resize touch-none rounded-sm border border-gray-300 bg-white before:absolute before:-inset-3.5"
                                        onPointerDown={(e) => handlePointerDown(e, 'resize', 'nw')}
                                    />
                                    <div
                                        className="absolute -top-2 -right-2 h-4 w-4 cursor-ne-resize touch-none rounded-sm border border-gray-300 bg-white before:absolute before:-inset-3.5"
                                        onPointerDown={(e) => handlePointerDown(e, 'resize', 'ne')}
                                    />
                                    <div
                                        className="absolute -bottom-2 -left-2 h-4 w-4 cursor-sw-resize touch-none rounded-sm border border-gray-300 bg-white before:absolute before:-inset-3.5"
                                        onPointerDown={(e) => handlePointerDown(e, 'resize', 'sw')}
                                    />
                                    <div
                                        className="absolute -right-2 -bottom-2 h-4 w-4 cursor-se-resize touch-none rounded-sm border border-gray-300 bg-white before:absolute before:-inset-3.5"
                                        onPointerDown={(e) => handlePointerDown(e, 'resize', 'se')}
                                    />

                                    {/* Dimension indicator */}
                                    <div className="absolute -bottom-8 left-1/2 -translate-x-1/2 rounded bg-black/80 px-2 py-1 text-xs whitespace-nowrap text-white">
                                        {Math.round(cropBox.width * (shownWidth / (imageRef.current?.getBoundingClientRect().width || 1)))} ×{' '}
                                        {Math.round(cropBox.height * (shownHeight / (imageRef.current?.getBoundingClientRect().height || 1)))}
                                    </div>
                                </div>
                            </>
                        )}
                    </div>
                </div>

                {/* Edit Summary */}
                <div className="border-t bg-muted/30 p-3">
                    <div className="flex items-center justify-between text-sm text-muted-foreground">
                        <div className="flex items-center gap-4">
                            {rotation !== 0 && (
                                <span className="flex items-center gap-1">
                                    <RotateCw className="h-3 w-3" />
                                    {rotation}°
                                </span>
                            )}
                            {flipHorizontal && (
                                <span className="flex items-center gap-1">
                                    <FlipHorizontal className="h-3 w-3" />
                                    Flipped H
                                </span>
                            )}
                            {flipVertical && (
                                <span className="flex items-center gap-1">
                                    <FlipVertical className="h-3 w-3" />
                                    Flipped V
                                </span>
                            )}
                            {cropBox && (
                                <span className="flex items-center gap-1">
                                    <Crop className="h-3 w-3" />
                                    Cropped ({selectedRatio})
                                </span>
                            )}
                            {rotation === 0 && !flipHorizontal && !flipVertical && !cropBox && <span>No edits applied</span>}
                        </div>
                    </div>
                </div>

                {/* Footer Actions */}
                <div className="flex items-center justify-end gap-2 border-t p-4">
                    <Button variant="outline" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button onClick={handleSave}>
                        <Check className="mr-2 h-4 w-4" />
                        Apply Changes
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
