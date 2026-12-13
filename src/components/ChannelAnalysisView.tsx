import React, { useEffect, useState } from 'react';
import { ArrowRight, ExternalLink, Globe, Loader2, Sparkles, TrendingUp } from 'lucide-react';
import { SAMPLE_CHANNEL_PRESETS } from '../data/defaultSkills';
import { formatSafeDate, sanitizeHttpUrl } from '../lib/validation';
import type { ChannelAnalysisResult, ProductionSkill } from '../types';

interface ChannelAnalysisViewProps {
  channelInput: string;
  topicInput: string;
  goalInput: string;
  onChangeChannel: (val: string) => void;
  onChangeTopic: (val: string) => void;
  onChangeGoal: (val: string) => void;
  analysis: ChannelAnalysisResult | null;
  skills: ProductionSkill[];
  isAnalyzing: boolean;
  analysisError: string;
  onRunAnalysis: (overrideChannel?: string, overrideTopic?: string, overrideGoal?: string) => Promise<void>;
  onProduceWithSkill: (skillId: string) => void;
}

export const ChannelAnalysisView: React.FC<ChannelAnalysisViewProps> = ({
  channelInput,
  topicInput,
  goalInput,
  onChangeChannel,
  onChangeTopic,
  onChangeGoal,
  analysis,
  skills,
  isAnalyzing,
  analysisError,
  onRunAnalysis,
  onProduceWithSkill,
}) => {
  const [selectedTitleIdx, setSelectedTitleIdx] = useState(0);

  useEffect(() => {
    setSelectedTitleIdx(0);
  }, [analysis?.analyzedAt]);

  const recommendedSkill =
    skills.find((s) => s.id === analysis?.recommendedSkillId) ?? skills[0];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onRunAnalysis();
  };

  return (
    <div className="space-y-8">
      {/* Header & Input Form */}
      <section className="rounded-xl border vs-surface p-6 md:p-8 shadow-xs">
        <div className="max-w-3xl">
          <h1 className="text-2xl md:text-3xl font-bold vs-text tracking-tight text-balance">
            Analyze your YouTube channel and gather live topic updates
          </h1>
          <p className="text-sm md:text-base vs-text-muted mt-2 leading-relaxed">
            Enter your YouTube channel handle or URL and the video topic you want to cover.
            VisualStage researches live web updates, collects verifiable sources, diagnoses content
            gaps, and pairs your channel with a reusable 3D video production skill.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-4">
            <label className="block text-xs font-medium vs-text-secondary mb-1.5">
              YouTube Channel Handle, URL, or Niche
            </label>
            <input
              type="text"
              required
              value={channelInput}
              onChange={(e) => onChangeChannel(e.target.value)}
              placeholder="@YourChannel or Tech & AI Creator"
              className="w-full rounded-lg border vs-input px-3.5 py-2.5 text-sm focus:outline-none focus:border-red-500"
            />
          </div>

          <div className="md:col-span-5">
            <label className="block text-xs font-medium vs-text-secondary mb-1.5">
              Video Topic for Research & 3D Production
            </label>
            <input
              type="text"
              required
              value={topicInput}
              onChange={(e) => onChangeTopic(e.target.value)}
              placeholder="e.g. Solid-state EV batteries breakthrough 2026"
              className="w-full rounded-lg border vs-input px-3.5 py-2.5 text-sm focus:outline-none focus:border-red-500"
            />
          </div>

          <div className="md:col-span-3 flex items-end">
            <button
              type="submit"
              disabled={isAnalyzing}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-60 px-4 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Analyzing...
                </>
              ) : (
                <>
                  <TrendingUp className="w-4 h-4" /> Analyze Channel
                </>
              )}
            </button>
          </div>

          <div className="md:col-span-12">
            <label className="block text-xs font-medium vs-text-muted mb-1.5">
              Creative Angle or Audience Goal (Optional)
            </label>
            <input
              type="text"
              value={goalInput}
              onChange={(e) => onChangeGoal(e.target.value)}
              placeholder="e.g. Maximize first-30-second retention with grounded facts and internet footage"
              className="w-full rounded-lg border vs-input px-3.5 py-2 text-sm focus:outline-none focus:border-red-500"
            />
          </div>
        </form>

        {/* Quick Preset Starters */}
        <div className="mt-5 pt-4 border-t vs-border flex flex-wrap items-center gap-2 text-xs vs-text-muted">
          <span>Sample channels:</span>
          {SAMPLE_CHANNEL_PRESETS.map((preset) => (
            <button
              key={preset.channel}
              type="button"
              disabled={isAnalyzing}
              onClick={() => {
                onChangeChannel(preset.channel);
                onChangeTopic(preset.topic);
                onChangeGoal(preset.goal);
                onRunAnalysis(preset.channel, preset.topic, preset.goal);
              }}
              className="text-left px-3 py-1.5 rounded-md border vs-inset vs-border vs-text-secondary hover:vs-text hover:vs-border-strong transition-colors cursor-pointer"
            >
              {preset.channel.split('/')[0].trim()} · {preset.topic.slice(0, 34)}...
            </button>
          ))}
        </div>

        {analysisError && (
          <div className="mt-4 rounded-lg border vs-alert-error px-4 py-3 text-sm">
            {analysisError}
          </div>
        )}
      </section>

      {/* Populated Analysis Results */}
      {isAnalyzing && !analysis && (
        <div className="rounded-xl border vs-surface p-10 text-center space-y-3">
          <Loader2 className="w-7 h-7 animate-spin text-red-500 mx-auto" />
          <p className="text-sm font-medium vs-text-secondary">
            Scanning live Google Search updates, channel positioning, and verifiable sources...
          </p>
        </div>
      )}

      {analysis && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 7 Cols: Channel Diagnosis & Suggested Titles */}
          <div className="lg:col-span-7 space-y-6">
            <div className="rounded-xl border vs-surface p-6 space-y-5 shadow-xs">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b vs-border pb-4">
                <div>
                  <h2 className="text-xl font-bold vs-text">{analysis.channelName}</h2>
                  <p className="text-xs vs-text-muted mt-1">
                    {analysis.niche} · Analyzed {formatSafeDate(analysis.analyzedAt)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onProduceWithSkill(recommendedSkill.id)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  Produce 3D Video <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div>
                <h3 className="text-xs font-semibold vs-text-muted mb-1.5">Audience Profile</h3>
                <p className="text-sm vs-text-secondary leading-relaxed">{analysis.audienceProfile}</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t vs-border">
                <div>
                  <h4 className="text-xs font-semibold vs-accent-emerald mb-2">Channel Strengths</h4>
                  <ul className="space-y-1.5 text-xs vs-text-secondary leading-relaxed">
                    {analysis.contentStrengths.map((item, i) => (
                      <li key={i}>• {item}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4 className="text-xs font-semibold vs-accent-amber mb-2">
                    Retention Opportunities
                  </h4>
                  <ul className="space-y-1.5 text-xs vs-text-secondary leading-relaxed">
                    {analysis.retentionOpportunities.map((item, i) => (
                      <li key={i}>• {item}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4 className="text-xs font-semibold vs-accent-sky mb-2">Content Gaps to Own</h4>
                  <ul className="space-y-1.5 text-xs vs-text-secondary leading-relaxed">
                    {analysis.contentGaps.map((item, i) => (
                      <li key={i}>• {item}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>

            {/* Suggested Titles & Recommended Skill */}
            <div className="rounded-xl border vs-surface p-6 space-y-5 shadow-xs">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-semibold vs-text">High-Retention Video Angles</h3>
                  <span className="text-[11px] vs-text-muted">Click an angle to set Studio topic</span>
                </div>
                <div className="mt-3 space-y-2">
                  {analysis.suggestedTitles.map((item, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setSelectedTitleIdx(idx);
                        onChangeTopic(item.title);
                      }}
                      className={`w-full text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                        selectedTitleIdx === idx
                          ? 'border-red-500/70 vs-surface-selected vs-text'
                          : 'vs-inset vs-border vs-text-secondary hover:vs-border-strong'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold">{item.title}</span>
                        {selectedTitleIdx === idx && (
                          <span className="text-[11px] font-medium vs-accent-emerald shrink-0">
                            Active Topic
                          </span>
                        )}
                      </div>
                      <div className="text-xs vs-text-muted mt-1">{item.angle}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t vs-border flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="text-xs vs-text-muted">Recommended Production Skill</div>
                  <div className="text-base font-semibold vs-text mt-0.5 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 vs-accent-amber" />
                    {recommendedSkill.name}
                  </div>
                  <p className="text-xs vs-text-muted mt-1">{analysis.recommendationReason}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onProduceWithSkill(recommendedSkill.id)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg vs-btn-contrast text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Launch 3D Studio <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Right 5 Cols: Live Topic Updates & Grounded Web Sources */}
          <div className="lg:col-span-5 space-y-6">
            <div className="rounded-xl border vs-surface p-6 space-y-4 shadow-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold vs-text">Live Topic Updates</h3>
                <span className="text-xs font-mono vs-text-muted tabular-nums">
                  {analysis.topicUpdates.length} updates
                </span>
              </div>

              <div className="divide-y vs-divide">
                {analysis.topicUpdates.map((upd, i) => (
                  <div key={i} className="py-3.5 first:pt-0 last:pb-0 space-y-1">
                    <div className="text-xs vs-accent-amber font-medium">{upd.recencyLabel}</div>
                    <div className="text-sm font-semibold vs-text">{upd.headline}</div>
                    <p className="text-xs vs-text-secondary leading-relaxed">{upd.summary}</p>
                    <p className="text-xs vs-text-muted">Video hook: {upd.impactAngle}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border vs-surface p-6 space-y-4 shadow-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold vs-text flex items-center gap-2">
                  <Globe className="w-4 h-4 vs-accent-sky" /> Grounded Sources
                </h3>
                <span className="text-xs font-mono vs-text-muted tabular-nums">
                  {analysis.sources.length} cited
                </span>
              </div>

              {analysis.sources.length === 0 ? (
                <p className="text-xs vs-text-muted">
                  No external web links were returned for this query. Try a more specific topic.
                </p>
              ) : (
                <div className="space-y-2">
                  {analysis.sources.map((src) => {
                    const safeHref = sanitizeHttpUrl(src.url);
                    if (!safeHref) return null;
                    return (
                      <a
                        key={safeHref}
                        href={safeHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-start justify-between gap-3 p-3 rounded-lg border vs-inset vs-border hover:vs-border-strong transition-colors group"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium vs-text truncate">
                            {src.title}
                          </div>
                          <div className="text-[11px] font-mono vs-text-muted truncate mt-0.5">
                            {src.domain}
                          </div>
                        </div>
                        <ExternalLink className="w-3.5 h-3.5 vs-text-subtle group-hover:vs-text shrink-0 mt-0.5" />
                      </a>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* App Description & Workflow Overview */}
      <section className="rounded-xl border vs-surface-soft p-6 md:p-8 space-y-5 shadow-xs">
        <div className="max-w-3xl">
          <h2 className="text-lg font-bold vs-text">About VisualStage</h2>
          <p className="text-sm vs-text-secondary mt-1.5 leading-relaxed">
            VisualStage is an end-to-end YouTube creator intelligence and 3D video production studio.
            It connects channel strategy, reusable video formatting skills, real-time web research,
            3D animated character narration, and live internet B-roll footage into a single browser
            workflow that renders export-ready 16:9 videos.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 pt-4 border-t vs-border">
          <div className="space-y-1.5">
            <div className="text-xs font-semibold vs-text">01. Channel Analysis</div>
            <p className="text-xs vs-text-muted leading-relaxed">
              Evaluates your channel niche, audience profile, retention opportunities, content gaps,
              and high-CTR title angles tailored to your target topic.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-semibold vs-text">02. Reusable Creator Skills</div>
            <p className="text-xs vs-text-muted leading-relaxed">
              Define and reuse production blueprints that control hook formulas, pacing, citation
              density, scene layouts, 3D presenter style, and voice delivery.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-semibold vs-text">03. 3D Character & Voice</div>
            <p className="text-xs vs-text-muted leading-relaxed">
              Animates 3D studio presenters with scene-aware moods, custom photo costumes, camera
              presets, and real-time lip-sync driven by Gemini voiceovers.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-semibold vs-text">04. Live Sources & Video</div>
            <p className="text-xs vs-text-muted leading-relaxed">
              Pulls current topic updates, cited web links, and matching internet video clips per
              scene, then composites everything into a downloadable .webm video.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
