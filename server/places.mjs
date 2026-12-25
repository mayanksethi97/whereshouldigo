// Approximate map anchors. Opening hours and availability must be checked separately.
export const guide = {
  Jaipur: [
    ["Hawa Mahal", 26.924, 75.826, "Heritage"],
    ["City Palace", 26.926, 75.823, "Heritage"],
    ["Jantar Mantar", 26.925, 75.825, "Heritage"],
    ["Albert Hall Museum", 26.911, 75.819, "Museums"],
    ["Ram Niwas Garden", 26.914, 75.82, "Nature"],
    ["Johari Bazaar", 26.92, 75.826, "Markets"],
    ["Amber Fort", 26.986, 75.851, "Heritage"],
    ["Jal Mahal viewpoint", 26.953, 75.845, "Nature"],
    ["Bapu Bazaar", 26.917, 75.823, "Markets"],
    ["Anokhi Museum", 26.993, 75.851, "Museums"],
    ["Masala Chowk", 26.91, 75.818, "Food"],
  ],
  Udaipur: [
    ["City Palace", 24.576, 73.683, "Heritage"],
    ["Jagdish Temple", 24.58, 73.684, "Heritage"],
    ["Gangaur Ghat", 24.58, 73.681, "Nature"],
    ["Bagore Ki Haveli", 24.58, 73.682, "Museums"],
    ["Saheliyon Ki Bari", 24.602, 73.686, "Nature"],
    ["Fateh Sagar Lake", 24.602, 73.675, "Nature"],
    ["Hathi Pol Bazaar", 24.589, 73.687, "Markets"],
    ["Gulab Bagh", 24.571, 73.692, "Nature"],
    ["Vintage Car Museum", 24.575, 73.694, "Museums"],
  ],
  Panaji: [
    ["Fontainhas", 15.495, 73.832, "Heritage"],
    ["Goa State Museum", 15.5, 73.829, "Museums"],
    [
      "Our Lady of the Immaculate Conception Church",
      15.498,
      73.829,
      "Heritage",
    ],
    ["Miramar Beach", 15.483, 73.807, "Nature"],
    ["Panaji Market", 15.5, 73.822, "Markets"],
    ["Campal Gardens", 15.495, 73.814, "Nature"],
    ["Dona Paula viewpoint", 15.455, 73.801, "Nature"],
  ],
};
export const pilots = [
  ["Jaipur", "Rajasthan", 26.92, 75.79],
  ["Udaipur", "Rajasthan", 24.58, 73.68],
  ["Panaji", "Goa", 15.49, 73.83],
].map(([name, region, lat, lon], i) => ({
  name,
  region,
  lat,
  lon,
  id: -1 - i,
  country: "India",
  cc: "IN",
  zone: "Asia/Kolkata",
}));
export function distance(a, b) {
  return (
    6371 *
    2 *
    Math.asin(
      Math.min(
        1,
        Math.hypot(
          Math.sin(((a.lat - b.lat) * Math.PI) / 360),
          Math.sqrt(
            Math.cos((a.lat * Math.PI) / 180) *
              Math.cos((b.lat * Math.PI) / 180),
          ) * Math.sin(((a.lon - b.lon) * Math.PI) / 360),
        ),
      ),
    )
  );
}
export function curated(c) {
  // Keep the standard city-break route in town. Nearby mountain treks need separate planning.
  if (
    c.cc === "IN" &&
    c.name.toLowerCase() === "manali" &&
    distance(c, { lat: 32.2574, lon: 77.17481 }) < 5
  ) {
    return [
      ["Hidimba Devi Temple", 32.2484, 77.1801, "Heritage"],
      ["Museum of Himachal Culture and Folk Art", 32.2475, 77.1806, "Museums"],
      ["Old Manali market", 32.2561, 77.1769, "Markets"],
      ["Manu Temple", 32.2594, 77.1753, "Heritage"],
      ["Manali Club House", 32.2544, 77.1814, "Heritage"],
      ["Manali Nature Park", 32.248, 77.187, "Nature"],
      ["Himalayan Nyingmapa Buddhist Monastery", 32.2421, 77.1877, "Heritage"],
      ["Van Vihar", 32.241, 77.189, "Nature"],
      ["Mall Road, Manali", 32.243, 77.189, "Markets"],
      ["Vashisht Temple", 32.265, 77.194, "Heritage"],
    ].map(([name, lat, lon, type], i) => ({
      id: "manali" + i,
      name,
      lat,
      lon,
      type,
    }));
  }
  const p = pilots.find((x) => x.name === c.name && distance(x, c) < 15);
  return p
    ? guide[p.name].map(([name, lat, lon, type], i) => ({
        name,
        lat,
        lon,
        type,
        id: "local" + i,
      }))
    : [];
}
