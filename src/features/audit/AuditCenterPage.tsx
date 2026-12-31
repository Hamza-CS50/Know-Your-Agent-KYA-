import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { FileSearch, Search, ShieldCheck } from 'lucide-react';
import { apiRequest, ApiError } from '../../api/client';
import { useAuditEvents } from '../../api/hooks';
import type { AuditEvent } from '../../api/types';
import { formatDateTime, shortenHash } from '../../lib/format';
import { Button } from '../../components/ui/Button';
import { CodeBlock } from '../../components/ui/CodeBlock';
import { PaginationBar, TableSkeleton, TableWrapper, Td, Th } from '../../components/ui/DataTable';
import { Drawer } from '../../components/ui/Overlay';
import { EmptyState, InlineAlert, KeyValueGrid, PageHeader, SectionSurface } from '../../components/ui/Surface';

interface ChainVerifyResult {
  valid: boolean;
  checkedCount: number;
  headHash: string | null;
  brokenAtSeq: number | null;
  reason?: string;
}

export function AuditCenterPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AuditEvent | null>(null);
  const [verifyResult, setVerifyResult] = useState<ChainVerifyResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const query = useAuditEvents({
    search: search.trim() || undefined,
    page,
    pageSize: 18,
  });

  const verifyChain = useMutation({
    mutationFn: () => apiRequest<ChainVerifyResult>('/api/v1/audit/verify', { method: 'POST' }),
    onSuccess: (res) => {
      setError(null);
      setVerifyResult(res);
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : 'Unable to verify hash chain.');
    },
  });

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Tamper-Evident Ledger"
        title="Audit Center"
        description="Search immutable sequential events, inspect state transitions and correlation IDs, and cryptographically verify the SHA-256 hash chain."
        actions={
          <Button
            variant="primary"
            size="sm"
            loading={verifyChain.isPending}
            icon={<ShieldCheck className="w-3.5 h-3.5" />}
            onClick={() => verifyChain.mutate()}
          >
            Verify Chain Integrity
          </Button>
        }
      />

      {error && (
        <InlineAlert tone="error" onDismiss={() => setError(null)}>
          {error}
        </InlineAlert>
      )}

      {verifyResult && (
        <InlineAlert
          tone={verifyResult.valid ? 'success' : 'error'}
          onDismiss={() => setVerifyResult(null)}
        >
          {verifyResult.valid ? (
            <span>
              Hash chain intact: <strong>{verifyResult.checkedCount} sequential record(s) verified</strong>. Head SHA-256:{' '}
              <code className="font-mono text-[11px]">{shortenHash(verifyResult.headHash, 16, 10)}</code>
            </span>
          ) : (
            <span>
              Chain integrity violation detected at sequence <strong>#{verifyResult.brokenAtSeq}</strong>
              {verifyResult.reason ? `: ${verifyResult.reason}` : '.'}
            </span>
          )}
        </InlineAlert>
      )}

      <div className="relative max-w-md">
        <Search className="w-3.5 h-3.5 text-[#6C7486] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          className="kya-input pl-8"
          placeholder="Search event type, actor, agent, or state…"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </div>

      <SectionSurface noPadding>
        {query.isLoading ? (
          <TableSkeleton rows={7} columns={6} />
        ) : (query.data?.items.length ?? 0) === 0 ? (
          <EmptyState
            icon={<FileSearch className="w-5 h-5" />}
            title="No audit events match"
            description="Every authentication, agent mutation, risk assessment, review decision, and credential action is appended automatically."
          />
        ) : (
          <>
            <TableWrapper>
              <thead>
                <tr>
                  <Th>Seq</Th>
                  <Th>Timestamp</Th>
                  <Th>Event Type</Th>
                  <Th>Actor</Th>
                  <Th>Agent</Th>
                  <Th align="right">Record Hash</Th>
                </tr>
              </thead>
              <tbody>
                {query.data!.items.map((ev) => (
                  <tr
                    key={ev.id}
                    onClick={() => setSelected(ev)}
                    className="hover:bg-white/[0.025] transition-colors cursor-pointer"
                  >
                    <Td className="font-mono text-xs text-[#7AA2F7] tabular-nums whitespace-nowrap">
                      #{ev.seq}
                    </Td>
                    <Td className="font-mono text-[11px] text-[#6C7486] tabular-nums whitespace-nowrap">
                      {formatDateTime(ev.createdAt)}
                    </Td>
                    <Td className="font-mono text-xs text-[#ECEEF2] whitespace-nowrap">
                      {ev.eventType}
                    </Td>
                    <Td className="text-xs text-[#9BA3B4] truncate max-w-[160px]">{ev.actorName}</Td>
                    <Td className="text-xs text-[#9BA3B4] truncate max-w-[180px]">
                      {ev.agentName || '—'}
                    </Td>
                    <Td align="right" className="font-mono text-[11px] text-[#6C7486] whitespace-nowrap">
                      {shortenHash(ev.recordHash, 10, 6)}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </TableWrapper>
            <PaginationBar
              total={query.data!.total}
              page={query.data!.page}
              pageSize={query.data!.pageSize}
              onPageChange={setPage}
            />
          </>
        )}
      </SectionSurface>

      <Drawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Audit Event #${selected.seq}` : ''}
        subtitle={selected?.eventType}
      >
        {selected && (
          <>
            <KeyValueGrid
              columns={2}
              items={[
                { label: 'Actor', value: selected.actorName },
                { label: 'Timestamp', value: formatDateTime(selected.createdAt), mono: true },
                { label: 'Agent', value: selected.agentName || 'Organization scope' },
                { label: 'Correlation ID', value: selected.correlationId, mono: true },
                { label: 'Evidence Ref', value: selected.evidenceRef || '—', mono: true },
                { label: 'Event ID', value: shortenHash(selected.id, 10, 6), mono: true },
              ]}
            />
            <CodeBlock label="Previous State" code={selected.previousState || '—'} />
            <CodeBlock label="New State" code={selected.newState || '—'} />
            <CodeBlock
              label="SHA-256 Chain Linkage"
              code={`prevHash:   ${selected.prevHash}\nrecordHash: ${selected.recordHash}`}
            />
            {selected.agentId && (
              <div className="pt-2 border-t border-white/[0.08]">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onNavigate(`/agents/${selected.agentId}`)}
                >
                  Open Agent Profile
                </Button>
              </div>
            )}
          </>
        )}
      </Drawer>
    </div>
  );
}
