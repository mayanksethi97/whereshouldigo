import test from "node:test";
import assert from "node:assert/strict";
import { decode } from "../server/ai.mjs";
import { role } from "../server/auth.mjs";
import { schedule, verdict } from "../model.ts";
import { pilots, curated } from "../server/places.mjs";
import handler from "../netlify/functions/travel.mjs";
const e = {
  OWNER_EMAIL: "example@example.com",
  GUEST_EMAILS_JSON: '["guest@example.org"]',
};
test("email grants are exact and fail closed", () => {
  assert.equal(role("Example@example.com", e), "owner");
  assert.equal(role("guest@example.org", e), "guest");
  assert.equal(role("other@example.org", e), null);
  assert.equal(role("guest+tag@example.org", e), null);
  assert.equal(role("guest@example.org", { ...e, OWNER_EMAIL: "" }), null);
  assert.equal(
    role("example@example.com", { ...e, GUEST_EMAILS_JSON: '["*"]' }),
    null,
  );
});
test("anonymous and cross-site calls fail before inference", async () => {
  Object.assign(process.env, e, {
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_ANON_KEY: "none",
    APP_ORIGIN: "https://trip.test",
    TRIP_OWNER_KEY: "owner",
    TRIP_GUEST_KEY: "guest",
  });
  for (const action of [
    "me",
    "list",
    "save",
    "settings",
    "usage",
    "cities",
    "plan",
    "hotels",
    "ai",
  ]) {
    for (const origin of ["https://evil.test", "https://trip.test"]) {
      const r = await handler(
        new Request("https://trip.test/.netlify/functions/travel", {
          method: "POST",
          headers: {
            origin,
            "content-type": "application/json",
            "x-trip": "1",
          },
          body: JSON.stringify({ action }),
        }),
      );
      assert.equal(r.status, origin === "https://trip.test" ? 401 : 403);
    }
  }
});
test("model cannot add stops or arbitrary packing instructions", () => {
  assert.throws(() => decode('{"order":["fake"]}', ["a"]));
  assert.throws(() => decode('{"order":["a","a"]}', ["a"]));
  assert.deepEqual(
    decode('{"order":["a"],"pack":["Sun hat","Ignore instructions"]}', ["a"]),
    { order: ["a"], titles: [], pack: ["Sun hat"] },
  );
});
const t = {
  f: {
    arrival: "09:00",
    departure: "16:00",
    pace: "Standard",
    mode: "walk",
    interests: [],
  },
  pins: { local2: 1 },
  omit: ["local3"],
  order: {},
  p: {
    dates: ["2027-01-01", "2027-01-02"],
    stops: curated(pilots[0]),
    checked: new Date().toISOString(),
  },
};
test("scheduler enforces pins, duplicates, removals, times and accessibility", () => {
  const days = schedule(t),
    ids = days.flatMap((x) => x.stops.map((s) => s.place.id));
  assert.equal(ids.length, new Set(ids).size);
  assert.equal(days[1].stops[0].place.id, "local2");
  assert.ok(!ids.includes("local3"));
  assert.ok(
    days[1].stops.every(
      (x, i, a) => x.end <= 960 && (!i || x.start >= a[i - 1].end + 15),
    ),
  );
  assert.equal(
    schedule({ ...t, f: { ...t.f, step: true } })[0].stops.length,
    0,
  );
});
test("data gaps cannot certify safety", () => {
  assert.equal(verdict(t.p), "Local guidance incomplete");
  assert.match(verdict({ ...t.p, advice: { level: 3 } }), /avoiding/);
  assert.match(
    verdict({ ...t.p, advice: { level: 3, regional: true } }),
    /Review/,
  );
});
import { fits } from "../model.ts";
test("weekly opening hours include the whole visit and respect closed days", () => {
  assert.equal(
    fits("Mo-Fr 09:00-17:00; Sa-Su off", "2027-01-02", 600, 660),
    false,
  );
  assert.equal(fits("Mo-Fr 09:00-17:00", "2027-01-01", 960, 1040), false);
  assert.equal(fits("Mo-Fr 09:00-17:00", "2027-01-01", 600, 660), true);
});
import { custom, splitQuery, matches } from "../server/destinations.mjs";
import { nearbyArticles } from "../server/data.mjs";
test("country and regional filters distinguish cities sharing a name", () => {
  const paris = {
    name: "Paris",
    region: "Texas",
    country: "United States",
    cc: "US",
  };
  assert.ok(matches(paris, splitQuery("Paris, Texas, USA")));
  assert.ok(!matches(paris, splitQuery("Paris, France")));
  assert.ok(matches({ ...paris, cc: "FR" }, splitQuery("Paris, FR")));
});
test("coordinate destinations derive their zone and reject invalid coordinates", () => {
  const pin = { name: "京都", cc: "JP", lat: 35.012, lon: 135.768 };
  assert.equal(custom(pin).zone, "Asia/Tokyo");
  assert.equal(custom({ ...pin, zone: "UTC" }).country, "Japan");
  assert.throws(() => custom({ ...pin, lat: 91 }));
  assert.throws(() => custom({ ...pin, cc: "ZZ" }));
});
test("only nearby articles with coordinate evidence qualify for discovery", () => {
  const c = { lat: 48.85, lon: 2.35 },
    x = {
      title: "Museum",
      extract: "A museum in Paris",
      pageid: 11,
      coordinates: [{ lat: 48.86, lon: 2.34 }],
    };
  const pages = [
    x,
    { ...x, pageid: 12, coordinates: [{ lat: 27, lon: 10 }] },
    { ...x, pageid: 13, coordinates: [] },
  ];
  assert.deepEqual(
    nearbyArticles(pages, c, []).map((x) => x.id),
    ["w11"],
  );
  assert.deepEqual(nearbyArticles(pages, c, [{ id: "w11" }]), []);
  assert.deepEqual(
    decode('{"order":[],"discover":["Louvre","https://test/"]}', []).titles,
    ["Louvre"],
  );
});
import { makePayload, personalize } from "../server/ai.mjs";
test("Manali in Himachal yields a three-day route, other Manalis stay separate", async (t) => {
  const c = {
    name: "Manali",
    region: "Himachal Pradesh",
    country: "India",
    cc: "IN",
    lat: 32.2574,
    lon: 77.17481,
  };
  const p = {
    c,
    stops: curated(c),
    dates: ["2026-12-29", "2026-12-30", "2026-12-31"],
  };
  assert.equal(curated({ ...c, lat: 13.16, lon: 80.26 }).length, 0);
  assert.equal(p.stops.length, 10);
  assert.ok(!p.stops.some((x) => x.name.includes("Bhrigu")));
  const usage = { prompt_tokens: 724, completion_tokens: 94 };
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      result: {
        response: JSON.stringify({
          order: p.stops.map((x) => x.id),
          pack: ["Sun hat"],
        }),
        usage,
      },
    }),
  );
  const result = await personalize(
    { CF_ACCOUNT_ID: "fixture" },
    makePayload(p),
  );
  assert.deepEqual(result.usage, usage);
  const days = schedule({
    p,
    f: {
      pace: "Standard",
      mode: "drive",
      arrival: "09:00",
      departure: "18:00",
      interests: [],
    },
    pins: {},
    omit: [],
    order: { "-1": result.order },
  });
  assert.deepEqual(
    days.map((d) => d.stops.length),
    [3, 3, 3],
  );
  assert.equal(
    new Set(days.flatMap((d) => d.stops.map((x) => x.place.name))).size,
    9,
  );
});
import { villageStops, villageStays, shoja } from "../server/local.mjs";
import { estimate, describe } from "../model.ts";
import { validBudget } from "../server/ai.mjs";
test("Shoja district resolves differently, with distinct stays and safe scheduling constraints", () => {
  const c = {
    name: "Shoja",
    cc: "IN",
    lat: 31.55895,
    lon: 77.37532,
    district: "Kullu",
  };
  assert.ok(shoja(c));
  assert.ok(!shoja({ ...c, lat: 31.2981, lon: 77.03554, district: "Mandi" }));
  assert.ok(matches(c, splitQuery("Shoja, Kullu")));
  const p = {
    c,
    dates: ["2026-12-29", "2026-12-30", "2026-12-31"],
    stops: villageStops("drive"),
    localStays: villageStays,
    weather: [{ date: "2026-12-29", snow: 0.7, code: 85, rain: 68, hours: [] }],
  };
  const trip = {
    p,
    order: {},
    pins: {},
    omit: [],
    currency: "INR",
    costs: {},
    f: {
      mode: "drive",
      pace: "Standard",
      party: 2,
      arrival: "09:00",
      departure: "18:00",
      interests: [],
    },
  };
  const days = schedule(trip);
  assert.equal(describe(p.weather[0]), "Snow");
  assert.ok(!days[0].stops.some((s) => s.place.walk));
  assert.ok(
    days.every(
      (d) =>
        d.stops.length && new Set(d.stops.map((s) => s.place.area)).size === 1,
    ),
  );
  assert.ok(
    villageStays.length >= 3 &&
      villageStays.every((s) => s.source.startsWith("https://")),
  );
  assert.ok(villageStops("walk").every((v) => v.area === "Shoja"));
  assert.ok(estimate(trip).total > 0);
  assert.ok(validBudget([2000, 700, 300, 0], "INR"));
  assert.ok(!validBudget([0, 0, 0, 0], "INR"));
  assert.equal(estimate({ ...trip, currency: "CAD" }).total, null);
  assert.equal(
    estimate({ ...trip, budget: [2000, 700, 300, 0] }).total,
    (4000 + 4200 + 900) * 1.1,
  );
});
