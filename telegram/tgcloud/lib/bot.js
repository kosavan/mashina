import { api, cache } from "sdk";

// Only the public username is cached. Losing the cache is harmless.
export async function botUsername() {
  const key = "mashina:bot-username";
  const cached = await cache.get(key).catch(() => null);
  if (cached) return cached;
  const { username } = await api.getMe();
  await cache.set(key, username, { ttl: 900 }).catch(() => {});
  return username;
}
