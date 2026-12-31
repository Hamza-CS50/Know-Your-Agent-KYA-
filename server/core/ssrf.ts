import dns from 'node:dns/promises';
import net from 'node:net';

function isPrivateOrBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // Link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // Multicast/reserved
  return false;
}

function isPrivateOrBlockedIp(ip: string): boolean {
  const ver = net.isIP(ip);
  if (ver === 4) return isPrivateOrBlockedIpv4(ip);
  if (ver === 6) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) return true;
    const v4Mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (v4Mapped) return isPrivateOrBlockedIpv4(v4Mapped[1]);
    return false;
  }
  return true;
}

export async function assertSafeWebhookUrl(
  rawUrl: string,
  options: { allowHttp?: boolean; skipDnsResolution?: boolean } = {},
): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Webhook URL is not a valid URL.');
  }

  if (parsed.protocol !== 'https:' && !(options.allowHttp && parsed.protocol === 'http:')) {
    throw new Error('Webhook URL must use HTTPS.');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw new Error('Webhook URL cannot target loopback or internal hostnames.');
  }

  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrBlockedIp(hostname)) {
      throw new Error('Webhook URL cannot target private or link-local IP addresses.');
    }
    return parsed;
  }

  if (!options.skipDnsResolution) {
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    if (records.length === 0) {
      throw new Error('Webhook hostname did not resolve.');
    }
    for (const rec of records) {
      if (isPrivateOrBlockedIp(rec.address)) {
        throw new Error('Webhook hostname resolves to a blocked private or link-local IP address.');
      }
    }
  }

  return parsed;
}
