<?php

namespace App\Http\Middleware;

use App\Models\Activity;
use App\Models\Post;
use App\Models\Project;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

class ShareSeoData
{
    /** Tool slug => [search title, meta description]. These pages are the site's main organic entry points. */
    private const TOOLS = [
        'image-compress' => ['Compress Images Online — Free & Private', 'Compress JPG, PNG and WebP images in your browser. Adjust quality, crop, rotate and convert formats. Files never leave your device.'],
        'jpg-to-pdf' => ['JPG to PDF Converter — Free & Private', 'Convert JPG, PNG and other images into one PDF in your browser. Reorder pages, set page size and orientation. No upload, no sign-up.'],
        'pdf-merge' => ['Merge PDF Files Online — Free & Private', 'Combine multiple PDF files into a single document in your browser. Drag to reorder before merging. Files never leave your device.'],
        'pdf-split' => ['Split PDF Online — Extract Pages Free', 'Extract selected pages or split a PDF into separate files in your browser. No upload, no sign-up, no watermark.'],
        'pdf-to-images' => ['PDF to JPG / PNG Converter — Free & Private', 'Turn every PDF page into a high-quality JPG or PNG image in your browser. Download single pages or everything as a ZIP.'],
        'pdf-compress' => ['Compress PDF Online — Free & Private', 'Reduce PDF file size in your browser by shrinking the photos inside it. Text stays searchable, and files never leave your device.'],
        'pdf-rotate' => ['Rotate PDF Pages Online — Free & Private', 'Rotate single pages or a whole PDF by 90°, 180° or 270° with instant preview. Runs in your browser, no upload.'],
        'pdf-organize' => ['Reorder & Delete PDF Pages Online — Free', 'Rearrange PDF pages by drag and drop and delete the ones you do not need. Runs in your browser, no upload, no sign-up.'],
        'pdf-page-numbers' => ['Add Page Numbers to PDF — Free & Private', 'Number the pages of a PDF in your browser. Choose the position, format, size and first page. Text stays selectable, files never leave your device.'],
        'qr-code' => ['QR Code Generator — Free PNG & SVG', 'Create a QR code for a link, text or Wi-Fi network and download it as PNG or SVG. No sign-up, no expiry, nothing is sent to a server.'],
        'redact' => ['Redact PDF & Images Online — Free, No Upload', 'Black out names, ID numbers, faces and signatures in a PDF or picture. The covered content is really removed, not just hidden. Runs in your browser, no upload.'],
        'pdf-password' => ['Password Protect or Unlock PDF — Free, No Upload', 'Lock a PDF with AES-256 encryption, or remove the password from a PDF you can open. Runs in your browser: neither the file nor the password is uploaded.'],
        'image-to-text' => ['Image to Text (OCR) Indonesian & English — Free', 'Extract text from photos, screenshots and scanned PDFs in Indonesian or English. The text recognition runs in your browser, so your file is never uploaded.'],
        'compress-image-to-size' => ['Compress Image to 100KB, 200KB, 500KB — Free', 'Shrink a photo to an exact maximum size such as 100 KB, 200 KB or 500 KB for job applications and online forms. Runs in your browser, no upload.'],
        'heic-to-jpg' => ['HEIC to JPG Converter — Free & Private', 'Convert iPhone HEIC and HEIF photos to JPG in your browser, many at once. No upload, no sign-up, no watermark.'],
        'pas-foto' => ['Pas Foto Online 2x3, 3x4, 4x6 — Gratis', 'Make a pas foto in 2x3, 3x4 or 4x6 cm and a print sheet for 4R or A4 paper in your browser. Crop, zoom and download. Your photo is never uploaded.'],
        'remove-photo-metadata' => ['Remove EXIF & GPS from Photos — Free, No Upload', 'Delete GPS location, camera model, dates and other hidden data from JPG, PNG, WebP and HEIC photos in your browser, without losing picture quality.'],
        'photo-editor' => ['Free Online Photo Editor — Crop, Adjust, Add Text', 'Crop, rotate and resize a photo, adjust brightness, contrast and colour, and add text in your browser. No upload, no sign-up, no watermark.'],
        'image-enhancer' => ['AI Image Enhancer & Enlarger — Free, No Upload', 'Sharpen a photo, remove noise and JPG artifacts, and enlarge it 2x or 4x with AI that runs in your browser. No upload, no sign-up, no watermark.'],
        'photo-healing' => ['Remove Objects & Scratches from Photos — Free, No Upload', 'Brush over a scratch, spot or unwanted object and AI fills in the background. Runs in your browser, no upload, no sign-up, no watermark.'],
        'video-converter' => ['Video to MP4 or MP3 Converter — Free, No Upload', 'Convert MOV, WebM, MKV and other videos to MP4, or save the sound as MP3. Runs in your browser, no upload, no sign-up.'],
        'mp3-mp4-cutter' => ['Cut MP3 & MP4 Online — Free, No Upload', 'Trim a song or video to the part you need. Cut MP3 without quality loss, cut MP4 exactly or instantly. Runs in your browser, no upload.'],
        'watermark' => ['Watermark PDF Online — Traceable Copies', 'Add a text watermark and copyright footer to a PDF, with a different mark per page and a hidden trace that links a leaked copy back to its recipient.'],
        'image-watermark' => ['Watermark Images Online — Invisible Trace Code', 'Watermark photos and scans, and hide an invisible code in the pixels so a leaked copy can be traced. Processed in your browser.'],
        'pdf-sign' => ['Sign PDF Online — Free, No Upload', 'Place a drawn or PNG signature anywhere on a PDF, with an optional integrity seal and QR code. The file stays on your device.'],
        'verify' => ['Verify a Document — Authenticity Check', 'Check whether a PDF or picture is an authentic registered copy, who it was prepared for, and whether it was altered. The file stays on your device.'],
    ];

    /**
     * Handle an incoming request.
     *
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        $seo = $this->getSeoDataForRoute($request);

        // Share SEO data with all views
        view()->share('seo', $seo);

        // Share JSON-LD structured data
        $jsonLd = [...$this->getJsonLdForRoute($request, $seo), ...$this->breadcrumbs($request, $seo)];
        view()->share('jsonLd', $jsonLd);

        return $next($request);
    }

    /**
     * Get SEO data based on the current route
     */
    private function getSeoDataForRoute(Request $request): array
    {
        $appUrl = config('app.url');
        $defaultSeo = [
            'title' => 'Arya Gading Prinandika – Software Engineer | '.config('app.name'),
            'description' => 'Digital Portfolio of Arya Gading Prinandika - Software Engineer specializing in modern web development with Laravel, React, and Golang.',
            'image' => "{$appUrl}/opengraph.png",
            // built from APP_URL, so http://, www and /index.php/ variants all name the same canonical page
            'url' => rtrim("{$appUrl}/".trim($request->path(), '/'), '/'),
            'type' => 'website',
        ];

        // Match specific routes
        $path = $request->path();

        // Blog post page
        if (preg_match('#^blog/([^/]+)$#', $path, $matches)) {
            $slug = $matches[1];
            $post = Post::where('slug', $slug)
                ->where('status', 'published')
                ->where('is_active', true)
                ->first();

            if ($post) {
                $image = "{$appUrl}/og/blog/{$slug}";

                return [
                    'title' => "{$post->title} | Blog",
                    'description' => $post->excerpt ?: Str::limit(strip_tags($post->content), 160, ''),
                    'image' => $image,
                    'url' => "{$appUrl}/blog/{$slug}",
                    'type' => 'article',
                    'published_time' => $post->published_at?->toIso8601String(),
                    'modified_time' => $post->updated_at?->toIso8601String(),
                ];
            }
        }

        // Project page
        if (preg_match('#^projects/([^/]+)$#', $path, $matches)) {
            $slug = $matches[1];
            $project = Project::where('slug', $slug)
                ->where('is_active', true)
                ->first();

            if ($project) {
                // Handle both uploaded image and external URL
                $image = null;
                if ($project->image) {
                    $image = "{$appUrl}/storage/{$project->image}";
                } elseif ($project->image_url) {
                    $image = $project->image_url;
                } else {
                    $image = "{$appUrl}/og/project/{$slug}";
                }

                return [
                    'title' => "{$project->title} | Projects",
                    'description' => Str::limit(strip_tags($project->description), 160, ''),
                    'image' => $image,
                    'url' => "{$appUrl}/projects/{$slug}",
                    'type' => 'website',
                ];
            }
        }

        // Activities page
        if (preg_match('#^activities/(\d+)$#', $path, $matches)) {
            $id = $matches[1];
            $activity = Activity::where('id', $id)
                ->where('is_active', true)
                ->first();

            if ($activity) {
                return [
                    'title' => "{$activity->title} | Activities",
                    'description' => $activity->description ? Str::limit(strip_tags($activity->description), 160, '') : $defaultSeo['description'],
                    'image' => $defaultSeo['image'],
                    'url' => "{$appUrl}/activities/{$id}",
                    'type' => 'website',
                ];
            }
        }

        // Blog index
        if ($path === 'blog') {
            return [
                'title' => 'Blog | '.config('app.name'),
                'description' => 'Read my latest thoughts, tutorials, and insights on software development.',
                'image' => $defaultSeo['image'],
                'url' => "{$appUrl}/blog",
                'type' => 'website',
            ];
        }

        // Projects index
        if ($path === 'projects') {
            return [
                'title' => 'Projects | '.config('app.name'),
                'description' => 'A showcase of my work, side projects, and open source contributions.',
                'image' => $defaultSeo['image'],
                'url' => "{$appUrl}/projects",
                'type' => 'website',
            ];
        }

        // Activities index
        if ($path === 'activities') {
            return [
                'title' => 'Activities | '.config('app.name'),
                'description' => 'My professional experience, education, and activities.',
                'image' => $defaultSeo['image'],
                'url' => "{$appUrl}/activities",
                'type' => 'website',
            ];
        }

        // Favorites index
        if ($path === 'favorites') {
            return [
                'title' => 'Favorites | '.config('app.name'),
                'description' => 'Movies, music, and books that inspire me.',
                'image' => $defaultSeo['image'],
                'url' => "{$appUrl}/favorites",
                'type' => 'website',
            ];
        }

        // About page
        if ($path === 'about') {
            return [
                'title' => 'About | '.config('app.name'),
                'description' => 'Learn more about Arya Gading Prinandika — a software engineer passionate about building scalable ecosystems from code to cloud.',
                'image' => $defaultSeo['image'],
                'url' => "{$appUrl}/about",
                'type' => 'profile',
            ];
        }

        // Contact page
        if ($path === 'contact') {
            return [
                'title' => 'Contact | '.config('app.name'),
                'description' => 'Get in touch with Arya Gading Prinandika. Have a project in mind or just want to chat?',
                'image' => $defaultSeo['image'],
                'url' => "{$appUrl}/contact",
                'type' => 'website',
            ];
        }

        // Site directory
        if ($path === 'site-map') {
            return [
                'title' => 'Site Directory | '.config('app.name'),
                'description' => 'Every page on the website of Arya Gading Prinandika: projects, articles, activities and free online tools.',
                'image' => $defaultSeo['image'],
                'url' => "{$appUrl}/site-map",
                'type' => 'website',
            ];
        }

        // Tools index
        if ($path === 'tools') {
            return [
                'title' => 'Free PDF & Image Tools | '.config('app.name'),
                'description' => 'Free PDF and image tools that run entirely in your browser: redact, compress, merge, split, convert, watermark, sign, OCR and more. No upload, no sign-up.',
                'image' => $defaultSeo['image'],
                'url' => "{$appUrl}/tools",
                'type' => 'website',
            ];
        }

        // Individual tool pages
        if (preg_match('#^tools/([a-z0-9-]+)$#', $path, $matches) && isset(self::TOOLS[$matches[1]])) {
            [$title, $description] = self::TOOLS[$matches[1]];

            return [
                'title' => "{$title} | ".config('app.name'),
                'description' => $description,
                'image' => $defaultSeo['image'],
                'url' => "{$appUrl}/{$path}",
                'type' => 'website',
                'tool' => $title,
            ];
        }

        return $defaultSeo;
    }

    /** Shows search engines where a detail page sits in the site: Home > Projects > This project. */
    private function breadcrumbs(Request $request, array $seo): array
    {
        $sections = ['projects' => 'Projects', 'blog' => 'Blog', 'activities' => 'Activities', 'tools' => 'Tools'];
        [$section, $page] = array_pad(explode('/', $request->path(), 2), 2, null);
        if (! $page || ! isset($sections[$section])) {
            return [];
        }
        $appUrl = config('app.url');
        $trail = [['Home', $appUrl], [$sections[$section], "{$appUrl}/{$section}"], [Str::before($seo['title'], ' | '), $seo['url']]];

        return [[
            '@context' => 'https://schema.org',
            '@type' => 'BreadcrumbList',
            'itemListElement' => array_map(
                fn (array $crumb, int $i) => ['@type' => 'ListItem', 'position' => $i + 1, 'name' => $crumb[0], 'item' => $crumb[1]],
                $trail,
                array_keys($trail),
            ),
        ]];
    }

    /**
     * Get JSON-LD structured data based on the current route
     */
    private function getJsonLdForRoute(Request $request, array $seo): array
    {
        $appUrl = config('app.url');
        $path = $request->path();

        // Default: WebSite + Person schema (for homepage and general pages)
        $defaultJsonLd = [
            [
                '@context' => 'https://schema.org',
                '@type' => 'WebSite',
                'name' => config('app.name', 'Portfolio Arya Gading Prinandika'),
                'url' => $appUrl,
                'description' => $seo['description'],
                'author' => [
                    '@type' => 'Person',
                    'name' => 'Arya Gading Prinandika',
                    'url' => $appUrl,
                ],
            ],
            [
                '@context' => 'https://schema.org',
                '@type' => 'Person',
                'name' => 'Arya Gading Prinandika',
                'alternateName' => ['Arya Gading', 'Gading Prinandika'],
                'url' => $appUrl,
                'image' => "{$appUrl}/profile.jpg",
                'jobTitle' => 'Software Engineer',
                'sameAs' => [
                    'https://github.com/prnndk',
                    'https://linkedin.com/in/aryagading',
                    'https://instagram.com/gadingprinandika',
                    'https://twitter.com/aryagading',
                ],
            ],
        ];

        // Tool page — WebApplication schema (free, runs in the browser)
        if (isset($seo['tool'])) {
            return [
                [
                    '@context' => 'https://schema.org',
                    '@type' => 'WebApplication',
                    'name' => $seo['tool'],
                    'description' => $seo['description'],
                    'url' => $seo['url'],
                    'applicationCategory' => 'UtilitiesApplication',
                    'operatingSystem' => 'Any',
                    'browserRequirements' => 'Requires JavaScript',
                    'offers' => ['@type' => 'Offer', 'price' => '0', 'priceCurrency' => 'USD'],
                    'author' => ['@type' => 'Person', 'name' => 'Arya Gading Prinandika', 'url' => $appUrl],
                ],
            ];
        }

        // Blog post — BlogPosting schema
        if (preg_match('#^blog/([^/]+)$#', $path, $matches)) {
            $slug = $matches[1];
            $post = Post::where('slug', $slug)
                ->where('status', 'published')
                ->where('is_active', true)
                ->first();

            if ($post) {
                return [
                    [
                        '@context' => 'https://schema.org',
                        '@type' => 'BlogPosting',
                        'headline' => $post->title,
                        'description' => $post->excerpt ?: Str::limit(strip_tags($post->content), 160, ''),
                        'image' => $seo['image'],
                        'datePublished' => $post->published_at?->toIso8601String(),
                        'dateModified' => $post->updated_at?->toIso8601String(),
                        'author' => [
                            '@type' => 'Person',
                            'name' => 'Arya Gading Prinandika',
                            'url' => $appUrl,
                        ],
                        'publisher' => [
                            '@type' => 'Person',
                            'name' => 'Arya Gading Prinandika',
                            'url' => $appUrl,
                        ],
                        'mainEntityOfPage' => [
                            '@type' => 'WebPage',
                            '@id' => "{$appUrl}/blog/{$slug}",
                        ],
                        'wordCount' => str_word_count(strip_tags($post->content)),
                    ],
                ];
            }
        }

        // Project page — CreativeWork schema
        if (preg_match('#^projects/([^/]+)$#', $path, $matches)) {
            $slug = $matches[1];
            $project = Project::where('slug', $slug)
                ->where('is_active', true)
                ->first();

            if ($project) {
                $projectLd = [
                    '@context' => 'https://schema.org',
                    '@type' => 'CreativeWork',
                    'name' => $project->title,
                    'description' => Str::limit(strip_tags($project->description), 300, ''),
                    'image' => $seo['image'],
                    'author' => [
                        '@type' => 'Person',
                        'name' => 'Arya Gading Prinandika',
                        'url' => $appUrl,
                    ],
                    'url' => "{$appUrl}/projects/{$slug}",
                ];

                if ($project->url) {
                    $projectLd['mainEntityOfPage'] = $project->url;
                }
                if ($project->github_url) {
                    $projectLd['codeRepository'] = $project->github_url;
                }
                if ($project->tech_tags) {
                    $projectLd['keywords'] = implode(', ', $project->tech_tags);
                }

                return [$projectLd];
            }
        }

        // Blog index — CollectionPage schema
        if ($path === 'blog') {
            return [
                [
                    '@context' => 'https://schema.org',
                    '@type' => 'CollectionPage',
                    'name' => 'Blog',
                    'description' => $seo['description'],
                    'url' => "{$appUrl}/blog",
                    'isPartOf' => [
                        '@type' => 'WebSite',
                        'name' => config('app.name'),
                        'url' => $appUrl,
                    ],
                ],
            ];
        }

        // Contact — ContactPage schema
        if ($path === 'contact') {
            return [
                [
                    '@context' => 'https://schema.org',
                    '@type' => 'ContactPage',
                    'name' => 'Contact',
                    'description' => $seo['description'],
                    'url' => "{$appUrl}/contact",
                    'isPartOf' => [
                        '@type' => 'WebSite',
                        'name' => config('app.name'),
                        'url' => $appUrl,
                    ],
                ],
            ];
        }

        return $defaultJsonLd;
    }
}
