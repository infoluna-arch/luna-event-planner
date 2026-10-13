# Luna Event Planners Website

A responsive public website and authenticated content-management dashboard for Luna Event Planners. The desktop homepage follows the supplied 1024 × 1536 reference, while mobile layouts reflow without horizontal overflow. Website content, enquiries, uploads, gallery data, and festival themes persist locally through the included Express server.

## Run locally

Requirements: Node.js 20 or newer.

```powershell
npm install
npm run dev
```

- Website: `http://localhost:5173/`
- Admin: `http://localhost:5173/admin`
- Temporary admin password: `9566`

The development command starts both the Vite frontend and API server. For a production build:

```powershell
npm run build
npm start
```

The production site is served at `http://localhost:8787/`, with the admin at `/admin`.

## Configuration

Copy `.env.example` to `.env` if needed. Before deployment, replace both `ADMIN_PASSWORD` and `SESSION_SECRET` with private, strong values. The local values are intended only for review.

Persistent website content is stored in `data/content.json`; enquiries are stored in `data/enquiries.json`; uploaded media is stored in `public/uploads`. Back up those paths in production. The initial content model lives in `server/default-content.json` and is used by the admin reset action.

Image uploads accept PNG, JPEG, and WebP files up to 8 MB and are normalized to WebP on the server. Theme hero videos accept validated MP4 and WebM files up to 25 MB.

## Website and admin behavior

- Enquiries use the currently published services, support multiple selections, and save immutable service-name snapshots.
- Event requirements are managed independently. “All of the Above” selects every currently visible requirement without being stored as a separate option.
- Selecting Food & Catering reveals catering-specific requirements; event requirements and the optional message remain separate fields.
- Gallery categories have dedicated routes, a masonry view, a keyboard-accessible lightbox, and direct-link refresh support.
- Each gallery category supports up to 50 photographs. Admin users can upload, preview, replace, reorder, hide, remove, and move photos between categories.
- The homepage gallery scrolls continuously and pauses on interaction. Testimonials rotate every three seconds and pause while hovered, focused, offscreen, or in a hidden tab.
- Reduced-motion preferences disable automatic carousel, testimonial movement, and festival entrance effects.
- Festival Themes provides 14 independent campaigns: Evergreen Luxury plus Diwali, Ramadan/Eid, Pongal, Holi, Onam, Tamil New Year, Christmas, Valentine’s Day, Wedding Season, Friendship Day, Republic Day, Independence Day, and the Luna anniversary.
- Theme resolution runs on the server and supports time zones, annual recurrence, deterministic priorities, conflict reporting, manual overrides, expiry fallback, draft previews, and activation history.
- Authenticated previews use the real homepage components without changing the public theme. Every special campaign has its own optimized hero image, color system, pattern, message, and entrance animation.

## Verification

```powershell
npm run build
node scripts/qa-v3.mjs
node scripts/qa-v3.5.mjs
node scripts/qa-v4.mjs
```

The Version 3 workflow covers dynamic service publishing, multi-select enquiries, catering fields, category uploads, gallery routes and lightbox controls, carousel behavior, reduced motion, and mobile overflow.

The Version 3.5 workflow checks controlled-form focus, email and phone formats, validation-state preservation, admin-created requirements, requirement snapshots, mixed portfolio aspect ratios, favicon references, and desktop/tablet/mobile rendering.

The Version 4 workflow previews all 14 themes, validates distinct assets and animations, checks admin protection and preview isolation, verifies manual activation and scheduling priority, confirms conflict reporting and expiry fallback, tests reduced motion and mobile overflow, restarts a second server to confirm persistence, and captures representative screenshots in `artifacts/v4`.

The supplied logo with dark pixels is preserved as `public/assets/luna-logo-white.png`. The site uses the background-free version at `public/assets/luna-logo-white-transparent.png`.
