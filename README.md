# Kira by Alethic Labs — Marketing Site

Static marketing site for **Kira** (`https://kira.alethic-labs.com`), the autonomous AI security & pentesting platform by **Alethic Labs**.

`DISCOVER → ATTACK → PROVE → MAP → FIX → RETEST → EVIDENCE`

## Stack

- **Framework:** [Astro 5](https://astro.build/) (`output: 'static'`) + TypeScript (`strict`)
- **Styling:** Hand-crafted CSS custom properties (`#05060A` near-black, `#E8E6E1` bone-white, `#39FF88` signal green)
- **Hero Visual:** Vanilla WebGL1 fragment shader implementing real-time 1-bit ordered **8×8 Bayer dithering** on a 3D rotating planet, tilted orbital rings, and 7-node satellite constellation across desktop and mobile GPUs (with automatic fallback to a 3.8 KB pre-dithered PNG if WebGL is unavailable or Data Saver is enabled, and static rendering under `prefers-reduced-motion: reduce`)
- **Fonts:** Self-hosted Latin variable WOFF2 subsets (`Space Grotesk` + `JetBrains Mono`) — zero runtime external requests or third-party trackers

## Local Development

```bash
# Install dependencies
npm install

# Start local dev server at http://localhost:4321
npm run dev
```

## Production Build & Preview

```bash
# Regenerate 1200x630 dithered OG card, fallback planet PNG, and favicons (optional)
node scripts/generate-assets.mjs

# Typecheck and build static output into dist/
npx astro check
npm run build

# Preview production build locally
npm run preview
```

The static build outputs to `dist/` (`index.html`, `404.html`, `CNAME`, `.nojekyll`, self-hosted fonts, `og-image.png`, favicons, `robots.txt`, and `sitemap.xml`).

---

## Deploying on GitHub Pages & Pointing `kira.alethic-labs.com`

This repository includes:
- `.github/workflows/build.yml` — runs `npm ci`, `npx astro check`, `npm run build`, and verifies `dist/CNAME` (`kira.alethic-labs.com`) on pushes and pull requests.
- `.github/workflows/deploy.yml` — builds `dist/` and deploys to GitHub Pages (`kira.alethic-labs.com`) automatically on every push to `main`.
- `public/CNAME` — binds the custom domain `kira.alethic-labs.com`.
- `public/.nojekyll` — ensures `/_astro/*` static bundles are served untouched.

### 1. Point DNS (`alethic-labs.com`) at GitHub Pages

In the DNS provider managing `alethic-labs.com`, add a `CNAME` record:

- **Type:** `CNAME`
- **Name / Host:** `kira`
- **Target / Value:** `shubhambaid.github.io`
- **Proxy status (if Cloudflare DNS):** Set to **DNS only** (grey cloud) first while GitHub Pages provisions the Let's Encrypt TLS certificate, or keep DNS only so GitHub Pages serves HTTPS directly.
- **TTL:** `Auto` / `300`

### 2. Verify GitHub Pages Settings

1. Open **Repository Settings → Pages** on `github.com/shubhambaid/kira`.
2. Ensure **Build and deployment → Source** is set to **GitHub Actions**.
3. Confirm **Custom domain** shows `kira.alethic-labs.com`, wait for the DNS check to turn green (`dig CNAME kira.alethic-labs.com +short`), and check **Enforce HTTPS**.
