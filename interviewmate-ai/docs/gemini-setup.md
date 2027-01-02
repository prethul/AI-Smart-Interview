# Gemini setup and monitoring

Select a stable structured-output model available to the project in Google AI Studio. The example selects [Gemini 3.1 Flash-Lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite). Check [pricing and data use](https://ai.google.dev/gemini-api/docs/pricing), [project limits](https://ai.google.dev/gemini-api/docs/rate-limits) and the [generateContent schema reference](https://ai.google.dev/api/generate-content) before enabling real data.

Use one backend GEMINI_API_KEY. Configure GEMINI_MODEL, GEMINI_RPM_LIMIT, GEMINI_TPM_LIMIT for input tokens, GEMINI_RPD_LIMIT, GEMINI_MAX_OUTPUT_TOKENS and GEMINI_QUOTA_SAFETY_MARGIN as a fraction. Use the actual current limits for the selected project and model. Missing key or positive limits block admission. The live configuration does not borrow the demo quotas. Allow enough input headroom for the full serialized interview including the schema. Keep GEMINI_ATTEMPTS=1 for the default budget.

The Python SDK sends one JSON generation request per missing question set and one evaluation request per completed session. A suitable question bank skips the first operation. SDK retries are disabled. A PostgreSQL attempt record and job lease commit before the request. The worker estimates input from UTF-8 bytes plus overhead and replaces estimates with returned counts when available. Live voice uses a separate interaction for the conversation. The 45-second request timeout is shorter than the 90-second job lease.

Inspect /admin/api-usage and /admin/queue. Daily accounting uses Pacific midnight and minute accounting uses rolling 60-second windows. Admission conservatively reserves future evaluation capacity and the configured retry allowance. The estimate only covers calls made through this deployment. Compare with the AI Studio project dashboard, especially if other tools share the project. Do not add keys to bypass limits. Settings saved via /admin/settings override environment values.

If local budget is unavailable, jobs wait and retry admission every ten seconds without a provider request. Three provider failures within a minute open the breaker. Transient provider failures back off with jitter and numeric Retry-After. A spent single-attempt budget cannot automatically send a second request. Once the configured attempts are exhausted, new failed evaluations release reserved credits. Previously charged legacy jobs retain their recovery path. Invalid output does not create a score.

A single worker can serve five browser sessions with queued provider calls. Actual throughput depends on latency, input length, configured budgets and project availability. Only mock capacity was tested locally.

## Enable Piku voice

On the API and worker set `AI_PROVIDER=gemini`, `LOCAL_DEMO=false`, `GEMINI_LIVE_ENABLED=true`, the server-side `GEMINI_API_KEY` and the structured scoring budgets listed above. Configure verified Supabase authentication. Restart both services. The browser uses HTTPS or loopback for microphone permission. Compare `MAX_CONCURRENT_INTERVIEWS` with the Live model limits shown in your own AI Studio project.

Setup explains audio processing and transcript storage. In the room, **Connect microphone** starts audio-only WebRTC. Each active interview gets its own `gemini-live-1` interaction with automatic voice activity detection. Google receives the reviewed professional context and microphone audio. The backend requests a token expiring at the interview deadline and sends it to the authenticated interview owner. Reconnect uses the same interaction ID. The camera control shows a local preview. The application saves question and answer text for scoring and does not store audio or video.

An unavailable provider or exhausted quota releases a failed interview's reservation. The homepage sample remains available. Model discovery alone cannot establish a project's concurrent session allowance. Review current [Live Interactions documentation](https://aistudio.google.com/docs/live-api/live-interactions) and [project rate limits](https://ai.google.dev/gemini-api/docs/rate-limits).
