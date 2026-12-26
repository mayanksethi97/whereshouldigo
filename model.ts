import { DateTime } from "luxon";
export type City = {
  id: number;
  name: string;
  country: string;
  region: string;
  district?: string;
  subdistrict?: string;
  elevation?: number;
  zone: string;
  lat: number;
  lon: number;
  cc: string;
};
export type Place = {
  id: string;
  name: string;
  type: string;
  lat: number;
  lon: number;
  hours?: string;
  address?: string;
  step?: boolean;
  discovered?: boolean;
  area?: string;
  duration?: number;
  note?: string;
  source?: string;
  walk?: boolean;
};
export type Weather = {
  date: string;
  low: number;
  elevation?: number;
  precip?: number;
  snow?: number;
  code?: number;
  high: number;
  rain: number;
  wind: number;
  hours: number[];
};
export type Plan = {
  c: City;
  dates: string[];
  stops: Place[];
  localStays?: Place[];
  times: (number | null)[][] | null;
  weather: Weather[] | null;
  advice: null | {
    url: string;
    label: string;
    regional: boolean;
    stale: boolean;
    level: number;
    date: string;
  };
  articles:
    { url: string; title: string; date: string; domain: string }[] | null;
  alerts: string[] | null;
  checked: string;
  payload?: unknown;
  sig?: string;
};
export type Pref = {
  pace: string;
  mode: string;
  interests: string[];
  party: number;
  arrival: string;
  departure: string;
  step: boolean;
  indoor: boolean;
};
export type Trip = {
  id?: string;
  p: Plan;
  f: Pref;
  pins: Record<string, number>;
  omit: string[];
  order: Record<number, string[]>;
  pack: string[];
  checked: string[];
  costs: Record<string, string>;
  currency: string;
  budget?: number[];
  usage?: { prompt_tokens: number; completion_tokens: number };
  aiNotice?: string;
};
export const date = (d: string) => DateTime.fromISO(d).toFormat("ccc, d LLL");
export const shift = (d: string, n: number) =>
  DateTime.fromISO(d).plus({ days: n }).toISODate()!;
export const today = (zone?: string) =>
  DateTime.now()
    .setZone(zone || "local")
    .toISODate()!;
export const countDays = (a: string, b: string) =>
  Math.round(DateTime.fromISO(b).diff(DateTime.fromISO(a), "days").days) + 1;
export const label = (t: number) =>
  String(Math.floor(t / 60)).padStart(2, "0") +
  ":" +
  String(t % 60).padStart(2, "0");
function minutes(s: string) {
  const [h, m] = s.split(":").map(Number);
  return h * 60 + m;
}
function km(a: Place, b: Place) {
  return Math.hypot(
    (a.lat - b.lat) * 111,
    (a.lon - b.lon) * 111 * Math.cos((a.lat * Math.PI) / 180),
  );
}
export function verdict(p: Plan) {
  const a = p.advice;
  if (Date.now() - Date.parse(p.checked) > 3600000 || a?.stale)
    return "Recheck current guidance";
  if (a?.level === 3 && !a.regional) return "Canada advises avoiding travel";
  if (a?.level === 2 && !a.regional)
    return "Consider postponing leisure travel";
  if (a?.level || a?.regional || p.alerts?.length || p.articles?.length)
    return "Review before booking";
  return "Local guidance incomplete";
}
export function schedule(t: Trip) {
  const { p, f } = t,
    seen = new Set(t.omit);
  const village = !!p.localStays;
  const disruptive = (w?: Weather) =>
    (w?.snow ?? 0) > 0 || (w?.rain ?? 0) >= 70 || (w?.code ?? 0) >= 95;
  const risk = (date: string) => {
    const w = p.weather?.find((x) => x.date === date);
    return w ? (w.snow || 0) * 100 + (w.rain ?? 50) : 80;
  };
  const excursion =
    village && f.mode === "drive" && p.dates.length > 1
      ? p.dates
          .map((d, i) => ({
            i,
            score: risk(d) + (i === 0 || i === p.dates.length - 1 ? 10 : 0),
          }))
          .filter(
            (x) => !disruptive(p.weather?.find((w) => w.date === p.dates[x.i])),
          )
          .sort((a, b) => a.score - b.score)[0]?.i
      : undefined;
  return p.dates.map((d, i) => {
    const weather = p.weather?.find((x) => x.date === d);
    const stops: {
      place: Place;
      start: number;
      end: number;
      travel: number | null;
      rain: boolean;
    }[] = [];
    const end =
      i === p.dates.length - 1 ? Math.min(1080, minutes(f.departure)) : 1080;
    let now = i === 0 ? Math.max(540, minutes(f.arrival)) : 540,
      lunch = false;
    const priority = t.order[i] || t.order[-1] || [];
    const localDay = village && excursion !== i;
    const remaining = p.stops.filter(
      (x) => !seen.has(x.id) && (!village || x.area === "Shoja"),
    ).length;
    const localDays =
      p.dates.length - i - (excursion !== undefined && excursion > i ? 1 : 0);
    const limit = f.pace === "Relaxed" ? 2 : f.pace === "Busy" ? 5 : 3;
    const target = Math.min(
      limit,
      Math.max(
        Object.values(t.pins).filter((d) => d === i).length,
        localDay
          ? Math.ceil(remaining / localDays)
          : village
            ? 2
            : Math.ceil(remaining / (p.dates.length - i)),
      ),
    );
    for (let j = 0; j < target; j++) {
      const last = stops.at(-1)?.place;
      const options = p.stops
        .flatMap((v, k) => {
          if (
            (village && (v.area === "Jibhi") !== (excursion === i)) ||
            (v.walk && disruptive(weather)) ||
            (village &&
              v.type === "Food" &&
              stops.some((x) => x.place.type === "Food") &&
              t.pins[v.id] !== i) ||
            seen.has(v.id) ||
            (f.step && !v.step) ||
            (v.id in t.pins && t.pins[v.id] !== i)
          )
            return [];
          const dist = last ? km(last, v) : 0,
            travel = last ? (p.times?.[p.stops.indexOf(last)]?.[k] ?? null) : 0;
          const move = village
            ? last
              ? localDay
                ? 15
                : 30
              : localDay
                ? 0
                : 50
            : (travel ?? Math.ceil(dist * (f.mode === "walk" ? 18 : 5) + 10));
          const duration =
            v.duration ??
            (v.type === "Museums" ? 90 : v.type === "Nature" ? 45 : 60);
          let start = now + move;
          const eat = !lunch && now < 840 && start + duration > 780;
          if (eat) start = Math.max(780, start) + 60;
          if (
            start + duration + (v.area === "Jibhi" ? 50 : 0) > end ||
            !fits(v.hours, d, start, start + duration)
          )
            return [];
          const rain = !!weather?.hours
            .slice(Math.floor(start / 60), Math.ceil((start + duration) / 60))
            .some((x) => x >= 60);
          const index = priority.indexOf(v.id);
          const score =
            (t.pins[v.id] === i ? 10000 : 0) +
            (index >= 0
              ? t.order[i]
                ? 5000 - index * 100
                : 8 - index * 0.22
              : 0) +
            (v.walk && (rain || start >= 840) ? -10 : 0) +
            (f.interests.includes(v.type) ? 3 : 0) +
            ((rain || f.indoor) && v.type === "Museums" ? 4 : 0) -
            (last?.type === v.type ? 1 : 0) -
            move / 16;
          return [
            {
              place: v,
              start,
              end: start + duration,
              travel,
              score,
              eat,
              rain,
            },
          ];
        })
        .sort((a, b) => b.score - a.score);
      const pick = options[0];
      if (!pick) break;
      stops.push(pick);
      seen.add(pick.place.id);
      now = pick.end + 15;
      lunch ||= pick.eat;
    }
    const conflicts = p.stops.filter(
      (v) => t.pins[v.id] === i && !stops.some((s) => s.place.id === v.id),
    );
    return {
      d,
      weather,
      stops,
      conflicts,
      lunch,
      disruptive: disruptive(weather),
    };
  });
}

// Only interpret unambiguous weekly OSM schedules. Retain the visible
// hours warning for public holidays, seasonal schedules and unknown rules.
export function fits(
  hours: string | undefined,
  day: string,
  start: number,
  end: number,
) {
  if (!hours || hours === "24/7") return true;
  const names = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
  const wd = DateTime.fromISO(day).weekday - 1;
  let fits = false;
  for (const rule of hours.split(";")) {
    const parts = rule
      .trim()
      .match(
        /^(?:([A-Z][a-z])(?:-([A-Z][a-z]))?\s+)?(off|closed|\d\d:\d\d-\d\d:\d\d)$/,
      );
    if (!parts) return true;
    const [, first, last, window] = parts;
    const a = names.indexOf(first),
      b = names.indexOf(last || first);
    if (first && (a < 0 || b < 0)) return true;
    if (first && (wd - a + 7) % 7 > (b - a + 7) % 7) continue;
    if (window === "off" || window === "closed") return false;
    const [open, close] = window.split("-").map(minutes);
    if (close < open) return true;
    if (start >= open && end <= close) fits = true;
  }
  return fits;
}

export const categories = [
  "Lodging / night",
  "Meals / person / day",
  "Transport total",
  "Admission total",
  "Contingency",
];
export function estimate(t: Trip) {
  const nights = t.p.dates.length - 1,
    group = t.f.party,
    rooms = Math.ceil(group / 2),
    days = nights + 1;
  const india = t.p.c.cc === "IN",
    village = !!t.p.localStays;
  const unit =
    t.currency === (india ? "INR" : "USD")
      ? (t.budget ??
        (india
          ? [village ? 2200 : 2500, 800, t.f.mode === "walk" ? 150 : 1600, 150]
          : [90, 35, t.f.mode === "walk" ? 6 : 38, 12]))
      : null;
  const suggestions = unit
    ? [
        rooms * unit[0],
        unit[1],
        days * Math.ceil(group / 4) * unit[2],
        days * group * unit[3],
      ]
    : [];
  const values = categories.map((k, i) =>
    t.costs[k] !== undefined ? t.costs[k] : (suggestions[i]?.toString() ?? ""),
  );
  const subtotal = values
    .slice(0, 4)
    .reduce((v, k, i) => v + Number(k) * [nights, days * group, 1, 1][i], 0);
  if (unit && t.costs[categories[4]] === undefined)
    values[4] = String(Math.ceil(subtotal * 0.1));
  return {
    rooms,
    values,
    estimated: !!unit,
    total: values.some((v, i) => v !== "" && (i !== 0 || nights > 0))
      ? subtotal + Number(values[4])
      : null,
  };
}
export function describe(w: Weather) {
  const n = w.code ?? -1;
  return n === 0
    ? "Clear"
    : n >= 1 && n <= 3
      ? "Cloud cover"
      : n === 45 || n === 48
        ? "Fog"
        : n >= 95
          ? "Thunderstorms"
          : (n >= 71 && n <= 77) || n === 85 || n === 86
            ? "Snow"
            : n >= 51 && n <= 57
              ? "Drizzle"
              : n >= 61 && n <= 82
                ? "Rain"
                : "";
}
export function placeName(c: Partial<City>) {
  return [c.name, c.district, c.region, c.country].filter(Boolean).join(", ");
}
