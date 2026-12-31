import { useState } from 'react';
import { ArrowDown, ArrowUp, Bot, Plus, Search } from 'lucide-react';
import { useAgents } from '../../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { formatDateShort } from '../../lib/format';
import { Button } from '../../components/ui/Button';
import { PaginationBar, TableSkeleton, TableWrapper, Td, Th } from '../../components/ui/DataTable';
import { RiskIndicator, StatusIndicator } from '../../components/ui/StatusIndicators';
import { EmptyState, InlineAlert, PageHeader, SectionSurface } from '../../components/ui/Surface';

type SortKey = 'updated_at' | 'name' | 'risk_score' | 'status' | 'created_at';

export function AgentsRegistryPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { canWrite } = useAuth();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [risk, setRisk] = useState('all');
  const [environment, setEnvironment] = useState('all');
  const [sortBy, setSortBy] = useState<SortKey>('updated_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const pageSize = 12;

  const query = useAgents({
    search: search.trim() || undefined,
    status,
    risk,
    environment,
    sortBy,
    sortDir,
    page,
    pageSize,
  });

  const toggleSort = (col: SortKey) => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir(col === 'name' ? 'asc' : 'desc');
    }
    setPage(1);
  };

  const sortIcon = (col: SortKey) => {
    if (sortBy !== col) return null;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 inline ml-1" />
    ) : (
      <ArrowDown className="w-3 h-3 inline ml-1" />
    );
  };

  const hasFilters = Boolean(search.trim()) || status !== 'all' || risk !== 'all' || environment !== 'all';

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Identity Inventory"
        title="Agent Registry"
        description="Search, filter, and inspect registered AI agents, their verification posture, risk classification, and owner attribution."
      />

      {/* Filter Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center gap-2.5">
        <div className="relative flex-1 min-w-0 max-w-md">
          <Search className="w-3.5 h-3.5 text-[#6C7486] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by name, KYA ID, owner, or framework…"
            className="kya-input pl-8"
          />
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <select
            aria-label="Filter by status"
            className="kya-select"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All statuses</option>
            <option value="draft">Draft</option>
            <option value="pending_verification">Pending Verification</option>
            <option value="under_review">Under Review</option>
            <option value="verified">Verified</option>
            <option value="verified_with_restrictions">Verified w/ Restrictions</option>
            <option value="rejected">Rejected</option>
            <option value="suspended">Suspended</option>
          </select>
          <select
            aria-label="Filter by risk"
            className="kya-select"
            value={risk}
            onChange={(e) => {
              setRisk(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All risks</option>
            <option value="low">Low</option>
            <option value="moderate">Moderate</option>
            <option value="high">High</option>
            <option value="critical">Critical</option>
          </select>
          <select
            aria-label="Filter by environment"
            className="kya-select"
            value={environment}
            onChange={(e) => {
              setEnvironment(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All environments</option>
            <option value="production">Production</option>
            <option value="staging">Staging</option>
            <option value="development">Development</option>
          </select>
          {hasFilters && (
            <Button
              variant="ghost"
              size="xs"
              onClick={() => {
                setSearch('');
                setStatus('all');
                setRisk('all');
                setEnvironment('all');
                setPage(1);
              }}
            >
              Reset
            </Button>
          )}
        </div>
      </div>

      {query.isError && (
        <InlineAlert tone="error">Unable to load agent registry from the backend.</InlineAlert>
      )}

      <SectionSurface noPadding>
        {query.isLoading ? (
          <TableSkeleton rows={6} columns={7} />
        ) : (query.data?.items.length ?? 0) === 0 ? (
          <EmptyState
            icon={<Bot className="w-5 h-5" />}
            title={hasFilters ? 'No matching agents' : 'Registry is empty'}
            description={
              hasFilters
                ? 'Adjust your search query or filter selections to see registered agents.'
                : 'Register your first autonomous AI agent to establish a cryptographic identity record.'
            }
            actions={
              !hasFilters && canWrite ? (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => onNavigate('/agents/new')}
                  icon={<Plus className="w-3.5 h-3.5" />}
                >
                  Register Agent
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <TableWrapper>
              <thead>
                <tr>
                  <Th>
                    <button
                      type="button"
                      onClick={() => toggleSort('name')}
                      className="uppercase tracking-[0.05em] hover:text-[#ECEEF2] cursor-pointer"
                    >
                      Agent {sortIcon('name')}
                    </button>
                  </Th>
                  <Th>Version</Th>
                  <Th>Owner</Th>
                  <Th>Env</Th>
                  <Th>
                    <button
                      type="button"
                      onClick={() => toggleSort('status')}
                      className="uppercase tracking-[0.05em] hover:text-[#ECEEF2] cursor-pointer"
                    >
                      Status {sortIcon('status')}
                    </button>
                  </Th>
                  <Th>
                    <button
                      type="button"
                      onClick={() => toggleSort('risk_score')}
                      className="uppercase tracking-[0.05em] hover:text-[#ECEEF2] cursor-pointer"
                    >
                      Risk {sortIcon('risk_score')}
                    </button>
                  </Th>
                  <Th align="right">
                    <button
                      type="button"
                      onClick={() => toggleSort('updated_at')}
                      className="uppercase tracking-[0.05em] hover:text-[#ECEEF2] cursor-pointer"
                    >
                      Last Assessment {sortIcon('updated_at')}
                    </button>
                  </Th>
                </tr>
              </thead>
              <tbody>
                {query.data!.items.map((agent) => (
                  <tr
                    key={agent.id}
                    onClick={() => onNavigate(`/agents/${agent.id}`)}
                    className="hover:bg-white/[0.025] transition-colors cursor-pointer"
                  >
                    <Td className="max-w-[260px]">
                      <div className="font-medium text-[#ECEEF2] truncate">{agent.name}</div>
                      <div className="font-mono text-[11px] text-[#6C7486] truncate">
                        {agent.kyaId}
                      </div>
                    </Td>
                    <Td className="font-mono text-xs text-[#9BA3B4] whitespace-nowrap">
                      v{agent.version}
                    </Td>
                    <Td className="max-w-[180px]">
                      <div className="text-xs text-[#ECEEF2] truncate">{agent.developerName}</div>
                      <div className="text-[11px] text-[#6C7486] truncate">
                        {agent.domain || agent.framework}
                      </div>
                    </Td>
                    <Td className="text-xs text-[#9BA3B4] capitalize whitespace-nowrap">
                      {agent.environment}
                    </Td>
                    <Td>
                      <StatusIndicator status={agent.status} />
                    </Td>
                    <Td>
                      <RiskIndicator
                        classification={agent.riskClassification}
                        score={agent.riskScore}
                        showBar
                      />
                    </Td>
                    <Td align="right" className="font-mono text-[11px] text-[#6C7486] tabular-nums whitespace-nowrap">
                      {formatDateShort(agent.updatedAt)}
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
    </div>
  );
}
