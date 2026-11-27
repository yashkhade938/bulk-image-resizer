# YK Photo Resize Mobile Packaging

This folder prepares the web app for later Play Store and App Store packaging with Capacitor.

## Why this exists

Capacitor is an official cross-platform runtime for packaging an existing web app into native Android and iOS projects.

Official references:

- https://capacitorjs.com/
- https://capacitorjs.com/docs/next

## What is ready here

- Capacitor package setup in `package.json`
- app identity in `capacitor.config.json`
- a sync script that copies the current website into `mobile/web`
- npm scripts to add Android/iOS later and sync changes into native projects

## App identity

- App name: `YK Photo Resize`
- App ID: `in.ykphotoresize.app`

If you want a different app ID later, change it before store packaging.

## How to prepare the mobile shell

1. Run `npm install` inside `mobile`
2. Run `npm run prepare:web`
3. Run `npm run cap:add:android`
4. Run `npm run cap:add:ios`
5. Run `npm run cap:sync`

## What the sync script copies

It copies the static web app files from the project root into `mobile/web`, including:

- `index.html`
- `styles.css`
- `app.js`
- `site.webmanifest`
- `service-worker.js`
- key content pages
- app icons and visual assets

## Opening native projects later

- Android: `npm run cap:open:android`
- iOS: `npm run cap:open:ios`

## Store packaging later

For actual store submission later you will still do the final native steps in:

- Android Studio for Play Store signing, icons, splash, build, and release
- Xcode for App Store signing, icons, privacy text, archive, and upload

## Important note

This mobile folder does not change the live website. It only prepares a clean wrapper path for packaging later.
