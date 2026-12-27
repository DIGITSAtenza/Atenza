# Why the repository has several applications

1. DIGITS started with QR attendance in Flask and Jinja. Historical records and the Android wrapper reference Render.
2. Supabase added authenticated identities and PostgreSQL-backed policies and functions. The current student profile links to a verified identity.
3. Astro and React became the primary web client on Cloudflare Pages. Hono runs on Cloudflare Workers for operations requiring a trusted server.
4. Organization memberships, offline recovery and audited attendance writes enabled multiple organizations and unreliable campus connections.
5. Staging added a semester-based finance workflow. The campus UI redesign remains a separate interactive preview while the team validates workflows.

Use the [source map](PROJECT_STRUCTURE.md) to locate active code. The [archive](legacy/README.md) retains earlier decisions and migration notes.
