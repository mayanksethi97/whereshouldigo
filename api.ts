import type { Trip } from "./model";
export const sample =
  import.meta.env.DEV &&
  location.hostname === "127.0.0.1" &&
  location.search === "?sample";
let principal = "";
let saved: Trip[] = [];
export async function call(action: string, body: Record<string, unknown> = {}) {
  if (sample) {
    if (action === "me")
      return { email: "Local preview", owner: true, ai: false };
    if (action === "list") return structuredClone(saved);
    if (action === "save") {
      const id = String(body.id || crypto.randomUUID());
      saved = [
        { ...structuredClone(body.trip as Trip), id },
        ...saved.filter((x) => x.id !== id),
      ];
      return { id };
    }
    if (action === "delete") {
      saved = saved.filter((x) => x.id !== body.id);
      return {};
    }
    if (action === "usage")
      return {
        s: { max_calls: 20, max_neurons: 3000, paused: true },
        calls: [],
        spent: 0,
        total: 0,
        ai: false,
      };
    if (action === "hotels") return { hotels: null };
    if (!["cities", "plan"].includes(action))
      throw Error("Disabled in local preview");
  }
  const r = await fetch(
    sample ? "/sample-data" : "/.netlify/functions/travel",
    {
      method: "POST",
      headers: { "content-type": "application/json", "x-trip": "1" },
      body: JSON.stringify({ action, ...body, principal }),
    },
  );
  if (r.status === 401 && action !== "login")
    window.dispatchEvent(new Event("expired"));
  const d = await r
    .json()
    .catch(() => ({ error: "Sign in requires the configured Netlify site." }));
  if (!r.ok || d?.error) throw Error(d.error || "Unavailable");
  if (action === "me") {
    if (principal && principal !== d.uid) {
      location.reload();
      throw Error("Session changed");
    }
    principal = d.uid;
  }
  if (action === "logout") principal = "";
  return d;
}
