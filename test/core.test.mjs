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
    { order: ["a"], pack: ["Sun hat"] },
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
