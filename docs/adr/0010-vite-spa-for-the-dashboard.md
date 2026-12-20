# ADR 0010 — Vite + React SPA for the dashboard

- **Status:** Accepted
- **Date:** 2026-12-20

## Context

The architecture doc pencilled in Next.js for `apps/web`. Looking at what the dashboard actually is changed that:

- Every screen sits behind login. There is nothing for a crawler to index and no first paint to win with server rendering.
- All data already comes from `services/api`, which owns auth, validation and the OpenAPI contract. A second server layer in Next.js would duplicate that boundary.
- The public demo has to run as static files on GitHub Pages, at zero cost, with the API mocked in the browser.
- People will open the demo on whatever laptop they have. The first load has to be small.

## Options considered

1. **Next.js (App Router).** Great for content sites and mixed public/private apps. Here it brings a Node runtime to deploy, server components we would not use, and a larger client runtime.
2. **Remix / React Router framework mode.** Same trade-off, slightly lighter.
3. **Vite + React SPA**, client-side routing, static hosting.

## Decision

Option 3.

| Concern      | Choice                                                                                              |
| ------------ | --------------------------------------------------------------------------------------------------- |
| Build        | Vite                                                                                                |
| Routing      | TanStack Router, code-based routes, every page lazy-loaded                                          |
| Server state | TanStack Query; SSE events update the cache in place                                                |
| Styling      | Tailwind CSS v4 on OKLCH tokens, light and dark themes                                              |
| Motion       | CSS transitions, `@starting-style`, Web Animations API, View Transitions. No animation library      |
| Charts       | Hand-written SVG                                                                                    |
| Demo mode    | Mock Service Worker implements the API contract in the browser (`VITE_DEMO=true`)                   |
| Performance  | Initial JS ≤ 120 KB gzip, checked in CI from the Vite manifest                                      |
| Security     | Strict CSP meta tag in production builds, no inline scripts or styles, no HTML from document fields |

## Consequences

- ✅ The dashboard is a folder of static files. Any CDN or object storage can host it, and the demo runs on GitHub Pages.
- ✅ One API boundary. The dashboard only ever talks to `/api/v1`.
- ✅ Fast cold start for reviewers opening the demo.
- ⚠️ No server-side session handling in the frontend; it relies on the API's `httpOnly` cookie. That is the intended design anyway.
- ⚠️ Deep links on static hosts need a fallback; the Pages deploy copies `index.html` to `404.html`.
