import { distance } from "./places.mjs";
export const shoja = (c) =>
  c.cc === "IN" &&
  /^(shoja|sojha|shojha)$/i.test(c.name) &&
  distance(c, { lat: 31.55895, lon: 77.37532 }) < 2.5;
const tourism =
  "https://hpforest.gov.in/storage/files/1/pdf/Revised%20Master%20Plan%20Report%2017.09.2024.pdf#page=475";
const guide = "https://www.thehosteller.com/blogs/shoja-for-solo-travellers/";
export function villageStops(mode) {
  const list = [
    [
      "Village lanes in Shoja",
      "Heritage",
      75,
      "Start with a slow walk through the village. Check trail conditions with your host before leaving the road.",
      guide,
    ],
    [
      "Waterfall Point, Shoja",
      "Nature",
      120,
      "Allow time to walk out and back. Ask locally about the path and skip it if icy, wet or closed.",
      tourism,
    ],
    [
      "Jaani’s Café",
      "Food",
      75,
      "A break for coffee and a local meal. Check opening hours before setting out.",
      "https://jaaniscafe.com/",
    ],
    [
      "Shoja forest edge",
      "Nature",
      90,
      "A short nature walk on open village paths. Get a local route recommendation from your stay.",
      tourism,
    ],
    [
      "Firgun Hostel and Cafe",
      "Food",
      75,
      "Check visitor access and meal times with the café near the bus stop.",
      "https://www.agoda.com/en-in/firgun-stays-by-honeybees-formerly-rishi-house/hotel/jibhi-in.html",
    ],
    [
      "Jibhi Waterfall",
      "Nature",
      150,
      "A separate road excursion via Jibhi, about 7 km from Shoja. Confirm road and footpath access before leaving.",
      guide,
    ],
    [
      "Jibhi village",
      "Heritage",
      120,
      "Explore the village and stop for lunch. Arrange the return drive to Shoja before departure.",
      guide,
    ],
  ];
  return list
    .slice(0, mode === "drive" ? 7 : 5)
    .map(([name, type, duration, note, source], i) => ({
      id: "shoja" + i,
      name,
      type,
      duration,
      note,
      source,
      area: i > 4 ? "Jibhi" : "Shoja",
      lat: i > 4 ? 31.59 : 31.55895,
      lon: i > 4 ? 77.354 : 77.37532,
      walk: i === 0 || i === 1 || i === 3 || i === 5,
    }));
}
export const villageStays = [
  [
    "The Hosteller Shoja",
    "Hostel · Shoja Valley Road",
    "https://www.thehosteller.com/hostels/the-hosteller-shoja/",
  ],
  [
    "Ailyak Shoja",
    "Rooms and dorms · Shoja",
    "https://jibhi.in/stays/ailyak-shoja",
  ],
  [
    "Venky’s Shoja",
    "Homestay · Shoja village",
    "https://peppystays.com/property/venky-s-shoja-shoja",
  ],
  [
    "Firgun Hostel and Cafe",
    "Hostel · Shoja bus stop",
    "https://www.agoda.com/en-in/firgun-stays-by-honeybees-formerly-rishi-house/hotel/jibhi-in.html",
  ],
].map(([name, address, source], i) => ({
  id: "stay" + i,
  name,
  address,
  source,
}));
export async function mapped(c, stay, radius) {
  const filter = stay
    ? "hotel|hostel|guest_house|apartment|chalet|motel|resort"
    : "attraction|museum|gallery|zoo|aquarium|theme_park";
  const query =
    '[out:json][timeout:5];nwr["tourism"~"^(' +
    filter +
    ')$"]["name"](around:' +
    radius +
    "," +
    c.lat +
    "," +
    c.lon +
    ");out center 60;";
  const r = await fetch(
    "https://overpass-api.de/api/interpreter?data=" + encodeURIComponent(query),
    {
      signal: AbortSignal.timeout(6000),
      redirect: "error",
      headers: {
        "User-Agent":
          "WhereShouldIGo/1.0 (https://github.com/mayanksethi97/whereshouldigo)",
      },
    },
  );
  if (!r.ok) throw Error("Map source unavailable");
  const raw = await r.json();
  const seen = new Set();
  return raw.elements
    .flatMap((x) => {
      const t = x.tags,
        v = x.center || x,
        name = t["name:en"] || t.name;
      if (
        !Number.isFinite(v.lat) ||
        !Number.isFinite(v.lon) ||
        !name ||
        /forest office|inspection hut|police station|under construction|permanently closed/i.test(
          name,
        ) ||
        t.access === "private" ||
        seen.has(name.toLowerCase())
      )
        return [];
      const km = distance(c, v);
      if (km * 1000 > radius) return [];
      seen.add(name.toLowerCase());
      return [
        {
          id: "osm" + x.type + x.id,
          lat: v.lat,
          lon: v.lon,
          name,
          type: stay
            ? "Hotel"
            : /museum|gallery|aquarium/.test(t.tourism)
              ? "Museums"
              : "Heritage",
          hours: t.opening_hours,
          km,
          address:
            t.tourism.replaceAll("_", " ") +
            " · " +
            km.toFixed(1) +
            " km straight line",
          source: "https://www.openstreetmap.org/" + x.type + "/" + x.id,
        },
      ];
    })
    .sort((a, b) => a.km - b.km)
    .slice(0, 20);
}
export function combine(first, extra) {
  const out = [...first];
  for (const x of extra) {
    if (
      out.some(
        (y) =>
          y.name.toLowerCase() === x.name.toLowerCase() ||
          distance(x, y) < 0.05 ||
          (/ailyak/i.test(y.name) && /ailyak/i.test(x.name)),
      )
    )
      continue;
    out.push(x);
  }
  return out;
}
