# Where Should I Go?

Private city-break planner for 1–7 days. React, TypeScript and Vite on Netlify, with Netlify Functions and Supabase Auth/Postgres. The public sign-in page contains no private data. The deployed app has no public demo or registration route. Cloudflare Workers AI is an optional server-side REST call. No Cloudflare-hosted Worker, D1 or Access domain is needed.

## Owner setup for an existing deployment

1. In the dedicated Supabase project, go to Authentication → Users → Add user → Create new user. Use the address configured as OWNER_EMAIL. Set a strong, unique password and select Auto Confirm for your own address. Disable public signups under Authentication → Sign In / Providers. Keep MFA enabled on hosting and database administration accounts.
2. Sign in at the configured HTTPS production URL. Pick Jaipur, plan three days, save and reopen under My trips. Sign out and confirm that saved data is unavailable. Sessions expire in at most an hour. For password recovery use Supabase administration. No server role secret is needed.
3. For guest access, create a verified Supabase account for each trusted guest and add each exact address to GUEST_EMAILS_JSON in Netlify Production settings. Use JSON such as ["one@example.org","two@example.org"]. Deploy the updated settings. To revoke, remove the address and redeploy, then revoke the user's sessions in Supabase or ban the account. Do not share a password, API token or hosting dashboard access. Old deploys and preview hosts must not receive production traffic or variables.
4. Leave AI disabled until you have checked the free plan and tested sign-in and saving. The site works in standard mode without a model key.

## Cloudflare setup

- Verify Workers Free in your Cloudflare dashboard. Follow [Workers AI REST setup](https://developers.cloudflare.com/workers-ai/get-started/rest-api/). Select Workers AI → Use REST API. Copy the account ID and create a token using the Workers AI template scoped only to this account, with Workers AI Read and Edit. Do not use a global API key.
- In Netlify → Project configuration → Environment variables, set CF_ACCOUNT_ID and CF_AI_TOKEN for Production only. Restrict to Functions if your plan supports it. Never add a VITE_ prefix. Set AI_ENABLED to true. Redeploy the trusted source. Changes to environment variables require a new deployment.
- The database pause switch starts on. Sign in as the owner, open AI usage, enable personalization and save limits. Use Personalize trip on one plan, inspect the proposed changes, and compare reported usage with the Cloudflare dashboard. No AI request runs at page load.
- To pause, uncheck Enable personalization and save. To turn off at deployment level, set AI_ENABLED=false and redeploy. Revoke a compromised token immediately. No automatic retries, token top-ups, paid model switching or automatic upgrades.
- [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) lists 10,000 neurons/day on Free. Stay on Workers Free. The site reserves 138 estimated neurons per attempted call, with a fixed model in server/ai.mjs and 2,000 max output tokens. The daily shared limits are 20 calls and 3,000 reserved neurons. Each guest is capped at three daily calls, all guests together at ten and 1,500 neurons. Limits reset at midnight UTC. Reservations are estimates. Provider billing settings govern charges, including usage outside this site.
- Only compact stop names and locations, weather, dates, group size and preferences go to AI. It suggests a priority order and packing items. Server checks allowed IDs and the scheduler checks fit. Saved AI payloads expire after one hour. Refresh conditions before retrying. Never rely on AI for emergency decisions.

## Worldwide destinations

Search by name or qualify with a region or country, for example Paris, Texas or Paris, France. Where the directory has no match, an exact Wikipedia redirect can supply an alternate spelling for a second lookup. Choose a result to confirm. The three homepage shortcuts are examples.

For places outside the index, choose Add a place. Enter a city name, country and decimal latitude, longitude of the city center. The server uses tz-lookup to estimate the time zone and checks coordinates. The country is user-selected. Verify the pin and time zone, especially near borders. Avoid private addresses. Save the trip to reuse a custom destination. Coverage varies, especially in smaller towns.

When enabled, personalization passes the destination and coordinates along with the compact trip data to Workers AI. The same inference can suggest up to eight additional attraction titles. The server only considers matching nearby Wikipedia pages with location and descriptive evidence within 25 km. A proximity match cannot guarantee an attraction is open or accessible. Review the links and proposed changes before applying. Ordinary destination lookup uses no AI.

## Data and coverage

Open-Meteo and GeoNames supply city search and date-limited forecasts. The free hosted weather service is restricted to noncommercial use. Jaipur, Udaipur and Panaji include manually selected stops. Other cities can use nearby Wikipedia suggestions. These are leads and may include inaccessible sites. Verify all opening hours, especially exceptions. Standard weekly hours are filtered when recognized. Anchor times, visit durations and unsupported transfers are estimates.

Optional GEOAPIFY_KEY activates Geoapify Places, unrated lodging and a travel matrix for up to ten stops. Use only a capped free plan and review its credit limits. Hotel availability and review counts require external verification. There is no Google Places billing. Maps and news search open external sites.

GDACS, Canadian country advisories and GDELT can be unavailable, incomplete or stale. These feeds cannot prove a destination is safe. Check your own government's advice, local warnings, operators and official forecasts. Local telephone entries currently cover India with an expiry check. Print saves the current view and external copies cannot be revoked.

## Development

Use Node 24 and npm ci. Run npm run dev and visit http://127.0.0.1:5173/?sample for the local-only preview with temporary in-memory saves. It calls public travel sources without AI or database keys. Never expose the development server. The preview is compiled out of production. Run npm test, npm run build, and npm run e2e with Chrome installed. Tests use internet access for travel data and mock neither hosted billing nor real sign-in credentials.

## Provision a fresh installation

Only for a new project. Do not rerun on a configured site.

1. Use a free Supabase project. Run schema.sql and then guard.sql. The private table is deliberately inaccessible to clients. Generate two independent 32-byte random hex strings with a local secret manager. For each, calculate SHA-256 of the exact text, encoded as lowercase hex. In SQL Editor insert only the hashes with the statement below. Keep raw values only in the trusted runtime secret store.

       insert into travel_private.guard(key_hash,owner_hash)
       values ('<guest-key-digest>', '<owner-key-digest>');

2. Set TRIP_OWNER_KEY and TRIP_GUEST_KEY to the respective raw values. Set SUPABASE_URL, SUPABASE_ANON_KEY (the project's publishable key), APP_ORIGIN (exact canonical HTTPS origin, no trailing slash), OWNER_EMAIL and GUEST_EMAILS_JSON. Start with [] and AI_ENABLED=false. See .env.example. Never store credentials in source. All access uses the authenticated user's bearer token with an additional server-supplied gate header. Trip policies enforce user ID on read and write. A row lock in Postgres serializes quota reservations.
3. Deploy this directory to the correct Netlify Free project. Build command npm run build, publish dist. Verify APP_ORIGIN before deploying. No custom domain is necessary. Use a trusted production branch only and do not supply secrets to untrusted builds. Source pushes and production deployments are separate unless you explicitly configure continuous deployment.
4. Check anonymous API responses are denied, then perform owner and guest tests on separate devices. Verify guest trip isolation, quota denials, blocked settings changes, revocation and database pause. Monitor Netlify credits and Supabase limits independently. No automatic spending guarantee applies if provider plans change.

## Small destinations and AI estimates

Search results include district, subdistrict, coordinates and elevation when available. For Shoja near Jalori Pass, choose Banjar, Kullu in Himachal Pradesh. The two Mandi district matches are separate places. Sojha and Shojha are also recognized. Open-Meteo receives the selected geocoder elevation in metres. It returns daily snowfall in cm, total precipitation in mm and peak hourly precipitation probability. A mountain forecast is approximate. A nearby pass or valley may experience different conditions.

New owner plans default to Plan with AI when configured. Uncheck the option to avoid spending tokens. Guests opt in. One metered call per explicit generation ranks candidates and suggests initial local costs. AI does not supply live temperatures, road status, lodging inventory or room quotes. Local schedules exclude trail outings on snow, storm or high precipitation days. Shoja uses area anchors and time allowances. Choose driving to include a separate Jibhi outing if the weather allows. Verify conditions locally.

The Budget view uses editable suggested costs. The fallback is an illustrative allowance in INR for India or USD elsewhere. It assumes two people per room, up to four per vehicle and 10% contingency. Changing currency clears manual rates after confirmation. Set your own rates for another currency. Stays now include linked local sources for Shoja, plus OpenStreetMap listings through Overpass when there is no Geoapify coverage. Distance is straight-line, not road distance. Saved plans retain their original stops until refreshed. Start a new plan to change the selected village.
