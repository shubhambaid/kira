# Kira by Alethic Labs — Marketing Site

Static marketing site for **Kira** (`https://kira.alethic-labs.com`), the autonomous AI security & pentesting platform by **Alethic Labs**.

`DISCOVER → ATTACK → PROVE → MAP → FIX → RETEST → EVIDENCE`

## Stack

- **Framework:** [Astro 5](https://astro.build/) (`output: 'static'`) + TypeScript (`strict`)
- **Styling:** Hand-crafted CSS custom properties (`#05060A` near-black, `#E8E6E1` bone-white, `#39FF88` signal green)
- **Hero Visual:** Vanilla WebGL1 fragment shader implementing real-time 1-bit ordered **8×8 Bayer dithering** on a 3D rotating planet, tilted orbital rings, and 7-node satellite constellation (with automatic fallback to a 3.8 KB pre-dithered PNG on mobile/low-power devices and static rendering under `prefers-reduced-motion: reduce`)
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

The static build outputs to `dist/` (`index.html`, `404.html`, self-hosted fonts, `og-image.png`, favicons, `robots.txt`, and `sitemap.xml`).

---

## Deploying & Pointing `kira.alethic-labs.com` (DNS CNAME)

### Option A: Cloudflare Pages

1. In the Cloudflare dashboard, go to **Workers & Pages → Create → Pages → Connect to Git** and select `shubhambaid/kira`.
2. Configure build settings:
   - **Production branch:** `main`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - **Node.js version:** `20` (or `22`)
3. Deploy the project—Cloudflare Pages will assign a `<project>.pages.dev` hostname.
4. Go to your Pages project → **Custom domains → Set up a custom domain** → enter `kira.alethic-labs.com`.
5. Configure the DNS record on `alethic-labs.com`:
   - **Type:** `CNAME`
   - **Name / Host:** `kira`
   - **Target / Value:** `<your-pages-project>.pages.dev`
   - **Proxy status:** Proxied (orange cloud) or DNS only (Cloudflare provisions SSL automatically once verified).

### Option B: Vercel

1. In the Vercel dashboard, click **Add New → Project** and import `shubhambaid/kira`.
2. Verify build settings (auto-detected as **Astro**):
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Deploy, then open **Project Settings → Domains** and add `kira.alethic-labs.com`.
4. At your DNS provider for `alethic-labs.com`, add the CNAME record shown by Vercel:
   - **Type:** `CNAME`
   - **Name / Host:** `kira`
   - **Target / Value:** `cname.vercel-dns.com.` (or the project-specific `*.vercel-dns-017.com.` target shown in your Vercel Domains panel)
   - **TTL:** `Auto` / `300`
5. Wait for DNS propagation (`dig CNAME kira.alethic-labs.com +short`); Vercel will automatically issue the Let's Encrypt TLS certificate and serve `https://kira.alethic-labs.com`.
