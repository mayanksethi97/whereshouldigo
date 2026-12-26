import { useState } from "react";
import {
  ArrowLeft,
  Bookmark,
  RefreshCw,
  Printer,
  CloudSun,
  Pin,
  ArrowUp,
  ArrowDown,
  Trash2,
  Sparkles,
  ExternalLink,
  Plus,
} from "lucide-react";
import { DateTime } from "luxon";
import {
  date,
  estimate,
  describe,
  placeName,
  categories,
  label,
  schedule,
  shift,
  today,
  verdict,
  type Trip,
  type Place,
  type Plan,
} from "./model";
import { call } from "./api";
const tabs = [
  "Day plan",
  "Conditions",
  "Stays",
  "Budget",
  "Packing",
  "Compare",
  "Local help",
];
const map = (q: string) =>
  "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q);
function reminders(t: Trip) {
  const when = DateTime.fromISO(t.p.dates[0] + "T" + t.f.arrival, {
    zone: t.p.c.zone,
  });
  const small = (d: DateTime) => d.toUTC().toFormat("yyyyMMdd'T'HHmmss'Z'");
  const events = [72, 24]
    .map((hours) => when.minus({ hours }))
    .filter((d) => d > DateTime.now());
  if (!events.length) return alert("Both reminder times have passed.");
  const file = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Where Should I Go//Trip//EN",
    ...events.flatMap((d) => [
      "BEGIN:VEVENT",
      "UID:" + crypto.randomUUID() + "@travel.local",
      "DTSTAMP:" + small(DateTime.now()),
      "DTSTART:" + small(d),
      "SUMMARY:Check trip weather and official travel guidance",
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      "DESCRIPTION:Recheck your trip",
      "TRIGGER:PT0S",
      "END:VALARM",
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
    "",
  ].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([file], { type: "text/calendar" }));
  a.download = "travel-check.ics";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export function Details({
  trip: t,
  change,
  ai,
  back,
}: {
  trip: Trip;
  change: (x: Trip) => void;
  ai: boolean;
  back: () => void;
}) {
  const { p, f } = t,
    c = p.c,
    a = p.advice,
    days = schedule(t);
  const [meter, metered] = useState<
    | {
        prompt_tokens: number;
        completion_tokens: number;
      }
    | undefined
  >(t.usage);
  const [tab, show] = useState(tabs[0]),
    [day, select] = useState(0),
    [msg, note] = useState(""),
    [busy, wait] = useState(false),
    [proposal, preview] = useState<Trip>(),
    [hotels, found] = useState<{ hotels: Place[] | null; anchor: string }>(),
    [near, anchor] = useState(""),
    [compare, set] = useState<Plan[]>([]),
    [saved, list] = useState<Trip[]>([]);
  const current = days[day],
    ids = current.stops.map((s) => s.place.id),
    used = days.flatMap((d) => d.stops.map((s) => s.place.id));
  const { total, values, estimated, rooms } = estimate(t);
  const shownHotels = hotels?.hotels ?? p.localStays ?? [];
  const level = p.weather?.[0]?.elevation ?? c.elevation;
  const getHotels = (k: number) =>
    run(async () =>
      found(
        await call("hotels", { city: c.id || c, anchor: near, wide: k === 8 }),
      ),
    );
  const things = Array.from(
    new Set([
      "Water bottle",
      "Walking shoes",
      "Travel documents",
      "Phone charger",
      ...(days.some((d) => (d.weather?.rain ?? 0) >= 60) ? ["Umbrella"] : []),
      ...t.pack,
    ]),
  );
  function edit(x: Partial<Trip>) {
    change({ ...t, ...x });
    preview(undefined);
    note("Changes not saved");
  }
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    wait(true);
    note("");
    try {
      await fn();
    } catch (e) {
      note((e as Error).message);
    } finally {
      wait(false);
    }
  }
  function reorder(i: number, delta: number) {
    const copy = [...ids];
    copy.splice(i + delta, 0, ...copy.splice(i, 1));
    edit({ order: { ...t.order, [day]: copy } });
  }
  function refresh(offset = 0) {
    return run(async () => {
      const updated = await call("plan", {
        city: c.id || c,
        start: shift(p.dates[0], offset),
        count: days.length,
        mode: f.mode,
      });
      if (offset)
        set([
          ...compare.filter((x) => x.dates[0] !== updated.dates[0]),
          updated,
        ]);
      else {
        for (const stop of p.stops)
          if (
            stop.discovered &&
            !updated.stops.some(
              (x: Place) => x.id === stop.id || x.name === stop.name,
            )
          )
            updated.stops.push(stop);
        const remap = (id: string) =>
          updated.stops.find(
            (x: Place) => x.name === p.stops.find((y) => y.id === id)?.name,
          )?.id;
        if (Object.keys(t.pins).some((id) => !remap(id)))
          throw Error(
            "A pinned stop is missing from the update. Review your pins first.",
          );
        preview({
          ...t,
          p: updated,
          pins: Object.fromEntries(
            Object.entries(t.pins).map(([id, d]) => [remap(id), d]),
          ),
          omit: t.omit.map(remap).filter(Boolean),
          order: Object.fromEntries(
            Object.entries(t.order).map(([day, ids]) => [
              day,
              ids.map(remap).filter(Boolean),
            ]),
          ),
        });
      }
    });
  }
  function suggest(i: number) {
    return run(async () => {
      const usage = await call("usage");
      if (usage.s.paused)
        throw Error(
          "AI is paused. The owner can enable personalization in AI usage.",
        );
      if (
        usage.total >= usage.s.max_calls ||
        usage.spent + 138 > usage.s.max_neurons
      )
        throw Error(
          "Shared daily AI limit reached. Your standard plan is available.",
        );
      if (
        !confirm(
          "Share your destination, coordinates, stops, weather and preferences with Workers AI? One call reserves 138 neurons. New suggestions are checked against nearby Wikipedia locations.",
        )
      )
        return;
      const result = await call("ai", {
        ...f,
        payload: p.payload,
        sig: p.sig,
        day: i,
        job: crypto.randomUUID(),
      });
      metered(result.usage);
      const additions: Place[] = result.additions.filter(
        (v: Place) => !p.stops.some((x) => x.id === v.id || x.name === v.name),
      );
      preview({
        ...t,
        usage: result.usage,
        aiNotice: "AI-assisted itinerary",
        budget: i === -1 ? (result.budget ?? t.budget) : t.budget,
        p: { ...p, stops: [...p.stops, ...additions] },
        order:
          i === -1 ? { "-1": result.order } : { ...t.order, [i]: result.order },
        pack: result.pack,
      });
    });
  }
  const coverage = (x: Plan) =>
    x.dates.filter((d) => x.weather?.some((w) => w.date === d)).length;
  const stale = Date.now() - Date.parse(p.checked) > 3600000;
  const local = c.cc === "IN" && today() <= "2027-03-25";
  return (
    <>
      <button className="back" onClick={back}>
        <ArrowLeft />
        New search
      </button>
      <div className="heading">
        <h1>{c.name}</h1>
        <div className="row">
          <button disabled={busy} onClick={() => window.print()}>
            <Printer />
            Print
          </button>
          <button
            className="primary"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const { id } = await call("save", { trip: t, id: t.id });
                change({ ...t, id });
                note("Saved to My trips.");
              })
            }
          >
            <Bookmark />
            Save trip
          </button>
        </div>
      </div>
      <p>
        {c.id === 0 && (
          <>
            <a target="_blank" rel="noreferrer" href={map(c.lat + "," + c.lon)}>
              Check your pin ↗
            </a>{" "}
            ·{" "}
          </>
        )}
        {[c.subdistrict, c.district, c.region, c.country]
          .filter(Boolean)
          .join(" · ")}{" "}
        · {date(p.dates[0])} – {date(p.dates.at(-1)!)} {p.dates[0].slice(0, 4)}{" "}
        · {c.zone}
      </p>
      <div className="tripstats">
        <button onClick={() => show("Conditions")}>
          <CloudSun />
          {level != null ? level + " m · " : ""}Forecast
        </button>
        <button
          onClick={() => {
            show("Stays");
            if (!hotels && !p.localStays && !busy) getHotels(3);
          }}
        >
          {shownHotels.length || "Find"} stays
        </button>
        <button onClick={() => show("Budget")}>
          {total === null
            ? "Add a budget"
            : t.currency +
              " " +
              Math.round(total).toLocaleString() +
              " estimate"}
        </button>
      </div>
      {t.aiNotice && <p>{t.aiNotice}</p>}
      <section className="notice">
        <h3>{verdict(p)}</h3>
        <p>
          {a ? (
            <a href={a.url}>
              Canada · {a.stale || stale ? "Last known, verify now · " : ""}
              {a.label}
            </a>
          ) : (
            "Official advisory unavailable."
          )}{" "}
          Local alerts need verification. {coverage(p)} of {days.length}{" "}
          forecast days.{" "}
          {p.articles === null
            ? "News unavailable."
            : p.articles.length + " news leads."}
        </p>
        <small>
          Checked {new Date(p.checked).toLocaleString()} ·{" "}
          <button onClick={() => show("Conditions")}>Review sources</button> ·{" "}
          <button disabled={busy} onClick={() => refresh()}>
            <RefreshCw />
            Refresh
          </button>
        </small>
      </section>
      {meter?.prompt_tokens != null && meter?.completion_tokens != null && (
        <p>
          Last AI request ·{" "}
          <strong>
            {(meter.prompt_tokens + meter.completion_tokens).toLocaleString()}{" "}
            tokens
          </strong>{" "}
          ({meter.prompt_tokens} input + {meter.completion_tokens} output)
        </p>
      )}
      <div role="status">{busy ? "Checking…" : msg}</div>
      {proposal && (
        <section className="panel">
          <h3>Review changes</h3>
          {proposal.p.stops
            .filter(
              (v) =>
                !p.stops.some((x) => x.id === v.id) && /^w[0-9]+$/.test(v.id),
            )
            .map((v) => (
              <p key={v.id}>
                Nearby suggestion ·{" "}
                <a
                  href={"https://en.wikipedia.org/?curid=" + v.id.slice(1)}
                  target="_blank"
                  rel="noreferrer"
                >
                  {v.name} ↗
                </a>{" "}
                · Check hours and access.
              </p>
            ))}
          <p>
            {verdict(proposal.p)} · {proposal.pack.join(", ")}
          </p>
          {schedule(proposal).map((d, i) => (
            <p key={i}>
              <strong>{date(d.d)}</strong> ·{" "}
              {d.stops.map((x) => x.place.name).join(" → ") || "Free time"}
            </p>
          ))}
          <div className="row">
            <button onClick={() => edit(proposal)}>Apply changes</button>
            <button onClick={() => preview(undefined)}>Discard</button>
          </div>
        </section>
      )}
      <nav className="tabs">
        {tabs.map((v) => (
          <button
            key={v}
            aria-pressed={tab === v}
            onClick={() => {
              show(v);
              note("");
              if (v === "Stays" && !hotels && !p.localStays && !busy)
                getHotels(3);
            }}
          >
            {v}
          </button>
        ))}
      </nav>
      {tab === "Day plan" && (
        <>
          <div className="row">
            {days.map((d, i) => (
              <button
                key={d.d}
                aria-pressed={day === i}
                onClick={() => select(i)}
              >
                Day {i + 1} · {date(d.d)}
              </button>
            ))}
          </div>
          <section className="panel">
            <div className="heading">
              <h2>{date(current.d)}</h2>
              <span>
                <CloudSun />{" "}
                {current.weather
                  ? current.weather.low +
                    "–" +
                    current.weather.high +
                    "°C · " +
                    (current.weather.rain ?? "—") +
                    "% precip. · " +
                    describe(current.weather)
                  : "Forecast unavailable"}
              </span>
            </div>
            {p.localStays && (
              <div className="village">
                <strong>
                  {current.stops.some((s) => s.place.area === "Jibhi")
                    ? "Jibhi excursion · reserve 50 min each way by road"
                    : "Shoja village · walk at an easy pace"}
                </strong>
                <p>
                  {current.disruptive
                    ? "Snow, storms or high precipitation forecast. Exposed walks are held back. Confirm access before going outside. "
                    : "Check path conditions locally. "}
                  {f.mode === "walk"
                    ? "Choose Driving in trip preferences for a Jibhi outing. "
                    : ""}
                  Jalori Pass and the Serolsar Lake trek need a separate access
                  and trail check.{" "}
                  <a
                    href="https://www.thehosteller.com/blogs/shoja-for-solo-travellers/"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Local guide ↗
                  </a>
                </p>
              </div>
            )}
            {p.stops.some((x) => x.id.startsWith("w")) && (
              <p>
                Nearby suggestions from Wikipedia. Verify visitor access and
                opening hours on the linked pages.
              </p>
            )}
            <p>
              Local time · {f.mode === "walk" ? "Walking" : "Driving"} · Check
              venue hours before leaving.{" "}
              {current.lunch ? "One hour reserved for lunch." : ""}
            </p>
            {current.conflicts.map((v) => (
              <button
                key={v.id}
                onClick={() =>
                  edit({
                    pins: Object.fromEntries(
                      Object.entries(t.pins).filter(([id]) => id !== v.id),
                    ),
                  })
                }
              >
                Conflict · Unpin {v.name}
              </button>
            ))}
            {p.localStays && current.disruptive && (
              <p>
                <strong>Indoor backup</strong> · If conditions prevent going
                out,{" "}
                {
                  [
                    "ask your stay about a local lunch and keep the afternoon flexible.",
                    "plan a slow breakfast and a reading or games break at your stay.",
                    "confirm your onward transport and keep a buffer for road delays.",
                  ][day % 3]
                }
              </p>
            )}
            {!current.stops.length && (
              <p>
                Free time.{" "}
                {p.stops.length
                  ? "No remaining stops fit the schedule or accessibility filters."
                  : "No attraction feed available for this city."}{" "}
                <a href={map("Attractions in " + c.name + ", " + c.country)}>
                  Explore on Maps
                </a>
              </p>
            )}
            {current.stops.map(({ place: v, start, end, travel, rain }, i) => (
              <article key={v.id}>
                {i > 0 && (
                  <small>
                    {v.area
                      ? v.area === "Jibhi"
                        ? "30 min transfer allowance"
                        : "15 min transfer allowance"
                      : travel === null
                        ? "Provisional transfer · route unavailable"
                        : travel + " min transfer"}
                  </small>
                )}
                <strong>
                  {label(start)} – {label(end)}
                </strong>
                <h3>
                  <a
                    href={map(
                      v.name +
                        " " +
                        (v.area || c.name) +
                        " " +
                        (c.district || "") +
                        " " +
                        c.country,
                    )}
                  >
                    {v.name} <ExternalLink />
                  </a>
                </h3>
                <p>
                  {v.note && (
                    <>
                      {v.note}{" "}
                      <a href={v.source} target="_blank" rel="noreferrer">
                        Source ↗
                      </a>
                      <br />
                    </>
                  )}
                  {v.type} · {v.hours || "Check hours"}{" "}
                  {/^w[0-9]+$/.test(v.id) && (
                    <a
                      href={"https://en.wikipedia.org/?curid=" + v.id.slice(1)}
                    >
                      Wikipedia ↗
                    </a>
                  )}{" "}
                  {rain && v.type !== "Museums" && v.type !== "Food"
                    ? "· Precipitation likely. Consider an indoor swap."
                    : ""}
                </p>
                <details>
                  <summary>Why this stop?</summary>
                  <p>
                    {t.pins[v.id] === day ? "Pinned for this day. " : ""}
                    {f.interests.includes(v.type)
                      ? "Matches your interests. "
                      : ""}
                    {rain && v.type === "Museums"
                      ? "Indoor option during likely precipitation. "
                      : ""}
                    {i
                      ? "Fits after the previous visit including a transfer buffer."
                      : "Fits your first available time slot."}{" "}
                    Allow {end - start} minutes. Times are estimates.
                  </p>
                </details>
                <div className="row">
                  <button
                    aria-pressed={t.pins[v.id] === day}
                    onClick={() => {
                      const pins = { ...t.pins };
                      if (v.id in pins) delete pins[v.id];
                      else pins[v.id] = day;
                      edit({ pins });
                    }}
                  >
                    <Pin />
                    {v.id in t.pins ? "Unpin" : "Pin"}
                  </button>
                  <button
                    aria-label="Move earlier"
                    disabled={!i}
                    onClick={() => reorder(i, -1)}
                  >
                    <ArrowUp />
                  </button>
                  <button
                    aria-label="Move later"
                    disabled={i === ids.length - 1}
                    onClick={() => reorder(i, 1)}
                  >
                    <ArrowDown />
                  </button>
                  <button
                    disabled={v.id in t.pins}
                    onClick={() => edit({ omit: [...t.omit, v.id] })}
                  >
                    <Trash2 />
                    Remove
                  </button>
                  <select
                    aria-label="Swap stop"
                    disabled={v.id in t.pins}
                    value=""
                    onChange={(e) => {
                      const next = ids.slice();
                      next[i] = e.target.value;
                      edit({
                        order: { ...t.order, [day]: next },
                        omit: [...t.omit, v.id],
                      });
                    }}
                  >
                    <option value="" disabled>
                      Swap with…
                    </option>
                    {p.stops
                      .filter(
                        (x) =>
                          !used.includes(x.id) &&
                          !(x.id in t.pins) &&
                          !t.omit.includes(x.id) &&
                          (!f.step || x.step),
                      )
                      .map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name} · {x.type}
                        </option>
                      ))}
                  </select>
                </div>
              </article>
            ))}
            <div className="row">
              {t.omit.length > 0 && (
                <button onClick={() => edit({ omit: [] })}>
                  Restore removed stops
                </button>
              )}
              {ai ? (
                <>
                  <button disabled={busy} onClick={() => suggest(-1)}>
                    <Sparkles />
                    Personalize trip
                  </button>
                  <button disabled={busy} onClick={() => suggest(day)}>
                    Replan day
                  </button>
                </>
              ) : (
                <small>Standard planner · AI off</small>
              )}
            </div>
          </section>
        </>
      )}
      {tab === "Conditions" && (
        <section className="panel">
          <h2>Forecast</h2>
          <p>
            <a href={map(c.lat + "," + c.lon)} target="_blank" rel="noreferrer">
              {placeName(c)} · {c.lat.toFixed(4)}, {c.lon.toFixed(4)} ↗
            </a>{" "}
            {level != null ? "· " + level + " m" : ""}
          </p>
          <p>
            Open-Meteo model forecast · {c.zone} · retrieved{" "}
            {new Date(p.checked).toLocaleString()}. Peak hourly precipitation
            probability includes snow. Conditions can differ at nearby passes
            and valleys.
          </p>
          {stale && <strong>Saved forecast. Refresh before using it.</strong>}
          {days.map(({ d, weather: w }) => (
            <p key={d}>
              {date(d)} ·{" "}
              {w
                ? w.low +
                  "–" +
                  w.high +
                  "°C · " +
                  (w.rain ?? "—") +
                  "% precipitation · " +
                  describe(w) +
                  (w.snow != null ? " · " + w.snow + " cm snow" : "") +
                  (w.precip != null
                    ? " · " + w.precip + " mm total precipitation"
                    : "") +
                  " · " +
                  (w.wind ?? "—") +
                  " km/h wind"
                : p.weather
                  ? "Outside forecast window"
                  : "Weather unavailable"}
            </p>
          ))}
          <h2>Official guidance</h2>
          <a href={a?.url || "https://travel.gc.ca/travelling/advisories"}>
            Canada · {a?.label || "Check destination advice"}
          </a>
          <p>
            {a?.date}{" "}
            {a?.regional ? "· Regional exceptions. Check your route." : ""}{" "}
            Advice is current guidance for Canadian travelers. Confirm with your
            government before departure.
          </p>
          <h3>Nearby disaster reports</h3>
          <p>
            {p.alerts?.join(" · ") ||
              (p.alerts
                ? "No feed points within 200 km."
                : "Feed unavailable.")}{" "}
            Proximity alone does not establish impact.{" "}
            <a href="https://www.gdacs.org/">GDACS</a>
          </p>
          <h3>News · past 7 days</h3>
          {p.articles?.length ? (
            p.articles.map((x) => (
              <p key={x.url}>
                <a href={x.url}>{x.title}</a> · {x.domain} · Indexed {x.date} ·
                Unverified
              </p>
            ))
          ) : (
            <p>{p.articles ? "No matching reports." : "Search unavailable."}</p>
          )}
          <a
            href={
              "https://news.google.com/search?q=" +
              encodeURIComponent(
                c.name + " " + c.country + " travel disruption",
              )
            }
          >
            Check recent news
          </a>
          <div className="row">
            <button onClick={() => reminders(t)}>
              Calendar reminders · 72h / 24h
            </button>
          </div>
        </section>
      )}
      {tab === "Stays" && (
        <section className="panel">
          <h2>Find a base</h2>
          <p>
            Listings only. Verify guest reviews, availability and rates
            externally.
          </p>
          {!p.localStays && (
            <select
              aria-label="Hotel search center"
              value={near}
              onChange={(e) => {
                anchor(e.target.value);
                found(undefined);
              }}
            >
              <option value="">City center</option>
              {p.stops
                .filter((v) => used.includes(v.id))
                .map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
            </select>
          )}
          <div className="row">
            {[3, 8].map((k) => (
              <button key={k} disabled={busy} onClick={() => getHotels(k)}>
                Search {k} km
              </button>
            ))}
          </div>
          {hotels && (
            <p>
              {hotels.hotels
                ? hotels.hotels.length + " stays near " + hotels.anchor
                : "Hotel feed unavailable."}
            </p>
          )}
          {shownHotels.map((v) => (
            <article key={v.id}>
              <h3>{v.name}</h3>
              <p>{v.address}</p>
              <div className="row">
                {v.source && (
                  <a href={v.source} target="_blank" rel="noreferrer">
                    {v.id.startsWith("stay") ? "View property" : "Map listing"}{" "}
                    ↗
                  </a>
                )}
                <a
                  href={map(v.name + " " + placeName(c))}
                  target="_blank"
                  rel="noreferrer"
                >
                  Check reviews ↗
                </a>
              </div>
            </article>
          ))}
          {!shownHotels.length && !busy && (
            <p>
              No local listings returned. Check hotels and homestays directly.
            </p>
          )}
          <div className="row">
            <a
              target="_blank"
              rel="noreferrer"
              href={
                "https://www.booking.com/searchresults.html?" +
                new URLSearchParams({
                  ss: placeName(c),
                  group_adults: String(f.party),
                  no_rooms: String(rooms),
                  ...(days.length > 1
                    ? { checkin: p.dates[0], checkout: p.dates.at(-1)! }
                    : {}),
                })
              }
            >
              Check dates on Booking.com ↗
            </a>
          </div>
          <a
            href={map(
              "Hotels near " +
                (p.stops.find((x) => x.id === near)?.name || "") +
                " " +
                c.name +
                " " +
                c.country,
            )}
          >
            Check reviews on Google Maps
          </a>
        </section>
      )}
      {tab === "Budget" && (
        <section className="panel">
          <h2>Trip estimate</h2>
          <p>
            {f.party} travelers · {rooms} rooms · {days.length - 1} nights.{" "}
            {estimated
              ? t.budget
                ? "AI estimates"
                : "Starter allowances"
              : "Enter your own rates"}{" "}
            · No live quotes. Excludes travel to and from {c.name}. Edit any
            amount. Contingency defaults to 10%.
          </p>
          <div className="grid">
            <label>
              Currency
              <select
                value={t.currency}
                onChange={(e) => {
                  if (
                    !Object.keys(t.costs).length ||
                    confirm(
                      "Change currency and clear manual amounts? This does not convert prices.",
                    )
                  )
                    edit({ currency: e.target.value, costs: {} });
                }}
              >
                {["INR", "EUR", "USD", "GBP", "JPY", "CAD", "AUD"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            {categories.map((k, i) => (
              <label key={k}>
                {k}
                <input
                  type="number"
                  min={0}
                  placeholder="Unknown"
                  value={values[i]}
                  onChange={(e) =>
                    edit({
                      costs: {
                        ...t.costs,
                        [k]:
                          e.target.value === ""
                            ? ""
                            : String(Math.max(0, +e.target.value)),
                      },
                    })
                  }
                />
              </label>
            ))}
          </div>
          {total === null ? (
            <p>Enter costs to see your total.</p>
          ) : (
            <>
              <h3>
                {values.some((x, i) => !x && (i !== 0 || days.length > 1))
                  ? "Partial total"
                  : "Estimated total"}{" "}
                · {t.currency} {total.toFixed(2)}
              </h3>
              {(total / f.party).toFixed(2)} per person
            </>
          )}
          {Object.keys(t.costs).length > 0 && (
            <button onClick={() => edit({ costs: {} })}>
              Reset manual amounts
            </button>
          )}
        </section>
      )}
      {tab === "Packing" && (
        <section className="panel">
          <h2>Packing list</h2>
          {Array.from(new Set([...things, ...t.checked])).map((k) => (
            <label className="item" key={k}>
              <input
                type="checkbox"
                checked={t.checked.includes(k)}
                onChange={() =>
                  edit({
                    checked: t.checked.includes(k)
                      ? t.checked.filter((v) => v !== k)
                      : [...t.checked, k],
                  })
                }
              />
              {k}
            </label>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const k = String(
                new FormData(e.currentTarget).get("item"),
              ).trim();
              if (k) edit({ pack: [...t.pack, k] });
              e.currentTarget.reset();
            }}
          >
            <input name="item" placeholder="Add an item" maxLength={70} />
            <button>
              <Plus />
              Add
            </button>
          </form>
        </section>
      )}
      {tab === "Compare" && (
        <section className="panel">
          <h2>Compare windows</h2>
          <div className="row">
            <button
              disabled={busy || shift(p.dates[0], -7) < today(c.zone)}
              onClick={() => refresh(-7)}
            >
              Week before
            </button>
            <button disabled={busy} onClick={() => refresh(7)}>
              Week after
            </button>
            <button onClick={() => run(async () => list(await call("list")))}>
              Load saved trips
            </button>
          </div>
          {[
            p,
            ...compare,
            ...saved.filter((v) => v.id !== t.id).map((v) => v.p),
          ].map((x, i) => (
            <article key={i}>
              <h3>
                {x.c.name} · {date(x.dates[0])}
              </h3>
              {verdict(x)} · {coverage(x)}/{x.dates.length} forecast days ·{" "}
              {coverage(x)
                ? x.weather?.filter(
                    (w) => x.dates.includes(w.date) && w.rain >= 60,
                  ).length + " days with ≥60% precipitation chance"
                : "Weather unknown"}
            </article>
          ))}
        </section>
      )}
      {tab === "Local help" && (
        <section className="panel">
          <h2>Local help</h2>
          {local ? (
            <>
              <p>
                <a href="tel:112">112 · Emergency dispatch</a> ·{" "}
                <a href="https://www.mha.gov.in/sites/default/files/2023-02/SheRakshaSpecialE_07022023.pdf#page=23">
                  Home Affairs
                </a>
              </p>
              <p>
                <a href="tel:1363">1363 · Tourist assistance</a> ·{" "}
                <a href="https://www.tourism.gov.in/">India Tourism</a>
              </p>
              Dial locally in India. Reviewed 25 Dec 2026. Recheck by 25 Mar
              2027.
            </>
          ) : (
            <p>
              Verified local numbers unavailable. Check local authorities and
              your consulate.{" "}
              <a href={a?.url || "https://travel.gc.ca/travelling/advisories"}>
                Destination directory
              </a>
            </p>
          )}
          <p>
            Printed copies can become outdated and remain accessible after
            sign-out.
          </p>
        </section>
      )}
      <p className="fine">
        Weather and geocoding by{" "}
        <a href="https://open-meteo.com/">Open-Meteo</a> · GeoNames · Powered by{" "}
        <a href="https://www.geoapify.com/">Geoapify</a> · ©{" "}
        <a href="https://www.openstreetmap.org/copyright">
          OpenStreetMap contributors
        </a>{" "}
        · GDELT · GDACS
      </p>
    </>
  );
}
