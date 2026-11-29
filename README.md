# Sujan Kumar Roy — Portfolio

The portfolio and companion pages are built with Next.js App Router, React,
TypeScript, and Tailwind CSS v4. Existing copy, project links, imagery, visual
styles, and page interactions have been retained while the original static
pages were migrated to reusable components and route-specific styles.

Tailwind utilities handle component and route styling. `globals.css` is limited
to the shared theme and base styles, focus treatment, and custom keyframe
animations used by the personal message page.

## Routes

- `/` — portfolio, education, skills, projects, GitHub stats, and contact form
- `/bfc` — BuildFromCode landing page
- `/chrona` — Chrona product page
- `/chrona/privacy` — Chrona privacy policy

The `/github`, `/linkedin`, `/facebook`, `/knowlet`, and
`/instagram` paths redirect to their existing destinations.

## Development

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Validation and production

```bash
npm run lint
npm run typecheck
npm run build
npm start
```

Static images, favicons, and the existing search verification file are served
from `public/`. The project preview embeds and GitHub statistics continue to use
their existing external services. The contact form opens a prefilled email
using the visitor's default mail application; it does not send data to a
backend.

## Portfolio email composer

`/mail` sends email through Resend using the verified `sujanroy.in` domain.
Configure these environment variables before enabling delivery:

```bash
RESEND_API_KEY=
EMAIL_DOMAIN=sujanroy.in
DEFAULT_FROM_EMAIL=hello@sujanroy.in
EMAIL_ALLOWED_USERNAMES=hello,sujan,contact
EMAIL_DASHBOARD_PASSWORD=
```

Set `EMAIL_DASHBOARD_PASSWORD` to a unique password with at least 24
characters. It is server-only; do not prefix it with `NEXT_PUBLIC_` or commit
it. The `/mail` page requires this password, issues an eight-hour signed,
HTTP-only session cookie after sign-in, and rate-limits login attempts. No
external CAPTCHA setup is needed.

In Resend, add and verify `sujanroy.in` and publish the DNS records Resend
provides, including DKIM and SPF. `DEFAULT_FROM_EMAIL` must use that domain.
Only `EMAIL_ALLOWED_USERNAMES` and the default sender can be selected in the
composer; add a custom local-part to that comma-separated allowlist to enable
it. Resend must accept the verified domain as the sending identity. A sender
address is not automatically an inbox: configure a mailbox or alias separately
if you need to receive replies at it.

`RESEND_API_KEY` is server-only. The send endpoint also checks the request
origin and authenticated session, validates all fields and attachments,
sanitizes rich-text HTML, and rate-limits attempts per IP in each running
server process. For multi-instance/serverless production deployments, also
configure a distributed rate limit at the hosting edge because process memory
is not shared between instances.
