# Luna Blog Production Checklist

## Required environment

- `ADMIN_PASSWORD`: existing administrator password.
- `SESSION_SECRET`: long random session-signing secret.
- `SITE_ORIGIN`: canonical HTTPS origin, for example `https://www.example.com` without a trailing slash.
- `SCHEDULER_SECRET`: separate long random token used only by the scheduled publishing job.
- `BLOG_UPLOADS_DIR`: absolute path on a persistent mounted volume for optimized blog images. Do not point this to ephemeral serverless storage.
- `API_PORT`: optional; defaults to `8787`.

The existing JSON architecture persists posts in `data/blogs.json`. Production must therefore deploy both `data/` and `BLOG_UPLOADS_DIR` on durable storage, or adapt the same API contract to the host's managed database/object storage before using an ephemeral platform.

## Scheduled publishing

Configure the production scheduler to send a `POST` request every five minutes:

```text
POST https://YOUR_DOMAIN/api/internal/blog-publish
Authorization: Bearer YOUR_SCHEDULER_SECRET
```

The job is idempotent. Due posts are also reconciled on the next blog, sitemap, or admin request, so a missed cron execution is recovered safely.

## Deploy and verify

1. Set the required environment variables and persistent mounts.
2. Run `npm ci` and `npm run build`.
3. Start the production server with `NODE_ENV=production npm start`.
4. Confirm `https://YOUR_DOMAIN/blog` and a published article return `200`.
5. Confirm `https://YOUR_DOMAIN/sitemap.xml` returns XML containing only canonical public routes and published posts.
6. Confirm `https://YOUR_DOMAIN/robots.txt` references the production sitemap.
7. Confirm a scheduled post remains private before its time and appears after a successful scheduler run.

## Google Search Console

1. Verify ownership of the production domain in Google Search Console.
2. Open **Sitemaps**, enter `sitemap.xml`, and submit it.
3. Use **URL Inspection** for a newly published article, test the live URL, then request indexing if appropriate.

Submitting a sitemap helps discovery; it does not guarantee crawling, indexing, or ranking.
