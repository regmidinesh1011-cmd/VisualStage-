import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowRight,
  FolderKanban,
  Layers,
  Pin,
  PinOff,
  Search,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { formatErrorMessage, formatSafeDate } from '../lib/validation';
import type {
  ChannelAnalysisRecord,
  LibraryItemStatus,
  ProductionSkill,
} from '../types';

type TypeFilter = 'all' | 'analyses' | 'skills';
type StatusFilter = 'all' | LibraryItemStatus;

interface LibraryViewProps {
  analyses: ChannelAnalysisRecord[];
  customSkills: ProductionSkill[];
  onReopenAnalysis: (record: ChannelAnalysisRecord) => void;
  onLaunchAnalysisInStudio: (record: ChannelAnalysisRecord) => void;
  onUpdateAnalysisStatus: (id: string, status: LibraryItemStatus) => Promise<void>;
  onDeleteAnalysis: (id: string) => Promise<void>;
  onUseSkillInStudio: (skillId: string) => void;
  onOpenSkillInEditor: (skillId: string) => void;
  onUpdateSkillStatus: (id: string, status: LibraryItemStatus) => Promise<void>;
  onDeleteSkill: (id: string) => Promise<void>;
  onGoToAnalysis: () => void;
  onGoToSkills: () => void;
}

function normalizeChannelGroup(raw: string): string {
  const cleaned = raw.trim();
  if (!cleaned) return 'General Workspace';
  if (cleaned.includes('youtube.com/')) {
    const match = cleaned.match(/youtube\.com\/(@[^/?#]+|c\/[^/?#]+|channel\/[^/?#]+)/i);
    if (match?.[1]) return match[1];
  }
  return cleaned;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  analyses,
  customSkills,
  onReopenAnalysis,
  onLaunchAnalysisInStudio,
  onUpdateAnalysisStatus,
  onDeleteAnalysis,
  onUseSkillInStudio,
  onOpenSkillInEditor,
  onUpdateSkillStatus,
  onDeleteSkill,
  onGoToAnalysis,
  onGoToSkills,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [groupByChannel, setGroupByChannel] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string>('');

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredAnalyses = useMemo(() => {
    return analyses
      .filter((item) => {
        const statusMatch =
          statusFilter === 'all' ? item.status !== 'archived' : item.status === statusFilter;
        if (!statusMatch) return false;
        if (!normalizedQuery) return true;
        const haystack = [
          item.channelInput,
          item.channelName,
          item.topic,
          item.niche,
          item.audienceProfile,
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(normalizedQuery);
      })
      .sort((a, b) => {
        if (a.status === 'pinned' && b.status !== 'pinned') return -1;
        if (b.status === 'pinned' && a.status !== 'pinned') return 1;
        return new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime();
      });
  }, [analyses, statusFilter, normalizedQuery]);

  const filteredSkills = useMemo(() => {
    return customSkills
      .filter((sk) => {
        const st = sk.status ?? 'active';
        const statusMatch = statusFilter === 'all' ? st !== 'archived' : st === statusFilter;
        if (!statusMatch) return false;
        if (!normalizedQuery) return true;
        const haystack = [
          sk.name,
          sk.category,
          sk.channelTag || '',
          sk.description,
          sk.hookFormula,
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(normalizedQuery);
      })
      .sort((a, b) => {
        if (a.status === 'pinned' && b.status !== 'pinned') return -1;
        if (b.status === 'pinned' && a.status !== 'pinned') return 1;
        return a.name.localeCompare(b.name);
      });
  }, [customSkills, statusFilter, normalizedQuery]);

  const visibleAnalyses = typeFilter === 'skills' ? [] : filteredAnalyses;
  const visibleSkills = typeFilter === 'analyses' ? [] : filteredSkills;

  const groupedByChannel = useMemo(() => {
    const groups = new Map<
      string,
      { channelLabel: string; analyses: ChannelAnalysisRecord[]; skills: ProductionSkill[] }
    >();

    const ensureGroup = (rawLabel: string) => {
      const label = normalizeChannelGroup(rawLabel);
      const key = label.toLowerCase();
      let existing = groups.get(key);
      if (!existing) {
        existing = { channelLabel: label, analyses: [], skills: [] };
        groups.set(key, existing);
      }
      return existing;
    };

    for (const an of visibleAnalyses) {
      ensureGroup(an.channelInput || an.channelName).analyses.push(an);
    }
    for (const sk of visibleSkills) {
      ensureGroup(sk.channelTag || 'General Skills').skills.push(sk);
    }

    return Array.from(groups.values());
  }, [visibleAnalyses, visibleSkills]);

  const pinnedCount =
    analyses.filter((a) => a.status === 'pinned').length +
    customSkills.filter((s) => s.status === 'pinned').length;

  const totalSaved = analyses.length + customSkills.length;
  const totalVisible = visibleAnalyses.length + visibleSkills.length;

  const handleToggleAnalysisPin = async (item: ChannelAnalysisRecord) => {
    setBusyId(item.id);
    setActionError('');
    try {
      const next: LibraryItemStatus = item.status === 'pinned' ? 'active' : 'pinned';
      await onUpdateAnalysisStatus(item.id, next);
    } catch (err) {
      setActionError(formatErrorMessage(err, 'Unable to update analysis status.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleAnalysisArchive = async (item: ChannelAnalysisRecord) => {
    setBusyId(item.id);
    setActionError('');
    try {
      const next: LibraryItemStatus = item.status === 'archived' ? 'active' : 'archived';
      await onUpdateAnalysisStatus(item.id, next);
    } catch (err) {
      setActionError(formatErrorMessage(err, 'Unable to archive analysis.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleSkillPin = async (sk: ProductionSkill) => {
    setBusyId(sk.id);
    setActionError('');
    try {
      const next: LibraryItemStatus = sk.status === 'pinned' ? 'active' : 'pinned';
      await onUpdateSkillStatus(sk.id, next);
    } catch (err) {
      setActionError(formatErrorMessage(err, 'Unable to update skill status.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleSkillArchive = async (sk: ProductionSkill) => {
    setBusyId(sk.id);
    setActionError('');
    try {
      const next: LibraryItemStatus = sk.status === 'archived' ? 'active' : 'archived';
      await onUpdateSkillStatus(sk.id, next);
    } catch (err) {
      setActionError(formatErrorMessage(err, 'Unable to archive skill.'));
    } finally {
      setBusyId(null);
    }
  };

  const renderAnalysisCard = (item: ChannelAnalysisRecord) => {
    const isBusy = busyId === item.id;
    const isConfirmingDelete = confirmDeleteId === item.id;
    return (
      <article
        key={item.id}
        className="rounded-xl border vs-surface hover:vs-border-strong p-5 flex flex-col justify-between gap-4 transition-colors shadow-xs"
      >
        <div className="space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="text-xs vs-text-muted">
              Channel Analysis · {item.channelName} ·{' '}
              <span className="font-mono tabular-nums">
                {formatSafeDate(item.createdAt)}
              </span>
              {item.status !== 'active' && (
                <>
                  {' '}
                  ·{' '}
                  <span
                    className={
                      item.status === 'pinned' ? 'vs-accent-amber font-medium' : 'vs-text-subtle'
                    }
                  >
                    {item.status === 'pinned' ? 'Pinned' : 'Archived'}
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleToggleAnalysisPin(item)}
                aria-label={item.status === 'pinned' ? 'Unpin analysis' : 'Pin analysis'}
                title={item.status === 'pinned' ? 'Unpin' : 'Pin'}
                className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                  item.status === 'pinned'
                    ? 'vs-accent-amber bg-amber-500/10 hover:bg-amber-500/20'
                    : 'vs-text-muted hover:vs-text hover:vs-elevated'
                }`}
              >
                {item.status === 'pinned' ? (
                  <PinOff className="w-3.5 h-3.5" />
                ) : (
                  <Pin className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleToggleAnalysisArchive(item)}
                aria-label={item.status === 'archived' ? 'Restore analysis' : 'Archive analysis'}
                title={item.status === 'archived' ? 'Restore' : 'Archive'}
                className="p-1.5 rounded-md vs-text-muted hover:vs-text hover:vs-elevated transition-colors cursor-pointer"
              >
                {item.status === 'archived' ? (
                  <ArchiveRestore className="w-3.5 h-3.5" />
                ) : (
                  <Archive className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setConfirmDeleteId(isConfirmingDelete ? null : item.id)}
                aria-label={`Delete ${item.topic}`}
                title="Delete"
                className="p-1.5 rounded-md vs-text-muted hover:vs-accent-red hover:vs-elevated transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <h3 className="text-base font-bold vs-text leading-snug">{item.topic}</h3>

          <p className="text-xs vs-text-secondary leading-relaxed line-clamp-2">
            {item.audienceProfile || item.recommendationReason || item.niche}
          </p>

          <div className="text-xs font-mono vs-text-muted tabular-nums pt-1">
            {item.niche} · {item.sourceCount} sources · {item.updateCount} updates
          </div>
        </div>

        {isConfirmingDelete ? (
          <div className="pt-3 border-t vs-border flex items-center justify-between gap-2">
            <span className="text-xs vs-accent-red">Remove saved analysis?</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="px-2.5 py-1 rounded-md border vs-border-strong text-xs vs-text-secondary hover:vs-text cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={async () => {
                  setBusyId(item.id);
                  setActionError('');
                  try {
                    await onDeleteAnalysis(item.id);
                    setConfirmDeleteId(null);
                  } catch (err) {
                    setActionError(formatErrorMessage(err, 'Unable to delete analysis.'));
                  } finally {
                    setBusyId(null);
                  }
                }}
                className="px-2.5 py-1 rounded-md bg-red-600 hover:bg-red-500 text-xs font-semibold text-white cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        ) : (
          <div className="pt-3 border-t vs-border flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onReopenAnalysis(item)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border vs-inset vs-border-strong hover:vs-elevated text-xs font-semibold vs-text transition-colors cursor-pointer whitespace-nowrap"
            >
              <TrendingUp className="w-3.5 h-3.5" /> Reopen Analysis
            </button>

            <button
              type="button"
              onClick={() => onLaunchAnalysisInStudio(item)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg vs-btn-contrast text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              Produce 3D Video <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </article>
    );
  };

  const renderSkillCard = (skill: ProductionSkill) => {
    const isBusy = busyId === skill.id;
    const isConfirmingDelete = confirmDeleteId === skill.id;
    const status = skill.status ?? 'active';

    return (
      <article
        key={skill.id}
        className="rounded-xl border vs-surface hover:vs-border-strong p-5 flex flex-col justify-between gap-4 transition-colors shadow-xs"
      >
        <div className="space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="text-xs vs-text-muted">
              Custom Skill · {skill.channelTag || skill.category} · {skill.pacing} pacing
              {status !== 'active' && (
                <>
                  {' '}
                  ·{' '}
                  <span
                    className={status === 'pinned' ? 'vs-accent-amber font-medium' : 'vs-text-subtle'}
                  >
                    {status === 'pinned' ? 'Pinned' : 'Archived'}
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleToggleSkillPin(skill)}
                aria-label={status === 'pinned' ? 'Unpin skill' : 'Pin skill'}
                title={status === 'pinned' ? 'Unpin' : 'Pin'}
                className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                  status === 'pinned'
                    ? 'vs-accent-amber bg-amber-500/10 hover:bg-amber-500/20'
                    : 'vs-text-muted hover:vs-text hover:vs-elevated'
                }`}
              >
                {status === 'pinned' ? (
                  <PinOff className="w-3.5 h-3.5" />
                ) : (
                  <Pin className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleToggleSkillArchive(skill)}
                aria-label={status === 'archived' ? 'Restore skill' : 'Archive skill'}
                title={status === 'archived' ? 'Restore' : 'Archive'}
                className="p-1.5 rounded-md vs-text-muted hover:vs-text hover:vs-elevated transition-colors cursor-pointer"
              >
                {status === 'archived' ? (
                  <ArchiveRestore className="w-3.5 h-3.5" />
                ) : (
                  <Archive className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setConfirmDeleteId(isConfirmingDelete ? null : skill.id)}
                aria-label={`Delete ${skill.name}`}
                title="Delete"
                className="p-1.5 rounded-md vs-text-muted hover:vs-accent-red hover:vs-elevated transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <h3 className="text-base font-bold vs-text leading-snug">{skill.name}</h3>
          <p className="text-xs vs-text-secondary leading-relaxed line-clamp-2">{skill.description}</p>
          <div className="text-xs vs-text-muted pt-1">
            Host: <span className="capitalize vs-text font-medium">{skill.characterArchetype}</span> ·{' '}
            {skill.voiceName} voice · {skill.defaultLayout.replace('_', ' ')}
          </div>
        </div>

        {isConfirmingDelete ? (
          <div className="pt-3 border-t vs-border flex items-center justify-between gap-2">
            <span className="text-xs vs-accent-red">Delete custom skill?</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="px-2.5 py-1 rounded-md border vs-border-strong text-xs vs-text-secondary hover:vs-text cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={async () => {
                  setBusyId(skill.id);
                  setActionError('');
                  try {
                    await onDeleteSkill(skill.id);
                    setConfirmDeleteId(null);
                  } catch (err) {
                    setActionError(formatErrorMessage(err, 'Unable to delete skill.'));
                  } finally {
                    setBusyId(null);
                  }
                }}
                className="px-2.5 py-1 rounded-md bg-red-600 hover:bg-red-500 text-xs font-semibold text-white cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        ) : (
          <div className="pt-3 border-t vs-border flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onOpenSkillInEditor(skill.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border vs-inset vs-border-strong hover:vs-elevated text-xs font-semibold vs-text transition-colors cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" /> Reopen Skill
            </button>

            <button
              type="button"
              onClick={() => onUseSkillInStudio(skill.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg vs-btn-contrast text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              Use in Studio <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header & Summary Strip */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold vs-text tracking-tight">Project Library</h1>
          <p className="text-sm vs-text-muted mt-1 max-w-2xl">
            Browse, search, organize, and reopen saved YouTube channel analyses and custom creator
            skills across your channels.
          </p>
        </div>

        <div className="grid grid-cols-4 gap-3 shrink-0">
          <div className="rounded-lg border vs-surface px-3.5 py-2 text-center">
            <div className="text-base font-bold font-mono vs-text tabular-nums">
              {totalSaved}
            </div>
            <div className="text-[11px] vs-text-muted">Saved</div>
          </div>
          <div className="rounded-lg border vs-surface px-3.5 py-2 text-center">
            <div className="text-base font-bold font-mono vs-accent-amber tabular-nums">
              {pinnedCount}
            </div>
            <div className="text-[11px] vs-text-muted">Pinned</div>
          </div>
          <div className="rounded-lg border vs-surface px-3.5 py-2 text-center">
            <div className="text-base font-bold font-mono vs-text tabular-nums">
              {analyses.length}
            </div>
            <div className="text-[11px] vs-text-muted">Audits</div>
          </div>
          <div className="rounded-lg border vs-surface px-3.5 py-2 text-center">
            <div className="text-base font-bold font-mono vs-text tabular-nums">
              {customSkills.length}
            </div>
            <div className="text-[11px] vs-text-muted">Skills</div>
          </div>
        </div>
      </div>

      {/* Unified Search, Status Filters, and Channel Grouping Toolbar */}
      <div className="rounded-xl border vs-surface p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 vs-text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by YouTube channel, video topic, niche, or skill name..."
            className="w-full rounded-lg border vs-input pl-10 pr-4 py-2 text-sm focus:outline-none focus:border-red-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Status Filter Buttons */}
          <div className="flex items-center gap-1 p-1 vs-inset rounded-lg border vs-border">
            {(
              [
                ['all', 'All Active'],
                ['pinned', 'Pinned'],
                ['active', 'Active'],
                ['archived', 'Archived'],
              ] as Array<[StatusFilter, string]>
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setStatusFilter(val)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === val
                    ? 'vs-elevated vs-text'
                    : 'vs-text-muted hover:vs-text'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Type Filter Buttons */}
          <div className="flex items-center gap-1 p-1 vs-inset rounded-lg border vs-border">
            {(
              [
                ['all', 'All Types'],
                ['analyses', 'Analyses'],
                ['skills', 'Custom Skills'],
              ] as Array<[TypeFilter, string]>
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setTypeFilter(val)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  typeFilter === val
                    ? 'vs-elevated vs-text'
                    : 'vs-text-muted hover:vs-text'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Channel Grouping Toggle */}
          <button
            type="button"
            onClick={() => setGroupByChannel((v) => !v)}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              groupByChannel
                ? 'border-red-500/70 bg-red-600/15 vs-text'
                : 'vs-inset vs-border-strong vs-text-secondary hover:vs-text'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Group by Channel
          </button>
        </div>
      </div>

      {actionError && (
        <div className="rounded-lg border vs-alert-error px-4 py-3 text-sm">
          {actionError}
        </div>
      )}

      {/* Empty States */}
      {totalSaved === 0 && (
        <div className="rounded-xl border vs-surface p-12 text-center space-y-4">
          <FolderKanban className="w-10 h-10 vs-text-subtle mx-auto" />
          <div className="space-y-1.5">
            <h2 className="text-lg font-bold vs-text">Your Project Library is empty</h2>
            <p className="text-sm vs-text-muted max-w-lg mx-auto">
              Run a YouTube channel analysis or create a custom 3D production skill to save your
              projects here for instant reopening and channel organization.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onGoToAnalysis}
              className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-semibold text-white cursor-pointer"
            >
              Run Channel Analysis
            </button>
            <button
              type="button"
              onClick={onGoToSkills}
              className="px-4 py-2 rounded-lg border vs-elevated text-xs font-semibold cursor-pointer"
            >
              Create Custom Skill
            </button>
          </div>
        </div>
      )}

      {totalSaved > 0 && totalVisible === 0 && (
        <div className="rounded-xl border vs-surface p-10 text-center space-y-3">
          <h2 className="text-base font-semibold vs-text">No saved items match your filters</h2>
          <p className="text-xs vs-text-muted">
            Try switching the status tab or clearing your search query.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setStatusFilter('all');
              setTypeFilter('all');
            }}
            className="px-4 py-2 rounded-lg border vs-elevated text-xs font-semibold cursor-pointer"
          >
            Clear Filters
          </button>
        </div>
      )}

      {/* Channel-Grouped View */}
      {totalVisible > 0 && groupByChannel && (
        <div className="space-y-8">
          {groupedByChannel.map((group) => (
            <section key={group.channelLabel} className="space-y-4">
              <div className="flex items-baseline justify-between border-b vs-border pb-2">
                <h2 className="text-lg font-bold vs-text">{group.channelLabel}</h2>
                <span className="text-xs font-mono vs-text-muted tabular-nums">
                  {group.analyses.length} analyses · {group.skills.length} skills
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {group.analyses.map(renderAnalysisCard)}
                {group.skills.map(renderSkillCard)}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Flat Split View */}
      {totalVisible > 0 && !groupByChannel && (
        <div className="space-y-8">
          {visibleAnalyses.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-baseline justify-between border-b vs-border pb-2">
                <h2 className="text-lg font-bold vs-text">Saved Channel Analyses</h2>
                <span className="text-xs font-mono vs-text-muted tabular-nums">
                  {visibleAnalyses.length} saved
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {visibleAnalyses.map(renderAnalysisCard)}
              </div>
            </section>
          )}

          {visibleSkills.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-baseline justify-between border-b vs-border pb-2">
                <h2 className="text-lg font-bold vs-text">Saved Custom Creator Skills</h2>
                <span className="text-xs font-mono vs-text-muted tabular-nums">
                  {visibleSkills.length} saved
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {visibleSkills.map(renderSkillCard)}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
