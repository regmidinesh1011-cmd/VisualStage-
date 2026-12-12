import React, { useState } from 'react';
import { ArrowRight, Plus, Trash2 } from 'lucide-react';
import type {
  CharacterArchetype,
  ProductionSkill,
  SceneLayoutMode,
  VoicePersona,
} from '../types';

interface SkillsViewProps {
  skills: ProductionSkill[];
  selectedSkillId: string;
  onSelectSkill: (id: string) => void;
  onUseSkillInStudio: (id: string) => void;
  onAddCustomSkill: (skill: ProductionSkill) => void;
  onDeleteCustomSkill: (id: string) => void;
}

export const SkillsView: React.FC<SkillsViewProps> = ({
  skills,
  selectedSkillId,
  onSelectSkill,
  onUseSkillInStudio,
  onAddCustomSkill,
  onDeleteCustomSkill,
}) => {
  const [showCreator, setShowCreator] = useState(false);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Channel Format');
  const [description, setDescription] = useState('');
  const [hookFormula, setHookFormula] = useState('');
  const [pacing, setPacing] = useState<ProductionSkill['pacing']>('fast');
  const [citationDensity, setCitationDensity] = useState<ProductionSkill['citationDensity']>('high');
  const [defaultLayout, setDefaultLayout] = useState<SceneLayoutMode>('split_screen');
  const [characterArchetype, setCharacterArchetype] = useState<CharacterArchetype>('alex');
  const [voiceName, setVoiceName] = useState<VoicePersona>('Kore');
  const [voiceStyle, setVoiceStyle] = useState('Engaging, crisp YouTube host');

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !description.trim()) return;
    const newSkill: ProductionSkill = {
      id: `custom-skill-${Date.now()}`,
      name: name.trim(),
      category: category.trim() || 'Custom Skill',
      description: description.trim(),
      hookFormula: hookFormula.trim() || 'Lead with the biggest verifiable shift in the first 8 seconds.',
      pacing,
      citationDensity,
      defaultLayout,
      characterArchetype,
      voiceName,
      voiceStyle: voiceStyle.trim() || 'Clear, expressive YouTube narrator',
      visualAccent: '#ef4444',
      isCustom: true,
    };
    onAddCustomSkill(newSkill);
    setName('');
    setDescription('');
    setHookFormula('');
    setShowCreator(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            YouTube Video Production Skills
          </h1>
          <p className="text-sm text-slate-400 mt-1 max-w-2xl">
            Each Skill defines how VisualStage scripts your video, frames your 3D animated character,
            cites live web sources, blends internet video clips, and directs Gemini voice delivery.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreator((v) => !v)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          {showCreator ? 'Close Builder' : 'Create Custom Skill'}
        </button>
      </div>

      {showCreator && (
        <form
          onSubmit={handleCreate}
          className="rounded-xl border border-slate-700 bg-[#121722] p-6 space-y-4"
        >
          <h2 className="text-base font-semibold text-white">New Reusable Channel Skill</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Skill Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. AI Benchmark Showdown"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:outline-none focus:border-red-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Category</label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:outline-none focus:border-red-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                3D Character Presenter
              </label>
              <select
                value={characterArchetype}
                onChange={(e) => setCharacterArchetype(e.target.value as CharacterArchetype)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:outline-none focus:border-red-500"
              >
                <option value="alex">Alex — Studio Host</option>
                <option value="nova">Nova — Cyber Analyst</option>
                <option value="orion">Orion — Documentary Anchor</option>
                <option value="vega">Vega — Tech Creator</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Skill Strategy & Format Rules
              </label>
              <textarea
                rows={2}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe how this skill structures scenes, evidence, and visual cutaways..."
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:outline-none focus:border-red-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Opening Hook Formula
              </label>
              <textarea
                rows={2}
                value={hookFormula}
                onChange={(e) => setHookFormula(e.target.value)}
                placeholder="e.g. Challenge a popular myth in 1 sentence, then show real archival footage."
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:outline-none focus:border-red-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Pacing</label>
              <select
                value={pacing}
                onChange={(e) => setPacing(e.target.value as ProductionSkill['pacing'])}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="fast">Fast</option>
                <option value="measured">Measured</option>
                <option value="cinematic">Cinematic</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Source Density
              </label>
              <select
                value={citationDensity}
                onChange={(e) =>
                  setCitationDensity(e.target.value as ProductionSkill['citationDensity'])
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="high">High (Every Scene)</option>
                <option value="balanced">Balanced</option>
                <option value="minimal">Minimal</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Default Layout
              </label>
              <select
                value={defaultLayout}
                onChange={(e) => setDefaultLayout(e.target.value as SceneLayoutMode)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="split_screen">Split Screen</option>
                <option value="pip_host">PiP Host</option>
                <option value="broll_cutaway">Full Clip Cutaway</option>
                <option value="stage_focus">3D Stage Focus</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Gemini Voice
              </label>
              <select
                value={voiceName}
                onChange={(e) => setVoiceName(e.target.value as VoicePersona)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="Kore">Kore</option>
                <option value="Puck">Puck</option>
                <option value="Charon">Charon</option>
                <option value="Fenrir">Fenrir</option>
                <option value="Zephyr">Zephyr</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 pt-2">
            <input
              type="text"
              value={voiceStyle}
              onChange={(e) => setVoiceStyle(e.target.value)}
              placeholder="Voice delivery instruction..."
              className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
            <button
              type="submit"
              className="px-5 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-sm font-semibold text-white cursor-pointer whitespace-nowrap"
            >
              Save Skill
            </button>
          </div>
        </form>
      )}

      {/* Skills Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {skills.map((skill) => {
          const isSelected = skill.id === selectedSkillId;
          return (
            <div
              key={skill.id}
              onClick={() => onSelectSkill(skill.id)}
              className={`rounded-xl border p-6 transition-colors cursor-pointer flex flex-col justify-between gap-4 ${
                isSelected
                  ? 'border-red-500/80 bg-[#151c2b]'
                  : 'border-slate-800 bg-[#121722] hover:border-slate-700'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs text-slate-400">
                      {skill.category} · {skill.pacing} pacing · {skill.voiceName} voice
                    </div>
                    <h3 className="text-lg font-bold text-white mt-1">{skill.name}</h3>
                  </div>

                  {skill.isCustom && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteCustomSkill(skill.id);
                      }}
                      aria-label={`Delete ${skill.name}`}
                      className="p-1.5 rounded-md text-slate-500 hover:text-red-400 hover:bg-slate-800"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <p className="text-sm text-slate-300 leading-relaxed">{skill.description}</p>

                <div className="pt-2 border-t border-slate-800/80 text-xs text-slate-400 space-y-1">
                  <div>
                    <span className="text-slate-300 font-medium">Hook Formula:</span>{' '}
                    {skill.hookFormula}
                  </div>
                  <div>
                    <span className="text-slate-300 font-medium">3D Host & Layout:</span>{' '}
                    <span className="capitalize">{skill.characterArchetype}</span> ·{' '}
                    {skill.defaultLayout.replace('_', ' ')} · {skill.citationDensity} citations
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <span className="text-xs font-medium text-slate-400">
                  {isSelected ? 'Selected for Studio' : 'Click to select'}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onUseSkillInStudio(skill.id);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-white text-slate-950 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  Use Skill in Studio <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
