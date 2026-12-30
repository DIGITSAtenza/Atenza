# Local developer setup

This guide gets the web app running on a Windows machine. It uses safe defaults and synthetic data.

## What you need

- Git
- Node.js 22.23.4 or a newer Node.js 22 release. Check with `node --version`.
- A code editor (VS Code works well)
- The Supabase anon key for the environment you were given (never commit it)

You do **not** need the Supabase service-role key to run the frontend. Backend/Worker work needs separate secrets and is optional for most starter tasks.

## 1. Clone and sync your branch

```powershell
git clone https://github.com/DIGITSAtenza/Atenza.git
cd Atenza
git fetch origin
# use your assigned branch: Jairus, Jan, or JD
git switch Jairus
git merge --ff-only origin/staging
```

If you are not on the team branch flow (for example, lead/docs work), create a branch from `origin/staging`:

```powershell
git switch -c docs/my-change origin/staging
```

## 2. Configure frontend environment

Create `frontend/.env.local` (this file is gitignored):

```dotenv
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-publishable-anon-key
# Optional: local Hono worker
# VITE_API_BASE=http://localhost:8787
```

Use the staging project values only when STR4T-coder gives them to you. Do not point local experiments at production.

## 3. Install and run

On this repo's Windows setup, use `npm.cmd` (not `npm`) if PowerShell blocks `npm.ps1`.

```powershell
npm.cmd ci --prefix frontend
npm.cmd run dev --prefix frontend
```

Open the URL shown by Astro (usually `http://localhost:4321`).

## 4. Run checks before opening a PR

```powershell
npm.cmd run lint --prefix frontend
npx --no-install --prefix frontend tsc --noEmit -p frontend/tsconfig.json
npm.cmd run test --prefix frontend
npm.cmd run build --prefix frontend
```

CI also runs these checks. Run the ones relevant to your change locally first.

## 5. Optional: run the Hono Worker locally

Only needed for API/admin/finance-worker changes.

```powershell
cd backend
npm.cmd ci
Copy-Item .dev.vars.example .dev.vars
# fill SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
npm.cmd run dev
```

Then set `VITE_API_BASE=http://localhost:8787` in `frontend/.env.local` and restart the frontend.

## Common setup problems

- **`npm.ps1 cannot be loaded`**: use `npm.cmd` and `npx.cmd`.
- **Blank login / auth errors**: check `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `frontend/.env.local`.
- **Wrong data/environment**: confirm you are using the staging project, not production.
- **Port already used**: stop the other dev server or let Astro pick another port.

See [Troubleshooting](TROUBLESHOOTING.md) for more.
