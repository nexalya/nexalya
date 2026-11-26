# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Two audiences, served equally (confirmed 2026-11-20):

- **Single-brand businesses and communities**: owners or managers who run their own Instagram (a clinic, a café, an association, a creator), with little time and no marketing team. Job: know what to post this week, get it done, and see whether it worked.
- **Agencies and community managers**: run several brands at once. Job: plan and produce for every client, get approvals, publish, and show each client monthly results.

The sign-up asks which one you are ("Mi negocio o marca", "Gestiono varias marcas", "Una comunidad") and the panel adapts (one brand card vs. a multi-brand table).

The original internal user is the Innovapro agency team (Innovapro, Tulaserclinic, Capelino), now one workspace among others.

## Product Purpose

Nexalya turns a brand's real Instagram results into a ready-to-execute content calendar, and carries each piece through production, approval, publishing and reporting in one place. Success: the user opens it, knows what to do today, and the plan improves month after month because it learns from what worked.

## Positioning

An AI content plan built on what actually works in **your own** Instagram account (per-post verdicts vs. the account's own average, patterns by format/day/hour/length), plus the whole path in one tool: plan → script → approval → publishing → client report. Generic schedulers show numbers; Nexalya says what to do next and why.

## Operating Context

- Workspaces per account; roles owner/member; agencies share clients with teammates.
- Hourly Instagram sync (posts, reels, carousels, stories, followers); analytics tab; "Hoy" task list; week strip; best-time heatmap; signed monthly report links for end clients.
- AI plan generation (Claude) with production scripts per piece (shot by shot / slide by slide), stories per day, idea bank; runs as a background job; monthly AI budget per workspace.
- Planner: upload media, schedule, approval gate, automatic publishing to Instagram.
- Onboarding asks capacity (posts/week), whether they can record video, who appears on camera, own photos.
- Mostly used on desktop by agencies; single-brand owners often check on mobile.
- Spanish UI (Spain). Times in Europe/Madrid.

## Capabilities and Constraints

- Instagram only for now (Meta app still in development mode; app review pending — handled by the user). Competitor benchmarks and comment inbox need extra Meta permissions: not available yet, do not present them as live.
- Next.js 16 + Tailwind, Turso, Netlify (60 s sync limit, background functions for AI).
- No pricing defined yet; registration currently a private beta with access code.
- Legal entity for Nexalya undecided (may move off InnovaPro); legal texts pending from the user.

## Brand Commitments

- Name: **Nexalya**. Logo files in `public/nexalya-logo.png`, `public/nexalya-icon.png`; source assets in `~/Desktop/LOGOS NEXALYA`.
- Brand colours: petróleo **#004042** (primary) and accent green **#00DD6E**. Brand font Nexa (Light/Bold) available in `~/Downloads/NexaLight` (licence to be checked before web use).
- Footer credit "Powered by Fiero".
- Voice: Spanish, direct and practical, second person (tú); explains the why with real numbers; never hype.

## Evidence on Hand

- Real product screens and real analytics data from the internal workspace (Innovapro, Tulaserclinic). These are real clients: do not show their data publicly without permission.
- No testimonials, customer logos for the SaaS, user counts, benchmarks or pricing yet. Do not fabricate them.

## Product Principles

1. Tell people what to do next, not just what happened.
2. Learn from the brand's own results before generic trends.
3. A plan must fit what the team can really produce.
4. Nothing is published without a person's OK.
5. Every AI action has a visible, bounded cost.
