# Supabase authentication

1. Create a dedicated project. Enable email/password and require confirmation. Set the site URL to the frontend origin. Allow the exact callback URLs /auth/callback and /auth/callback?reset=1 on each trusted origin.
2. In Google Cloud create a web OAuth client. Add the frontend origin and copy the callback URL displayed in Supabase Google provider settings into Google's authorized redirect URIs. Put the Google client ID and secret only in the Supabase provider settings and enable Google.
3. Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, NEXT_PUBLIC_APP_URL and NEXT_PUBLIC_API_URL in frontend/.env.local. The API URL must end with /api. Set NEXT_PUBLIC_LOCAL_DEMO=false and rebuild.
4. Set LOCAL_DEMO=false, SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the backend secret store. The backend needs a server key with permission to verify users, operate on private objects and delete accounts. Keep this key out of Next.js.
5. Test sign-up, confirmation, Google and password recovery in the initiating browser. The callback exchanges the PKCE code for a cookie-backed session. The Next proxy refreshes private sessions. Recovery links lead to /reset-password. The API checks the user through Supabase Auth and requires a confirmed email. Only the database supplies roles.
6. Test a revoked session and a suspended user. Sign out clears local setup state. Account deletion removes stored files, profile and dependent data and calls the Auth admin deletion API. These services do not share a transaction. Inspect failed deletions and retry storage cleanup if necessary.

The browser API uses an explicit Authorization header. CORS must contain exact trusted origins, separated by commas. Supabase auth cookies are browser-accessible for token refresh, so serve over HTTPS, restrict third-party scripts and enforce a tested CSP at the edge.
