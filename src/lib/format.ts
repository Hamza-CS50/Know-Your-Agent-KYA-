export function formatStatusLabel(status: string): string {
  const map: Record<string, string> = {
    draft: 'Draft',
    active: 'Active',
    pending: 'Pending',
    failed: 'Failed',
    intact: 'Intact',
    pending_verification: 'Pending Verification',
    under_review: 'Under Review',
    verified: 'Verified',
    verified_with_restrictions: 'Verified w/ Restrictions',
    rejected: 'Rejected',
    suspended: 'Suspended',
    expired: 'Expired',
    revoked: 'Revoked',
    not_found: 'Not Found',
  };
  return map[status] ?? status.replace(/_/g, ' ');
}

export function formatRiskLabel(risk: string): string {
  const map: Record<string, string> = {
    low: 'Low',
    moderate: 'Moderate',
    high: 'High',
    critical: 'Critical',
  };
  return map[risk] ?? risk;
}

export function formatRoleLabel(role: string): string {
  const map: Record<string, string> = {
    owner: 'Owner',
    admin: 'Admin',
    security_officer: 'Security Officer',
    developer: 'Developer',
    integrator: 'Integrator',
    viewer: 'Viewer',
  };
  return map[role] ?? role;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function shortenHash(hash: string | null | undefined, start = 10, end = 6): string {
  if (!hash) return '—';
  if (hash.length <= start + end + 3) return hash;
  return `${hash.slice(0, start)}…${hash.slice(-end)}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
