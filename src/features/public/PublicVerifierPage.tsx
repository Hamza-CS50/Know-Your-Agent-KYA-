import React, { useEffect, useState } from 'react';
import { ArrowLeft, Search, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { PublicCredentialLookup, VerificationResult } from '../../api/types';
import { formatDateTime, shortenHash } from '../../lib/format';
import { BrandMark } from '../../components/ui/BrandMark';
import { Button } from '../../components/ui/Button';
import { CodeBlock } from '../../components/ui/CodeBlock';
import { RiskIndicator, StatusIndicator, VerifyMark } from '../../components/ui/StatusIndicators';
import { InlineAlert, KeyValueGrid, SectionSurface } from '../../components/ui/Surface';

const CHECK_LABELS: Array<{ key: keyof VerificationResult['checks']; label: string }> = [
  { key: 'issuerAuthenticity', label: 'Issuer authenticity' },
  { key: 'signatureIntegrity', label: 'Ed25519 signature integrity' },
  { key: 'notExpired', label: 'Within validity window' },
  { key: 'notRevoked', label: 'Not revoked' },
  { key: 'agentIdentifierMatches', label: 'Agent identifier binding' },
  { key: 'credentialVersionMatches', label: 'Credential version match' },
];

export function PublicVerifierPage({
  initialCredentialId,
  onNavigate,
  isAuthenticated,
}: {
  initialCredentialId?: string;
  onNavigate: (path: string) => void;
  isAuthenticated: boolean;
}) {
  const [mode, setMode] = useState<'id' | 'jws'>('id');
  const [credInput, setCredInput] = useState(initialCredentialId ?? '');
  const [jwsInput, setJwsInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [lookup, setLookup] = useState<PublicCredentialLookup | null>(null);
  const [jwsResult, setJwsResult] = useState<VerificationResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runIdLookup = async (id: string) => {
    const clean = id.trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    setJwsResult(null);
    try {
      const res = await fetch(`/api/v1/public/credentials/${encodeURIComponent(clean)}`);
      const data = (await res.json()) as PublicCredentialLookup;
      setLookup(data);
    } catch {
      setError('Unable to reach public verification endpoint.');
      setLookup(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialCredentialId) {
      setCredInput(initialCredentialId);
      void runIdLookup(initialCredentialId);
    }
  }, [initialCredentialId]);

  const onSubmitId = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = credInput.trim();
    if (!clean) return;
    onNavigate(`/verify/${encodeURIComponent(clean)}`);
    void runIdLookup(clean);
  };

  const onSubmitJws = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = jwsInput.trim();
    if (clean.length < 20) {
      setError('Paste a full compact Ed25519 JWS token.');
      return;
    }
    setLoading(true);
    setError(null);
    setLookup(null);
    try {
      const res = await fetch('/api/v1/integrations/verify-jws', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jwsToken: clean }),
      });
      const data = (await res.json()) as VerificationResult;
      setJwsResult(data);
    } catch {
      setError('Unable to verify JWS token.');
      setJwsResult(null);
    } finally {
      setLoading(false);
    }
  };

  const verification = mode === 'id' ? lookup?.verification ?? null : jwsResult;
  const passedCount = verification
    ? CHECK_LABELS.filter((c) => verification.checks[c.key]).length
    : 0;

  return (
    <div className="min-h-screen bg-[#0A0B0E] text-[#ECEEF2] flex flex-col">
      <header className="h-14 border-b border-white/[0.07] bg-[#0A0B0E]">
        <div className="max-w-4xl mx-auto h-full px-5 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="flex items-center gap-2.5 cursor-pointer"
          >
            <BrandMark size={20} />
            <span className="font-display text-sm font-bold">KYA</span>
            <span className="text-[#3C4250]">/</span>
            <span className="text-xs text-[#9BA3B4]">Public Verifier</span>
          </button>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="xs"
              icon={<ArrowLeft className="w-3 h-3" />}
              onClick={() => onNavigate('/')}
            >
              Home
            </Button>
            <Button
              variant="secondary"
              size="xs"
              onClick={() => onNavigate(isAuthenticated ? '/dashboard' : '/login')}
            >
              {isAuthenticated ? 'Console' : 'Sign In'}
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-5 py-10 space-y-6">
        <div className="space-y-1.5">
          <div className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#7AA2F7]">
            Cryptographic Verification
          </div>
          <h1 className="text-2xl font-semibold text-[#ECEEF2] tracking-[-0.025em]">
            Verify an AI Agent Credential
          </h1>
          <p className="text-[13px] text-[#9BA3B4]">
            Executes a live 6-point check against issuer Ed25519 keys, validity window, and revocation state.
          </p>
        </div>

        <SectionSurface>
          <div className="space-y-4">
            <div className="inline-flex p-0.5 rounded-md bg-[#0A0B0E] border border-white/[0.08]">
              <button
                type="button"
                onClick={() => setMode('id')}
                className={`px-3 py-1 text-xs font-medium rounded-[5px] cursor-pointer ${
                  mode === 'id' ? 'bg-white/[0.1] text-[#ECEEF2]' : 'text-[#6C7486] hover:text-[#9BA3B4]'
                }`}
              >
                Lookup by Credential ID
              </button>
              <button
                type="button"
                onClick={() => setMode('jws')}
                className={`px-3 py-1 text-xs font-medium rounded-[5px] cursor-pointer ${
                  mode === 'jws' ? 'bg-white/[0.1] text-[#ECEEF2]' : 'text-[#6C7486] hover:text-[#9BA3B4]'
                }`}
              >
                Verify Raw Ed25519 JWS
              </button>
            </div>

            {mode === 'id' ? (
              <form onSubmit={onSubmitId} className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#6C7486] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    className="kya-input h-9 pl-9 font-mono text-xs"
                    placeholder="kya_cred_..."
                    value={credInput}
                    onChange={(e) => setCredInput(e.target.value)}
                  />
                </div>
                <Button type="submit" variant="primary" size="md" loading={loading}>
                  Run Verification
                </Button>
              </form>
            ) : (
              <form onSubmit={onSubmitJws} className="space-y-3">
                <textarea
                  rows={4}
                  className="kya-input font-mono text-xs"
                  placeholder="eyJhbGciOiJFZERTQSIsInR5cCI6Imt5YSt2YyIs..."
                  value={jwsInput}
                  onChange={(e) => setJwsInput(e.target.value)}
                />
                <Button type="submit" variant="primary" size="sm" loading={loading}>
                  Verify Signature
                </Button>
              </form>
            )}
          </div>
        </SectionSurface>

        {error && <InlineAlert tone="error">{error}</InlineAlert>}

        {verification && (
          <div className="space-y-5">
            {/* Verdict Banner */}
            <div
              className={`p-5 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                verification.trusted
                  ? 'bg-[#2FBE7A]/[0.06] border-[#2FBE7A]/30'
                  : 'bg-[#E35656]/[0.07] border-[#E35656]/30'
              }`}
            >
              <div className="flex items-start gap-3">
                {verification.trusted ? (
                  <ShieldCheck className="w-5 h-5 text-[#2FBE7A] shrink-0 mt-0.5" />
                ) : (
                  <ShieldAlert className="w-5 h-5 text-[#E35656] shrink-0 mt-0.5" />
                )}
                <div>
                  <h2 className="text-base font-semibold text-[#ECEEF2]">
                    {verification.trusted ? 'Credential Trusted' : 'Verification Failed'}
                  </h2>
                  <p className="text-xs text-[#C9D1DE] mt-0.5">
                    {verification.agentName
                      ? `${verification.agentName} (${verification.kyaAgentId ?? '—'})`
                      : `Effective status: ${verification.effectiveStatus}`}
                  </p>
                </div>
              </div>
              <div className="font-mono text-sm font-semibold tabular-nums text-[#ECEEF2] shrink-0">
                {passedCount} / 6 checks passed
              </div>
            </div>

            {verification.failureReasons.length > 0 && (
              <InlineAlert tone="error">
                <ul className="list-disc pl-4 space-y-1">
                  {verification.failureReasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </InlineAlert>
            )}

            {/* 6-Point Checklist */}
            <SectionSurface title="6-Point Cryptographic Verification Checklist" noPadding>
              <ul className="divide-y divide-white/[0.06]">
                {CHECK_LABELS.map((item) => {
                  const ok = verification.checks[item.key];
                  return (
                    <li key={item.key} className="px-4 py-3 flex items-center justify-between gap-3">
                      <span className="text-[13px] text-[#ECEEF2]">{item.label}</span>
                      <span className="inline-flex items-center gap-2 text-xs">
                        <span className={ok ? 'text-[#5FD99D]' : 'text-[#F08080]'}>
                          {ok ? 'Pass' : 'Fail'}
                        </span>
                        <VerifyMark ok={ok} />
                      </span>
                    </li>
                  );
                })}
              </ul>
            </SectionSurface>

            {/* Metadata */}
            {lookup?.credential && (
              <SectionSurface title="Issued Credential Record">
                <div className="space-y-4">
                  <KeyValueGrid
                    columns={3}
                    items={[
                      { label: 'Credential ID', value: lookup.credential.id, mono: true },
                      { label: 'Agent ID', value: lookup.credential.kyaAgentId, mono: true },
                      { label: 'Status', value: <StatusIndicator status={lookup.credential.status} /> },
                      { label: 'Issuer', value: lookup.credential.issuer, mono: true },
                      { label: 'Algorithm / Key ID', value: `${lookup.credential.algorithm} · ${lookup.credential.kid}`, mono: true },
                      {
                        label: 'Risk Assessment',
                        value: (
                          <RiskIndicator
                            classification={lookup.credential.riskClassification}
                            score={lookup.credential.riskScore}
                          />
                        ),
                      },
                      { label: 'Issued At', value: formatDateTime(lookup.credential.issuedAt), mono: true },
                      { label: 'Expires At', value: formatDateTime(lookup.credential.expiresAt), mono: true },
                      { label: 'Canonical Hash', value: shortenHash(lookup.credential.canonicalHash, 12, 8), mono: true },
                    ]}
                  />
                  {lookup.credential.revocationReason && (
                    <InlineAlert tone="error">
                      Revoked on {formatDateTime(lookup.credential.revokedAt)}: {lookup.credential.revocationReason}
                    </InlineAlert>
                  )}
                  <CodeBlock label="Ed25519 JWS Token" code={lookup.credential.jwsToken} />
                </div>
              </SectionSurface>
            )}

            <p className="text-[11px] text-[#6C7486] leading-relaxed">
              {verification.scopeNotice} Verified at {formatDateTime(verification.checkedAt)}.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
