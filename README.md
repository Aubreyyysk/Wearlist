# Wearlist

**A personal wardrobe & smart shopping planner — web app + Chrome extension.**
Live: https://wearlist.vercel.app

Save clothes from any fashion site with one right-click, organize what you own on a visual "closet", track prices with drop alerts, plan purchases within a budget, and build outfits on a drag-and-drop board.

## Features
- **One-click saving** — Chrome extension (Manifest V3) adds a right-click "Save to Wearlist" on any product image; captures name, brand, price, images and color variants, auto-detects category. A bookmarklet works in browsers without the extension.
- **Real-time sync** — new items appear on the site instantly via Supabase Realtime.
- **Visual wardrobe** — clothes hang on rails grouped by user-defined categories (season, type, occasion…); multiple wardrobes; in-browser AI background removal shows just the garment.
- **Price tracking** — daily price checks with history, target prices, and desktop notifications only when a wanted item drops in price.
- **Shopping planner** — finds gaps in the wardrobe and generates Save / Balanced / Ideal plans within budget, plus a sales calendar (Black Friday, 11.11…) that also detects sale announcements on store pages.
- **Outfit builder** — drag, resize and layer cut-out clothes; outfit cost totals; a chat-style stylist that understands phrases like "date tonight, 12°C, want red" and suggests hair & makeup.
- **Onboarding & themes** — short skippable questionnaire, 9 UI themes, quick guided tours, wardrobe template store.

## Tech stack
Next.js 14 (React) · Supabase (Postgres, Auth: Google + email, Realtime) · Vercel · Chrome Extension (MV3) · JavaScript

## Project structure
```
wearlist-site/        Next.js app (app/, lib/, supabase/ SQL migrations)
Wearlist-extension/   Chrome extension source
```

## Run locally
```bash
cd wearlist-site
cp .env.local.example .env.local   # fill in your own Supabase keys
npm install
npm run dev
```
Run the SQL files in `wearlist-site/supabase/` in the Supabase SQL editor to create the tables.
