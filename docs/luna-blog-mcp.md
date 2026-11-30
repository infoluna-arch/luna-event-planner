# Luna Blog Management MCP

The Luna Blog Management MCP is a focused remote MCP server backed by the same blog records used by the Luna Event Planners admin panel, public blog, scheduler, and sitemap.

## Production endpoint

`https://www.lunaeventplanners.in/mcp`

Authentication uses OAuth 2.1 authorization code flow with PKCE S256. Access and refresh tokens are opaque, stored only as SHA-256 hashes, expire automatically, and are never placed in the repository.

OAuth discovery endpoints:

- `/.well-known/oauth-protected-resource`
- `/.well-known/oauth-protected-resource/mcp`
- `/.well-known/oauth-authorization-server`
- `/oauth/register`
- `/oauth/authorize`
- `/oauth/token`

## Scopes

- `luna.blog.read` exposes read, audit, status, category, schedule, and reporting tools.
- `luna.blog.write` exposes draft creation and content updates.
- `luna.blog.publish` exposes scheduling, immediate publishing, and permanent deletion.

Tools outside the granted scopes are not advertised to the client. Every tool call is recorded in `luna_mcp_audit` without storing access tokens, passwords, or article bodies.

## Tools

| Tool | Scope | Behavior |
| --- | --- | --- |
| `list_blog_posts` | read | Filters actual CMS records by status, category, text, date, and page. |
| `get_blog_post` | read | Gets a complete record by UUID or exact slug. |
| `get_blog_publishing_status` | read | Returns status and real scheduling/publication timestamps. |
| `list_scheduled_blogs` | read | Lists scheduled records in chronological order. |
| `list_blog_categories` | read | Derives categories from existing blog records. |
| `audit_blog_article` | read | Runs the CMS's real publication validation. |
| `get_blog_publishing_report` | read | Returns counts, upcoming schedules, and recorded scheduler runs. |
| `create_blog_draft` | write | Creates a draft only. It cannot publish. |
| `update_blog_post` | write | Updates supplied fields only. Public/scheduled records require `approved: true`. |
| `schedule_blog_post` | publish | Requires `approved: true`; schedules a validated post in Asia/Kolkata. |
| `publish_blog_post` | publish | Requires `approved: true` and publication validation. |
| `delete_blog_post` | publish | Requires `approved: true` plus `DELETE <blog-id>` confirmation. |

## Safety and CMS limitations

- Tests use an isolated in-memory MCP store and never create production articles.
- Scheduling is minute-precise in `Asia/Kolkata`, matching the existing CMS and scheduler.
- Repeating the same schedule or publishing an already-published record is idempotent.
- The existing CMS has no numeric technical SEO scoring engine or approval threshold. `audit_blog_article` reports the real validation checks and returns `score: null` and `configuredThreshold: null`; it does not invent a score.
- The existing CMS statuses are `draft`, `scheduled`, `published`, and `unpublished`. Unsupported workflow labels such as `pending_approval`, `failed`, `archived`, and `deleted` are reported as unsupported rather than fabricated.
- The current CMS does not store dedicated primary/secondary keyword fields or revision snapshots. Existing title, slug, excerpt, content, image, alt text, metadata, canonical URL, category, tags, author, and timestamps remain available.

## Connect from ChatGPT

1. In ChatGPT on the web, open Plugins and choose **Add custom MCP server**.
2. Enter `https://www.lunaeventplanners.in/mcp`.
3. Continue to the Luna authorization page.
4. Enter the existing Luna admin password and approve the requested scopes.
5. Return to ChatGPT, scan the available tools, and install the connection.
6. Test with a read-only request first, such as “List Luna blog posts and their publishing status.”

Use a ChatGPT plan that supports custom remote MCP servers and write actions. Read/write availability is controlled by both the ChatGPT plan and the granted Luna OAuth scopes.

## Verification

Run locally:

```sh
npm run test:mcp
npm run build
```

`test:mcp` connects the official MCP client to the server through a linked in-memory transport, discovers the tools, and verifies the isolated draft → update → audit → schedule → publish → delete lifecycle, approval barriers, idempotency, and Asia/Kolkata scheduling.
