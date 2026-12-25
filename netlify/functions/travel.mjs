import { destination } from "../../server/destinations.mjs";
import { createClient } from "@supabase/supabase-js";
import { randomUUID, createHmac } from "node:crypto";
import { z } from "zod";
import { role } from "../../server/auth.mjs";
import { discover, resolve, plan, cities, places } from "../../server/data.mjs";
import { infer } from "../../server/ai.mjs";
const cfg = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
};
const answer = (data, status = 200, cookie) =>
  Response.json(data, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      ...(cookie
        ? {
            "Set-Cookie":
              "__Host-trip=" +
              cookie +
              "; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=" +
              (cookie ? 3600 : 0),
          }
        : cookie === ""
          ? {
              "Set-Cookie":
                "__Host-trip=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0",
            }
          : {}),
    },
  });
const fail = (error, status = 400) => answer({ error }, status);
const integer = z.number().int(),
  uuid = z.string().uuid(),
  str = z.string();
const query = z.object({
  city: destination,
  start: z.iso.date(),
  count: integer.min(1).max(7),
  mode: z.enum(["walk", "drive"]),
});
const check = async (p) => {
  const { data, error } = await p;
  if (error) throw Error("Database unavailable");
  return data;
};
export default async function handler(req) {
  const e = process.env;
  if (
    req.method !== "POST" ||
    !e.APP_ORIGIN ||
    req.headers.get("origin") !== e.APP_ORIGIN ||
    new URL(req.url).origin !== e.APP_ORIGIN ||
    req.headers.get("x-trip") !== "1" ||
    req.headers.get("content-type") !== "application/json"
  )
    return fail("Private site. Check the deployment address.", 403);
  if (
    !e.SUPABASE_URL ||
    !e.SUPABASE_ANON_KEY ||
    !e.TRIP_OWNER_KEY ||
    !e.TRIP_GUEST_KEY ||
    !e.OWNER_EMAIL
  )
    return fail("Owner setup required.", 503);
  try {
    const raw = await req.text();
    if (Buffer.byteLength(raw) > 160000) return fail("Trip is too large.", 413);
    const b = JSON.parse(raw),
      a = b.action;
    const auth = createClient(e.SUPABASE_URL, e.SUPABASE_ANON_KEY, cfg).auth;
    if (a === "logout") return answer({}, 200, "");
    if (a === "login") {
      const { email, password } = z
        .object({ email: str.email(), password: str.min(1).max(200) })
        .parse(b);
      if (!role(email, e))
        return fail("Check your credentials or invitation.", 401);
      const { data, error } = await auth.signInWithPassword({
        email,
        password,
      });
      if (error || !data.user?.email_confirmed_at || !role(data.user.email, e))
        return fail("Check your credentials or invitation.", 401);
      return answer({ ok: true }, 200, data.session.access_token);
    }
    const token = req.headers
      .get("cookie")
      ?.match(/(?:^|;\s*)__Host-trip=([^;]+)/)?.[1];
    if (!token) return fail("Sign in to continue.", 401);
    const user = (await auth.getUser(token)).data.user;
    const r = role(user?.email, e);
    if (!user?.email_confirmed_at || !r)
      return fail("Sign in with an invited account.", 401);
    const uid = user.id,
      owner = r === "owner",
      key = owner ? e.TRIP_OWNER_KEY : e.TRIP_GUEST_KEY,
      db = createClient(e.SUPABASE_URL, e.SUPABASE_ANON_KEY, {
        ...cfg,
        global: {
          headers: { Authorization: "Bearer " + token, "x-travel-key": key },
        },
      });
    const trips = () => db.from("travel_trips"),
      settings = () => db.from("travel_settings");
    const ai = e.AI_ENABLED === "true" && !!e.CF_ACCOUNT_ID && !!e.CF_AI_TOKEN;
    if (a === "me") return answer({ email: user.email, owner, ai, uid });
    if (b.principal !== uid)
      return fail("Your session changed. Sign in again.", 401);
    if (a === "list")
      return answer(
        (
          await check(
            trips()
              .select("id,data,updated")
              .eq("uid", uid)
              .order("updated", { ascending: false })
              .limit(50),
          )
        ).map((x) => ({ ...x.data, id: x.id })),
      );
    if (a === "delete")
      return answer(
        await check(trips().delete().eq("uid", uid).eq("id", uuid.parse(b.id))),
      );
    if (a === "save") {
      const id = b.id ? uuid.parse(b.id) : randomUUID(),
        data = z
          .object({
            p: z
              .object({
                c: z.object({ name: str }).passthrough(),
                dates: z.array(str).min(1).max(7),
              })
              .passthrough(),
          })
          .passthrough()
          .parse(b.trip);
      const saved = await check(
        b.id
          ? trips()
              .update({ data, updated: new Date().toISOString() })
              .eq("uid", uid)
              .eq("id", id)
              .select("id")
              .single()
          : trips().insert({ id, uid, data }).select("id").single(),
      );
      return answer(saved);
    }
    if (a === "settings") {
      if (!owner) return fail("Owner only", 403);
      return answer(
        await check(
          settings()
            .update(
              z
                .object({
                  paused: z.boolean(),
                  max_calls: integer.min(1).max(20),
                  max_neurons: integer.min(138).max(3000),
                })
                .parse(b),
            )
            .eq("singleton", true),
        ),
      );
    }
    if (a === "usage") {
      const s = await check(settings().select().single());
      const calls = await check(
        db
          .from("travel_calls")
          .select("created,uid,guest,status,tokens_in,tokens_out,reserved")
          .eq("action", "ai")
          .gte("created", new Date().toISOString().slice(0, 10) + "T00:00:00Z")
          .order("created", { ascending: false }),
      );
      const total = await check(db.rpc("travel_total"));
      return answer({
        s,
        ai,
        total,
        spent: total * 138,
        calls: calls
          .filter((x) => owner || x.uid === uid)
          .map((x) => ({
            ...x,
            uid: x.uid === uid ? "You" : x.uid.slice(0, 8),
          })),
      });
    }
    if (!["cities", "plan", "hotels", "ai"].includes(a))
      return fail("Unknown operation");
    if (a === "ai" && !ai)
      return fail("AI is off. Your standard plan is available.");
    const job = a === "ai" ? uuid.parse(b.job) : randomUUID();
    const sign = (payload) =>
      createHmac("sha256", key)
        .update(
          JSON.stringify([uid, payload], (_, v) =>
            v && typeof v === "object" && !Array.isArray(v)
              ? Object.fromEntries(
                  Object.entries(v).sort(([a], [b]) => a.localeCompare(b)),
                )
              : v,
          ),
        )
        .digest("hex");
    if (
      a === "ai" &&
      (b.sig !== sign(b.payload) || b.payload.until < Date.now())
    )
      return fail("Refresh conditions before personalizing.");
    const ok = await check(db.rpc("travel_reserve", { job, kind: a }));
    if (!ok)
      return fail(
        "Paused, already requested or usage limit reached. Your standard plan is available.",
        429,
      );
    if (a === "cities")
      return answer(await cities(str.trim().min(2).max(90).parse(b.q)));
    if (a === "ai") {
      let status = "failed",
        result;
      try {
        const pref = z
          .object({
            pace: z.enum(["Relaxed", "Standard", "Busy"]),
            interests: z
              .array(
                z.enum(["Nature", "Museums", "Heritage", "Markets", "Food"]),
              )
              .max(5),
            party: integer.min(1).max(30),
            day: integer.min(-1).max(6),
          })
          .parse(b);
        result = await infer(e, { ...b.payload, ...pref });
        status = "complete";
        const additions = await discover(
          result.titles,
          b.payload.destination,
          b.payload.stops,
        ).catch(() => []);
        if (!result.order.length && !additions.length)
          return fail(
            "No nearby suggestions could be verified. Your plan is unchanged.",
          );
        return answer({
          order: [
            ...result.order.slice(0, 1),
            ...additions.map((v) => v.id),
            ...result.order.slice(1),
          ],
          additions,
          pack: result.pack,
        });
      } catch (err) {
        if (err.message === "exhausted") status = "exhausted";
        return fail("AI unavailable. We kept your standard plan.", 503);
      } finally {
        await check(
          db
            .from("travel_calls")
            .update({
              status,
              tokens_in: result?.usage?.prompt_tokens,
              tokens_out: result?.usage?.completion_tokens,
            })
            .eq("id", job)
            .eq("uid", uid),
        );
      }
    }
    const c = await resolve(destination.parse(b.city));
    if (a === "hotels") {
      const anchor =
        b.anchor &&
        (await places(c, e.GEOAPIFY_KEY)).find((x) => x.id === b.anchor);
      return answer({
        hotels: await places(
          anchor || c,
          e.GEOAPIFY_KEY,
          true,
          b.wide ? 8000 : 3000,
        ),
        anchor: anchor?.name || c.name,
      });
    }
    const q = query.parse(b),
      p = await plan(c, q.start, q.count, q.mode, e.GEOAPIFY_KEY);
    const payload = {
      until: Date.now() + 3600000,
      destination: {
        name: c.name,
        country: c.country,
        region: c.region,
        lat: c.lat,
        lon: c.lon,
      },
      days: p.dates.map((date) => ({
        date,
        rain: p.weather?.find((w) => w.date === date)?.rain,
      })),
      stops: p.stops.slice(0, 26).map(({ id, type, lat, lon, name }) => ({
        id,
        type,
        lat,
        lon,
        name: name.slice(0, 50),
      })),
    };
    return answer({ ...p, payload, sig: sign(payload) });
  } catch (err) {
    return fail(
      err instanceof z.ZodError
        ? "Check your city, dates and preferences."
        : "Request unavailable. Check the dates and connection, then retry.",
      503,
    );
  }
}
