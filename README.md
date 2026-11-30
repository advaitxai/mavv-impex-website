# MAVV Impex Global Trade website

Single-page website for MAVV Impex Global Trade, an India-based commodity trading company.

## Features

- Responsive website with hero video and scroll-driven 3D commodity showcase
- Working navigation, commodity details, quote shortcuts, and article dialogs
- Quote form, callback form, and chatbot lead flow share the same lead endpoint
- Supabase storage for submitted leads and chatbot messages
- Gmail notification and buyer acknowledgement emails; optional n8n forwarding
- Groq-powered trade desk chatbot with a scripted fallback

## Run locally

The 3D models require a local web server. To exercise the serverless API routes as well, run the project with the Vercel CLI:

```bash
npx vercel dev
```

Open the local URL shown by the CLI. A static server such as `python -m http.server 8000` can display the page, but it does not run the `/api` endpoints.

## Supabase setup

1. Create or select the Supabase project that will hold MAVV website submissions.
2. Run `supabase/schema.sql` once in that project's SQL editor.
3. Add `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to the local server environment and Vercel project environment.
4. Keep the service role key server-side. It must never be added to `index.html` or exposed as a public browser variable.

The schema creates `public.leads` and `public.chat_messages`. Row level security is enabled and browser roles have no table access; the API writes with the server-side service role. Chat messages may contain personal information, so use the project's retention and access policies appropriate for your business.

## Email and chatbot configuration

Copy `.env.example` to `.env.local` for local development, then fill in the values you use:

- `GMAIL_USER`, `GMAIL_APP_PASSWORD`, and optional `LEAD_TO` send each form/chat lead to the trade desk. If the lead includes a valid email, the buyer receives an acknowledgement.
- `GROQ_API_KEY` and optional `GROQ_MODEL` enable AI answers. The chatbot keeps its scripted FAQ and WhatsApp fallback when AI is unavailable.
- `N8N_WEBHOOK_URL` optionally forwards leads to an n8n workflow.
- `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` enable database storage.

Never commit `.env.local` or service role credentials. `.env.example` contains variable names only for Supabase.

## Structure

```text
index.html
api/                 Vercel serverless lead, chatbot, and storage endpoints
supabase/schema.sql  Database setup for leads and chatbot messages
assets/img/          Product and hero images
assets/models/       3D product models
assets/video/        Hero videos
```

## Before launch

- Add the Supabase SQL and environment values described above.
- Configure Gmail and Groq environment values if those automations are needed.
- Verify IEC, GST, and company certification details (currently shown as shared on request).
- Confirm the office address and product copy.
- Confirm licenses/credits for 3D models and photos.
