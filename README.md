# MAVV Impex Global Trade — Website

Single-page website for MAVV Impex Global Trade, an India-based commodity trading company.

## Features
- Hero background video
- Scroll-driven 3D commodity showcase (three.js + GSAP): Gold, Copper, Coal, Millberry copper, Sulphur, Coking coal
- Self-scrolling commodity carousel with details and quote shortcuts
- Quote form with validation and WhatsApp handoff
- MAVV Trade Desk chatbot (frontend flow, WhatsApp handoff)
- Central engagement controller for popups (one at a time, frequency limits)
- Responsive: desktop, tablet, mobile

## Run locally
The 3D models are loaded with `fetch`, so open the site through a local server, not by double-clicking the file:

```bash
npx serve .
# or
python -m http.server 8000
```
Then open http://localhost:8000

## Deploy
Static site, no build step. Works as-is on Vercel, Netlify or GitHub Pages (publish the repo root).

## Configuration
At the top of the main script in `index.html`, `window.MAVV` holds:
- `contact` — WhatsApp number, phone, email
- `engage` — popup timings
- `leadEndpoint` — set to a webhook URL (e.g. n8n) to receive form, chat and callback leads; while it is `null`, leads are handed off to WhatsApp
- `track()` — pushes events to `window.dataLayer` for GA4 / Meta Pixel

## Structure
```
index.html
assets/
  img/     product photos (WebP)
  models/  3D models (GLB, meshopt-compressed)
  video/   hero video + poster
```

## To verify before launch
- IEC, GST and certifications (currently "Shared on request")
- Office address
- Insight article copy
- Licences/credits for 3D models and photos
