# Path of Exile 2 Build Planner Editor

A browser-based application built with **React, Zustand, and Vite**, deployed on **Cloudflare Pages + Pages Functions + Cloudflare D1**, with **Path of Exile OAuth 2.1 (PKCE)** and **Dunhas Google Cloud Saves** (`auth.dunhas.com`). Players can theory-craft builds, configure equipment variants, link skill/support gems, annotate the interactive passive skill tree, import PoB2 share links/codes, and export official `.build` files for Path of Exile 2.

---

## Architecture Overview

- **Frontend:** React 19, Zustand 5, and Vite 8 (`src/renderer/`), outputting to `src/renderer/dist/`.
- **Edge Backend (Cloudflare Pages Functions):** `functions/api/` handles GGG OAuth 2.1 PKCE (with AES-256-GCM encrypted cookies), SSRF-hardened PoB2 link proxying (`/api/pob2/fetch`), community build queries (`/api/public_builds`), and user build uploads (`/api/poe/upload`).
- **Database (Cloudflare D1):** Backed by `general-db` (`poe2builder_public_builds` and `poe2builder_user_builds`).
- **Daily Sync Worker:** `workers/build-scraper/` (`poe2builder-cron`) runs daily to index community builds from `pobarchives.com` / `pobb.in`.
- **Cloud Saves:** Optional Google Sign-In via `https://auth.dunhas.com` to save and load `.build` files across devices.

---

## Features

- **Dark UI & RPG Styling:** High-quality Gothic UI layout with 5 selectable themes.
- **PoE & Google Account Integration:** Link your GGG account or sign in with Google via Dunhas Cloud to sync builds.
- **Interactive Passive Skill Tree:** Canvas-based passive tree with WebP sprite sheets, shortest-path allocation, automatic disconnect pruning, and node annotations.
- **Equipment Configuration & Tiers:** Manage inventory slots across multiple `level_interval` variants with autocomplete for PoE2 Unique items.
- **Flexible Skill & Support Linking:** Socket active/spirit/support gems, assign level requirements, and preview in-game PoE markup tooltips.
- **Path of Building 2 (PoB2) Import:** Paste a PoB2 share link (`pobb.in`, `poe.ninja`, `poe2db.tw`, `pastebin`) or base64 code to selectively import passives, skills, and gear.

---

## Prerequisites

- [Node.js](https://nodejs.org/) (v20+ recommended)
- `npm` (included with Node.js)

---

## Local Development

1. **Install Dependencies:**
   ```bash
   npm install
   ```

2. **Start Vite Dev Server (frontend only):**
   ```bash
   npm run dev
   ```

3. **Full Local Stack with Cloudflare Pages Functions & D1:**
   ```bash
   npm run build
   npx wrangler pages dev src/renderer/dist
   ```

---

## Production Deployment (Cloudflare)

1. **Build Frontend Assets:**
   ```bash
   npm run build
   ```
2. **Apply D1 Migration (if needed):**
   ```bash
   npx wrangler d1 execute general-db --remote --file=migrations/0001_poe2builder_tables.sql
   ```
3. **Deploy Pages + Functions:**
   ```bash
   npx wrangler pages deploy src/renderer/dist --project-name=poe2builder
   ```
4. **Deploy Daily Scraper Cron Worker:**
   ```bash
   cd workers/build-scraper && npx wrangler deploy
   ```

---

## Automated Data Synchronization

To update the local game datasets from upstream sources:

- **Update Passive Skill Tree:** `npm run update-tree`
- **Update Gems:** `npm run update-gems`
- **Update Uniques:** `npm run update-uniques`
- **Sync Community Builds to D1:** `npm run update-builds`

---

**Built With:** React, Zustand, Vite, Cloudflare Pages Functions, and Cloudflare D1.
