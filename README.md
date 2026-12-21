# Tenderpreneur App

Scan, track and prepare tender documents from Zimbabwe's eGP portal
(https://egp.praz.org.zw) — run by PRAZ (Procurement Regulatory Authority of Zimbabwe).

## Features

- **Scan eGP** — pulls every live tender from the public bulletin board (~600+ across ~31 pages)
- **Priority sectors** — auto-flags Software & ICT, Computers & Gadgets, CCTV/Cameras/Security,
  GPS & Vehicle Tracking, Solar & Energy, Networking & Comms, Maintenance & Support
- **Browse & filter** — search by title/reference/entity, filter by sector or procuring entity,
  sort, live closing-countdown
- **Tender detail** — procurement method, class, fees (SPOC/bid form), line items with UNSPSC,
  delivery location/period, timeline
- **Prepare Bid Document** — 4-step wizard: company profile → pricing schedule (VAT aware,
  multi-currency) → Zimbabwe PPDPA compliance checklist → generated bid pack
  (submission letter, tender summary, pricing schedule, checklist, bidder declaration)
  exportable to print/PDF or Word (.doc)
- **My Bids** — track bids you're preparing (stored in browser localStorage)

## Run

```bash
npm install
npm run dev     # http://localhost:4100
```

`NODE_OPTIONS=--use-system-ca` is set in the scripts because the eGP site serves an
incomplete certificate chain that Node's bundled CAs can't verify.

## Architecture

- `lib/egp.ts` — scraper: fetches & parses the eGP index (`/egp-SW5kZXhlcy9pbmRleA==`) and
  detail pages (`/Indexes/viewLiveTenderDetails/{id}`) with cheerio. In-memory cache
  (20 min TTL) + disk cache in `data/cache/` so restarts don't rescan.
- `lib/categories.ts` — priority sector classifier (`any` = title+category names,
  `titleOnly` = noisy terms matched against title only).
- `app/api/tenders` — GET = cached list + scan status; POST `{refresh:true}` starts a scan
  (background, 4 concurrent page fetches).
- `app/api/tenders/[id]` — parsed tender detail, cached 20 min.
- `lib/docgen.ts` — builds the bid document HTML + .doc download.
- Company profile and saved bids persist in localStorage (`tb_profile`, `tb_bids`).

## Notes

- Scanning ~31 pages takes ~20–30s; the UI polls `/api/tenders` for progress.
- Document download behind login (tender PDFs, schedule modals) requires an eGP supplier
  account — the app links back to the source page for those.
