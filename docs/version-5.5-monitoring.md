# Version 5.5 monitoring

The database monitor is called by GitHub Actions at `30 2,6,10,14,18,22 * * *` UTC. These times correspond to 08:00, 12:00, 16:00, 20:00, 00:00 and 04:00 in `Asia/Kolkata`, providing six checks per day at four-hour intervals.

Required production configuration:

- Vercel: `HEALTH_CHECK_SECRET`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY`.
- GitHub Actions: `LUNA_SITE_URL` and the matching `LUNA_HEALTH_CHECK_SECRET`.
- Supabase migration: `20261014190000_health_checks.sql`.

The endpoint is `POST /api/internal/health-check`. It performs a bounded, read-only query against `luna_documents`, retries one transient failure, and records the final result in `luna_health_checks`. The admin-only endpoint `GET /api/admin/health` provides the dashboard summary.

Failed scheduled checks create or update one GitHub issue instead of producing repeated issues. A successful recovery check comments on and closes that incident. Repository notification preferences determine how GitHub delivers issue and workflow notifications.

The manual workflow input `simulate_failure` deliberately uses an invalid scheduler credential. It exists only to verify incident and recovery notification behavior; it never changes Supabase state or exposes the real secret.

The monitor creates genuine database activity and reports availability. It does not guarantee that Supabase will exempt a Free Plan project from inactivity pausing. Database records contain structured content and image URLs; Supabase Storage contains the image files themselves. A database export is not an image backup.
