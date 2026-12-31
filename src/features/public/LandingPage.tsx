import React, { useState } from 'react';
import { ArrowRight, KeyRound, Lock, Search, ShieldCheck } from 'lucide-react';
import { usePublicStats } from '../../api/hooks';
import { BrandMark } from '../../components/ui/BrandMark';
import { Button } from '../../components/ui/Button';
import heroLatticeImg from '../../assets/images/hero_trust_lattice_1798728539842.jpg';

export function LandingPage({
  onNavigate,
  isAuthenticated,
}: {
  onNavigate: (path: string) => void;
  isAuthenticated: boolean;
}) {
  const [credentialId, setCredentialId] = useState('');
  const stats = usePublicStats();

  const onVerifySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = credentialId.trim();
    if (!cleaned) {
      onNavigate('/verify');
      return;
    }
    onNavigate(`/verify/${encodeURIComponent(cleaned)}`);
  };

  return (
    <div className="min-h-screen bg-[#0A0B0E] text-[#ECEEF2] flex flex-col">
      {/* Strict 3-zone top bar */}
      <header className="h-14 sticky top-0 z-30 border-b border-white/[0.07] bg-[#0A0B0E]/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto h-full px-5 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="flex items-center gap-2.5 shrink-0 cursor-pointer"
          >
            <BrandMark size={20} />
            <span className="font-display text-sm font-bold tracking-[-0.02em] text-[#ECEEF2] whitespace-nowrap">
              KYA
            </span>
          </button>

          <nav className="hidden md:flex items-center gap-6 text-[13px] text-[#9BA3B4]">
            <button
              type="button"
              onClick={() => onNavigate('/verify')}
              className="hover:text-[#ECEEF2] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Public Verifier
            </button>
            <a
              href="/api/v1/openapi.json"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#ECEEF2] transition-colors whitespace-nowrap shrink-0"
            >
              OpenAPI
            </a>
            <a
              href="/.well-known/jwks.json"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#ECEEF2] transition-colors whitespace-nowrap shrink-0"
            >
              JWKS
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {isAuthenticated ? (
              <Button variant="primary" size="sm" onClick={() => onNavigate('/dashboard')}>
                Open Console
              </Button>
            ) : (
              <>
                <Button variant="ghost" size="sm" onClick={() => onNavigate('/login')}>
                  Sign In
                </Button>
                <Button variant="primary" size="sm" onClick={() => onNavigate('/register')}>
                  Create Workspace
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="max-w-6xl mx-auto px-5 pt-16 pb-16 lg:pt-24 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-7 space-y-6">
              <div className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#7AA2F7]">
                AI Agent Identity &amp; Trust Infrastructure
              </div>
              <h1 className="font-display text-[36px] sm:text-[46px] lg:text-[52px] font-bold leading-[1.06] tracking-[-0.03em] text-[#ECEEF2]">
                Verify the agent before you trust the agent.
              </h1>
              <p className="text-[15px] leading-7 text-[#9BA3B4] max-w-xl">
                Register autonomous agents, verify domain ownership via DNS TXT, score configuration risk deterministically, issue Ed25519 JWS credentials, and audit every decision in a SHA-256 hash-chained ledger.
              </p>

              {/* Inline credential verification bar */}
              <form onSubmit={onVerifySubmit} className="flex flex-col sm:flex-row gap-2.5 max-w-lg pt-1">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-[#6C7486] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={credentialId}
                    onChange={(e) => setCredentialId(e.target.value)}
                    placeholder="Enter credential ID (kya_cred_…)"
                    className="kya-input h-10 pl-9 font-mono text-xs"
                  />
                </div>
                <Button type="submit" variant="primary" size="md" className="h-10">
                  Verify Credential
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </form>

              {/* Live registry stats */}
              <div className="pt-4 grid grid-cols-3 gap-6 max-w-md border-t border-white/[0.08]">
                <div>
                  <div className="font-mono text-xl font-semibold text-[#ECEEF2] tabular-nums">
                    {stats.data ? stats.data.registeredAgents : '—'}
                  </div>
                  <div className="text-[11px] text-[#6C7486] mt-0.5">Registered agents</div>
                </div>
                <div>
                  <div className="font-mono text-xl font-semibold text-[#5FD99D] tabular-nums">
                    {stats.data ? stats.data.activeCredentials : '—'}
                  </div>
                  <div className="text-[11px] text-[#6C7486] mt-0.5">Active credentials</div>
                </div>
                <div>
                  <div className="font-mono text-xl font-semibold text-[#ECEEF2] tabular-nums">
                    {stats.data ? stats.data.auditEvents : '—'}
                  </div>
                  <div className="text-[11px] text-[#6C7486] mt-0.5">Audited events</div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="relative rounded-lg overflow-hidden border border-white/[0.1] bg-[#0F1115] aspect-[4/3]">
                <img
                  src={heroLatticeImg}
                  alt="Architectural trust infrastructure lattice"
                  className="w-full h-full object-cover opacity-85"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0A0B0E]/85 via-transparent to-transparent" />
                <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between font-mono text-[10.5px] text-[#C9D1DE]">
                  <span>Ed25519 · EdDSA · kya+vc</span>
                  <span className="text-[#5FD99D]">Policy Engine v2.0.0</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Core Infrastructure Pillars */}
        <section className="border-t border-white/[0.07] bg-[#0C0E12]">
          <div className="max-w-6xl mx-auto px-5 py-16">
            <div className="grid grid-cols-1 md:grid-cols-3 border border-white/[0.08] rounded-lg bg-[#0F1115] divide-y md:divide-y-0 md:divide-x divide-white/[0.07] overflow-hidden">
              <div className="p-6 space-y-2.5">
                <ShieldCheck className="w-4 h-4 text-[#ECEEF2]" />
                <h2 className="text-sm font-semibold text-[#ECEEF2]">Deterministic Risk Scoring</h2>
                <p className="text-xs leading-relaxed text-[#9BA3B4]">
                  Reproducible policy v2.0.0 assessment across identity, permissions, controls, and data sensitivity with concrete evidence references and remediation guidance.
                </p>
              </div>
              <div className="p-6 space-y-2.5">
                <KeyRound className="w-4 h-4 text-[#ECEEF2]" />
                <h2 className="text-sm font-semibold text-[#ECEEF2]">Signed Ed25519 Credentials</h2>
                <p className="text-xs leading-relaxed text-[#9BA3B4]">
                  Issue compact JWS verifiable credentials verified against live JWKS keys, checking issuer authenticity, signature integrity, expiration, and revocation status.
                </p>
              </div>
              <div className="p-6 space-y-2.5">
                <Lock className="w-4 h-4 text-[#ECEEF2]" />
                <h2 className="text-sm font-semibold text-[#ECEEF2]">Tamper-Evident Audit Chain</h2>
                <p className="text-xs leading-relaxed text-[#9BA3B4]">
                  Every mutation, review decision, drift alert, and revocation appends to a monotonic SHA-256 hash-chained ledger verifiable in one click.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/[0.07] py-6 px-5">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#6C7486]">
          <div className="flex items-center gap-2">
            <BrandMark size={16} />
            <span>Know Your Agent (KYA)</span>
          </div>
          <div className="font-mono text-[11px]">
            Server-authoritative trust console · Ed25519 JWKS · SHA-256 audit ledger
          </div>
        </div>
      </footer>
    </div>
  );
}
