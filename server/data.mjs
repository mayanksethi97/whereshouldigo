import {
  shoja,
  villageStops,
  villageStays,
  mapped,
  combine,
} from "./local.mjs";
import { custom, splitQuery, matches } from "./destinations.mjs";
import { XMLParser } from "fast-xml-parser";
import { DateTime } from "luxon";
import { pilots, curated, distance } from "./places.mjs";
const geo = "https://geocoding-api.open-meteo.com/v1/";
async function get(url, params = {}, xml = false, options = {}) {
  const r = await fetch(url + "?" + new URLSearchParams(params), {
    ...options,
    signal: AbortSignal.timeout(5300),
    redirect: "error",
  });
  if (!r.ok) throw Error("source unavailable");
  return xml ? r.text() : r.json();
}
function city(x) {
  return {
    name: x.name,
    region: x.admin1 || "",
    district: x.admin2,
    subdistrict: x.admin3,
    elevation: x.elevation,
    country: x.country,
    cc: x.country_code,
    zone: x.timezone,
    lat: x.latitude,
    lon: x.longitude,
    id: x.id,
  };
}
export async function cities(q) {
  const parts = splitQuery(q);
  if (!parts.name) return [];
  if (/^(sojha|shojha)$/i.test(parts.name)) parts.name = "Shoja";
  const find = (name) =>
    get(geo + "search", {
      name,
      count: 60,
      ...(parts.cc ? { countryCode: parts.cc } : {}),
    })
      .then((d) =>
        (d.results || [])
          .filter(
            (x) =>
              x.timezone &&
              x.country &&
              x.country_code &&
              /^(PPL|ADM|LCTY|ISL)/.test(x.feature_code),
          )
          .map(city)
          .filter((x) => matches(x, parts)),
      )
      .catch(() => null);
  let list = await find(parts.name);
  if (!list?.length && !parts.name.includes("|")) {
    const alt = await articlesFor([parts.name]).catch(() => []);
    if (
      alt.length === 1 &&
      alt[0].title.toLowerCase() !== parts.name.toLowerCase()
    )
      list = await find(alt[0].title);
  }
  const hits = pilots.filter(
    (x) =>
      x.name.toLowerCase().startsWith(parts.name.toLowerCase()) &&
      matches(x, parts),
  );
  if (!list && !hits.length) throw Error("Lookup unavailable");
  return [
    ...hits,
    ...(list || []).filter(
      (x) => !hits.some((y) => y.name === x.name && distance(x, y) < 5),
    ),
  ].sort((a, b) => Number(shoja(b)) - Number(shoja(a)));
}
export async function resolve(id) {
  if (typeof id === "object") return custom(id);
  const p = pilots.find((x) => x.id === id);
  if (p) return p;
  const c = city(await get(geo + "get", { id }));
  if (!c.name || !c.zone || !c.country) throw Error("Bad city");
  return c;
}
export async function places(c, key, stay = false, radius = 3000) {
  if (stay) {
    const fixed = shoja(c) ? villageStays : [];
    const live = await (key
      ? provider(c, key, true, radius).catch(() => null)
      : null);
    const more = live?.length
      ? live
      : await mapped(c, true, radius).catch(() => null);
    return !more && !fixed.length ? null : combine(fixed, more || []);
  }
  const base = await provider(c, key).catch(() => curated(c));
  if (base.length >= 6) return base;
  const [extra, w] = await Promise.all([
    mapped(c, false, 4000).catch(() => []),
    key ? wiki(c).catch(() => []) : [],
  ]);
  return combine(base, [...extra, ...w]);
}
async function provider(c, key, stay = false, radius = 3000) {
  const base = stay ? [] : curated(c);
  if (!key) return stay ? null : base.length ? base : wiki(c);
  const d = await get("https://api.geoapify.com/v2/places", {
    categories: stay
      ? "accommodation"
      : "tourism.attraction,tourism.sights,entertainment.museum,leisure.park",
    filter: ["circle:" + c.lon, c.lat, stay ? radius : 9000].join(","),
    bias: "proximity:" + c.lon + "," + c.lat,
    limit: stay ? 20 : 60,
    apiKey: key,
  });
  for (const { properties: p } of d.features) {
    if (
      !p.name ||
      base.some((x) => x.name.toLowerCase() === p.name.toLowerCase())
    )
      continue;
    const a = p.categories.join(" ");
    base.push({
      name: p.name,
      lat: p.lat,
      lon: p.lon,
      type: stay
        ? "Hotel"
        : a.includes("museum")
          ? "Museums"
          : a.includes("park")
            ? "Nature"
            : "Heritage",
      id: "g" + base.length,
      hours: p.opening_hours || p.datasource?.raw?.opening_hours,
      address: p.address_line2,
      step: p.wheelchair === true || p.datasource?.raw?.wheelchair === "yes",
    });
  }
  return base;
}
async function matrix(ps, key, mode) {
  if (!key || ps.length < 2) return null;
  const nodes = ps.slice(0, 10).map((p) => ({ location: [p.lon, p.lat] }));
  const d = await get(
    "https://api.geoapify.com/v1/routematrix",
    { apiKey: key },
    false,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode, sources: nodes, targets: nodes }),
    },
  );
  return d.sources_to_targets.map((row) =>
    row.map((x) => (x?.time != null ? Math.ceil(x.time / 60) : null)),
  );
}
export async function forecast(c) {
  const w = await get("https://api.open-meteo.com/v1/forecast", {
    latitude: c.lat,
    longitude: c.lon,
    timezone: c.zone,
    ...(Number.isFinite(c.elevation) ? { elevation: c.elevation } : {}),
    forecast_days: 16,
    daily:
      "temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,precipitation_sum,snowfall_sum,weather_code",
    hourly: "precipitation_probability",
  });
  return w.daily.time.flatMap((date, i) =>
    Number.isFinite(w.daily.temperature_2m_min[i]) &&
    Number.isFinite(w.daily.temperature_2m_max[i])
      ? [
          {
            elevation: w.elevation,
            precip: w.daily.precipitation_sum[i],
            snow: w.daily.snowfall_sum[i],
            code: w.daily.weather_code[i],
            date,
            high: w.daily.temperature_2m_max[i],
            low: w.daily.temperature_2m_min[i],
            rain: w.daily.precipitation_probability_max[i],
            wind: w.daily.wind_speed_10m_max[i],
            hours: w.hourly.time.flatMap((t, j) =>
              t.startsWith(date) ? [w.hourly.precipitation_probability[j]] : [],
            ),
          },
        ]
      : [],
  );
}
async function advisory(c) {
  const d = await get(
      "https://data.international.gc.ca/travel-voyage/index-alpha-eng.json",
    ),
    a = d.data[c.cc],
    time = d.metadata.generated.timestamp * 1000;
  return {
    label: a.eng["advisory-text"],
    level: a["advisory-state"],
    date: a.eng["friendly-date"],
    regional: !!a["has-regional-advisory"],
    url:
      "https://travel.gc.ca/destinations/" +
      encodeURIComponent(a.eng["url-slug"]),
    stale: !(Math.abs(Date.now() - time) < 86400000),
  };
}
async function hazards(c) {
  const xml = await get("https://www.gdacs.org/xml/rss.xml", {}, true),
    feed = new XMLParser({ processEntities: false }).parse(xml).rss.channel;
  if (!(Math.abs(Date.now() - Date.parse(feed.pubDate)) < 3600000))
    throw Error();
  return feed.item
    .filter(
      (x) =>
        distance(c, {
          lat: x["geo:Point"]?.["geo:lat"],
          lon: x["geo:Point"]?.["geo:long"],
        }) < 200,
    )
    .map((x) => String(x.title))
    .slice(0, 5);
}
async function news(c) {
  const q =
    '"' +
    c.name +
    '" "' +
    c.country +
    '" (flood OR wildfire OR strike OR closure OR earthquake OR protest OR disruption)';
  const d = await get("https://api.gdeltproject.org/api/v2/doc/doc", {
    query: q,
    mode: "artlist",
    timespan: "7d",
    format: "json",
    maxrecords: 25,
    sort: "datedesc",
  });
  const seen = new Set();
  return d.articles
    .filter((x) => {
      const k = x.title?.toLowerCase().trim();
      if (
        !k ||
        !k.includes(c.name.toLowerCase()) ||
        seen.has(k) ||
        !/^https:\/\//.test(x.url)
      )
        return false;
      seen.add(k);
      return true;
    })
    .slice(0, 5)
    .map(({ url, title, domain, seendate }) => ({
      url,
      title,
      domain,
      date: seendate.slice(0, 8),
    }));
}
function manali(c) {
  return (
    c.cc === "IN" &&
    c.name.toLowerCase() === "manali" &&
    distance(c, { lat: 32.2574, lon: 77.17481 }) < 5
  );
}
export async function plan(c, start, count, mode, key) {
  const first = DateTime.fromISO(start, { zone: c.zone });
  if (!first.isValid || first < DateTime.now().setZone(c.zone).startOf("day"))
    throw Error("Invalid dates");
  const [weather, advice, alerts, articles, [stops, times]] = await Promise.all(
    [
      forecast(c).catch(() => null),
      advisory(c).catch(() => null),
      hazards(c).catch(() => null),
      news(c).catch(() => null),
      (shoja(c) ? Promise.resolve(villageStops(mode)) : places(c, key))
        .catch(() =>
          key && !curated(c).length ? wiki(c).catch(() => []) : curated(c),
        )
        .then((p) =>
          manali(c)
            ? p.filter(
                (x) =>
                  distance(c, x) < 5 && !/\b(trek|pass|bhrigu)\b/i.test(x.name),
              )
            : p,
        )
        .then(async (p) => [
          p,
          shoja(c) ? null : await matrix(p, key, mode).catch(() => null),
        ]),
    ],
  );
  return {
    c,
    dates: Array.from({ length: count }, (_, i) =>
      first.plus({ days: i }).toISODate(),
    ),
    weather,
    advice,
    alerts,
    articles,
    stops,
    localStays: shoja(c) ? villageStays : undefined,
    times,
    checked: new Date().toISOString(),
  };
}

export async function wiki(c) {
  const data = await get(
    "https://en.wikipedia.org/w/api.php",
    {
      action: "query",
      list: "geosearch",
      gscoord: c.lat + "|" + c.lon,
      gsradius: 10000,
      gslimit: 500,
      format: "json",
    },
    false,
    {
      headers: {
        "User-Agent":
          "WhereShouldIGo/1.0 (https://github.com/mayanksethi97/whereshouldigo)",
      },
    },
  );
  const results = [];
  for (const x of data.query.geosearch) {
    const name = x.title;
    if (
      !/\b(museum|mosque|cathedral|garden|gardens|temple|fort|palace|castle|art gallery|monument|shrine|basilica|beach|park|market|pagoda|abbey|aquarium|zoo|gallery|bazaar|lake|waterfall|château|musée|mahal|mandir|church|monastery)\b/i.test(
        name,
      ) ||
      /\b(battle|attack|incident|station|bombing|college|school|massacre|disaster|former|hotel|hospital|election|fire|siege|destroyed|road|demolished|company|railway|university)\b|\d{4}/i.test(
        name,
      )
    )
      continue;
    const type = /museum|gallery|musée|aquarium/i.test(name)
      ? "Museums"
      : /garden|park|beach|zoo|lake|waterfall/i.test(name)
        ? "Nature"
        : /market|bazaar/i.test(name)
          ? "Markets"
          : "Heritage";
    results.push({ id: "w" + x.pageid, name, lat: x.lat, lon: x.lon, type });
    if (results.length === 32) break;
  }
  if (!results.length) return [];
  const lookup = await get(
    "https://en.wikipedia.org/w/api.php",
    {
      action: "query",
      prop: "description|extracts",
      exintro: 1,
      explaintext: 1,
      exchars: 350,
      exlimit: 20,
      pageids: results
        .slice(0, 20)
        .map((x) => x.id.slice(1))
        .join("|"),
      format: "json",
    },
    false,
    {
      headers: {
        "User-Agent":
          "WhereShouldIGo/1.0 (https://github.com/mayanksethi97/whereshouldigo)",
      },
    },
  );
  return results.filter((x) => {
    const page = lookup.query.pages[x.id.slice(1)];
    return (
      page?.extract &&
      !/\b(was|formerly|defunct|destroyed|demolished|dismantled|abandoned|closed permanently|ruined|nonexistent|lost|disappeared|disambiguation)\b/i.test(
        (page.description || "") + " " + page.extract,
      )
    );
  });
}
async function articlesFor(titles, details = false) {
  const data = await get(
    "https://en.wikipedia.org/w/api.php",
    {
      action: "query",
      format: "json",
      titles: titles.join("|"),
      redirects: 1,
      ...(details
        ? {
            prop: "coordinates|extracts|description",
            exintro: 1,
            explaintext: 1,
            exchars: 420,
            exlimit: 8,
          }
        : {}),
    },
    false,
    {
      headers: {
        "User-Agent":
          "WhereShouldIGo/1.0 (https://github.com/mayanksethi97/whereshouldigo)",
      },
    },
  );
  return Object.values(data.query.pages).filter(
    (x) => x.ns === 0 && x.pageid > 0,
  );
}
export function nearbyArticles(pages, c, existing) {
  const results = [];
  for (const page of pages) {
    const pin = page.coordinates?.[0];
    if (
      !pin ||
      !page.extract ||
      !Number.isFinite(pin.lat) ||
      !Number.isFinite(pin.lon) ||
      distance(c, pin) > (manali(c) ? 5 : 25) ||
      /\b(trek|mountain pass|bhrigu)\b/i.test(page.title)
    )
      continue;
    const text = (page.description || "") + " " + page.extract;
    if (
      /\b(former|defunct|demolished|abandoned|permanently closed|battle|massacre|disambiguation|destroyed)\b/i.test(
        text,
      ) ||
      !/(museum|monument|park|garden|castle|tower|cathedral|church|temple|shrine|gallery|mosque|theatre|market|palace|bridge|fortress|historic|landmark|archaeological|tourist|attraction|beach|waterfall|plaza|public square|aquarium|zoo)/i.test(
        text,
      )
    )
      continue;
    const id = "w" + page.pageid;
    if (
      [...existing, ...results].some(
        (x) =>
          x.id === id ||
          x.name.toLowerCase() === page.title.toLowerCase() ||
          distance(x, pin) < 0.07,
      )
    )
      continue;
    const type = /museum|gallery|aquarium/i.test(text)
      ? "Museums"
      : /park|waterfall|garden|zoo|beach/i.test(text)
        ? "Nature"
        : /market/i.test(text)
          ? "Markets"
          : "Heritage";
    results.push({
      id,
      name: page.title,
      lat: pin.lat,
      lon: pin.lon,
      type,
      discovered: true,
    });
  }
  return results;
}
export async function discover(titles, c, existing) {
  if (
    !titles.length ||
    !c ||
    shoja({ ...c, cc: c.country === "India" ? "IN" : c.cc })
  )
    return [];
  return nearbyArticles(await articlesFor(titles, true), c, existing);
}
