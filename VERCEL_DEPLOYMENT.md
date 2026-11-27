# Prime Notetaker — Vercel deployment

## Architecture
- Vite builds the React dashboard into `dist/`.
- `api/[...path].ts` exposes the existing Express API as a Vercel Function.
- `server.ts` exports the Express app and does not start a listening server when imported by Vercel.
- `dev-server.ts` retains the local Express + Vite development workflow (`npm run dev`).

## Deploy
1. Push this project to a private GitHub repository.
2. Import that repository in Vercel.
3. Use the default Vite framework preset, build command `npm run build`, and output directory `dist`.
4. Configure the environment variables below in Vercel for Production and Preview as appropriate.

## Environment variables
- `GEMINI_API_KEY`: Gemini API key.
- `RECALL_API_KEY`: optional Recall.ai API key.
- `RECALL_API_REGION`: `us-west-2` for the selected Recall region.
- `APP_URL`: deployed public application URL; set after the first deployment if needed.
- `FIREBASE_SERVICE_ACCOUNT_JSON`: complete Firebase service-account JSON, stored as a Vercel secret. Never commit this value.
- `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`: PostgreSQL connection details if SQL persistence is enabled.

The Firebase web config in `firebase-applet-config.json` is client configuration; it is not a substitute for the Admin SDK service-account credential.

## Important Vercel limitation
The current `/api/transcribe` flow accepts audio in a JSON request and the Express JSON parser is configured for 50 MB. Vercel Functions have a platform request/response payload limit (commonly 4.5 MB), so long audio uploads may be rejected before Express receives them. This deployment adapter does not silently change the recording flow. Before relying on long recordings in production, implement direct-to-object-storage uploads (for example, signed upload URLs to a supported storage provider) and send the resulting object reference to the transcription endpoint.

Vercel Functions are stateless and have execution-duration limits. Do not use local disk as durable meeting storage; use the configured database/object storage. Verify Recall webhook delivery and any long-running bot processing against the deployed function limits before production use.

## Local verification
- `npm install`
- `npm run build`
- `npm run dev`

`npm run start` is intended for local production-style testing after building.
