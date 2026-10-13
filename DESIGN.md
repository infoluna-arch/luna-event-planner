# Luna Event Planners Design System

## Intent

An image-led, premium event-planning site closely based on the approved homepage mockup. The visual language combines cinematic warm photography, restrained black-and-white editorial layouts, and a vivid Luna green accent.

## Color

- `--luna`: `oklch(0.82 0.22 126)`, primary action and emphasis.
- `--luna-deep`: `oklch(0.30 0.08 130)`, natural dark accent.
- `--ink`: `oklch(0.17 0 0)`, primary text and dark surfaces.
- `--white`: `oklch(1 0 0)`, bright surface and reverse text.
- `--soft`: `oklch(0.97 0.006 110)`, brand-tinted light surface.
- `--line`: `oklch(0.89 0.008 110)`, quiet dividers.

Use green selectively for CTAs, active states, script accents, icon details, and fine rules. Dark sections use photographic scrims rather than gradients as decoration.

## Typography

- Display: Prata, a high-contrast editorial serif with confident proportions.
- Script accent: Allura, restricted to short celebratory phrases.
- UI and body: Manrope, a clean humanist sans serif.
- Headings use balanced wrapping and fluid `clamp()` scales; body copy stays below 70 characters per line.

## Layout

- Maximum content width: 1320px.
- Section padding scales from 72px mobile to 112px desktop.
- Hero is full-bleed and left-weighted.
- Services remain airy and unboxed.
- About uses an edge-to-edge split composition.
- Gallery uses four equal photographic cards on desktop with responsive reflow.
- Buttons are pill-shaped; image cards use a restrained 4px radius; form inputs use 8px.

## Components

- Transparent-to-solid sticky navigation with an accessible mobile panel.
- Lime primary buttons with directional arrow motion and dark secondary actions.
- Line-icon service items on pale green circles.
- Static gallery image cards with clipped image zoom and no media-player affordance.
- Manual testimonial slider with arrows, dots, and live-region updates.
- Modal enquiry form with validation and honest local-only submission feedback.

## Motion

One coordinated hero entrance, IntersectionObserver-based section reveals, restrained image zooms, and testimonial crossfades. Animations use opacity and transforms, avoid continuous loops, and are disabled or simplified under `prefers-reduced-motion`.

## Imagery

Warm, sophisticated photography featuring floral installations, candlelight, reception tables, corporate dinners, birthdays, and shared celebrations. Assets are stored locally with descriptive names and deliberate focal positioning.
