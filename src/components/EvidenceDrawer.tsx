import React, { useEffect, useState } from 'react';
import { FileText, ShieldAlert } from 'lucide-react';
import {
  EnterpriseAdapterStatus,
  EnterpriseKnowledgeRecord,
  EnterpriseKnowledgeSourceType,
} from '../shared/types';
import { fetchKnowledgeRecords } from '../services/apiClient';
import { SlideDrawer, StatusIndicator } from './ui/Primitives';

const SOURCE_LABELS: Record<EnterpriseKnowledgeSourceType, string> = {
  [EnterpriseKnowledgeSourceType.SOP]: 'Standard Operating Procedure',
  [EnterpriseKnowledgeSourceType.MAINTENANCE_TICKET]: 'Maintenance Ticket',
  [EnterpriseKnowledgeSourceType.INCIDENT_LOG]: 'Incident Log',
  [EnterpriseKnowledgeSourceType.QUALITY_HOLD]: 'Quality Hold',
  [EnterpriseKnowledgeSourceType.DISPATCH_SCHEDULE]: 'Dispatch Schedule',
  [EnterpriseKnowledgeSourceType.PRODUCTION_LOG]: 'Production Log',
  [EnterpriseKnowledgeSourceType.SAFETY_INSTRUCTION]: 'Safety Policy',
};

interface EvidenceDrawerProps {
  open: boolean;
  title?: string;
  evidenceIds: string[];
  searchQuery?: string;
  onClose: () => void;
}

/**
 * Contextual slide-over drawer for inspecting authoritative source documents.
 * Clearly distinguishes cloud-retrieved evidence from local repository records.
 */
export const EvidenceDrawer: React.FC<EvidenceDrawerProps> = ({
  open,
  title,
  evidenceIds,
  searchQuery,
  onClose,
}) => {
  const [records, setRecords] = useState<EnterpriseKnowledgeRecord[]>([]);
  const [adapterStatus, setAdapterStatus] = useState<EnterpriseAdapterStatus | null>(null);
  const [retrievalSource, setRetrievalSource] = useState<string>('local_synthetic');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    void (async () => {
      try {
        const res = await fetchKnowledgeRecords({
          q: searchQuery || undefined,
        });
        if (cancelled) return;
        setAdapterStatus(res.adapterStatus);
        setRetrievalSource(res.source);
        if (evidenceIds.length > 0) {
          const idSet = new Set(evidenceIds.map((id) => id.toUpperCase()));
          const matched = res.records.filter((r) => idSet.has(r.id.toUpperCase()));
          setRecords(matched.length > 0 ? matched : res.records.slice(0, 4));
        } else {
          setRecords(res.records);
        }
      } catch {
        if (!cancelled) setRecords([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, evidenceIds.join(','), searchQuery]);

  const sourceSubtitle =
    retrievalSource === 'gemini_enterprise_discovery_engine'
      ? 'Retrieved from Enterprise Cloud Knowledge'
      : adapterStatus?.providerLabel === 'Discovery Engine — Connected'
        ? 'Enterprise Cloud Knowledge connected'
        : 'Local Fallback Repository';

  return (
    <SlideDrawer
      open={open}
      title={title || 'Source Documents'}
      subtitle={sourceSubtitle}
      onClose={onClose}
    >
      {loading ? (
        <div className="space-y-4">
          <div className="h-24 rounded-xl bg-[#212E28] animate-pulse" />
          <div className="h-24 rounded-xl bg-[#212E28] animate-pulse" />
        </div>
      ) : records.length === 0 ? (
        <p className="text-sm text-[#A9B8B0]">No matching source records found.</p>
      ) : (
        <div className="space-y-5">
          {records.map((rec, index) => {
            const isBlocking =
              rec.status === 'open' || rec.status === 'blocked' || rec.status === 'on_hold';
            return (
              <article
                key={rec.id}
                className={
                  index > 0 ? 'pt-5 border-t border-[#2B3831] space-y-2.5' : 'space-y-2.5'
                }
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2 text-[#A9B8B0]">
                    <span className="font-mono-tech font-medium text-[#DFA76E]">{rec.id}</span>
                    <span aria-hidden="true">·</span>
                    <span>{SOURCE_LABELS[rec.sourceType]}</span>
                    {rec.assetId && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#F4F2ED]">{rec.assetId}</span>
                      </>
                    )}
                  </div>
                  <StatusIndicator
                    tone={isBlocking ? 'critical' : 'success'}
                    label={rec.status.replace(/_/g, ' ')}
                    className="capitalize"
                  />
                </div>

                <h3 className="text-sm font-semibold text-[#F4F2ED]">{rec.title}</h3>
                <p className="text-sm text-[#F4F2ED]/85 leading-relaxed">{rec.summary}</p>
                {rec.details && (
                  <p className="text-xs text-[#A9B8B0] leading-relaxed">{rec.details}</p>
                )}

                {rec.applicableRestrictions.length > 0 && (
                  <div className="rounded-xl bg-[#151E19] border border-[#EF7777]/30 px-4 py-3 space-y-1.5">
                    <p className="text-xs font-medium text-[#EF7777] flex items-center gap-1.5">
                      <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                      <span>Active operational restriction</span>
                    </p>
                    <ul className="space-y-1 text-xs text-[#F4F2ED]/90">
                      {rec.applicableRestrictions.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-[#83948A]">
                  <span>Owner: {rec.ownerTeam}</span>
                  <span className="font-mono-tech text-[11px] flex items-center gap-1">
                    <FileText className="w-3 h-3 text-[#DFA76E]" />
                    <span>{rec.sourceVersion}</span>
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </SlideDrawer>
  );
};
