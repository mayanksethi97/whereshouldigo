import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Compass,
  Bookmark,
  ChartNoAxesColumn,
  MapPin,
  ArrowRight,
  CalendarDays,
  SlidersHorizontal,
  ChevronDown,
  LockKeyhole,
  LogOut,
  Map,
  Sun,
  Users,
  Footprints,
  Clock,
  Check,
  Palmtree,
  Castle,
  Landmark,
  Plus,
  Trash2,
  Copy,
  LoaderCircle,
} from "lucide-react";
import { call, sample } from "./api";
import {
  today,
  shift,
  countDays,
  date,
  verdict,
  placeName,
  type City,
  type Trip,
  type Pref,
} from "./model";
import { countries } from "countries-list";
import { Details } from "./Details";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/fraunces";
import "./style.css";
const shortcuts = [
  {
    id: -1,
    name: "Jaipur",
    region: "Rajasthan",
    country: "India",
    zone: "Asia/Kolkata",
    Icon: Castle,
  },
  {
    id: 2988507,
    name: "Paris",
    region: "Île-de-France",
    country: "France",
    zone: "Europe/Paris",
    Icon: Landmark,
  },
  {
    id: 3369157,
    name: "Cape Town",
    region: "Western Cape",
    country: "South Africa",
    zone: "Africa/Johannesburg",
    Icon: Palmtree,
  },
];
const defaults: Pref = {
  mode: "walk",
  pace: "Standard",
  party: 1,
  interests: [],
  arrival: "09:00",
  departure: "18:00",
  step: false,
  indoor: false,
};
const brand = (
  <div className="brand">
    <Compass size={31} />
    Where Should I Go?
  </div>
);
function Login({ on }: { on: () => Promise<void> }) {
  const [err, error] = useState(""),
    [busy, set] = useState(false);
  return (
    <div className="login">
      <section>
        <div>
          {brand}
          <p className="eyebrow">
            <LockKeyhole />
            Private trip planner
          </p>
          <h1>Welcome back.</h1>
          <p>Sign in with your invited email to plan your next escape.</p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              set(true);
              try {
                await call(
                  "login",
                  Object.fromEntries(new FormData(e.currentTarget)),
                );
                await on();
              } catch (e) {
                error((e as Error).message);
              } finally {
                set(false);
              }
            }}
          >
            <label>
              Email address
              <input
                type="email"
                autoComplete="username"
                placeholder="you@example.com"
                name="email"
                required
              />
            </label>
            <label>
              Password
              <input
                type="password"
                autoComplete="current-password"
                name="password"
                required
              />
            </label>
            <button className="primary" disabled={busy}>
              {busy ? "Signing in…" : "Sign in"} <ArrowRight />
            </button>
            {err && <p role="alert">{err}</p>}
          </form>
        </div>
      </section>
      <div className="poster" />
    </div>
  );
}
function Planner({
  open,
  ai,
  owner,
}: {
  open: (t: Trip) => void;
  ai: boolean;
  owner: boolean;
}) {
  const [withAI, enable] = useState(ai && owner);
  const [manual, toggle] = useState(false),
    [coords, enter] = useState(""),
    [cc, country] = useState("");
  const [city, select] = useState<Partial<City>>({}),
    [q, query] = useState(""),
    [items, list] = useState<City[]>([]),
    [msg, note] = useState(""),
    [busy, set] = useState(false),
    [start, from] = useState(shift(today(), 1)),
    [end, to] = useState(shift(today(), 3)),
    [f, pref] = useState(defaults),
    [more, expand] = useState(false);
  const update = (v: Partial<Pref>) => pref({ ...f, ...v });
  function switchInput() {
    toggle(!manual);
    select({});
    query(q.split(",")[0]);
    list([]);
    note("");
    if (!manual) {
      country(city.cc || "");
      enter("");
    }
  }
  function choose(c: Partial<City>) {
    toggle(false);
    select(c);
    query(placeName(c));
    list([]);
    note("");
  }
  useEffect(() => {
    if (manual || city.id || q.trim().length < 2) return;
    let active = true;
    const id = setTimeout(async () => {
      try {
        const rows = await call("cities", { q });
        if (active) {
          list(rows);
          note(
            rows.length ? "" : "No matching cities. Try the local spelling.",
          );
        }
      } catch (e) {
        if (active) note((e as Error).message);
      }
    }, 400);
    return () => {
      clearTimeout(id);
      active = false;
    };
  }, [q, city, manual]);
  async function generate() {
    let dest: number | object | undefined = city.id;
    if (manual) {
      const name = q.trim();
      const pair = coords
        .trim()
        .split(/[,，]/)
        .map((v) => v.trim());
      const [lat, lon] = pair.map(Number);
      if (!/^[\p{L}\p{M}\p{N} .'’()‐–-]{1,90}$/u.test(name) || !cc)
        return note("Enter a place name and choose the country.");
      if (
        pair.length !== 2 ||
        pair.some((v) => !v || !Number.isFinite(Number(v))) ||
        Math.abs(lat) > 90 ||
        Math.abs(lon) > 180
      )
        return note(
          "Enter latitude, longitude in decimal degrees, for example 35.68, 139.69.",
        );
      dest = { name, cc, lat, lon };
    }
    if (!dest)
      return note("Select a match or use Add a place to enter coordinates.");
    const count = countDays(start, end);
    if (
      !Number.isInteger(count) ||
      count < 1 ||
      count > 7 ||
      (!manual && start < today(city.zone))
    )
      return note(
        "Choose 1–7 days, starting today or later in your destination.",
      );
    if (count === 1 && f.arrival >= f.departure)
      return note("Choose a later departure time.");
    set(true);
    note("");
    try {
      const p = await call("plan", {
        city: dest,
        start,
        count,
        mode: f.mode,
      });
      const trip: Trip = {
        p,
        f,
        pins: {},
        omit: [],
        order: {},
        pack: [],
        checked: [],
        costs: {},
        currency: p.c.cc === "IN" ? "INR" : "USD",
      };
      if (withAI && ai) {
        try {
          const result = await call("ai", {
            ...f,
            payload: p.payload,
            sig: p.sig,
            day: -1,
            job: crypto.randomUUID(),
          });
          p.stops.push(...result.additions);
          trip.order = { "-1": result.order };
          trip.budget = result.budget;
          trip.pack = result.pack;
          trip.usage = result.usage;
          trip.aiNotice = "AI-assisted itinerary";
        } catch (err) {
          trip.aiNotice = "Standard itinerary · " + (err as Error).message;
        }
      }
      open(trip);
    } catch (e) {
      note((e as Error).message);
    } finally {
      set(false);
    }
  }
  return (
    <>
      <section className="hero">
        <div className="eyebrow">
          <Map />
          Trip planner
        </div>
        <h1>
          Where to <em>next?</em>
        </h1>
        <p>Find the right dates and plan your days.</p>
      </section>
      <section className="panel search">
        <div className="fields">
          <div className="dest">
            <label>
              <MapPin /> Destination
              <input
                value={q}
                autoComplete="off"
                placeholder={
                  manual ? "City or town name" : "Search any city worldwide"
                }
                maxLength={90}
                onChange={(e) => {
                  select({});
                  query(e.target.value);
                  list([]);
                  note("");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") list([]);
                  if (e.key === "Enter" && items.length === 1) choose(items[0]);
                }}
              />
            </label>
            {items.length > 0 && (
              <div className="results">
                <button className="pinlink" onClick={switchInput}>
                  Can’t find it? Add a place
                </button>
                {items.map((c) => (
                  <button key={c.id} onClick={() => choose(c)}>
                    {[c.name, c.subdistrict, c.district, c.region, c.country]
                      .filter(Boolean)
                      .join(" · ")}{" "}
                    <small>
                      {c.lat.toFixed(3)}, {c.lon.toFixed(3)}{" "}
                      {c.elevation != null && " · " + c.elevation + " m"}
                    </small>
                  </button>
                ))}
              </div>
            )}
          </div>
          <label>
            <CalendarDays /> Start date
            <input
              type="date"
              min={today(city.zone)}
              value={start}
              onChange={(e) => {
                const d = e.target.value;
                from(d);
                if (d && (d > end || countDays(d, end) > 7)) to(shift(d, 2));
              }}
            />
          </label>
          <label>
            <CalendarDays /> End date
            <input
              type="date"
              value={end}
              min={start}
              max={start ? shift(start, 6) : undefined}
              onChange={(e) => to(e.target.value)}
            />
          </label>
          <button className="primary" onClick={generate} disabled={busy}>
            {busy ? (
              <>
                <LoaderCircle className="spin" />
                Planning…
              </>
            ) : (
              <>
                {withAI ? "Plan with AI" : "Plan my trip"} <ArrowRight />
              </>
            )}
          </button>
        </div>
        {ai && (
          <div className="aiopt">
            <label>
              <input
                type="checkbox"
                disabled={busy}
                checked={withAI}
                onChange={(e) => enable(e.target.checked)}
              />
              Use AI for the itinerary and budget
            </label>
            <small>
              One request shares your destination, pin, dates, forecast, stops
              and preferences with Workers AI. Reserves 138 neurons.
            </small>
          </div>
        )}
        {manual && (
          <div className="manual">
            <div className="grid">
              <label>
                Country or territory
                <select value={cc} onChange={(e) => country(e.target.value)}>
                  <option value="">Choose country</option>
                  {Object.entries(countries)
                    .sort((a, b) => a[1].name.localeCompare(b[1].name))
                    .map(([code, c]) => (
                      <option key={code} value={code}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Latitude, longitude
                <input
                  placeholder="35.68, 139.69"
                  value={coords}
                  maxLength={50}
                  onChange={(e) => enter(e.target.value)}
                />
              </label>
            </div>
            <p>
              Use the city center, not your home address. Copy the coordinates
              from a dropped pin on{" "}
              <a
                target="_blank"
                rel="noreferrer"
                href={
                  "https://www.google.com/maps/search/?api=1&query=" +
                  encodeURIComponent(
                    [q, countries[cc as keyof typeof countries]?.name]
                      .filter(Boolean)
                      .join(", ") || "world",
                  )
                }
              >
                Google Maps ↗
              </a>
              . Confirm the country matches your pin.
            </p>
          </div>
        )}
        {msg && <p role="alert">{msg}</p>}
        <div className="world">
          <span>
            {manual
              ? "Planning from your pin"
              : "Try “Paris, France” or “Paris, Texas”"}
          </span>
          <button onClick={switchInput}>
            {manual ? "Back to city search" : "+ Add a place"}
          </button>
        </div>
        <div className="summary">
          <button aria-expanded={more} onClick={() => expand(!more)}>
            <SlidersHorizontal />
            Trip preferences <ChevronDown />
          </button>
          <span>
            <Users />
            {f.party} {f.party === 1 ? "traveler" : "travelers"}
          </span>
          <span>
            <Footprints />
            {f.mode === "walk" ? "Walking" : "Driving"}
          </span>
          <span>
            <Clock />
            {f.pace} pace
          </span>
        </div>
        {more && (
          <div className="prefs">
            <div className="grid">
              <label>
                Travelers
                <input
                  type="number"
                  min="1"
                  max="30"
                  value={f.party}
                  onChange={(e) =>
                    update({
                      party: Math.max(
                        1,
                        Math.min(30, Math.floor(+e.target.value)),
                      ),
                    })
                  }
                />
              </label>
              <label>
                Pace
                <select
                  value={f.pace}
                  onChange={(e) => update({ pace: e.target.value })}
                >
                  {["Relaxed", "Standard", "Busy"].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              <label>
                Transport
                <select
                  value={f.mode}
                  onChange={(e) => update({ mode: e.target.value })}
                >
                  <option value="walk">Walking</option>
                  <option value="drive">Driving</option>
                </select>
              </label>
              <label>
                First day arrival
                <input
                  type="time"
                  value={f.arrival}
                  onChange={(e) =>
                    e.target.value && update({ arrival: e.target.value })
                  }
                />
              </label>
              <label>
                Last day departure
                <input
                  type="time"
                  value={f.departure}
                  onChange={(e) =>
                    e.target.value && update({ departure: e.target.value })
                  }
                />
              </label>
            </div>
            <h4>Interests</h4>
            <div className="row">
              {["Heritage", "Food", "Nature", "Museums", "Markets"].map((x) => (
                <button
                  key={x}
                  aria-pressed={f.interests.includes(x)}
                  onClick={() =>
                    update({
                      interests: f.interests.includes(x)
                        ? f.interests.filter((y) => y !== x)
                        : [...f.interests, x],
                    })
                  }
                >
                  {x}
                </button>
              ))}
            </div>
            <div className="row">
              <label>
                <input
                  type="checkbox"
                  checked={f.step}
                  onChange={() => update({ step: !f.step })}
                />
                Require verified step-free access
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={f.indoor}
                  onChange={() => update({ indoor: !f.indoor })}
                />
                Prefer indoor stops
              </label>
            </div>
          </div>
        )}
      </section>
      <div className="heading">
        <h2>Around the world</h2>
        <small>Ideas for your next trip</small>
      </div>
      <div className="tiles">
        {shortcuts.map(({ Icon, ...c }) => (
          <button className="tile" key={c.id} onClick={() => choose(c)}>
            <div>
              <Icon />
            </div>
            <span>
              <strong>{c.name}</strong>
              <small>{c.country}</small>
            </span>
            {city.id === c.id ? <Check /> : <ArrowRight />}
          </button>
        ))}
      </div>
      <p className="fine">
        Country names by countries-list · City search by{" "}
        <a href="https://open-meteo.com/">Open-Meteo</a> · GeoNames
      </p>
    </>
  );
}
type User = { email: string; ai: boolean; owner: boolean };
function Usage({ user }: { user: User }) {
  const [data, set] = useState<any>(),
    [err, error] = useState("");
  const load = () =>
    call("usage")
      .then(set)
      .catch((e) => error(e.message));
  useEffect(() => {
    void load();
  }, []);
  if (!data) return <p>{err || "Loading…"}</p>;
  const { total, spent, s, calls } = data;
  return (
    <>
      <h1>AI usage</h1>
      <p>
        {user.email} · {user.owner ? "Owner" : "Guest"} · Resets at 00:00 UTC
      </p>
      <section className="panel">
        <h2>
          {!data.ai
            ? "AI is off"
            : s.paused
              ? "AI paused"
              : "Workers AI active"}
        </h2>
        <p>
          Shared daily allowance · {total} / {s.max_calls} calls · {spent} /{" "}
          {s.max_neurons} neurons reserved
        </p>
        <progress max={s.max_neurons} value={spent} />
        {Math.max(total / s.max_calls, spent / s.max_neurons) >= 0.75 && (
          <p role="alert">Approaching the daily limit.</p>
        )}
        <p>
          Each call reserves 138 neurons. Reservations are conservative
          estimates. Actual use may differ. Opening a saved plan uses no AI.
        </p>
        {user.owner && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const d = new FormData(e.currentTarget);
              if (
                s.paused &&
                d.has("enabled") &&
                !confirm(
                  "Confirm that your Cloudflare account is on Workers Free before enabling AI. Trip requests will use the shared allowance.",
                )
              )
                return;
              try {
                await call("settings", {
                  paused: !d.has("enabled"),
                  max_calls: Number(d.get("count")),
                  max_neurons: Number(d.get("budget")),
                });
                await load();
                error("Limits saved.");
              } catch (e) {
                error((e as Error).message);
              }
            }}
          >
            <div className="grid">
              <label>
                Daily calls
                <input
                  type="number"
                  name="count"
                  min="1"
                  max="20"
                  defaultValue={s.max_calls}
                />
              </label>
              <label>
                Neuron budget
                <input
                  type="number"
                  name="budget"
                  min="138"
                  max="3000"
                  defaultValue={s.max_neurons}
                />
              </label>
            </div>
            <label>
              <input
                type="checkbox"
                name="enabled"
                defaultChecked={!s.paused}
                disabled={!data.ai}
              />
              Enable personalization
            </label>
            <div className="row">
              <button className="primary" disabled={sample}>
                Save limits
              </button>
              <a href="https://dash.cloudflare.com/">Cloudflare dashboard</a>
            </div>
          </form>
        )}
        {err}
      </section>
      <h2>Today’s requests</h2>
      {!calls.length && <p>No AI calls yet.</p>}
      {calls.map((v: any) => (
        <div key={v.created}>
          {v.uid} · {new Date(v.created).toLocaleTimeString()} · {v.status} ·{" "}
          {v.tokens_in ?? "—"} in / {v.tokens_out ?? "—"} out
          {v.tokens_in != null && v.tokens_out != null && (
            <strong>
              {" "}
              · {(v.tokens_in + v.tokens_out).toLocaleString()} tokens total
            </strong>
          )}
        </div>
      ))}
    </>
  );
}
function App() {
  const [user, set] = useState<User | null>(),
    [view, show] = useState("Planner"),
    [trip, change] = useState<Trip>(),
    [saved, list] = useState<Trip[]>([]),
    [err, error] = useState("");
  const load = async () => set(await call("me"));
  function reset() {
    set(null);
    list([]);
    change(undefined);
    show("Planner");
    error("");
  }
  useEffect(() => {
    load().catch(reset);
    window.addEventListener("expired", reset);
    const verify = () => {
      if (!document.hidden && !sample && user) load().catch(reset);
    };
    const timer =
      user && !sample ? window.setInterval(verify, 300000) : undefined;
    window.addEventListener("pageshow", verify);
    document.addEventListener("visibilitychange", verify);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pageshow", verify);
      window.removeEventListener("expired", reset);
      document.removeEventListener("visibilitychange", verify);
    };
  }, [user?.email]);
  function go(v: string, t?: Trip) {
    error("");
    show(v);
    change(t);
    window.scrollTo(0, 0);
    if (v === "My trips")
      call("list")
        .then(list)
        .catch((e) => error(e.message));
  }
  if (user === undefined) return <main>{brand}</main>;
  if (!user) return <Login on={load} />;
  return (
    <>
      <header>
        <div className="bar">
          <button onClick={() => go("Planner")}>{brand}</button>
          <nav>
            {["Planner", "My trips", "AI usage"].map((v, i) => {
              const Icon = [Compass, Bookmark, ChartNoAxesColumn][i];
              return (
                <button
                  key={v}
                  aria-current={v === view ? "page" : undefined}
                  onClick={() => go(v)}
                >
                  <Icon />
                  {v}
                </button>
              );
            })}
          </nav>
          {sample ? (
            <small>Local preview</small>
          ) : (
            <button
              title={"Sign out · " + user.email}
              onClick={async () => {
                try {
                  await call("logout");
                  reset();
                } catch {
                  error("Sign-out failed. Retry.");
                }
              }}
            >
              <LogOut />
              Sign out
            </button>
          )}
        </div>
      </header>
      <main>
        {err && <p role="alert">{err}</p>}
        {view === "AI usage" ? (
          <Usage user={user} />
        ) : view === "My trips" ? (
          <>
            <div className="heading">
              <h1>My trips</h1>
              <button className="primary" onClick={() => go("Planner")}>
                <Plus />
                New trip
              </button>
            </div>
            {!saved.length && (
              <p>No saved trips yet. Open a plan and choose Save trip.</p>
            )}
            {saved.map((t) => (
              <section key={t.id} className="panel">
                <h2>{t.p.c.name}</h2>
                <p>
                  {date(t.p.dates[0])} – {date(t.p.dates.at(-1)!)} ·{" "}
                  {verdict(t.p)}
                </p>
                <div className="row">
                  <button onClick={() => go("Planner", t)}>
                    Open <ArrowRight />
                  </button>
                  <button
                    onClick={() => go("Planner", { ...t, id: undefined })}
                  >
                    <Copy />
                    Duplicate
                  </button>
                  <button
                    onClick={async () => {
                      if (confirm("Delete this saved trip?"))
                        try {
                          await call("delete", { id: t.id });
                          go("My trips");
                        } catch (e) {
                          error((e as Error).message);
                        }
                    }}
                  >
                    <Trash2 />
                    Delete
                  </button>
                </div>
              </section>
            ))}
          </>
        ) : trip ? (
          <Details
            trip={trip}
            change={change}
            ai={user.ai}
            back={() => go("Planner")}
          />
        ) : (
          <Planner
            ai={user.ai}
            owner={user.owner}
            open={(t) => go("Planner", t)}
          />
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
