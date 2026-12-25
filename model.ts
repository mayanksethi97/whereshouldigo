import { DateTime } from "luxon";
export type City = {
  id: number;
  name: string;
  country: string;
  region: string;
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
};
export type Weather = {
  date: string;
  low: number;
  high: number;
  rain: number;
  wind: number;
  hours: number[];
};
export type Plan = {
  c: City;
  dates: string[];
  stops: Place[];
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
    const target = f.pace === "Relaxed" ? 2 : f.pace === "Busy" ? 5 : 3;
    for (let j = 0; j < target; j++) {
      const last = stops.at(-1)?.place;
      const options = p.stops
        .flatMap((v, k) => {
          if (
            seen.has(v.id) ||
            (f.step && !v.step) ||
            (v.id in t.pins && t.pins[v.id] !== i)
          )
            return [];
          const dist = last ? km(last, v) : 0,
            travel = last ? (p.times?.[p.stops.indexOf(last)]?.[k] ?? null) : 0;
          const move =
            travel ?? Math.ceil(dist * (f.mode === "walk" ? 18 : 5) + 10);
          const duration =
            v.type === "Museums" ? 90 : v.type === "Nature" ? 45 : 60;
          let start = now + move;
          const eat = !lunch && now < 840 && start + duration > 780;
          if (eat) start = Math.max(780, start) + 60;
          if (
            start + duration > end ||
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
    return { d, weather, stops, conflicts, lunch };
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
