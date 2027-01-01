<?php

use App\Models\Project;
use Illuminate\Support\Facades\Http;

it('serves a live sitemap with tool pages and active projects', function () {
    Project::create(['title' => 'Live', 'slug' => 'live-one', 'description' => 'x', 'is_active' => true]);
    Project::create(['title' => 'Hidden', 'slug' => 'hidden-one', 'description' => 'x', 'is_active' => false]);

    $xml = $this->get('/sitemap.xml')
        ->assertOk()
        ->assertHeader('Content-Type', 'application/xml; charset=UTF-8')
        ->getContent();

    expect($xml)
        ->toContain('/tools/pdf-merge</loc>')
        ->toContain('/tools/verify</loc>')
        ->toContain('/projects/live-one</loc>')
        ->not->toContain('hidden-one')
        ->toContain('/tools/qr-code</loc>')
        ->not->toContain('/tools/keys')
        ->not->toContain('/tools/trace');
});

it('renders a page-specific title and tool schema on the server', function () {
    $this->get('/tools/pdf-merge')
        ->assertOk()
        ->assertSee('<title inertia>Merge PDF Files Online', false)
        ->assertSee('"@type": "WebApplication"', false);
});

it('serves the new tool pages with their own title', function (string $path, string $title) {
    $this->get($path)->assertOk()->assertSee("<title inertia>{$title}", false);
})->with([
    ['/tools/pdf-organize', 'Reorder &amp; Delete PDF Pages'],
    ['/tools/pdf-page-numbers', 'Add Page Numbers to PDF'],
    ['/tools/qr-code', 'QR Code Generator'],
    ['/tools/redact', 'Redact PDF &amp; Images Online'],
    ['/tools/pdf-password', 'Password Protect or Unlock PDF'],
    ['/tools/image-to-text', 'Image to Text (OCR) Indonesian &amp; English'],
    ['/tools/compress-image-to-size', 'Compress Image to 100KB, 200KB, 500KB'],
    ['/tools/heic-to-jpg', 'HEIC to JPG Converter'],
    ['/tools/pas-foto', 'Pas Foto Online 2x3, 3x4, 4x6'],
    ['/tools/remove-photo-metadata', 'Remove EXIF &amp; GPS from Photos'],
    ['/tools/photo-editor', 'Free Online Photo Editor'],
    ['/tools/image-enhancer', 'AI Image Enhancer &amp; Enlarger'],
    ['/tools/photo-healing', 'Remove Objects &amp; Scratches'],
    ['/tools/video-converter', 'Video to MP4 or MP3'],
    ['/tools/mp3-mp4-cutter', 'Cut MP3 &amp; MP4 Online'],
]);

it('names one canonical url whatever host or scheme was requested', function () {
    config(['app.url' => 'https://example.test']);

    $this->get('http://www.other.test/projects?utm_source=x')
        ->assertSee('<link inertia rel="canonical" href="https://example.test/projects">', false);
    $this->get('http://www.other.test/')
        ->assertSee('<link inertia rel="canonical" href="https://example.test">', false);
});

it('keeps structured data valid and unbreakable for multibyte and html-like content', function () {
    Project::create(['title' => 'A </script><b>', 'slug' => 'multi', 'description' => str_repeat('é', 400), 'is_active' => true]);

    $html = $this->get('/projects/multi')->assertOk()->getContent();
    preg_match('#<script inertia\s+type="application/ld\+json">(.*?)</script>#s', $html, $m);

    expect(json_decode($m[1] ?? '', true)['name'] ?? null)->toBe('A </script><b>');
});

it('asks the ssr server for html when the bundle lives in another container', function () {
    config(['inertia.ssr.enabled' => true, 'inertia.ssr.ensure_bundle_exists' => false, 'inertia.ssr.bundle' => null]);
    Http::fake(['*/render' => Http::response(['head' => [], 'body' => '<div id="app"><h1>Rendered</h1></div>'])]);

    $this->get('/tools')->assertSee('<h1>Rendered</h1>', false);
});

it('lists every active page in the site directory', function () {
    Project::create(['title' => 'Live', 'slug' => 'live-one', 'description' => 'x', 'is_active' => true]);
    Project::create(['title' => 'Hidden', 'slug' => 'hidden-one', 'description' => 'x', 'is_active' => false]);

    $this->get('/site-map')
        ->assertOk()
        ->assertSee('<title inertia>Site Directory', false)
        ->assertInertia(fn ($page) => $page->component('Public/SiteMap')
            ->has('projects', 1)
            ->where('projects.0.href', '/projects/live-one'));
});

it('describes the person and the place of a page in the site', function () {
    $this->get('/')->assertSee('"alternateName"', false)->assertDontSee('BreadcrumbList');
    $this->get('/tools/pdf-merge')->assertSee('"@type": "BreadcrumbList"', false);
});
