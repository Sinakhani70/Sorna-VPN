// The control plane accepts only /^[a-z_][a-z0-9_-]{0,31}$/ for SSH usernames.
// A default derived from the account name must stay inside that limit and stay unique
// even when the name has no Latin letters or digits (for example a Persian name).
export function defaultSshUsername(name: string, randomHex: () => string = () => Math.random().toString(16).slice(2, 8)): string {
  const base = String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20);
  const suffix = base || randomHex().replace(/[^a-f0-9]/g, '').padEnd(6, '0').slice(0, 6);
  return `usr_${suffix}`;
}
