import React, { useState } from 'react';
import { ArrowRight, ExternalLink, Globe, Loader2, Sparkles, TrendingUp } from 'lucide-react';
import { SAMPLE_CHANNEL_PRESETS } from '../data/defaultSkills';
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

  const recommendedSkill =
    skills.find((s) => s.id === analysis?.recommendedSkillId) ?? skills[0];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onRunAnalysis();
  };

  return (
    <div className="space-y-8">
      {/* Header & Input Form */}
      <section className="rounded-xl border border-slate-800 bg-[#121722] p-6 md:p-8">
        <div className="max-w-3xl">
          <h1 className="text-2xl md:text-3xl font-bold text-white tracking-tight text-balance">
            Analyze your YouTube channel and gather live topic updates
          </h1>
          <p className="text-sm md:text-base text-slate-400 mt-2 leading-relaxed">
            Enter your YouTube channel handle or URL and the video topic you want to cover.
            VisualStage researches live web updates, collects verifiable sources, diagnoses content
            gaps, and pairs your channel with a reusable 3D video production skill.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-4">
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              YouTube Channel Handle, URL, or Niche
            </label>
            <input
              type="text"
              required
              value={channelInput}
              onChange={(e) => onChangeChannel(e.target.value)}
              placeholder="@YourChannel or Tech & AI Creator"
              className="w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-red-500"
            />
          </div>

          <div className="md:col-span-5">
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Video Topic for Research & 3D Production
            </label>
            <input
              type="text"
              required
              value={topicInput}
              onChange={(e) => onChangeTopic(e.target.value)}
              placeholder="e.g. Solid-state EV batteries breakthrough 2026"
              className="w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-red-500"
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
            <label className="block text-xs font-medium text-slate-400 mb-1.5">
              Creative Angle or Audience Goal (Optional)
            </label>
            <input
              type="text"
              value={goalInput}
              onChange={(e) => onChangeGoal(e.target.value)}
              placeholder="e.g. Maximize first-30-second retention with grounded facts and internet footage"
              className="w-full rounded-lg border border-slate-800 bg-slate-950/60 px-3.5 py-2 text-sm text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-red-500"
            />
          </div>
        </form>

        {/* Quick Preset Starters */}
        <div className="mt-5 pt-4 border-t border-slate-800/80 flex flex-wrap items-center gap-2 text-xs text-slate-400">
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
              className="text-left px-3 py-1.5 rounded-md border border-slate-800 bg-slate-900/70 hover:border-slate-600 hover:text-white transition-colors cursor-pointer"
            >
              {preset.channel.split('/')[0].trim()} · {preset.topic.slice(0, 34)}...
            </button>
          ))}
        </div>

        {analysisError && (
          <div className="mt-4 rounded-lg border border-red-500/40 bg-red-950/40 px-4 py-3 text-sm text-red-200">
            {analysisError}
          </div>
        )}
      </section>

      {/* Populated Analysis Results */}
      {isAnalyzing && !analysis && (
        <div className="rounded-xl border border-slate-800 bg-[#121722] p-10 text-center space-y-3">
          <Loader2 className="w-7 h-7 animate-spin text-red-500 mx-auto" />
          <p className="text-sm font-medium text-slate-200">
            Scanning live Google Search updates, channel positioning, and verifiable sources...
          </p>
        </div>
      )}

      {analysis && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 7 Cols: Channel Diagnosis & Suggested Titles */}
          <div className="lg:col-span-7 space-y-6">
            <div className="rounded-xl border border-slate-800 bg-[#121722] p-6 space-y-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-800 pb-4">
                <div>
                  <h2 className="text-xl font-bold text-white">{analysis.channelName}</h2>
                  <p className="text-xs text-slate-400 mt-1">
                    {analysis.niche} · Analyzed {new Date(analysis.analyzedAt).toLocaleDateString()}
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
                <h3 className="text-xs font-semibold text-slate-400 mb-1.5">Audience Profile</h3>
                <p className="text-sm text-slate-200 leading-relaxed">{analysis.audienceProfile}</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-800/80">
                <div>
                  <h4 className="text-xs font-semibold text-emerald-400 mb-2">Channel Strengths</h4>
                  <ul className="space-y-1.5 text-xs text-slate-300 leading-relaxed">
                    {analysis.contentStrengths.map((item, i) => (
                      <li key={i}>• {item}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4 className="text-xs font-semibold text-amber-400 mb-2">
                    Retention Opportunities
                  </h4>
                  <ul className="space-y-1.5 text-xs text-slate-300 leading-relaxed">
                    {analysis.retentionOpportunities.map((item, i) => (
                      <li key={i}>• {item}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4 className="text-xs font-semibold text-sky-400 mb-2">Content Gaps to Own</h4>
                  <ul className="space-y-1.5 text-xs text-slate-300 leading-relaxed">
                    {analysis.contentGaps.map((item, i) => (
                      <li key={i}>• {item}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>

            {/* Suggested Titles & Recommended Skill */}
            <div className="rounded-xl border border-slate-800 bg-[#121722] p-6 space-y-5">
              <div>
                <h3 className="text-base font-semibold text-white">High-Retention Video Angles</h3>
                <div className="mt-3 space-y-2">
                  {analysis.suggestedTitles.map((item, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setSelectedTitleIdx(idx)}
                      className={`w-full text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                        selectedTitleIdx === idx
                          ? 'border-red-500/70 bg-slate-900 text-white'
                          : 'border-slate-800 bg-slate-950/50 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="text-sm font-semibold">{item.title}</div>
                      <div className="text-xs text-slate-400 mt-1">{item.angle}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="text-xs text-slate-400">Recommended Production Skill</div>
                  <div className="text-base font-semibold text-white mt-0.5 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-amber-400" />
                    {recommendedSkill.name}
                  </div>
                  <p className="text-xs text-slate-400 mt-1">{analysis.recommendationReason}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onProduceWithSkill(recommendedSkill.id)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-100 hover:bg-white text-slate-950 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Launch 3D Studio <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Right 5 Cols: Live Topic Updates & Grounded Web Sources */}
          <div className="lg:col-span-5 space-y-6">
            <div className="rounded-xl border border-slate-800 bg-[#121722] p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-white">Live Topic Updates</h3>
                <span className="text-xs font-mono text-slate-400 tabular-nums">
                  {analysis.topicUpdates.length} updates
                </span>
              </div>

              <div className="divide-y divide-slate-800/80">
                {analysis.topicUpdates.map((upd, i) => (
                  <div key={i} className="py-3.5 first:pt-0 last:pb-0 space-y-1">
                    <div className="text-xs text-amber-400 font-medium">{upd.recencyLabel}</div>
                    <div className="text-sm font-semibold text-white">{upd.headline}</div>
                    <p className="text-xs text-slate-300 leading-relaxed">{upd.summary}</p>
                    <p className="text-xs text-slate-400">Video hook: {upd.impactAngle}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#121722] p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-white flex items-center gap-2">
                  <Globe className="w-4 h-4 text-sky-400" /> Grounded Sources
                </h3>
                <span className="text-xs font-mono text-slate-400 tabular-nums">
                  {analysis.sources.length} cited
                </span>
              </div>

              {analysis.sources.length === 0 ? (
                <p className="text-xs text-slate-400">
                  No external web links were returned for this query. Try a more specific topic.
                </p>
              ) : (
                <div className="space-y-2">
                  {analysis.sources.map((src) => (
                    <a
                      key={src.url}
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-start justify-between gap-3 p-3 rounded-lg border border-slate-800 bg-slate-950/60 hover:border-slate-600 transition-colors group"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-100 group-hover:text-white truncate">
                          {src.title}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400 truncate mt-0.5">
                          {src.domain}
                        </div>
                      </div>
                      <ExternalLink className="w-3.5 h-3.5 text-slate-500 group-hover:text-slate-200 shrink-0 mt-0.5" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {/* App Description & Workflow Overview */}
      <section className="rounded-xl border border-slate-800/80 bg-[#121722]/80 p-6 md:p-8 space-y-5">
        <div className="max-w-3xl">
          <h2 className="text-lg font-bold text-white">About VisualStage</h2>
          <p className="text-sm text-slate-300 mt-1.5 leading-relaxed">
            VisualStage is an end-to-end YouTube creator intelligence and 3D video production studio.
            It connects channel strategy, reusable video formatting skills, real-time web research,
            3D animated character narration, and live internet B-roll footage into a single browser
            workflow that renders export-ready 16:9 videos.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 pt-4 border-t border-slate-800/80">
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-white">01. Channel Analysis</div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Evaluates your channel niche, audience profile, retention opportunities, content gaps,
              and high-CTR title angles tailored to your target topic.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-white">02. Reusable Creator Skills</div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Define and reuse production blueprints that control hook formulas, pacing, citation
              density, scene layouts, 3D presenter style, and voice delivery.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-white">03. 3D Character & Voice</div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Animates 3D studio presenters with scene-aware moods, camera presets, and real-time
              lip-sync driven by Gemini text-to-speech voiceovers.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-white">04. Live Sources & Video</div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Pulls current topic updates, cited web links, and matching internet video clips per
              scene, then composites everything into a downloadable .webm video.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
