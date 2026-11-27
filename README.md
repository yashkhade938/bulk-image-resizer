# Bulk Resize Studio

Bulk Resize Studio is a lightweight local web app for resizing many images in one go and downloading the results as a single ZIP archive.

## What it does

- Processes images locally in your browser
- Accepts many JPEG, PNG, or WebP files at once
- Opens ZIP archives and pulls image files out automatically
- Lets you resize by percentage, fit inside a box, or set a longest side
- Exports as original format, JPEG, PNG, or WebP
- Packages the finished files into one ZIP download

## How to run it

You can either open `index.html` directly in a browser, or run a tiny local server.

### Option 1: open directly

Open [index.html](C:\Users\Yash Khade\Documents\Yash Khade_1\index.html) in Chrome or Edge.

### Option 2: local server

Run:

```powershell
python -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000).

## Using your sample ZIP

If your images are inside:

`C:\Users\Yash Khade\OneDrive\Desktop\YASH KHADE\GSSC Exam\GSSC Exam_21st_Feb_To_26th_April_2026\15th march 2026_photos\Laboratory Assistant.zip`

you can now use **Choose ZIP** directly.

## Notes

- Browser support is best in current Chrome or Edge versions.
- If a ZIP uses a compression mode the browser cannot unpack, extract it manually and then use **Choose Folder**.
- Images are resized on your machine and are not uploaded anywhere by this app.

## Deploy on ykphotoresize.in

This project is ready for static hosting on Vercel.

### Files already added for deployment

- `vercel.json` for clean static hosting headers
- `robots.txt`
- `sitemap.xml`
- `site.webmanifest`
- SEO and canonical domain metadata in `index.html`

### Suggested live setup

1. Create a new Vercel project and import this folder or repository.
2. After the first deploy, add `ykphotoresize.in` as the custom domain in Vercel.
3. Add Vercel environment variables:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
4. Redeploy after adding the environment variables.

### Typical DNS records for Vercel

- Apex/root record: `A` record for `@` pointing to `76.76.21.21`

Vercel may show a project-specific DNS target in the dashboard, so always prefer the value shown there if it differs.

## Supabase admin panel

The project now includes a real admin scaffold at `/admin`.

### What it controls

- Topbar branding
- Hero section copy
- Hero highlight cards
- Hero floating notes
- The three workflow step cards

### Files added

- `admin/index.html`
- `admin/admin.js`
- `admin/styles.css`
- `supabase-client.js`
- `site-content.js`
- `api/public-config.mjs`
- `supabase/schema.sql`

### Supabase setup

1. Create a Supabase project.
2. In Supabase SQL Editor, run `supabase/schema.sql`.
3. In Supabase Auth, turn off public signups.
4. Create your admin user manually in Supabase Auth.
5. In Vercel project settings, add:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
6. Redeploy the site.
7. Open `/admin` and sign in with your Supabase admin email and password.

### Important note

This first admin version manages visible homepage content stored in Supabase. The resize engine itself remains browser-side.
