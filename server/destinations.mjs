import { countries } from "countries-list";
import tz from "tz-lookup";
import { z } from "zod";
const norm = (x) =>
  x.normalize("NFKD").replace(/\p{M}/gu, "").trim().toLowerCase();
const names = new Map([
  ["uk", "GB"],
  ["usa", "US"],
  ["united states of america", "US"],
  ["uae", "AE"],
]);
for (const [cc, x] of Object.entries(countries)) {
  for (const v of [cc, x.name, x.native]) names.set(norm(v), cc);
}
export function splitQuery(q) {
  const [name, ...tail] = q
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  const cc = tail.length ? names.get(norm(tail.at(-1))) : undefined;
  if (cc) tail.pop();
  return { name: name || "", cc, terms: tail.map(norm) };
}
export function matches(row, { cc, terms }) {
  return (
    (!cc || row.cc === cc) &&
    terms.every((t) =>
      [row.region, row.district, row.subdistrict, row.country, row.cc]
        .filter(Boolean)
        .some((x) => norm(x).includes(t)),
    )
  );
}
export const destination = z.union([
  z
    .number()
    .int()
    .min(-3)
    .max(2147483647)
    .refine((x) => x !== 0),
  z.object({
    name: z
      .string()
      .trim()
      .min(1)
      .max(90)
      .regex(/^[\p{L}\p{M}\p{N} .'’()‐–-]+$/u),
    cc: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .refine((v) => Object.hasOwn(countries, v)),
    lat: z.number().min(-90).max(90),
    lon: z.number().min(-180).max(180),
  }),
]);
export function custom(input) {
  const { name, cc, lat, lon } = destination.options[1].parse(input);
  return {
    name,
    cc,
    lat,
    lon,
    id: 0,
    country: countries[cc].name,
    region: "",
    zone: tz(lat, lon),
  };
}
