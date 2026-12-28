import { PageHeader } from '@/components/portfolio/page-header';
import { PageContainer } from '@/components/portfolio/signal';
import { Seo } from '@/components/seo';
import GuestLayout from '@/layouts/guest-layout';
import { toolItems } from '@/lib/tool-items';
import { Link } from '@inertiajs/react';

interface Entry {
    title: string;
    href: string;
}

const PAGES: Entry[] = [
    { title: 'Home', href: '/' },
    { title: 'About', href: '/about' },
    { title: 'Projects', href: '/projects' },
    { title: 'Activities', href: '/activities' },
    { title: 'Blog', href: '/blog' },
    { title: 'Favorites', href: '/favorites' },
    { title: 'Tools', href: '/tools' },
    { title: 'Contact', href: '/contact' },
];

export default function SiteMap({ projects, posts, activities }: { projects: Entry[]; posts: Entry[]; activities: Entry[] }) {
    const sections = [
        { title: 'Pages', items: PAGES },
        { title: 'Projects', items: projects },
        { title: 'Blog', items: posts },
        { title: 'Activities', items: activities },
        { title: 'Tools', items: toolItems },
    ].filter((s) => s.items.length > 0);

    return (
        <GuestLayout>
            <Seo
                title="Site Directory | Arya Gading Prinandika"
                description="Every page on the website of Arya Gading Prinandika: projects, articles, activities and free online tools."
                url="/site-map"
            />
            <PageContainer>
                <PageHeader title="Site Directory" description="Every page on this website, in one place." />
                <div className="grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
                    {sections.map((s) => (
                        <section key={s.title}>
                            <h2 className="mb-3 border-b border-border pb-2 font-heading text-xl font-bold tracking-[-0.02em]">{s.title}</h2>
                            <ul>
                                {s.items.map((i) => (
                                    <li key={i.href}>
                                        <Link href={i.href} className="block py-1.5 text-muted-foreground transition-colors hover:text-primary">
                                            {i.title}
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    ))}
                </div>
            </PageContainer>
        </GuestLayout>
    );
}
