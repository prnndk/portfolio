<?php

namespace App\Http\Controllers\Public;

use App\Http\Controllers\Controller;
use App\Services\DocumentTrace\TraceService;
use Inertia\Inertia;
use Inertia\Response;

class ToolsController extends Controller
{
    public function index(): Response
    {
        return Inertia::render('Public/Tools/Index');
    }

    public function imageCompress(): Response
    {
        return Inertia::render('Public/Tools/ImageCompress');
    }

    public function jpgToPdf(): Response
    {
        return Inertia::render('Public/Tools/JpgToPdf');
    }

    public function pdfMerge(): Response
    {
        return Inertia::render('Public/Tools/PdfMerge');
    }

    public function pdfSplit(): Response
    {
        return Inertia::render('Public/Tools/PdfSplit');
    }

    public function pdfToImages(): Response
    {
        return Inertia::render('Public/Tools/PdfToImages');
    }

    public function pdfCompress(): Response
    {
        return Inertia::render('Public/Tools/PdfCompress');
    }

    public function pdfRotate(): Response
    {
        return Inertia::render('Public/Tools/PdfRotate');
    }

    public function pdfOrganize(): Response
    {
        return Inertia::render('Public/Tools/PdfOrganize');
    }

    public function pdfPageNumbers(): Response
    {
        return Inertia::render('Public/Tools/PdfPageNumbers');
    }

    public function qrCode(): Response
    {
        return Inertia::render('Public/Tools/QrCode');
    }

    public function redact(): Response
    {
        return Inertia::render('Public/Tools/Redact');
    }

    public function pdfPassword(): Response
    {
        return Inertia::render('Public/Tools/PdfPassword');
    }

    public function imageToText(): Response
    {
        return Inertia::render('Public/Tools/ImageToText');
    }

    public function imageToSize(): Response
    {
        return Inertia::render('Public/Tools/ImageToSize');
    }

    public function heicToJpg(): Response
    {
        return Inertia::render('Public/Tools/HeicToJpg');
    }

    public function pasFoto(): Response
    {
        return Inertia::render('Public/Tools/PasFoto');
    }

    public function removeMetadata(): Response
    {
        return Inertia::render('Public/Tools/RemoveMetadata');
    }

    public function photoEditor(): Response
    {
        return Inertia::render('Public/Tools/PhotoEditor');
    }

    public function imageEnhancer(): Response
    {
        return Inertia::render('Public/Tools/ImageEnhancer');
    }

    public function photoHealing(): Response
    {
        return Inertia::render('Public/Tools/PhotoHealing');
    }

    public function videoConverter(): Response
    {
        return Inertia::render('Public/Tools/VideoConverter');
    }

    public function mediaCutter(): Response
    {
        return Inertia::render('Public/Tools/MediaCutter');
    }

    public function watermark(): Response
    {
        return Inertia::render('Public/Tools/Watermark');
    }

    public function imageWatermark(): Response
    {
        return Inertia::render('Public/Tools/ImageWatermark');
    }

    public function pdfSign(): Response
    {
        return Inertia::render('Public/Tools/PdfSign');
    }

    public function verify(TraceService $traces): Response
    {
        return Inertia::render('Public/Tools/Verify', ['initial' => null, 'publicKeys' => $traces->publicKeys()]);
    }
}
