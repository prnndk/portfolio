<?php

namespace App\Http\Controllers;

use App\Models\Activity;
use App\Models\Post;
use App\Models\Project;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Route;
use Inertia\Inertia;
use Inertia\Response as Page;
use Spatie\Sitemap\Sitemap;
use Spatie\Sitemap\Tags\Url;

/**
 * Sitemap built on request, so it can never go stale. In production public/ is read-only and served by
 * nginx from a copied volume, which is why a generated file on disk was always out of date.
 */
class SitemapController extends Controller
{
    public function __invoke(): Response
    {
        $xml = Cache::remember('sitemap.xml', now()->addHour(), fn () => $this->build()->render());

        return response($xml, 200, ['Content-Type' => 'application/xml; charset=UTF-8']);
    }

    /** The same pages for people: one page that links to everything. */
    public function directory(): Page
    {
        $links = fn ($items, string $base, string $key) => $items->map(fn ($item) => ['title' => $item->title, 'href' => "/$base/{$item->$key}"])->values();

        return Inertia::render('Public/SiteMap', [
            'projects' => $links(Project::active()->ordered()->get(), 'projects', 'slug'),
            'posts' => $links(Post::published()->active()->latest('published_at')->get(), 'blog', 'slug'),
            'activities' => $links(Activity::active()->ordered()->get(), 'activities', 'id'),
        ]);
    }

    private function build(): Sitemap
    {
        $sitemap = Sitemap::create()
            ->add(Url::create('/')->setPriority(1.0)->setChangeFrequency(Url::CHANGE_FREQUENCY_DAILY));

        foreach (['/projects', '/blog', '/tools', '/activities', '/about'] as $path) {
            $sitemap->add(Url::create($path)->setPriority(0.8)->setChangeFrequency(Url::CHANGE_FREQUENCY_WEEKLY));
        }
        foreach (['/contact', '/favorites', '/site-map'] as $path) {
            $sitemap->add(Url::create($path)->setPriority(0.5)->setChangeFrequency(Url::CHANGE_FREQUENCY_MONTHLY));
        }

        // Every tool page comes from the route table: a new tool is listed the moment its route exists.
        foreach (Route::getRoutes()->getRoutesByMethod()['GET'] as $route) {
            $name = (string) $route->getName();
            // tools.keys is a JSON endpoint, not a page
            if (str_starts_with($name, 'tools.') && ! in_array($name, ['tools.index', 'tools.keys'], true) && ! $route->parameterNames()) {
                $sitemap->add(Url::create('/'.$route->uri())->setPriority(0.7)->setChangeFrequency(Url::CHANGE_FREQUENCY_MONTHLY));
            }
        }

        Project::active()->each(fn (Project $project) => $sitemap->add(
            Url::create("/projects/{$project->slug}")
                ->setLastModificationDate($project->updated_at)
                ->setPriority(0.9)
                ->setChangeFrequency(Url::CHANGE_FREQUENCY_MONTHLY)
        ));

        Post::published()->active()->each(fn (Post $post) => $sitemap->add(
            Url::create("/blog/{$post->slug}")
                ->setLastModificationDate($post->updated_at)
                ->setPriority(0.9)
                ->setChangeFrequency(Url::CHANGE_FREQUENCY_MONTHLY)
        ));

        Activity::active()->each(fn (Activity $activity) => $sitemap->add(
            Url::create("/activities/{$activity->id}")
                ->setLastModificationDate($activity->updated_at)
                ->setPriority(0.6)
                ->setChangeFrequency(Url::CHANGE_FREQUENCY_MONTHLY)
        ));

        return $sitemap;
    }
}
