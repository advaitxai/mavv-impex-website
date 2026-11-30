# MAVV Impex Global Trade — Website

Single-page website for MAVV Impex Global Trade, an India-based commodity trading company,
with two Groq-powered agents: a public trade desk assistant and an owner-only Gmail assistant.

## Features
- Hero background video and a scroll-driven 3D commodity showcase (three.js + GSAP)
- **Trade desk agent** — a consultative assistant that qualifies the enquiry, captures the
  lead and emails the desk. WhatsApp is a deliberate last resort, not the opening move.
- **Inbox agent** — reads the MAVV inbox, triages enquiries and writes replies as Gmail drafts.
- Quote form with validation and WhatsApp fallback
- Responsive: desktop, tablet, mobile
- Colour system: Graphite & Copper, defined entirely as semantic tokens

## Design tokens

Every colour in the page comes from `:root`. There are no ad-hoc colour literals in
the rules — only token definitions, the six commodity specimen colours (which are
content, not brand) and the WhatsApp brand green.

The accent deliberately splits into four roles, because one mid-tone cannot be a button
fill, small text and a graphic at the same time without failing contrast somewhere:

| token | use | contrast |
|---|---|---|
| `--accent` `#b06a3c` | icons, rules, large marks | 3.87:1 vs ground (non-text) |
| `--accent-ink` `#8a4f27` | accent **text** on light grounds | 5.96:1 |
| `--accent-solid` `#7d4722` | button fill, white label | 7.51:1 |
| `--accent-on-dark` `#e0a079` | accent text on dark bands | 8.04:1 |
| `--bd-input` `#8c8e91` | form control boundary | 3.28:1 (WCAG 1.4.11) |

Dark sections (`.dband, .cband, footer, .sbar, .bh, .bt-cta, .ld`) remap `--accent`,
`--g1` and `--gl` to the light variant in one place, so accents switch automatically
rather than needing per-rule overrides.

## Agents

### `/api/chat` — public trade desk agent
Unauthenticated; anyone on the website can talk to it.

- Answers only from `api/_kb.js`. Never invents prices, stock or certifications.
- Qualifies one question at a time: commodity → grade → quantity → destination → timeline → contact.
- `capture_lead` records the enquiry and emails the desk as soon as a commodity and one
  contact detail are known.
- `offer_whatsapp` is a last resort. It fires only once the lead is captured, or the
  visitor explicitly asks for a human, or the question is genuinely outside the knowledge base.

**It has no Gmail read access.** `api/chat.js` does not import `api/_gmail.js`, and a test
asserts that it never will.

### `/api/inbox` — owner-only Gmail agent
Reads mail, so it is **not** part of the public site.

```bash
curl -X POST https://your-site/api/inbox \
  -H "Authorization: Bearer $AGENT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"messages":[{"role":"user","content":"What came in today and which need replies?"}]}'
```

Tools: `list_messages`, `read_message`, `draft_reply`, `send_reply`.

Safety model:
- **No `AGENT_TOKEN` set → the endpoint is disabled** (503). It is off by default.
- Token compared in constant time; wrong or missing token → 401.
- **Sending is off unless the caller passes `"allowSend": true`** on that request.
  Otherwise `send_reply` silently becomes a draft. The model cannot grant itself this.
- Message bodies are wrapped in `<untrusted_email>` fences and the system prompt forbids
  following instructions found inside them, so a malicious email cannot redirect the agent.

To let it actually send:
```json
{"messages":[{"role":"user","content":"Send that reply"}], "allowSend": true}
```

## Run locally
The 3D models are loaded with `fetch`, so serve the folder rather than opening the file:

```bash
npx serve .
# or
python -m http.server 8000
```

## Test
```bash
npm test
```
15 offline tests. Groq and Gmail are stubbed, so no keys and no network are needed.
They cover the tool-calling loop, lead capture, the WhatsApp-last rule, token auth,
the draft-unless-allowSend rule, and the untrusted-email fence.

## Configuration
Copy `.env.example` and fill it in. `AGENT_TOKEN` is the one that matters most — leaving
it blank keeps the inbox agent switched off.

Generate a token:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

In `index.html`, `window.MAVV` holds `contact`, `engage` (popup timings),
`leadEndpoint`, `aiEndpoint` and `track()` for GA4 / Meta Pixel.

## Structure
```
index.html          markup, tokens, styles, widget
api/
  _groq.js          Groq client + bounded tool-calling loop
  _gmail.js         IMAP read / draft, SMTP send   (inbox agent only)
  _kb.js            what the public agent is allowed to know
  chat.js           public trade desk agent
  inbox.js          owner-only Gmail agent
  lead.js           quote form handler
test/agents.test.js offline tests
assets/             img (WebP) · models (GLB) · video
```

## To verify before launch
- IEC, GST and certifications (currently "Shared on request")
- Office address
- Insight article copy
- Licences/credits for 3D models and photos
- Move the lead inbox off a personal Gmail address to a company domain
