> Upstream: <https://github.com/jamesondh/chimera-vocal-synth>.
>
> **Important:** this repository currently uses Git SHA-256 objects. Vercel's Git importer has
> been failing to clone it (`permanent problem cloning the repo`). Use the Vercel CLI path below,
> or recreate the GitHub repository with SHA-1 before using the Git integration.

# Deploying CHIMERA on Vercel

The Vercel build is ready: `vercel.json` points at `scripts/vercel-build.sh`, which builds
the Rust wasm engine and then the Vite app. No environment variables are required.

The current GitHub repository uses **SHA-256** Git objects, which Vercel's Git importer cannot
clone. Use **A. Vercel CLI** below (fastest), or recreate the repository with SHA-1 (B). The
Git-integration steps under "Deploy" apply only once the repository is SHA-1.

## Project settings

| Setting | Value |
|---|---|
| Git repository | `https://github.com/Cosmic-Excalibur/chimera-ng` |
| Framework preset | Vite (or Other; `vercel.json` overrides the build) |
| Root directory | repository root |
| Install command | `npm ci` (from `vercel.json`) |
| Build command | `bash scripts/vercel-build.sh` |
| Output directory | `dist` |
| Node version | 22 or newer |

`vercel.json` already contains the install/build/output values, so the import should need no manual
build settings.

## Why there is a build script

Vercel's build image has Node, but not Rust. `scripts/vercel-build.sh`:

1. installs a minimal Rust toolchain with rustup if `cargo` is absent;
2. adds the `wasm32-unknown-unknown` target;
3. runs `npm run wasm` (the wasm build is gitignored, so it must happen in CI);
4. runs `npx tsc --noEmit` and `npx vite build`.

Local development still uses Bun (`bun run dev`, `bun run build`). The Vercel path uses npm/npx so
the deployment does not depend on Bun being present in the build image.

The first deployment compiles the Rust workspace and takes a few minutes; later deployments reuse
Vercel's cache where possible.

## Deploy

### A. Vercel CLI (works with this SHA-256 repository)

1. From the project root: `npx vercel login`.
2. `npx vercel link` and choose the project.
3. `npx vercel --prod`.

The CLI uploads the source and runs `vercel.json` / `scripts/vercel-build.sh` on Vercel; no Git
clone is involved. `.vercelignore` keeps local build products and recordings out of the upload.

### B. Git integration (SHA-1 repository only)

1. Push `main` to a **SHA-1** GitHub repository.
2. In Vercel: **Add New → Project**, import that repository.
3. Confirm **Framework Preset: Vite**, **Root Directory: .**, and that `vercel.json` is detected.
4. Deploy. Vercel runs `npm ci`, then `bash scripts/vercel-build.sh`.
5. After the first deploy, every push to `main` redeploys.

The app is a static SPA with query-string state (`?mode=speak&text=…`), so no rewrite rules are
needed for tabs or shared links. `?show=<id>` is a query route, not a path route.

## Verify after deploy

- The page loads over HTTPS (required for the AudioWorklet).
- Speak, Sing, Play, Bestiary and Beatbox start audio after the first click.
- A share link opens the same tab and text, e.g.
  `?mode=speak&text=i33%20tɕin33%20tʂau33&chinese=1&rate=1`.
- Speak's **Record** downloads a WebM/M4A audio clip.
- The wasm is served from `/assets/` (Vite fingerprinting), not from a stale `src/wasm/chimera.wasm`.

## Troubleshooting

**`cargo: not found`** — the build command is not the script; check that Vercel uses
`bash scripts/vercel-build.sh` and that the root directory is the repository root.

**`can't find crate for core` / wasm target missing** — the script's `rustup target add
wasm32-unknown-unknown` did not run; check the build log.

**`npm ci` fails** — the lockfile is `package-lock.json`; if Vercel auto-detected Bun first, set
the install command explicitly to `npm ci` as in `vercel.json`.

**Audio is silent** — open the deployment over HTTPS (Vercel does), click once to start the audio
context, and check the browser console for AudioWorklet errors.

**Build times out** — the first Rust/wasm build is the expensive one. Retry once; Vercel caches
the npm dependencies, and Rust compilation is incremental where its cache survives.

## What is not deployed

`src/wasm/chimera.wasm` is a build product and is gitignored. `target/`, `node_modules/`, `dist/`,
`public/shows/` and local recordings are not committed. No token or `.env` file is needed on
Vercel; the GitHub token used to push is not part of the repository.


## If Vercel cannot clone the repository

Vercel's Git importer does not support every GitHub repository object format. This repository is
SHA-256 (`git rev-parse --show-object-format` prints `sha256`), and the clone fails with
`There was a permanent problem cloning the repo`. Git object format is fixed when a GitHub
repository is created; it cannot be changed in place. Pick one:

### A. Deploy with the Vercel CLI (no Git clone)

From the project root, after `npx vercel login`:

```sh
cd chimera-ng
npx vercel link
npx vercel --prod
```

The CLI uploads the source and runs `vercel.json`/`scripts/vercel-build.sh` on Vercel. No Git
clone is involved, so the SHA-256 repository is fine. Add a `.vercelignore` if the upload is
large (the build script rebuilds the wasm; `target/`, `node_modules/`, `dist/` and
`src/wasm/chimera.wasm` do not need to be uploaded).

### B. Recreate the GitHub repository with SHA-1

1. Create a new **empty** GitHub repository with **SHA-1** object format (or delete and recreate
   the current repository; this one only contains this project's initial commit).
2. From a fresh local directory, initialise SHA-1 and push:
   ```sh
   git init --object-format=sha1 -b main
   git add -A
   git commit -m "Import CHIMERA"
   git remote add origin https://github.com/Cosmic-Excalibur/<new-repo>.git
   git push -u origin main
   ```
3. Import the SHA-1 repository in Vercel; the Git integration now clones it normally.

Do not mix SHA-1 and SHA-256 histories in one repository. Keep the upstream credit in the README
when creating the new repository.


## Custom domain: chimera-ng.audio

The domain is already attached to the `chimera-ng` Vercel project (scope `astrageldon`);
`chimera-ng.audio` and `www.chimera-ng.audio` are both present but currently report
`invalid-configuration` because the domain has no delegated DNS yet. The current nameservers
are the `.audio` registry's (`a.nic.audio` etc.), so first make sure the domain is registered
and you can edit its DNS at the registrar.

### Option A — let Vercel manage DNS (simplest)

At the registrar, replace the nameservers with:

```text
ns1.vercel-dns.com
ns2.vercel-dns.com
```

Vercel then creates the apex A and `www` CNAME automatically and issues the certificate. Keep
the domain at the registrar; only the nameservers change.

### Option B — keep the registrar's DNS

Add these records at the DNS provider. The first row is Vercel's current recommended pair;
the parenthesised values are Vercel's older fallback pair.

| Type | Name | Value |
|---|---|---|
| A | `@` (apex `chimera-ng.audio`) | `216.198.79.1` |
| A | `@` | `64.29.17.1` |
| CNAME | `www` | `d4e15114c7734ea9.vercel-dns-017.com.` |

Fallback if the project-specific CNAME is rejected: `cname.vercel-dns.com.`. Older A fallback:
`76.76.21.21`. If the DNS provider is Cloudflare, set the `www` CNAME to **DNS only** (grey
cloud), not proxied, and do not use Cloudflare's own redirect for it; let Vercel handle it.

Do not point `www` at an A record; it needs the CNAME.

### Verify and finish

After DNS propagates (usually a few minutes, up to an hour):

```sh
npx vercel domains verify chimera-ng.audio --non-interactive
npx vercel domains verify www.chimera-ng.audio --non-interactive
```

Then in Vercel → Project → Settings → Domains:

- make `chimera-ng.audio` the primary domain;
- redirect `www.chimera-ng.audio` to `chimera-ng.audio` (308).

Vercel issues the TLS certificate automatically once the DNS is valid. Confirm with:

```sh
curl -I https://chimera-ng.audio
```

Until the DNS is delegated, `https://chimera-ng.audio` will not resolve; the existing
`https://chimera-ng.vercel.app` keeps working. Share links use `location.origin`, so once the
custom domain is live, links copied from the app automatically use `chimera-ng.audio`.
