import React, { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Download, FileText, Upload } from 'lucide-react';
import { apiRequest, ApiError } from '../../../api/client';
import type { AgentDetail, EvidenceObject } from '../../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { formatBytes, formatDateTime, shortenHash } from '../../../lib/format';
import { Button } from '../../../components/ui/Button';
import { TableWrapper, Td, Th } from '../../../components/ui/DataTable';
import { EmptyState, SectionSurface } from '../../../components/ui/Surface';

export function EvidenceSection({
  agent,
  evidence,
  onNotify,
}: {
  agent: AgentDetail;
  evidence: EvidenceObject[];
  onNotify: (tone: 'success' | 'error', text: string) => void;
}) {
  const qc = useQueryClient();
  const { canWrite } = useAuth();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [selectedName, setSelectedName] = useState<string>('');

  const upload = useMutation({
    mutationFn: async (file: File) => {
      if (file.size > 2 * 1024 * 1024) {
        throw new Error('Evidence files must be 2 MB or smaller.');
      }
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i += 1) {
        binary += String.fromCharCode(bytes[i]);
      }
      const base64Content = btoa(binary);
      return apiRequest<EvidenceObject>(`/api/v1/agents/${agent.id}/evidence`, {
        method: 'POST',
        body: {
          filename: file.name,
          mimeType: file.type || 'text/plain',
          base64Content,
        },
      });
    },
    onSuccess: (created) => {
      setSelectedName('');
      if (fileRef.current) fileRef.current.value = '';
      onNotify('success', `Uploaded ${created.originalFilename} with SHA-256 ${shortenHash(created.sha256Hash, 10, 6)}.`);
      void qc.invalidateQueries({ queryKey: ['ownership', agent.id] });
    },
    onError: (err) => {
      onNotify('error', err instanceof ApiError || err instanceof Error ? err.message : 'Upload failed.');
    },
  });

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedName(file.name);
    upload.mutate(file);
  };

  return (
    <div className="space-y-5">
      <SectionSurface
        title="Evidence Artifacts"
        description="Allowlisted verification artifacts stored privately with immutable SHA-256 checksums (max 2 MB: PDF, TXT, MD, JSON, PNG, JPEG)."
        actions={
          canWrite ? (
            <>
              <input
                ref={fileRef}
                type="file"
                accept=".pdf,.txt,.md,.json,.png,.jpg,.jpeg"
                onChange={onFileChange}
                className="hidden"
                id="evidence-upload-input"
              />
              <Button
                variant="primary"
                size="xs"
                loading={upload.isPending}
                icon={<Upload className="w-3.5 h-3.5" />}
                onClick={() => fileRef.current?.click()}
              >
                {selectedName ? `Uploading ${selectedName}…` : 'Upload Evidence'}
              </Button>
            </>
          ) : undefined
        }
        noPadding
      >
        {evidence.length === 0 ? (
          <EmptyState
            icon={<FileText className="w-5 h-5" />}
            title="No evidence artifacts uploaded"
            description="Attach architecture docs, penetration test summaries, SOC 2 attestations, or model cards for reviewers to verify."
          />
        ) : (
          <TableWrapper>
            <thead>
              <tr>
                <Th>Filename</Th>
                <Th>Type</Th>
                <Th>Size</Th>
                <Th>SHA-256 Digest</Th>
                <Th>Uploaded</Th>
                <Th align="right">Download</Th>
              </tr>
            </thead>
            <tbody>
              {evidence.map((ev) => (
                <tr key={ev.id}>
                  <Td className="font-medium text-[#ECEEF2] max-w-[260px] truncate">
                    {ev.originalFilename}
                  </Td>
                  <Td className="font-mono text-[11px] text-[#9BA3B4] whitespace-nowrap">
                    {ev.mimeType}
                  </Td>
                  <Td className="font-mono text-[11px] text-[#9BA3B4] tabular-nums whitespace-nowrap">
                    {formatBytes(ev.byteSize)}
                  </Td>
                  <Td className="font-mono text-[11px] text-[#7AA2F7] whitespace-nowrap">
                    {shortenHash(ev.sha256Hash, 12, 8)}
                  </Td>
                  <Td className="font-mono text-[11px] text-[#6C7486] tabular-nums whitespace-nowrap">
                    {formatDateTime(ev.createdAt)}
                  </Td>
                  <Td align="right">
                    <a
                      href={`/api/v1/evidence/${ev.id}/download`}
                      className="inline-flex items-center gap-1.5 text-xs text-[#ECEEF2] hover:text-[#7AA2F7] transition-colors whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </a>
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableWrapper>
        )}
      </SectionSurface>
    </div>
  );
}
