import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Check, Plus, Trash2 } from 'lucide-react';
import { apiRequest, ApiError } from '../../api/client';
import type { AgentDetail } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { InlineAlert, PageHeader, SectionSurface } from '../../components/ui/Surface';

const FormSchema = z.object({
  developerName: z.string().trim().min(2, 'Developer or team name is required.'),
  developerEmail: z.string().trim().email('Valid email address is required.'),
  domain: z.string().trim().max(160).optional(),
  ownershipMethod: z.enum(['dns', 'document', 'admin_approval', 'third_party']),
  name: z.string().trim().min(2, 'Agent name is required.'),
  description: z.string().trim().min(8, 'Provide at least a brief operational description.'),
  framework: z.string().trim().min(1, 'Framework is required.'),
  modelProvider: z.string().trim().min(1, 'Model provider is required.'),
  modelIdentifier: z.string().trim().min(1, 'Model identifier is required.'),
  environment: z.enum(['development', 'staging', 'production']),
  version: z.string().trim().min(1, 'Version is required.'),
  dataClassification: z.enum(['public', 'internal', 'confidential', 'regulated']),
  controls: z.object({
    mfaEnforced: z.boolean(),
    rateLimited: z.boolean(),
    sandboxedExecution: z.boolean(),
    humanInTheLoop: z.boolean(),
    runtimeTelemetryEnabled: z.boolean(),
    signedDependencies: z.boolean(),
    auditLoggingEnabled: z.boolean(),
    promptInjectionGuard: z.boolean(),
    rollbackSupported: z.boolean(),
  }),
});

type FormValues = z.infer<typeof FormSchema>;

interface CapDraft {
  name: string;
  category: string;
  description: string;
  tools: string;
  dataAccess: 'public' | 'internal' | 'confidential' | 'regulated';
  declaredRisk: 'low' | 'moderate' | 'high' | 'critical';
}

interface PermDraft {
  resource: string;
  category: string;
  scope: string;
  excessive: boolean;
}

const CONTROL_LABELS: Array<{ key: keyof FormValues['controls']; label: string; hint: string }> = [
  { key: 'mfaEnforced', label: 'MFA enforced on owner account', hint: 'Reduces identity hijack exposure' },
  { key: 'rateLimited', label: 'Rate limiting active', hint: 'Caps runaway autonomous calls' },
  { key: 'sandboxedExecution', label: 'Sandboxed tool execution', hint: 'Isolates code/shell runtime' },
  { key: 'humanInTheLoop', label: 'Human-in-the-loop approvals', hint: 'Gates high-impact mutations' },
  { key: 'runtimeTelemetryEnabled', label: 'Runtime telemetry enabled', hint: 'Streams manifest drift events' },
  { key: 'signedDependencies', label: 'Signed dependencies', hint: 'Verifies supply chain provenance' },
  { key: 'auditLoggingEnabled', label: 'Audit logging enabled', hint: 'Persists action trace' },
  { key: 'promptInjectionGuard', label: 'Prompt injection guardrails', hint: 'Screens untrusted input' },
  { key: 'rollbackSupported', label: 'Rollback supported', hint: 'Supports safe reversion' },
];

const STEPS = [
  { id: 1, title: 'Owner & Identity', detail: 'Attribution and model runtime' },
  { id: 2, title: 'Capabilities & Permissions', detail: 'Declared tools and scopes' },
  { id: 3, title: 'Security Controls', detail: 'Baseline guardrails and submit' },
];

export function RegisterAgentPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const qc = useQueryClient();
  const [step, setStep] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [capabilities, setCapabilities] = useState<CapDraft[]>([
    {
      name: 'Ticket Triage',
      category: 'workflow',
      description: 'Reads incoming support requests and drafts suggested responses.',
      tools: 'crm_read, ticket_draft',
      dataAccess: 'internal',
      declaredRisk: 'low',
    },
  ]);
  const [permissions, setPermissions] = useState<PermDraft[]>([
    { resource: 'tickets:queue', category: 'crm', scope: 'read', excessive: false },
  ]);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
    trigger,
  } = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    defaultValues: {
      developerName: '',
      developerEmail: '',
      domain: '',
      ownershipMethod: 'dns',
      name: '',
      description: '',
      framework: 'LangGraph',
      modelProvider: 'Google',
      modelIdentifier: 'gemini-2.5-flash',
      environment: 'staging',
      version: '1.0.0',
      dataClassification: 'internal',
      controls: {
        mfaEnforced: true,
        rateLimited: true,
        sandboxedExecution: false,
        humanInTheLoop: true,
        runtimeTelemetryEnabled: true,
        signedDependencies: false,
        auditLoggingEnabled: true,
        promptInjectionGuard: true,
        rollbackSupported: true,
      },
    },
  });

  const watched = watch();

  const createAgent = useMutation({
    mutationFn: async (values: FormValues) => {
      return apiRequest<AgentDetail>('/api/v1/agents', {
        method: 'POST',
        body: {
          ...values,
          domain: values.domain ?? '',
          capabilities: capabilities
            .filter((c) => c.name.trim())
            .map((c) => ({
              name: c.name.trim(),
              category: c.category,
              description: c.description.trim() || c.name.trim(),
              tools: c.tools
                .split(',')
                .map((t) => t.trim())
                .filter(Boolean),
              requiredPermissions: [],
              dataAccess: c.dataAccess,
              declaredRisk: c.declaredRisk,
            })),
          permissions: permissions
            .filter((p) => p.resource.trim())
            .map((p) => ({
              resource: p.resource.trim(),
              category: p.category,
              scope: p.scope,
              excessive: p.excessive,
            })),
        },
      });
    },
    onSuccess: (created) => {
      void qc.invalidateQueries({ queryKey: ['agents'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      void qc.invalidateQueries({ queryKey: ['review-queue'] });
      onNavigate(`/agents/${created.id}`);
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : 'Unable to register agent.');
    },
  });

  const goNext = async () => {
    if (step === 1) {
      const ok = await trigger([
        'developerName',
        'developerEmail',
        'name',
        'description',
        'framework',
        'modelProvider',
        'modelIdentifier',
        'version',
      ]);
      if (!ok) return;
    }
    setStep((s) => Math.min(3, s + 1));
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Agent Registry"
        title="Register Agent"
        description="Declare identity, model runtime, capabilities, permission scopes, and security controls. Registration immediately runs deterministic risk scoring v2.0.0."
        actions={
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onNavigate('/agents')}
            icon={<ArrowLeft className="w-3.5 h-3.5" />}
          >
            Back to Registry
          </Button>
        }
      />

      {error && (
        <InlineAlert tone="error" onDismiss={() => setError(null)}>
          {error}
        </InlineAlert>
      )}

      {/* Horizontal Step Bar */}
      <ol className="grid grid-cols-1 sm:grid-cols-3 border border-white/[0.08] rounded-lg bg-[#0F1115] divide-y sm:divide-y-0 sm:divide-x divide-white/[0.07] overflow-hidden">
        {STEPS.map((s) => {
          const active = step === s.id;
          const done = step > s.id;
          return (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => {
                  if (s.id <= step) setStep(s.id);
                }}
                className={`w-full px-4 py-3 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                  active ? 'bg-white/[0.04]' : 'hover:bg-white/[0.02]'
                }`}
              >
                <span
                  className={`w-6 h-6 rounded flex items-center justify-center font-mono text-[11px] font-semibold shrink-0 border ${
                    done
                      ? 'bg-[#2FBE7A]/15 border-[#2FBE7A]/35 text-[#5FD99D]'
                      : active
                        ? 'bg-[#ECEEF2] border-[#ECEEF2] text-[#0A0B0E]'
                        : 'bg-transparent border-white/[0.12] text-[#6C7486]'
                  }`}
                >
                  {done ? <Check className="w-3.5 h-3.5" /> : s.id}
                </span>
                <div className="min-w-0">
                  <div className={`text-xs font-medium truncate ${active ? 'text-[#ECEEF2]' : 'text-[#9BA3B4]'}`}>
                    {s.title}
                  </div>
                  <div className="text-[11px] text-[#6C7486] truncate">{s.detail}</div>
                </div>
              </button>
            </li>
          );
        })}
      </ol>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <form
          onSubmit={handleSubmit((vals) => createAgent.mutate(vals))}
          className="lg:col-span-8 space-y-5"
        >
          {step === 1 && (
            <SectionSurface title="Owner & Runtime Identity">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="kya-label" htmlFor="reg-dev-name">
                    Owner / Team Name
                  </label>
                  <input id="reg-dev-name" className="kya-input" placeholder="Platform Engineering" {...register('developerName')} />
                  {errors.developerName && <p className="text-[11px] text-[#F08080] mt-1">{errors.developerName.message}</p>}
                </div>
                <div>
                  <label className="kya-label" htmlFor="reg-dev-email">
                    Owner Email
                  </label>
                  <input id="reg-dev-email" type="email" className="kya-input" placeholder="agents@company.com" {...register('developerEmail')} />
                  {errors.developerEmail && <p className="text-[11px] text-[#F08080] mt-1">{errors.developerEmail.message}</p>}
                </div>
                <div>
                  <label className="kya-label" htmlFor="reg-domain">
                    Verification Domain
                  </label>
                  <input id="reg-domain" className="kya-input font-mono" placeholder="agents.company.com" {...register('domain')} />
                </div>
                <div>
                  <label className="kya-label" htmlFor="reg-method">
                    Ownership Method
                  </label>
                  <select id="reg-method" className="kya-select w-full" {...register('ownershipMethod')}>
                    <option value="dns">DNS TXT Challenge</option>
                    <option value="document">Document Verification</option>
                    <option value="admin_approval">Admin Approval</option>
                    <option value="third_party">Third-Party Attestation</option>
                  </select>
                </div>
                <div className="sm:col-span-2 pt-2 border-t border-white/[0.06]">
                  <label className="kya-label" htmlFor="reg-name">
                    Agent Name
                  </label>
                  <input id="reg-name" className="kya-input" placeholder="Billing Reconciliation Agent" {...register('name')} />
                  {errors.name && <p className="text-[11px] text-[#F08080] mt-1">{errors.name.message}</p>}
                </div>
                <div className="sm:col-span-2">
                  <label className="kya-label" htmlFor="reg-desc">
                    Operational Description
                  </label>
                  <textarea id="reg-desc" rows={3} className="kya-input" placeholder="Summarize what this agent reads, decides, and executes." {...register('description')} />
                  {errors.description && <p className="text-[11px] text-[#F08080] mt-1">{errors.description.message}</p>}
                </div>
                <div>
                  <label className="kya-label" htmlFor="reg-framework">
                    Framework
                  </label>
                  <input id="reg-framework" className="kya-input" {...register('framework')} />
                </div>
                <div>
                  <label className="kya-label" htmlFor="reg-version">
                    Version
                  </label>
                  <input id="reg-version" className="kya-input font-mono" {...register('version')} />
                </div>
                <div>
                  <label className="kya-label" htmlFor="reg-provider">
                    Model Provider
                  </label>
                  <input id="reg-provider" className="kya-input" {...register('modelProvider')} />
                </div>
                <div>
                  <label className="kya-label" htmlFor="reg-model">
                    Model Identifier
                  </label>
                  <input id="reg-model" className="kya-input font-mono" {...register('modelIdentifier')} />
                </div>
                <div>
                  <label className="kya-label" htmlFor="reg-env">
                    Environment
                  </label>
                  <select id="reg-env" className="kya-select w-full" {...register('environment')}>
                    <option value="development">Development</option>
                    <option value="staging">Staging</option>
                    <option value="production">Production</option>
                  </select>
                </div>
                <div>
                  <label className="kya-label" htmlFor="reg-data">
                    Data Classification
                  </label>
                  <select id="reg-data" className="kya-select w-full" {...register('dataClassification')}>
                    <option value="public">Public</option>
                    <option value="internal">Internal</option>
                    <option value="confidential">Confidential</option>
                    <option value="regulated">Regulated</option>
                  </select>
                </div>
              </div>
            </SectionSurface>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <SectionSurface
                title="Declared Capabilities"
                description="Document each autonomous task and associated tool invocations."
                actions={
                  <Button
                    variant="secondary"
                    size="xs"
                    icon={<Plus className="w-3 h-3" />}
                    onClick={() =>
                      setCapabilities((prev) => [
                        ...prev,
                        {
                          name: '',
                          category: 'workflow',
                          description: '',
                          tools: '',
                          dataAccess: 'internal',
                          declaredRisk: 'low',
                        },
                      ])
                    }
                  >
                    Add Capability
                  </Button>
                }
              >
                <div className="space-y-4 divide-y divide-white/[0.06]">
                  {capabilities.map((cap, i) => (
                    <div key={i} className={i > 0 ? 'pt-4 space-y-3' : 'space-y-3'}>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <input
                          className="kya-input sm:col-span-2"
                          placeholder="Capability name"
                          value={cap.name}
                          onChange={(e) =>
                            setCapabilities((prev) =>
                              prev.map((c, idx) => (idx === i ? { ...c, name: e.target.value } : c)),
                            )
                          }
                        />
                        <div className="flex gap-2">
                          <select
                            className="kya-select flex-1"
                            value={cap.declaredRisk}
                            onChange={(e) =>
                              setCapabilities((prev) =>
                                prev.map((c, idx) =>
                                  idx === i
                                    ? { ...c, declaredRisk: e.target.value as CapDraft['declaredRisk'] }
                                    : c,
                                ),
                              )
                            }
                          >
                            <option value="low">Low risk</option>
                            <option value="moderate">Moderate risk</option>
                            <option value="high">High risk</option>
                            <option value="critical">Critical risk</option>
                          </select>
                          <Button
                            variant="ghost"
                            size="xs"
                            aria-label="Remove capability"
                            onClick={() => setCapabilities((prev) => prev.filter((_, idx) => idx !== i))}
                          >
                            <Trash2 className="w-3.5 h-3.5 text-[#6C7486]" />
                          </Button>
                        </div>
                      </div>
                      <input
                        className="kya-input font-mono"
                        placeholder="Comma-separated tools (e.g. sql_read, email_send)"
                        value={cap.tools}
                        onChange={(e) =>
                          setCapabilities((prev) =>
                            prev.map((c, idx) => (idx === i ? { ...c, tools: e.target.value } : c)),
                          )
                        }
                      />
                    </div>
                  ))}
                </div>
              </SectionSurface>

              <SectionSurface
                title="Permission Scopes"
                description="Declare external resources and access levels required at runtime."
                actions={
                  <Button
                    variant="secondary"
                    size="xs"
                    icon={<Plus className="w-3 h-3" />}
                    onClick={() =>
                      setPermissions((prev) => [
                        ...prev,
                        { resource: '', category: 'api', scope: 'read', excessive: false },
                      ])
                    }
                  >
                    Add Permission
                  </Button>
                }
              >
                <div className="space-y-3">
                  {permissions.map((perm, i) => (
                    <div key={i} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                      <input
                        className="kya-input font-mono sm:col-span-5"
                        placeholder="resource:identifier"
                        value={perm.resource}
                        onChange={(e) =>
                          setPermissions((prev) =>
                            prev.map((p, idx) => (idx === i ? { ...p, resource: e.target.value } : p)),
                          )
                        }
                      />
                      <select
                        className="kya-select sm:col-span-3"
                        value={perm.scope}
                        onChange={(e) =>
                          setPermissions((prev) =>
                            prev.map((p, idx) => (idx === i ? { ...p, scope: e.target.value } : p)),
                          )
                        }
                      >
                        <option value="read">read</option>
                        <option value="write">write</option>
                        <option value="delete">delete</option>
                        <option value="execute">execute</option>
                        <option value="admin">admin</option>
                      </select>
                      <label className="sm:col-span-3 flex items-center gap-2 text-xs text-[#9BA3B4] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={perm.excessive}
                          onChange={(e) =>
                            setPermissions((prev) =>
                              prev.map((p, idx) => (idx === i ? { ...p, excessive: e.target.checked } : p)),
                            )
                          }
                        />
                        Excessive
                      </label>
                      <div className="sm:col-span-1 flex justify-end">
                        <Button
                          variant="ghost"
                          size="xs"
                          aria-label="Remove permission"
                          onClick={() => setPermissions((prev) => prev.filter((_, idx) => idx !== i))}
                        >
                          <Trash2 className="w-3.5 h-3.5 text-[#6C7486]" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </SectionSurface>
            </div>
          )}

          {step === 3 && (
            <SectionSurface
              title="Security Controls"
              description="Verified control flags directly feed the deterministic v2.0.0 risk score."
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {CONTROL_LABELS.map((ctrl) => (
                  <label
                    key={ctrl.key}
                    className="flex items-start gap-2.5 p-3 border border-white/[0.07] rounded-md bg-[#0A0B0E] hover:border-white/[0.14] transition-colors cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      className="mt-0.5 accent-[#4E82F0]"
                      {...register(`controls.${ctrl.key}`)}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#ECEEF2]">{ctrl.label}</div>
                      <div className="text-[11px] text-[#6C7486]">{ctrl.hint}</div>
                    </div>
                  </label>
                ))}
              </div>
            </SectionSurface>
          )}

          <div className="flex items-center justify-between pt-2">
            <Button
              variant="secondary"
              disabled={step === 1}
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              icon={<ArrowLeft className="w-3.5 h-3.5" />}
            >
              Previous
            </Button>
            {step < 3 ? (
              <Button variant="primary" onClick={() => void goNext()}>
                Continue
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            ) : (
              <Button type="submit" variant="primary" loading={createAgent.isPending}>
                Register &amp; Assess Agent
              </Button>
            )}
          </div>
        </form>

        {/* Live Manifest Summary Rail */}
        <aside className="lg:col-span-4 space-y-4">
          <SectionSurface title="Manifest Summary">
            <dl className="space-y-3 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-[#6C7486]">Agent</dt>
                <dd className="text-[#ECEEF2] font-medium truncate text-right">{watched.name || 'Untitled'}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#6C7486]">Owner</dt>
                <dd className="text-[#ECEEF2] truncate text-right">{watched.developerName || '—'}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#6C7486]">Environment</dt>
                <dd className="text-[#ECEEF2] capitalize">{watched.environment}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#6C7486]">Data class</dt>
                <dd className="text-[#ECEEF2] capitalize">{watched.dataClassification}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#6C7486]">Runtime</dt>
                <dd className="font-mono text-[#9BA3B4] truncate">{watched.modelIdentifier}</dd>
              </div>
              <div className="flex justify-between gap-2 pt-2 border-t border-white/[0.06]">
                <dt className="text-[#6C7486]">Capabilities</dt>
                <dd className="font-mono text-[#ECEEF2] tabular-nums">{capabilities.filter((c) => c.name.trim()).length}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#6C7486]">Permissions</dt>
                <dd className="font-mono text-[#ECEEF2] tabular-nums">{permissions.filter((p) => p.resource.trim()).length}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#6C7486]">Enabled controls</dt>
                <dd className="font-mono text-[#ECEEF2] tabular-nums">
                  {Object.values(watched.controls ?? {}).filter(Boolean).length} / 9
                </dd>
              </div>
            </dl>
          </SectionSurface>
          <p className="text-[11px] text-[#6C7486] leading-relaxed px-1">
            Submitting creates an immutable version snapshot with a SHA-256 config hash, executes deterministic risk engine v2.0.0, and appends the event to your organization audit ledger.
          </p>
        </aside>
      </div>
    </div>
  );
}
