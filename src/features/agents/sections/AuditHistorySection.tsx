import { useState } from 'react';
import { useAuditEvents } from '../../../api/hooks';
import type { AgentDetail, AuditEvent } from '../../../api/types';
import { formatDateTime, shortenHash } from '../../../lib/format';
import { CodeBlock } from '../../../components/ui/CodeBlock';
import { PaginationBar, TableSkeleton, TableWrapper, Td, Th } from '../../../components/ui/DataTable';
import { Drawer } from '../../../components/ui/Overlay';
import { KeyValueGrid, SectionSurface } from '../../../components/ui/Surface';

export function AuditHistorySection({ agent }: { agent: AgentDetail }) {
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AuditEvent | null>(null);
  const query = useAuditEvents({ agentId: agent.id, page, pageSize: 12 });

  return (
    <div className="space-y-5">
      <SectionSurface
        title="Agent Audit History"
        description="Chronological SHA-256 hash-chained events scoped to this agent."
        noPadding
      >
        {query.isLoading ? (
          <TableSkeleton rows={5} columns={5} />
        ) : (query.data?.items.length ?? 0) === 0 ? (
          <div className="p-8 text-center text-xs text-[#6C7486]">No audit events found.</div>
        ) : (
          <>
            <TableWrapper>
              <thead>
                <tr>
                  <Th>Seq</Th>
                  <Th>Event</Th>
                  <Th>Actor</Th>
                  <Th>Record Hash</Th>
                  <Th align="right">Timestamp</Th>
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
                    <Td className="font-mono text-xs text-[#ECEEF2] whitespace-nowrap">
                      {ev.eventType}
                    </Td>
                    <Td className="text-xs text-[#9BA3B4] truncate max-w-[160px]">{ev.actorName}</Td>
                    <Td className="font-mono text-[11px] text-[#6C7486] whitespace-nowrap">
                      {shortenHash(ev.recordHash, 10, 6)}
                    </Td>
                    <Td align="right" className="font-mono text-[11px] text-[#6C7486] tabular-nums whitespace-nowrap">
                      {formatDateTime(ev.createdAt)}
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
                { label: 'Correlation ID', value: selected.correlationId, mono: true },
                { label: 'Evidence Ref', value: selected.evidenceRef || '—', mono: true },
              ]}
            />
            <CodeBlock label="Previous State" code={selected.previousState || '—'} />
            <CodeBlock label="New State" code={selected.newState || '—'} />
            <CodeBlock
              label="Hash Chain Link"
              code={`prevHash:   ${selected.prevHash}\nrecordHash: ${selected.recordHash}`}
            />
          </>
        )}
      </Drawer>
    </div>
  );
}
