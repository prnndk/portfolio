# Repository Guidelines

## Project Structure & Module Organization
This portfolio uses Laravel 12 with React 19, TypeScript, Inertia.js 2, and Tailwind CSS 4. Public pages and an authenticated admin area share the application.

- `app/`: controllers, models, middleware, and services; controllers are grouped under `Public/` and `Admin/`.
- `resources/js/`: pages, layouts, components, hooks, and utilities. `components/ui/` holds shadcn/ui primitives; `@/` aliases this source directory.
- `resources/css/` and `resources/views/`: styles and Blade templates; `public/` holds publicly served assets.
- `routes/`: HTTP, authentication, settings, and console routes. Keep new top-level routes above the `/{code}` short-link catch-all in `routes/web.php`.
- `database/`: migrations, factories, and seeders. `tests/` contains PHP suites and JavaScript self-checks.
- `docker/`, `scripts/`, and `docs/`: infrastructure, maintenance scripts, and design documentation.

## Build, Test, and Development Commands
Install dependencies with `composer install` and `npm ci`; configure a local `.env` from `.env.example`.

- `composer dev`: start Laravel, the queue listener, and Vite together.
- `npm run build`: compile production assets; `npm run build:ssr` also builds SSR.
- `composer test`: clear cached configuration and run PHP tests.
- `npm run test:doc-trace`: run document-tracing JavaScript self-checks.
- `npm run types`: check TypeScript without emitting files.
- `npm run lint`: run ESLint and apply fixes.
- `npm run format:check` / `npm run format`: check or format `resources/` with Prettier.
- `vendor/bin/pint`: format PHP.

## Coding Style & Naming Conventions
Use UTF-8, LF endings, four-space indentation, and final newlines; YAML generally uses two spaces. Prettier enforces single quotes, semicolons, a 150-character line width, organized imports, and sorted Tailwind classes. Follow existing kebab-case component and hook filenames, PascalCase React components and PHP classes, and `use-*` hook names. Preserve case-sensitive `Public/` and `Admin/` paths.

## Testing Guidelines
Use Pest for `tests/Feature/*Test.php` and `tests/Unit/*Test.php`. Feature tests refresh the database; PHPUnit configures in-memory SQLite. Run focused checks with `php artisan test --filter=DocumentTrace`. Cover changed behavior and regressions; no numeric coverage threshold is configured. Run the relevant suites, type checks, and production build before submitting.

## Commit & Pull Request Guidelines
Follow the observed Conventional Commits pattern: `feat(tools): ...`, `fix(docker): ...`, or `chore(deps): ...`. Keep commits focused. Pull requests should explain behavior changes, link related issues, list validation performed, and include screenshots for visual changes. Call out migrations and configuration changes. Never commit `.env` secrets or private signing keys.
