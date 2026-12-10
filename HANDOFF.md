# HANDOFF — lisahaasdesign.com rebuild

*For a new Claude chat picking up this project. Written 27 Nov 2026 from the original chat (sessions 11–12 Nov 2026). Paste this whole file into the new chat, or point the new chat at it: it lives in the site folder as `HANDOFF.md`.*

---

## 1. Who and what

- **Client/user:** Lisa Haas, *Lisa Haas Design & Paint* (aka Acanthus), decorative painter / muralist / painting contractor, Monterey Peninsula, CA. CA Lic #1034190. Designer by trade, not a coder. Email Paintqueen@gmail.com, cell (831) 595-2819. Mac user (macOS, Apple Silicon); home folder `/Users/lisahaascappuccio`.
- **Goal:** replace her old iWeb site at **lisahaasdesign.com** (GoDaddy hosts both the site and the domain) with a new site that:
  1. keeps the old layout's feel (logo, statement, a wall of gallery categories on the home page),
  2. is easy to edit: add/delete images per category, add pages,
  3. has friendlier, eye-catching slideshows,
  4. has a **web-based WYSIWYG editor**, a way to **send Claude precise notes** about what to fix, and **continuous publishing** of her edits (her request on 12 Nov).
- **Working style:** she's busy and non-technical. Plain language, short replies, do the work rather than explain it. She said she'd review everything and come back with feedback; **no feedback has arrived yet.**

## 2. Current state (checked 27 Nov 2026)

| Item | Status |
|---|---|
| New site built | ✅ `~/Desktop/lisahaasdesign-new/` on her Mac, plus `lisahaasdesign-new.zip` sent in chat |
| Editor (`admin.html`) | ✅ built and tested headless end-to-end (0 failures); **not yet tried by Lisa on her Mac** |
| Notes-to-Claude feature | ✅ in editor; no `notes.json` exists yet (she hasn't made notes) |
| Her own new photos added | ❌ 0 so far |
| Old photos downloaded locally | ❌ not run yet (site still *hotlinks* 1,896 photos from the old iWeb folder on GoDaddy) |
| GitHub repo / Pages | ❌ not set up (no `.git`, no `CNAME`) |
| Domain pointed at new host | ❌ no. lisahaasdesign.com still serves the old iWeb site |
| Live on the internet | ❌ no. New site exists only on her Mac |

**Her files are untouched since 12 Nov.** `js/content.js` md5 at delivery: `cd256e9a0bf86b121d541205bf066083`.

## 3. The old site (source material)

- Entry: `https://lisahaasdesign.com/Lisa_Haas_Design_and_paint/Home/Home.html` (iWeb, 2012-era). Dark plum background (`rgb(19,1,19)`), green/black LHD logo (`Home_files/lhdwe.jpg`), statement box, links bar (Houzz reviews, Contact, Team, Color consulting/services, Press, Facebook), then a 4-across grid of 20 category tiles.
- Other pages: `Contact_Us.html`, `What_we_do,_Rates_and_Terms.html`, `The_Usual_Team.html`; Press is at `http://presspage.lisahaasdesign.com/Press_page/Press_Page.html`.
- **Each gallery's photos come from an RSS feed**: `…/Home/Pages/<Page>_files/rss.xml`. Images: `…/<Page>_files/Media/<NAME>/<NAME>.jpg` (full), `/mip.jpg` (~512px), `/thumb.jpg`. No captions in the galleries; the Team gallery (`…/The_Usual_Team_files/rss.xml`, 47 photos) has captions.
- Totals: **1,849 gallery photos across 20 categories + 47 team = 1,896.**
- Links: Houzz `http://www.houzz.com/browseReviews/paintqueenlisa/lisa-haas-design-and-paint-aka-acanthus/p/10`; Facebook `http://www.facebook.com/pages/Paintqueen-and-Dynamite-Designs/336252486394440`.

| slug (new) | old iWeb page | photos |
|---|---|---|
| hand-painting | Decorative_Hand_paint | 161 |
| murals | Murals,_Realism_and_Kids | 167 |
| cabinets | Cabinets | 242 |
| camouflage | Camouflage | 84 |
| textures | Textures_and_Finishes | 48 |
| stencils | Stencils | 176 |
| ceilings | Ceilings_and_Beams | 77 |
| fireplaces | Fireplaces_and_Ovenhoods | 70 |
| signage | Signage_and_Typography | 54 |
| fine-art | Fine_Art | 39 |
| glazing | Glazing | 115 |
| distressed-wood | Distressed_Wood | 76 |
| doors | Doors | 81 |
| furniture | Furniture | 62 |
| metallic | Metallic | 43 |
| plaster | Plaster | 27 |
| interior | Interior | 92 |
| exterior | Exterior_Transformations | 81 |
| graphics | Creative_art_graphics | 138 |
| paint-colors | Just_Paint_colors | 16 |
| team (hidden from wall) | The_Usual_Team | 47 |

## 4. The new site: architecture

Plain static files, no build step, no server. Open `index.html` by double-click to preview.

```
lisahaasdesign-new/
  index.html  gallery.html  services.html  contact.html  page-template.html
  admin.html                  ← the editor
  css/style.css               ← site styles     css/admin.css ← editor chrome
  js/content.js               ← ALL words, links, menu, gallery list (window.SITE)
  js/legacy-photos.js         ← old-site photo names per gallery (window.LEGACY)
  js/photos.js                ← her own photo filenames per gallery (window.PHOTOS), auto-written
  js/captions.js              ← "gallery/file.jpg": "caption" (window.CAPTIONS)
  js/site.js                  ← renders every page from the data above; edit-mode bridge
  js/admin.js                 ← the editor logic
  images/<slug>/              ← her photos; images/<slug>/thumbs/ ← 700px thumbs
  images/site/                ← logo / page images (not a gallery)
  notes.json                  ← notes for Claude (created on first save of a note)
  Update photo lists.command  ← bulk photo tool (Finder workflow)
  Download old photos.command ← one-time import of the 1,896 old photos
  HOW-TO-EDIT.txt  PUBLISHING-SETUP.txt  GODADDY-UPLOAD.txt  HANDOFF.md  .nojekyll
```

**How rendering works:** each HTML page is a shell (`#header`, `<main id="main" data-page="…">`, `#footer`) loading `content.js → legacy-photos.js → photos.js → captions.js → site.js`. `site.js` builds header/nav, footer, and the page by `data-page` (`index`, `gallery`, `services`, `contact`; anything else = hand-written HTML in the file). Gallery page uses `gallery.html?c=<slug>`. Gallery photo order = her own photos (`PHOTOS[slug]`) first, then old-site photos (`LEGACY.sets[slug].photos`). Folders in `images/` without a `categories` entry still appear (appended, titled from the slug). Legacy URLs: `LEGACY.base + page + "_files/Media/" + name + "/" + (name+".jpg" | "mip.jpg")`; Team set uses its own `base`.

**content.js fields:** `name, aka, owner, area, license, phoneCell, phoneHome, fax, email, logo` (currently hotlinked old logo URL), `links{houzz,facebook,press}`, `intro, introNote, galleriesNote, heroPhotos[]` ("slug/NAME" refs; currently murals/IMG_E4994, hand-painting/DSC_0042, ceilings/IMG_7676 (1), glazing/DSCF0141, fine-art/IMG_E6697, cabinets/IMG_4054), `nav[]`, `categories[] {slug,title,blurb?,cover?,hidden?}`, `services{heading,lead,items[],ratesHeading,rates[{label,value,note?}],terms[]}`, `contactNote`.

**Design (chosen deliberately, from her logo):** deep plum `#1a0a16` ground, cream text `#efe4cf`, sage `#9fae76` accent, old-gold `#c89b4a` frame lines. Type: Cormorant Garamond (display/serif) + Alegreya Sans (body) from Google Fonts. Home: big centered logo masthead → hero where the italic opening statement sits over a slow 6-second cross-fade of her best photos → "Galleries" wall, 4/3/2/1 columns, tiles with an inset thin gold frame, title + photo count. Gallery: masonry columns, click → full-screen lightbox/slideshow (arrows, keyboard, swipe, play/pause at 4s, counter, captions), previous/next gallery footer. Reduced-motion respected. Verified visually in a browser at desktop and mobile widths.

**Text edits made from the old site:** spelling tidied throughout ("Liscensed", "Artork", "reciept", etc.), "aka Acanthus" kept. Flagged to Lisa to confirm, **not yet confirmed:** rates ($75/hr consulting, $40–75 artwork/faux, $35–45 painting) and "20-plus years", both copied verbatim from the old site and possibly stale; Press link still points at the old press page.

## 5. The editor (`admin.html`)

Open in **Chrome/Edge/Brave/Arc** (Safari can preview but can't save to a folder: no File System Access API).

- **Layout:** top bar (page switcher Home/Galleries▾/Services/Contact, status, Add note, Save, Publish, ⚙) · left = the live site in an iframe loaded with `?edit=1` · right = panel with tabs **Photos / Galleries / Notes / Settings**.
- **Inline editing:** in edit mode `site.js` marks fields `contenteditable` with `data-edit="<path into SITE>"` (e.g. `intro`, `categories.5.blurb`, `services.rates.0.value`) and posts `{type:"edit",path,value}` to the parent. Editor ↔ preview messages: `ready`, `edit`, `select` (photo clicked), `note`; editor → preview: `render` (full data + blob URLs for unsaved photos), `noteMode`, `highlight`.
- **Photos tab:** pick gallery; drop/choose files → decoded in browser (`createImageBitmap`, EXIF-oriented), re-encoded JPEG max 2000px @0.86 + 700px thumb @0.82, sanitized unique filenames, inserted at the top. Drag to reorder (local and legacy lists separately), ★ = set `categories[i].cover`, ✕ = remove (local: deletes file + thumb on save; legacy: drops the line), caption box per photo (local → captions.js; legacy → `{f,c}` in legacy-photos.js). Selected photo → "Use in slideshow" (adds to `heroPhotos`) or "Note". HEIC decodes only where the browser supports it; otherwise an error asks her to export JPEG (the `.command` script handles HEIC via `sips`).
- **Galleries tab:** rename, reorder (drag or ▲▼), hide/show on home wall, open, remove (photos stay on disk), add new (slugified folder name).
- **Notes:** "Add note" → crosshair mode in preview → click anything → note form records a precise reference (field path → friendly label, or gallery + photo number + filename + old/new, or tile, or element text) → saved to `notes.json` (and localStorage). "Copy notes for Claude" yields e.g.
  `1. [Gallery "Stencils" › photo 6 (img_6348, old site)] This one is upside down.` Done/Reopen/Delete per note.
- **Settings:** connect site folder (handle persisted in IndexedDB; "Reconnect" button on later visits); GitHub owner/repo/branch/token/site URL (stored in localStorage only; "Forget token"); Test connection; "Turn on hosting" (POST /pages); logo replace; slideshow list (drag to reorder); menu editor; outside links; publish log.
- **Saving:** Save writes only dirty files. With a folder: File System Access writes. Without a folder but with GitHub configured: one commit via Git Data API (blobs → tree → commit → move ref). **Publish** (folder + GitHub both set): walks the folder, compares git blob SHA-1s with the remote tree, uploads changed files and deletes removed ones, chunked 120 files per commit with throttling; recommends GitHub Desktop for very large batches. Serializers rewrite content.js (JSON, private `_` keys stripped), photos.js and legacy-photos.js (one photo per line), captions.js.
- **Debug hook:** `window.__LHD` in the editor console (state, save, serializers, notesAsText).
- **Test harness** (lived in the old chat's cloud workspace, *not* in her folder, will need recreating if wanted): Playwright + headless Chrome against a local static server: inline edits, gallery navigation, adding 2 images (verified 3200×2100 → 2000×1313 + 700 thumb), caption/cover/remove, two notes with correct labels, new gallery, save through a fake directory handle, round-trip parse of every written file. Gotcha: pressing End in a multi-line contenteditable goes to the end of the *visual line*, so don't anchor tests on `$`.

## 6. Helper scripts (Mac, double-click)

- **`Update photo lists.command`:** for photos copied into `images/<slug>/` via Finder. Uses only `sips` + `awk`. Converts HEIC→JPG, shrinks >2000px in place, makes/refreshes thumbs, prunes orphan thumbs, then **merges** into photos.js: existing entries keep their order (editor order wins), new files go on top (sorted), missing files dropped, new folders appended. Idempotent (tested). Opens index.html at the end. First run may need right-click → Open (Gatekeeper).
- **`Download old photos.command`:** one-time. Embedded list of all 1,896 (slug, full URL, mip URL, sanitized local name like `img-e4994.jpg`). `curl` ×6 parallel via xargs, skips existing files (re-runnable), logs failures. Appends downloaded files to photos.js after anything already listed; adds the 36 Team captions to captions.js; if ≥98% downloaded, backs up legacy-photos.js → `legacy-photos.backup.js` and empties it. Tested with stand-in curl/sips. **Must run before switching the domain**, otherwise the photos disappear when GoDaddy hosting goes.

## 7. Publishing plan (agreed direction, not started)

GitHub repo (public, e.g. `lisahaasdesign`) + **GitHub Pages**; domain stays registered at GoDaddy. Full steps are in `PUBLISHING-SETUP.txt`:
1. She creates a GitHub account.
2. Creates the repo.
3. GitHub Desktop: add the local folder as a repo, commit, publish (public).
4. Settings → Pages → deploy from `main` / root.
5. Fine-grained token: only this repo; **Contents: read/write**, **Pages: read/write**; paste into editor Settings. Fine-grained tokens can be created without expiry for personal repos.
6. Run `Download old photos.command`, then commit/push.
7. Custom domain `lisahaasdesign.com` in Pages settings; at GoDaddy DNS set four A records for `@` → 185.199.108.153 / .109.153 / .110.153 / .111.153 and `www` CNAME → `<username>.github.io`; **leave MX/email records alone**; then Enforce HTTPS. Back up the old site first (zip of public_html).

Fallback if she prefers GoDaddy hosting: `GODADDY-UPLOAD.txt` (manual File Manager upload; keep the `Lisa_Haas_Design_and_paint/` folder until old photos are downloaded).

Once the repo is public, Claude can read `notes.json` and the live site directly ("read my notes").

## 8. Her Mac and Drive (context for next steps)

- Desktop folders of new material: **"catagories for paint new web"** (~1,300 photos already sorted into category subfolders, including new ones such as Client Projects, Crew, Artwork and Murals, Cardone pics, "Cabinets" + "Cabinets2"; mostly 2–5 MB phone originals), plus "new pics to web", "to Web now", "Mural n Art", "web odd", "Webarrgh", "current work", "Allyson ceiling.png", `logosquare.png` (possible higher-res logo), `damask_stencil_tile.*`.
- Google Drive (connected): recent "Seaweed" / "Seaweed School" PNG series (Oct 2026, some duplicates) and a CSLB work-experience form. Not yet used for the site.
- Folder access granted in the original chat: `~/Desktop`, `~/Sites` (Sites was empty). A new chat must re-request folder access via the device bridge.
- Built-in browser was granted site access to `https://lisahaasdesign.com` (persists).

## 9. Open questions for Lisa

1. Feedback on the look and the editor (she hasn't reviewed yet).
2. Are the rates, "20-plus years", and the Press link current?
3. For "catagories for paint new web": which subfolders become **new galleries** vs. merge into existing ones (e.g. Cabinets + Cabinets2), and should new photos go **before** the old-site photos?
4. Use `logosquare.png` or another file as a sharper logo?
5. Ready to do the GitHub setup together (she must create the account and token herself)?
6. Any new pages wanted (About, Process, Press rebuilt in-site, Color consulting)?

## 10. Suggested next steps (in order)

1. Ask for her feedback; fix anything from her notes (pasted "Copy notes for Claude" text, or `notes.json` in the folder).
2. Import "catagories for paint new web" into the matching galleries (editor drag-and-drop, or copy into `images/<slug>/` and run `Update photo lists.command`; with device shell access this can be scripted with `sips` on her Mac). Resize first: they're large originals.
3. Walk her through GitHub + Pages setup (sections 7.1–7.5), then `Download old photos.command`, push.
4. Point the domain (7.7) once she's happy; confirm email DNS is untouched.
5. Nice-to-haves: higher-res logo in `images/site/`, rebuild Press page in-site, About page from `page-template.html`, SEO meta per gallery.

## 11. Rules of thumb for the next chat

- Never edit her files in place without saying so; she may have edited `content.js` in the editor since. Re-read before changing.
- Copy, don't move, her original photos; the site gets resized copies.
- Don't delete anything on GoDaddy or change DNS for her; she does those with guidance. Don't create accounts or tokens for her.
- Keep explanations short and visual; she's a designer.

## 12. Press page (added 29 Nov 2026)

- `press.html` (`data-page="press"`), rendered by `renderPress()` in `site.js` from `SITE.press = { heading, intro, items[] }`. Item: `{ outlet, headline, date, author, summary, url, photo, scans[], hidden? }`. Order = array order (newest first, set in the editor); articles are grouped under the 4-digit year found in `date` (none → unlabeled group). No headline → the outlet name is shown as the headline.
- `photo`: `images/press/<file>.jpg` (1600px, 4:3 crops; thumb in `images/press/thumbs/`) or a gallery ref like `murals/whale-reef.jpg` (shown from that gallery's thumbs). No photo → first scanned page is shown instead.
- `scans`: pages of the article (JPG 2000px + 480px thumb in `images/press/thumbs/`, or `.pdf` linked as-is). "See the N pages" and the page strip open a page viewer (arrows, swipe, Esc).
- Editor: page button **Press**; Settings › Press page lists articles (fields, Add photo, Add pages incl. PDFs, drag pages to reorder, ▲▼ ● ✕, files dropped on a card become pages). Removing a saved press file deletes it on Save if nothing else uses it.
- Nav "Press" and `links.press` now point to `press.html` (footer link opens in the same tab when relative).
- Sources: project photos copied from Desktop › catagories for paint new web › Specialty Projects (Golden State Theater restore, Fox theater Mural, Hogs Breath Inn); scans from Desktop › AMyUnclutter › Web Links › haven ("Paint Queen", Monterey Bay Adventures, Fall 2010, p.42–45) and Desktop › Painting stuff › Carmel Mag (copies with plain names in lisahaasdesign-originals/press/); Cypress Inn page from a PDF she uploaded (Carmel Magazine Spring 2026 p.90).
- Pine Cone Aug 28, 2026 artist spotlight (p.27A) is linked as `260828PC.pdf#page=27`; headline/writer not yet known (couldn't open the PDF from the cloud). Faux-finish MCW piece has no date online.
- Tests: `test_press.js` (Playwright) in the cloud workspace.

## 13. Old-site photos downloaded (29 Nov 2026)

- All 1,834 photos that still loaded from the iWeb site were downloaded on her Mac by the regenerated `Download old photos.command` (built from her *current* legacy list, so photos she had removed stayed removed). Full size as served by the old site (~181 MB) + 700px thumbs made with `sips`. They are now ordinary entries in `js/photos.js` (after her own photos, same order), captions moved to `captions.js`, covers remapped (cabinets `img-4054.jpg`, signage `photo-1-1.jpg`, furniture `img-e3881.jpg`). `js/legacy-photos.js` is now empty; previous lists in `js/backup-before-download/`.
- 20 old names clashed with photos she had already added; 19 were the same picture and were taken out of the lists (files moved to Desktop › lisahaasdesign-originals › duplicates-from-old-site). `murals/img-5666-old.jpg` is a different picture and stays.
- Git: her local repo had only the GitHub Desktop "Initial commit" while the editor published 7 commits straight to GitHub. On 29 Nov the local branch was moved to `origin/main` (`git reset --mixed`, files untouched) so GitHub Desktop shows only real differences. Big uploads (thousands of files) should go through GitHub Desktop (Fetch → Commit → Push); the editor's Publish is for everyday changes (GitHub limits it to a few hundred new files an hour). If GitHub Desktop and the editor are both used, Fetch in GitHub Desktop before committing.
- Publish no longer deletes hidden files on GitHub (.gitattributes, .nojekyll…): the folder walk skips them.

## 14. Projects inside a gallery (30 Nov 2026)

- A category can have `children: [{slug, title, cover?, blurb?, hidden?}]` — sub-galleries ("projects"). Used by Cool Projects (slug still `paint-colors`, renamed from "Just Paint Colors"): children `cool-projects-1`…`7`, photos in `images/cool-projects-N/` like any gallery.
- Site: `categories()` flattens children (with `parent` and `_path` = `categories.i.children.j.`); home wall shows top-level only; a parent gallery page shows project tiles, then its own photos under "More photos"; a project page has a "← parent" link and steps through sibling projects. Public site shows a project only once it has photos and isn't hidden; the editor preview shows all.
- Editor: projects are listed under their gallery in the Galleries tab (rename, ▲▼, ●, ↗ add photos, ✕, "+ Add a project"); the Photos gallery picker lists them as "Cool Projects › Name".
- Gallery order changed by request: Finer Art before Textures; Furniture/Glazing/Distressed Wood swapped around.

## 15. Slideshow v2 (2 Dec 2026)

- Home slideshow is now 17 composite slides (2600×1000, 2.6:1) in `images/site/slideshow-2/`, built in the cloud by `ss2/compose.py` from Desktop › aslideshow: each slide = an overall/room shot + close-up detail(s) of the same project, or 2–3 related photos side by side (portrait/square photos grouped so they aren't cut to slivers). Old 3.2:1 strips stay in `images/site/slideshow/`; old list in `js/backup-slideshow-1/heroPhotos.json`.
- `.show` band is `aspect-ratio: 2.6/1` (max 680px tall). `SITE.statementOnSlideshow` (editor: Settings › Home-page slideshow checkbox) puts the "I am…" statement + license over the bottom of the band with a dark gradient; on phones (≤760px) it drops below the band.

## 16. Search engines / SEO (added 5 Dec 2026)
- content.js: `siteUrl`, `seoPlace`, `areasServed`, `specialties`; each gallery/project has a `seo` line (Google description). Editor: Galleries tab › "Google description" fold-out under each gallery/project.
- site.js: `setMeta()` sets per-page title + meta description + Open Graph; `photoAlt()` gives every photo alt text (caption if any, else gallery/project + business + area); slideshow alts come from file names; home page injects schema.org `HousePainter` JSON-LD (`#business-data`).
- index.html: static Open Graph tags (absolute lisahaasdesign.com URLs, so they work after the domain switch).
- admin.js: Publish rewrites `sitemap.xml` (all visible galleries/projects with photos + pages, base = siteUrl) and `robots.txt` (Disallow /admin.html) before uploading. admin.html already has noindex.
- Publish now shows progress in the top bar, can't run twice, waits out GitHub secondary rate limits (80/min, 500/h), uploads images first, words next, deletions last.
- After the domain switch: Google Search Console (verify, submit sitemap.xml), Google Business Profile website link.
- Special Projects (slug paint-colors) visible blurb is still the old "paint colors" text — asked Lisa.

## 17. Phones (added 9 Dec 2026)
- Gallery pages: below 560px wide (public site only) the masonry becomes `.masonry.tight`, a 3-across square grid in Lisa's order, captions hidden (shown in the lightbox). Murals went from ~80 phone screens to ~9.
- `.to-top` floating button on galleries with more than 12 photos.
- `404.html` redirects old iWeb addresses (/Lisa_Haas_Design_and_paint/…, /Press_page/…) to the matching new page, else home.

## 18. Canonical addresses (added 10 Dec 2026)
- Search Console flagged "Duplicate without user-selected canonical". Every page now names its one official address with `<link rel="canonical">`.
- Fixed pages (index, services, contact, reviews, press) have it written in the HTML; index.html points to `https://lisahaasdesign.com/`.
- gallery.html has none in the HTML on purpose: `setCanonical()` in site.js adds `gallery.html?c=<slug>` (or `gallery.html` for the index or an unknown slug), the same form the sitemap uses. Also sets og:url. Skipped in the editor preview.
- An empty gallery gets `<meta name="robots" content="noindex">` for visitors.
