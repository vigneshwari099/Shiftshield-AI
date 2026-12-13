import React, { useEffect, useState } from 'react';
import { Cloud, Database, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import {
  AuthSessionUser,
  EnterpriseAdapterStatus,
  EnterpriseKnowledgeRecord,
  EnterpriseKnowledgeSourceType,
  HealthResponse,
  SeverityLevel,
  UserRole,
} from '../shared/types';
import {
  createKnowledgeRecordApi,
  deleteKnowledgeRecordApi,
  fetchKnowledgeRecords,
  updateKnowledgeRecordApi,
  validateDiscoveryEngineApi,
} from '../services/apiClient';
import {
  AlertBanner,
  Button,
  compactInputClass,
  EmptyState,
  inputBaseClass,
  ModalDialog,
  PageHeader,
  StatusIndicator,
  Surface,
  TableLoadingRows,
} from '../components/ui/Primitives';

interface EnterpriseKnowledgePageProps {
  health: HealthResponse | null;
  authSession: AuthSessionUser | null;
}

const SOURCE_LABELS: Record<EnterpriseKnowledgeSourceType, string> = {
  [EnterpriseKnowledgeSourceType.SOP]: 'SOP',
  [EnterpriseKnowledgeSourceType.MAINTENANCE_TICKET]: 'Maintenance',
  [EnterpriseKnowledgeSourceType.INCIDENT_LOG]: 'Incident',
  [EnterpriseKnowledgeSourceType.QUALITY_HOLD]: 'Quality Hold',
  [EnterpriseKnowledgeSourceType.DISPATCH_SCHEDULE]: 'Dispatch',
  [EnterpriseKnowledgeSourceType.PRODUCTION_LOG]: 'Production',
  [EnterpriseKnowledgeSourceType.SAFETY_INSTRUCTION]: 'Safety',
};

const STATUS_OPTIONS: EnterpriseKnowledgeRecord['status'][] = [
  'active',
  'open',
  'on_hold',
  'blocked',
  'pending_clearance',
  'closed',
];

/**
 * Clean Enterprise Knowledge Document Library.
 * Distinguishes cloud Discovery Engine provenance from local repository records,
 * while keeping low-level auth/infrastructure telemetry exclusively inside System Diagnostics.
 */
export const EnterpriseKnowledgePage: React.FC<EnterpriseKnowledgePageProps> = ({
  health,
  authSession,
}) => {
  const [records, setRecords] = useState<EnterpriseKnowledgeRecord[]>([]);
  const [retrievalSource, setRetrievalSource] = useState<string>('local_synthetic');
  const [adapterStatus, setAdapterStatus] = useState<EnterpriseAdapterStatus | null>(
    health?.enterpriseKnowledge ?? null
  );
  const [query, setQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<EnterpriseKnowledgeSourceType | 'all'>('all');
  const [loading, setLoading] = useState(false);
  const [validating, setValidating] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'critical'; text: string } | null>(
    null
  );

  // Admin Create Modal
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [docId, setDocId] = useState('');
  const [docType, setDocType] = useState<EnterpriseKnowledgeSourceType>(
    EnterpriseKnowledgeSourceType.SOP
  );
  const [docTitle, setDocTitle] = useState('');
  const [docAsset, setDocAsset] = useState('');
  const [docDept, setDocDept] = useState('Operations');
  const [docOwner, setDocOwner] = useState('Floor Operations');
  const [docPriority, setDocPriority] = useState<SeverityLevel>(SeverityLevel.HIGH);
  const [docStatus, setDocStatus] = useState<EnterpriseKnowledgeRecord['status']>('active');
  const [docSummary, setDocSummary] = useState('');
  const [docDetails, setDocDetails] = useState('');
  const [docRestrictions, setDocRestrictions] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isAdmin = authSession?.role === UserRole.ADMIN;
  const canMutate = isAdmin && !authSession?.isDemo;

  const loadRecords = async (qOverride?: string) => {
    setLoading(true);
    try {
      const res = await fetchKnowledgeRecords({
        q: (qOverride ?? query).trim() || undefined,
        sourceType: sourceFilter,
      });
      setRecords(res.records);
      setRetrievalSource(res.source);
      setAdapterStatus(res.adapterStatus);
    } catch (err) {
      setFeedback({
        tone: 'critical',
        text: err instanceof Error ? err.message : 'Unable to query enterprise knowledge.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRecords();
  }, [sourceFilter]);

  const handleValidate = async () => {
    setValidating(true);
    setFeedback(null);
    try {
      const res = await validateDiscoveryEngineApi();
      setAdapterStatus(res.adapterStatus);
      setFeedback({
        tone: res.report.connected ? 'success' : 'critical',
        text: res.report.connected
          ? `Cloud knowledge index verified (${res.report.documentsListedCount ?? 0} indexed documents).`
          : res.report.errorDetail || 'Cloud search unavailable; local repository fallback active.',
      });
    } finally {
      setValidating(false);
    }
  };

  const handleCreateRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const restrictions = docRestrictions
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await createKnowledgeRecordApi({
        id: docId,
        sourceType: docType,
        title: docTitle,
        assetId: docAsset.trim() || null,
        department: docDept,
        status: docStatus,
        priority: docPriority,
        summary: docSummary,
        details: docDetails || docSummary,
        applicableRestrictions: restrictions,
        requiredClearance: null,
        ownerTeam: docOwner,
      });
      setFeedback({ tone: 'success', text: res.message });
      setCreateModalOpen(false);
      setDocId('');
      setDocTitle('');
      setDocAsset('');
      setDocSummary('');
      setDocDetails('');
      setDocRestrictions('');
      await loadRecords();
    } catch (err) {
      setFeedback({
        tone: 'critical',
        text: err instanceof Error ? err.message : 'Failed to save knowledge record.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (
    id: string,
    nextStatus: EnterpriseKnowledgeRecord['status']
  ) => {
    setFeedback(null);
    try {
      const res = await updateKnowledgeRecordApi(id, { status: nextStatus });
      setFeedback({ tone: 'success', text: res.message });
      await loadRecords();
    } catch (err) {
      setFeedback({
        tone: 'critical',
        text: err instanceof Error ? err.message : 'Status update rejected.',
      });
    }
  };

  const handleDelete = async (id: string) => {
    setFeedback(null);
    try {
      const res = await deleteKnowledgeRecordApi(id);
      setFeedback({ tone: 'success', text: res.message });
      await loadRecords();
    } catch (err) {
      setFeedback({
        tone: 'critical',
        text: err instanceof Error ? err.message : 'Delete rejected.',
      });
    }
  };

  const effectiveAdapter = adapterStatus ?? health?.enterpriseKnowledge ?? null;
  const isCloudLive = retrievalSource === 'gemini_enterprise_discovery_engine';

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Authoritative Document Library"
        title="Enterprise Knowledge"
        subtitle="Approved SOPs, maintenance holds, quality directives, and dispatch records grounding live handover verification."
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              variant="secondary"
              size="md"
              loading={validating}
              onClick={() => void handleValidate()}
            >
              {!validating && <RefreshCw className="w-3.5 h-3.5 text-[#DFA76E]" />}
              <span>{validating ? 'Checking...' : 'Check Cloud Index'}</span>
            </Button>
            {canMutate && (
              <Button variant="primary" size="md" onClick={() => setCreateModalOpen(true)}>
                <Plus className="w-4 h-4" />
                <span>Add Record</span>
              </Button>
            )}
          </div>
        }
      />

      {/* Clean Source Provenance Strip */}
      <Surface padding="sm" className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5">
          {isCloudLive ? (
            <Cloud className="w-4 h-4 text-[#6BC69A] shrink-0" />
          ) : (
            <Database className="w-4 h-4 text-[#E9B66C] shrink-0" />
          )}
          <span className="font-medium text-[#F4F2ED]">
            {isCloudLive ? 'Enterprise Cloud Knowledge active' : 'Local Fallback Repository active'}
          </span>
        </div>
        <span className="text-[#83948A] tabular-nums">
          {effectiveAdapter?.documentsIndexedCount != null
            ? `${effectiveAdapter.documentsIndexedCount} cloud documents indexed`
            : `${records.length} operational records loaded`}
        </span>
      </Surface>

      {!canMutate && (
        <AlertBanner
          tone="info"
          message={
            authSession?.isDemo
              ? 'Demo Administrator view is read-only for Enterprise Knowledge records so production records remain untouched.'
              : `Read-only access as ${authSession?.name ?? 'Employee'}. Adding or editing records requires a Live Administrator account.`
          }
        />
      )}

      {feedback && (
        <AlertBanner
          tone={feedback.tone}
          message={feedback.text}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {/* Search Bar & Category Segmented Tabs */}
      <div className="space-y-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void loadRecords();
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#83948A] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by document ID, machine, batch, or restriction..."
              className={`${compactInputClass} pl-10 h-10`}
            />
          </div>
          <Button type="submit" variant="secondary" size="md">
            Search
          </Button>
        </form>

        <div
          role="tablist"
          aria-label="Filter knowledge category"
          className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-[#2B3831]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={sourceFilter === 'all'}
            onClick={() => setSourceFilter('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
              sourceFilter === 'all'
                ? 'bg-[#212E28] text-[#DFA76E] border border-[#34443B]'
                : 'text-[#A9B8B0] hover:text-[#F4F2ED] border border-transparent'
            }`}
          >
            All categories
          </button>
          {(Object.entries(SOURCE_LABELS) as Array<[EnterpriseKnowledgeSourceType, string]>).map(
            ([k, label]) => {
              const active = sourceFilter === k;
              return (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSourceFilter(k)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#212E28] text-[#DFA76E] border border-[#34443B]'
                      : 'text-[#A9B8B0] hover:text-[#F4F2ED] border border-transparent'
                  }`}
                >
                  {label}
                </button>
              );
            }
          )}
        </div>
      </div>

      {/* Document Library List */}
      <Surface padding="none" className="divide-y divide-[#2B3831]">
        {loading ? (
          <TableLoadingRows rows={4} />
        ) : records.length === 0 ? (
          <EmptyState
            icon={<Database className="w-5 h-5" />}
            title="No matching documents found"
            description="Try a different keyword or switch back to All categories."
          />
        ) : (
          records.map((rec) => {
            const isBlockingStatus =
              rec.status === 'open' || rec.status === 'blocked' || rec.status === 'on_hold';
            const fromCloud = Boolean(rec.sourceDocumentUri && !rec.isSynthetic);

            return (
              <article
                key={rec.id}
                className="p-5 space-y-2 hover:bg-[#212E28]/45 transition-colors"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2 text-[#83948A]">
                    <span className="font-mono-tech font-semibold text-[#DFA76E]">{rec.id}</span>
                    <span aria-hidden="true">·</span>
                    <span>{SOURCE_LABELS[rec.sourceType]}</span>
                    {rec.assetId && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#F4F2ED] font-medium">{rec.assetId}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className={fromCloud ? 'text-[#6BC69A]' : 'text-[#A9B8B0]'}>
                      {fromCloud
                        ? 'Cloud Knowledge'
                        : rec.isSynthetic
                          ? 'Baseline Record'
                          : 'Local Managed'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {canMutate ? (
                      <select
                        aria-label={`Status for ${rec.id}`}
                        value={rec.status}
                        onChange={(e) =>
                          void handleStatusChange(
                            rec.id,
                            e.target.value as EnterpriseKnowledgeRecord['status']
                          )
                        }
                        className="h-8 px-2.5 rounded-lg border border-[#2B3831] bg-[#101715] text-xs text-[#F4F2ED] capitalize cursor-pointer"
                      >
                        {STATUS_OPTIONS.map((st) => (
                          <option key={st} value={st}>
                            {st.replace('_', ' ')}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <StatusIndicator
                        tone={isBlockingStatus ? 'critical' : 'success'}
                        label={rec.status.replace('_', ' ')}
                      />
                    )}

                    {canMutate && !rec.isSynthetic && (
                      <button
                        type="button"
                        onClick={() => void handleDelete(rec.id)}
                        aria-label={`Delete ${rec.id}`}
                        className="p-1.5 rounded-lg text-[#83948A] hover:text-[#EF7777] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <h3 className="text-sm font-semibold text-[#F4F2ED]">{rec.title}</h3>
                <p className="text-xs text-[#A9B8B0] leading-relaxed">{rec.summary}</p>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#83948A] pt-0.5">
                  <span>
                    Owner: {rec.ownerTeam} · {rec.sourceVersion}
                  </span>
                </div>
              </article>
            );
          })
        )}
      </Surface>

      {/* Add Record Modal */}
      <ModalDialog
        open={createModalOpen}
        onClose={() => {
          if (!submitting) setCreateModalOpen(false);
        }}
        title="Add Approved Knowledge Record"
        subtitle="Persisted to the operational knowledge repository for real-time handover reconciliation."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleCreateRecord} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1.5">
              <span className="text-[#C7D2CC] font-medium">Document ID</span>
              <input
                required
                value={docId}
                onChange={(e) => setDocId(e.target.value)}
                placeholder="SOP-024"
                className={`${inputBaseClass} font-mono-tech`}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-[#C7D2CC] font-medium">Category</span>
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value as EnterpriseKnowledgeSourceType)}
                className={inputBaseClass}
              >
                {Object.entries(SOURCE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5">
              <span className="text-[#C7D2CC] font-medium">Status</span>
              <select
                value={docStatus}
                onChange={(e) => setDocStatus(e.target.value as EnterpriseKnowledgeRecord['status'])}
                className={inputBaseClass}
              >
                {STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {st.replace('_', ' ')}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1.5 sm:col-span-2">
              <span className="text-[#C7D2CC] font-medium">Title</span>
              <input
                required
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                placeholder="Press 07 Hydraulic Lockout Procedure"
                className={inputBaseClass}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-[#C7D2CC] font-medium">Asset / Machine</span>
              <input
                value={docAsset}
                onChange={(e) => setDocAsset(e.target.value)}
                placeholder="Machine 07"
                className={inputBaseClass}
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1.5">
              <span className="text-[#C7D2CC] font-medium">Department</span>
              <input
                required
                value={docDept}
                onChange={(e) => setDocDept(e.target.value)}
                className={inputBaseClass}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-[#C7D2CC] font-medium">Owner Team</span>
              <input
                required
                value={docOwner}
                onChange={(e) => setDocOwner(e.target.value)}
                className={inputBaseClass}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-[#C7D2CC] font-medium">Priority</span>
              <select
                value={docPriority}
                onChange={(e) => setDocPriority(e.target.value as SeverityLevel)}
                className={inputBaseClass}
              >
                <option value={SeverityLevel.CRITICAL}>Critical</option>
                <option value={SeverityLevel.HIGH}>High</option>
                <option value={SeverityLevel.MEDIUM}>Medium</option>
                <option value={SeverityLevel.LOW}>Low</option>
              </select>
            </label>
          </div>

          <label className="block space-y-1.5">
            <span className="text-[#C7D2CC] font-medium">Operational Summary</span>
            <textarea
              required
              rows={2}
              value={docSummary}
              onChange={(e) => setDocSummary(e.target.value)}
              placeholder="Concise operational guidance referenced during voice reconciliation..."
              className="w-full rounded-xl border border-[#2B3831] bg-[#101715] px-3.5 py-2.5 text-sm text-[#F4F2ED] focus:outline-none focus:border-[#DFA76E]"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1.5">
              <span className="text-[#C7D2CC] font-medium">Mandatory Restrictions (1 per line)</span>
              <textarea
                rows={2}
                value={docRestrictions}
                onChange={(e) => setDocRestrictions(e.target.value)}
                placeholder="Do not energize Press 07 until hydraulic bleed is signed off."
                className="w-full rounded-xl border border-[#2B3831] bg-[#101715] px-3.5 py-2.5 text-xs text-[#F4F2ED] focus:outline-none focus:border-[#DFA76E]"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-[#C7D2CC] font-medium">Procedure Details</span>
              <textarea
                rows={2}
                value={docDetails}
                onChange={(e) => setDocDetails(e.target.value)}
                placeholder="Detailed steps or required clearance..."
                className="w-full rounded-xl border border-[#2B3831] bg-[#101715] px-3.5 py-2.5 text-xs text-[#F4F2ED] focus:outline-none focus:border-[#DFA76E]"
              />
            </label>
          </div>

          <div className="pt-3 border-t border-[#2B3831] flex items-center justify-end gap-2.5">
            <Button
              type="button"
              variant="ghost"
              size="md"
              disabled={submitting}
              onClick={() => setCreateModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="md" loading={submitting}>
              <span>{submitting ? 'Saving...' : 'Save Approved Record'}</span>
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};
