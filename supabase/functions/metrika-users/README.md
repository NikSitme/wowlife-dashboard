# Website audience overlay

`GET /metrika-users?from=YYYY-MM-DD&to=YYYY-MM-DD&step=day|week|month|year|period`
returns unique users (`ym:s:users`) from counter 32072156 only. The public
dashboard already exposes aggregate business statistics; this endpoint exposes
only anonymous website audience numbers, with no customer IDs or source OAuth.

Production secret: `DASHBOARD_METRIKA_TOKEN`. Set through Supabase Secrets;
never include its value in files, deployment source, browser code or logs.

`supabase functions deploy metrika-users --project-ref zdmhrtwdsreznsjmdads`
uses `supabase/config.toml`. Gateway verification remains enabled; production
accepts the project's existing public publishable key in the `apikey` header.
The existing promo-bot and pricing tables/RPC are untouched.

Dates and group are validated. Time zone is Moscow; only completed days are
requested. Users for each bucket are calculated by the Metrika bytime API, not
summed from daily users. Arbitrary start/end dates, including clipped weeks,
months and years, are requested exactly. Sampling is rejected. No future zeros
are fabricated. Errors return a short code, never upstream diagnostics.

`step=period` is also used by the unit economics calculator to get unique
users for a whole range. It uses the table report with the same date limits.

The product table requests `traffic=1` for its monthly and daily rows. The
same fixed counter and dates are used with the Metrics API traffic-source
dimension and last-visit attribution. Only the search (`organic`) and ads
(`ad`) rows are returned as `organicUsers` and `advertisingUsers`. A visitor
can occur in both rows. A missing or incompatible source row stays blank.
Source-query failures leave the total audience available.

Responses are cached for 10 minutes in a bounded server memory cache, with
deduplication of in-flight requests; browser responses are cached for 5 minutes.
CORS permits the dashboard origin and loopback preview. There are no write
methods, caller-controlled counter IDs, upstream URLs, metrics or filters.

Tests: `node scripts/test-metrika-users.mjs`.
