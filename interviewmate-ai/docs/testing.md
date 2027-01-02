# Verification

The local backend tests require the loopback mate cluster on port 55439, permission to create a disposable database and the local PGPASSWORD environment. Run from backend with the virtual environment active.

~~~powershell
python -m pytest -q
ruff check app tests ../database/seed
~~~

Pytest creates a random database, runs the migration and seed, uses deterministic provider fixtures, then drops only that test database. Scenarios cover verified profile creation, duplicate welcome prevention, four starts, insufficient funds, daily rollover, concurrent creation and start, five slots and a sixth waiter, charge and refund replay, deadlines, draft preservation, failed generation, quota delay, error recovery, lease expiry, role and ownership checks, revocation, expiration, deletion, PDF reuse, input filtering and score validation. A simulated lease expiry exercises the restart path. The test suite has no dependency on a live provider.

From frontend with Chrome installed run the following.

~~~powershell
npm.cmd run lint
.\node_modules\.bin\tsc.cmd --noEmit
npm.cmd test
npm.cmd run build
~~~

Start all three demo processes with the site on http://127.0.0.1:3000. Run `.\node_modules\.bin\playwright.cmd test` to check the mobile and desktop preview. For the full candidate journey use a dedicated fresh demo database with a new demo-1 account. Set `$env:RUN_LOCAL_FLOW="true"` first. The test spends 50 demo credits, saves five answers, checks draft recovery after a page reload, downloads a PDF and verifies a restricted share. Use a new demo account or delete the disposable one from Settings before repeating.

For manual verification, choose Bangla, use the text fallback, enter conjuncts and long mixed-language answers, and inspect the downloaded PDF for shaping and wrapping. Check screen readers, keyboard navigation, reduced motion, actual microphone and camera permissions and Bengali voice availability on real devices. Chrome viewport emulation does not verify those capabilities.

## Optional live smoke

Use only a dedicated HTTPS staging API with a live worker and verified test candidate. The smoke consumes a real interview allowance and configured credits. Check quota, set GEMINI_ATTEMPTS=1, load the bank and supply SMOKE_API_URL including /api, SMOKE_TOKEN with a short-lived staging user access token via a secure environment, and CONFIRM_LIVE_SMOKE=yes. Run `python tests/live_smoke.py` from backend. The script sends synthetic answers through the normal API and waits for a nonfixture assessment. Review usage and ledger records afterward. Remove the temporary environment values. No provider credentials are needed in the smoke client. This checks one session only.

## Piku voice validation

The backend suite also covers scoped session ownership, duplicate live transcript delivery, settlement, and releasing the full hold on a simulated Google 429. Set `PIKU_LIVE_SMOKE=true` to run the optional Google test using the backend key and a disposable local database. It sends invented professional context and a synthetic text turn, then checks for streamed model audio and transcript output. Browser microphone acoustics, account email delivery, OAuth callbacks, and account-specific concurrent provider capacity need separate staging checks.

Set `PIKU_BROWSER_SMOKE=true` to additionally launch Chrome with fake media devices and the real LiveRoom component. It uses an actual scoped Google token, checks incoming WebRTC audio, sends an invented answer, receives the follow-up, and exercises mute, captions, reconnection and ending the call. The browser fixture substitutes the application's transcript endpoints. The PostgreSQL tests separately exercise their authorization and persistence. No candidate account is needed.
