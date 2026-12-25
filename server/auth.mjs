export function role(email, env) {
  const owner = env.OWNER_EMAIL?.trim().toLowerCase(),
    guests = JSON.parse(env.GUEST_EMAILS_JSON || "[]");
  const valid = (x) =>
    typeof x === "string" && /^[^\s@*]+@[^\s@*]+\.[^\s@*]+$/.test(x);
  if (
    !valid(owner) ||
    !Array.isArray(guests) ||
    !guests.every(valid) ||
    !valid(email)
  )
    return null;
  const key = email.toLowerCase();
  return key === owner
    ? "owner"
    : guests.some((x) => x.toLowerCase() === key)
      ? "guest"
      : null;
}
