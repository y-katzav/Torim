// Optional allow-list for Tranzila notify source IPs (TRANZILA_NOTIFY_IPS).
// Supports exact IPv4/IPv6 and IPv4 CIDR. Empty list = allow all (default,
// because Tranzila does not publish a stable IP list; ask them for theirs).

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const v = Number(p);
    if (v > 255) return null;
    n = n * 256 + v;
  }
  return n >>> 0;
}

export function parseAllowList(raw: string | undefined): string[] {
  return (raw ?? '').split(',').map((s) => s.trim()).filter(Boolean);
}

export function ipAllowed(ip: string | null, allowList: string[]): boolean {
  if (allowList.length === 0) return true;
  if (!ip) return false;
  const clean = ip.trim().toLowerCase().replace(/^::ffff:/, '');
  for (const entryRaw of allowList) {
    const entry = entryRaw.toLowerCase();
    if (entry === clean) return true;
    const cidr = /^(\d+\.\d+\.\d+\.\d+)\/(\d{1,2})$/.exec(entry);
    if (cidr) {
      const base = ipv4ToInt(cidr[1]);
      const addr = ipv4ToInt(clean);
      const bits = Number(cidr[2]);
      if (base === null || addr === null || bits > 32) continue;
      if (bits === 0) return true;
      const mask = (0xffffffff << (32 - bits)) >>> 0;
      if ((base & mask) === (addr & mask)) return true;
    }
  }
  return false;
}
