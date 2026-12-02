# Zaff-It Delivery Pipeline

## Flow (founder-controlled — 2026-11-27 se)

```
Agent changes → commit + push (arena branch)
        ↓   (kuch automatic NAHI — na deploy, na PR)
Founder clicks "Create PR"   ← github.com/ZaffCeo/Zaff-It-V2/compare/main...arena/565f9ef2-zaff-it-v2
        ↓
CI checks (tsc + deno) PR par chalte hain
        ↓
Founder review karke "Merge" click karta hai
        ↓
Cloudflare Workers Builds → expo export (web) + wrangler deploy
        ↓
https://zaff-it-v2.ripplebitceo.workers.dev LIVE (~2-3 min)
```

## Rules

- **arena/freebuff branches par kuch nahi hota:** Cloudflare `main` par hi build karta hai, aur auto-PR/auto-merge workflow remove ho chuka hai (`.github/workflows/auto-pr-merge.yml` deleted).
- **PR sirf founder ke "Create PR" click par banta hai** — agent kabhi khud PR nahi banata; har wave ke baad sirf commit+push + Create-PR link deta hai.
- **Deploy sirf merge ke baad** — founder ki explicit merge action par Cloudflare Workers Builds production deploy karta hai ("jaise hi merge ho to deploy" rule ab bhi active hai).
- CI checks (TypeScript + deno) har PR par automatic chalte hain — merge se pehle green hona chahiye.

## Manual controls (re-enable karna ho to)

- **Auto-merge wapas:** `.github/workflows/auto-pr-merge.yml` git history se restore karo (pull_request opened event par merge karta tha).
- **Branch previews wapas:** Cloudflare dashboard → Worker → Settings → Build → non-production branches enable karo.

## Hosting

- **Cloudflare Workers `zaff-it-v2`** — ACTIVE production web surface, Git: `ZaffCeo/Zaff-It-V2`, production branch `main`. Build/deploy settings: `docs/DEPLOY_CLOUDFLARE.md`.
- **Supabase** (`mglypwlmwzktxnvlomke`, ap-south-1) — Postgres + RLS, Auth, Realtime, Edge Functions. Dashboard: https://supabase.com/dashboard/project/mglypwlmwzktxnvlomke
- **Vercel** ab use nahi hota — project se hata diya gaya (hosting ab Workers par hai).
