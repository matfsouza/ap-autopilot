# Dashboard (`@ap/web`)

This is the screen the finance team works in. It shows what arrived, what the pipeline decided and why, and it lets people approve or reject within their approval limit. It also reconciles bank statements and checks that the audit trail hasn't been edited.

It's a Vite + React SPA. [ADR 0010](../../docs/adr/0010-vite-spa-for-the-dashboard.md) explains why it isn't Next.js.

## Running it

```bash
npm ci                      # from the repo root
npm run dev:demo -w @ap/web # http://localhost:5173, no backend needed
```

`dev:demo` starts the app in demo mode. [MSW](https://mswjs.io) answers every API call inside the browser, a small simulator moves invoices through the pipeline every few seconds, and server-sent events push those changes to the screen. The data is fictional and seeded, so two people opening the demo see the same suppliers.

To point the app at the real API instead, run `npm run dev -w @ap/web` with `VITE_API_URL` set (see `src/env.d.ts`).

Demo profiles:

| Profile       | Role     | Can approve up to |
| ------------- | -------- | ----------------- |
| Ana Ribeiro   | analyst  | nothing           |
| Bruno Tavares | manager  | R$ 50.000,00      |
| Carla Menezes | director | R$ 500.000,00     |

Two things worth trying in the demo:

- Upload any PDF with `golpe` or `fraude` in the file name. A few seconds later the pipeline blocks it, because the boleto pays someone other than the supplier.
- On **Auditoria**, click "Adulterar um evento", then "Verificar trilha". The SHA-256 chain breaks at the edited event. "Desfazer" puts it back.

## Screens

| Route          | What it's for                                                                                                               |
| -------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `/`            | Today's numbers, the last 7 days, what needs attention and a live feed                                                      |
| `/notas`       | Every invoice, with status filters and search kept in the URL. Virtualized table, keyboard navigation, drag-and-drop upload |
| `/notas/:id`   | The document next to its extracted fields (with confidence), checks and their reasons, timeline, approve/reject             |
| `/aprovacoes`  | Invoices waiting for a decision, ordered by due date                                                                        |
| `/conciliacao` | OFX upload; each debit matched, ambiguous or without an invoice                                                             |
| `/auditoria`   | Recent events and the hash-chain check                                                                                      |

## Layout

```
src/
  api/          fetch client, query definitions, SSE, types generated from services/api/openapi.json
  app/          router, shell, query client
  components/   small shared pieces (button, status pill, stamp, field box…)
  features/     one folder per screen, each with its own hooks and tests
  lib/          pt-BR formatting, theme, motion helpers
  mocks/        demo mode: seed data, in-browser "database", MSW handlers, simulator
  styles/       tokens (OKLCH), base, motion
e2e/            Playwright flows and axe checks
```

The API types come from the contract. After the OpenAPI file changes, run `npm run gen:api -w @ap/web`. CI fails if the generated file is out of date.

## Constraints the build enforces

- **Bundle budget.** `npm run size` walks the Vite manifest from the entry through its static imports and fails above 120 KB of gzipped JS or 20 KB of CSS. Every screen except the shell is lazy-loaded. Initial JS is about 110 KB today, and most of it is React and TanStack.
- **No layout shift.** Skeletons match the size of what they replace, and fonts are self-hosted, subset to Latin, with `font-display: swap`.
- **Motion.** CSS, the View Transitions API and a few WAAPI calls. There's no animation library. Only `transform` and `opacity` animate, and `prefers-reduced-motion` turns it all off.
- **CSP.** Production builds get a `Content-Security-Policy` meta tag with no `unsafe-inline`. The theme bootstrap lives in `public/theme-init.js` for that reason. ESLint bans `dangerouslySetInnerHTML`, and document text is always rendered as text.
- **Money.** Amounts stay in integer centavos from the API to the formatter, and `parseFloat` is banned by lint.

## Tests

```bash
npx vitest run --project web   # unit and component tests (jsdom)
npm run test:e2e -w @ap/web    # Playwright against `vite preview` of the demo build
```

The end-to-end suite runs the important flows: a fraudulent upload gets blocked, a manager approves within their limit, an analyst can't approve, and the audit check catches tampering. It also runs axe on every screen in light and dark themes and fails on serious or critical violations. The first local run needs `npx playwright install chromium`.

## Deploy

Every push to `main` that touches the dashboard rebuilds the demo and publishes it to GitHub Pages (`.github/workflows/pages.yml`). Pages has no URL rewrites, so the build copies `index.html` to `404.html`, which makes deep links survive a refresh.
