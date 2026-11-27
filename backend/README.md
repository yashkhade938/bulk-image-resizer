# YK Photo Resize Backend

This folder contains a separate backend source app for large-batch processing and job handling.

## What it does

- accepts bulk image uploads through `POST /api/jobs`
- stores job metadata on disk
- processes images in the background with `sharp`
- creates one ZIP archive for the completed batch
- exposes job status, retry, download, and cleanup endpoints

## Endpoints

- `GET /api/health`
- `POST /api/jobs`
- `GET /api/jobs/:jobId`
- `POST /api/jobs/:jobId/retry`
- `GET /api/jobs/:jobId/download`
- `DELETE /api/jobs/:jobId`

## Upload request

Send a `multipart/form-data` request to `POST /api/jobs`.

Field name for files:

- `images`

Optional form fields:

- `resizeMode` = `percentage` | `fit` | `longest`
- `percentage`
- `maxWidth`
- `maxHeight`
- `longestSide`
- `outputFormat` = `keep` | `jpeg` | `png` | `webp`
- `quality`
- `noUpscale`
- `suffix`
- `background`

## Local run

1. Copy `.env.example` to `.env`
2. Install dependencies with `npm install`
3. Start the server with `npm run dev`

Default local backend URL:

- `http://127.0.0.1:4000`

## Frontend connection

The main website now auto-connects to this backend in local development when:

- the page is opened from `file:`
- or the site is served from `localhost`
- or the site is served from `127.0.0.1`

In those local cases, the frontend checks `http://127.0.0.1:4000/api/health` and switches export to server mode when the backend is available.

You can also set a custom backend URL by updating the frontend meta tag:

- `<meta name="yk-backend-url" content="https://your-backend-domain.com" />`

## Separate deployment

This backend is prepared to deploy separately from the static site.

Included files:

- `Dockerfile`
- `.dockerignore`
- `render.yaml`

Recommended approach:

1. Deploy the `backend/` folder as its own service on Render, Railway, or another Docker-friendly host.
2. Keep the current static frontend on Vercel.
3. Point the frontend to the backend URL with the `yk-backend-url` meta tag or a small environment-specific build step.

## Important note

This backend source is separate from the live static frontend. It gives you a real starting point for server-side batch handling, but it is not wired into `ykphotoresize.in` yet.
