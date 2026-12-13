import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Image as ImageIcon,
  Loader2,
  Plus,
  Save,
  Shirt,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  BUILTIN_COSTUMES,
  COSTUME_TEMPLATES,
  createDraftCostumeFromTemplate,
} from '../data/costumeTemplates';
import {
  deleteCostumePhoto,
  processCostumePhotoFile,
  saveCostumePhotoDataUrl,
} from '../lib/photoStorage';
import { formatErrorMessage } from '../lib/validation';
import type {
  CharacterArchetype,
  CharacterCostume,
  CostumeEyewear,
  CostumeHeadwear,
  CostumeOutfitStyle,
  CostumePhotoMode,
} from '../types';

interface CostumeWardrobePanelProps {
  customCostumes: CharacterCostume[];
  activeCostumeId: string;
  photoMap: Record<string, string>;
  onSelectCostume: (costume: CharacterCostume) => void;
  onPreviewCostumeChange: (costume: CharacterCostume | null, previewPhotoUrl: string | null) => void;
  onSaveNewCostume: (costume: CharacterCostume) => Promise<CharacterCostume>;
  onUpdateCostume: (costume: CharacterCostume) => Promise<CharacterCostume>;
  onDeleteCostume: (costumeId: string) => Promise<void>;
  onPhotoStored: (photoRefId: string, dataUrl: string) => void;
  onClose: () => void;
}

const OUTFIT_STYLES: Array<{ id: CostumeOutfitStyle; label: string }> = [
  { id: 'suit', label: 'Broadcast Suit' },
  { id: 'jersey', label: 'Sports Jersey' },
  { id: 'hoodie', label: 'Tech Hoodie' },
  { id: 'armor', label: 'Cyber Armor' },
  { id: 'jacket', label: 'Field Jacket' },
];

const HEADWEAR_OPTIONS: Array<{ id: CostumeHeadwear; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'headset', label: 'Studio Headset' },
  { id: 'cap', label: 'Creator Cap' },
  { id: 'crown_band', label: 'Gold Crown Band' },
  { id: 'cyber_visor', label: 'Cyber Visor' },
];

const EYEWEAR_OPTIONS: Array<{ id: CostumeEyewear; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'glasses', label: 'Glasses' },
  { id: 'shades', label: 'Dark Shades' },
  { id: 'visor', label: 'HUD Visor' },
];

const PHOTO_MODES: Array<{ id: CostumePhotoMode; label: string; hint: string }> = [
  { id: 'face', label: 'Talking Face', hint: 'Maps your photo onto the 3D talking character face' },
  { id: 'badge', label: 'Chest Crest', hint: 'Places your photo as an emblem on the outfit chest' },
  { id: 'both', label: 'Face + Chest', hint: 'Applies your photo to both face and outfit badge' },
  { id: 'none', label: 'Template Only', hint: 'Hides uploaded photo and uses 3D stylized features' },
];

export const CostumeWardrobePanel: React.FC<CostumeWardrobePanelProps> = ({
  customCostumes,
  activeCostumeId,
  photoMap,
  onSelectCostume,
  onPreviewCostumeChange,
  onSaveNewCostume,
  onUpdateCostume,
  onDeleteCostume,
  onPhotoStored,
  onClose,
}) => {
  const allCostumes = [...customCostumes, ...BUILTIN_COSTUMES];
  const initialSelected =
    allCostumes.find((c) => c.id === activeCostumeId) ?? BUILTIN_COSTUMES[0];

  const [draft, setDraft] = useState<CharacterCostume>(() =>
    initialSelected.isBuiltIn
      ? createDraftCostumeFromTemplate(initialSelected.templateId, `${initialSelected.name} Custom`)
      : { ...initialSelected }
  );
  const [editingExistingId, setEditingExistingId] = useState<string | null>(
    initialSelected.isBuiltIn ? null : initialSelected.id
  );
  const [stagedPhotoUrl, setStagedPhotoUrl] = useState<string | null>(
    initialSelected.photoRefId ? photoMap[initialSelected.photoRefId] ?? null : null
  );
  const [isSaving, setIsSaving] = useState(false);
  const [isProcessingPhoto, setIsProcessingPhoto] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastSyncedActiveIdRef = useRef<string>(activeCostumeId);

  // Sync editor draft if the user picks a different costume from the stage quick-switcher
  useEffect(() => {
    if (!activeCostumeId || activeCostumeId === lastSyncedActiveIdRef.current) return;
    lastSyncedActiveIdRef.current = activeCostumeId;
    const found = [...customCostumes, ...BUILTIN_COSTUMES].find((c) => c.id === activeCostumeId);
    if (!found) return;
    if (found.isBuiltIn) {
      const cloned = createDraftCostumeFromTemplate(found.templateId, `${found.name} Custom`);
      setDraft({ ...found, id: cloned.id, name: cloned.name, isBuiltIn: false });
      setEditingExistingId(null);
    } else {
      setDraft({ ...found });
      setEditingExistingId(found.id);
    }
    setStagedPhotoUrl(found.photoRefId ? photoMap[found.photoRefId] ?? null : null);
  }, [activeCostumeId, customCostumes, photoMap]);

  // Live-stream draft edits onto the 3D talking stage above
  useEffect(() => {
    const resolvedPhoto =
      stagedPhotoUrl || (draft.photoRefId ? photoMap[draft.photoRefId] ?? null : null);
    onPreviewCostumeChange(draft, resolvedPhoto);
  }, [draft, stagedPhotoUrl, photoMap]);

  // Clear temporary preview override on unmount
  useEffect(() => {
    return () => {
      onPreviewCostumeChange(null, null);
    };
  }, []);

  const updateDraft = (patch: Partial<CharacterCostume>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
  };

  const handleLoadCostumeIntoEditor = (costume: CharacterCostume, forceCopy = false) => {
    setFeedback(null);
    if (!forceCopy) {
      lastSyncedActiveIdRef.current = costume.id;
    }
    if (costume.isBuiltIn || forceCopy) {
      const cloned = createDraftCostumeFromTemplate(
        costume.templateId,
        forceCopy ? `${costume.name} Copy` : `${costume.name} Custom`
      );
      const nextDraft: CharacterCostume = {
        ...costume,
        id: cloned.id,
        name: cloned.name,
        isBuiltIn: false,
      };
      setDraft(nextDraft);
      setEditingExistingId(null);
      setStagedPhotoUrl(costume.photoRefId ? photoMap[costume.photoRefId] ?? null : null);
    } else {
      setDraft({ ...costume });
      setEditingExistingId(costume.id);
      setStagedPhotoUrl(costume.photoRefId ? photoMap[costume.photoRefId] ?? null : null);
    }
  };

  const handleStartBlankPhotoCostume = () => {
    setFeedback(null);
    const fresh = createDraftCostumeFromTemplate('sports_jersey', 'My Photo Costume');
    fresh.templateId = 'custom_photo';
    fresh.photoMode = 'face';
    setDraft(fresh);
    setEditingExistingId(null);
    setStagedPhotoUrl(null);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsProcessingPhoto(true);
    setFeedback(null);
    try {
      const processedUrl = await processCostumePhotoFile(file);
      const refId = `photo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      await saveCostumePhotoDataUrl(refId, processedUrl);
      onPhotoStored(refId, processedUrl);
      setStagedPhotoUrl(processedUrl);
      updateDraft({
        photoRefId: refId,
        photoMode: draft.photoMode === 'none' ? 'face' : draft.photoMode,
        templateId: draft.templateId === 'custom_photo' ? 'custom_photo' : draft.templateId,
      });
      setFeedback({
        type: 'success',
        text: 'Photo mapped onto 3D character. Choose Face, Chest, or Both, then save your costume.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: formatErrorMessage(err, 'Unable to process uploaded image.'),
      });
    } finally {
      setIsProcessingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleClearPhoto = async () => {
    if (draft.photoRefId) {
      const stillUsedElsewhere = customCostumes.some(
        (c) => c.id !== editingExistingId && c.photoRefId === draft.photoRefId
      );
      if (!stillUsedElsewhere) {
        await deleteCostumePhoto(draft.photoRefId);
      }
    }
    setStagedPhotoUrl(null);
    updateDraft({ photoRefId: '', photoMode: 'none' });
  };

  const handleSave = async (asNewCopy = false) => {
    if (!draft.name.trim()) {
      setFeedback({ type: 'error', text: 'Please enter a name for this costume.' });
      return;
    }
    setIsSaving(true);
    setFeedback(null);
    try {
      let saved: CharacterCostume;
      if (editingExistingId && !asNewCopy) {
        saved = await onUpdateCostume({ ...draft, id: editingExistingId });
      } else {
        const newId = `costume-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const copyName = asNewCopy ? `${draft.name} Copy` : draft.name;
        saved = await onSaveNewCostume({
          ...draft,
          id: newId,
          name: copyName.slice(0, 60),
        });
        setEditingExistingId(saved.id);
        setDraft(saved);
      }
      onSelectCostume(saved);
      setFeedback({
        type: 'success',
        text: `Saved "${saved.name}" and equipped it on the 3D talking stage.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: formatErrorMessage(err, 'Failed to save costume.'),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (costume: CharacterCostume) => {
    setFeedback(null);
    try {
      await onDeleteCostume(costume.id);
      if (costume.photoRefId) {
        const stillUsed = customCostumes.some(
          (c) => c.id !== costume.id && c.photoRefId === costume.photoRefId
        );
        if (!stillUsed) {
          await deleteCostumePhoto(costume.photoRefId);
        }
      }
      if (editingExistingId === costume.id) {
        setEditingExistingId(null);
        setDraft(createDraftCostumeFromTemplate('broadcast_suit', 'New Costume'));
        setStagedPhotoUrl(null);
      }
      setFeedback({ type: 'success', text: `Deleted "${costume.name}".` });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: formatErrorMessage(err, 'Unable to delete costume.'),
      });
    }
  };

  const activePhotoPreview =
    stagedPhotoUrl || (draft.photoRefId ? photoMap[draft.photoRefId] ?? null : null);

  return (
    <div className="rounded-xl border vs-surface p-5 space-y-5 shadow-xs">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b vs-border">
        <div>
          <h3 className="text-base font-bold vs-text flex items-center gap-2">
            <Shirt className="w-4 h-4 vs-accent-red" />
            3D Talking Character Costume Wardrobe
          </h3>
          <p className="text-xs vs-text-muted mt-0.5">
            Upload your own photo onto the talking AI face or outfit crest, pick a studio template, and save multiple costumes.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleStartBlankPhotoCostume}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border vs-elevated text-xs font-medium cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> New Costume
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border vs-inset vs-border-strong vs-text-secondary hover:vs-text text-xs font-medium cursor-pointer"
          >
            <X className="w-3.5 h-3.5" /> Done
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Multiple Saved Costumes & Built-In Templates */}
        <div className="lg:col-span-5 space-y-4">
          {/* User's Saved Multiple Costumes */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider vs-text-muted">
                My Custom Costumes ({customCostumes.length})
              </span>
            </div>

            {customCostumes.length === 0 ? (
              <div className="rounded-lg border border-dashed vs-inset vs-border-strong p-4 text-xs vs-text-muted">
                No custom costumes saved yet. Customize colors or upload your own photo on the right, then click <span className="vs-text font-medium">Save & Equip Costume</span>.
              </div>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {customCostumes.map((costume) => {
                  const thumbUrl = costume.photoRefId ? photoMap[costume.photoRefId] : null;
                  const isActive = activeCostumeId === costume.id;
                  const isEditing = editingExistingId === costume.id;
                  return (
                    <div
                      key={costume.id}
                      className={`rounded-lg border p-2.5 flex items-center justify-between gap-2 transition-colors ${
                        isActive
                          ? 'border-red-500/70 vs-surface-selected'
                          : isEditing
                            ? 'vs-border-strong vs-inset'
                            : 'vs-inset vs-border hover:vs-border-strong'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectCostume(costume);
                          handleLoadCostumeIntoEditor(costume, false);
                        }}
                        className="flex items-center gap-2.5 text-left min-w-0 flex-1 cursor-pointer"
                      >
                        {thumbUrl ? (
                          <img
                            src={thumbUrl}
                            alt={costume.name}
                            className="w-9 h-9 rounded-lg object-cover border vs-border-strong shrink-0"
                          />
                        ) : (
                          <div
                            className="w-9 h-9 rounded-lg border vs-border-strong shrink-0 flex items-center justify-center text-[10px] font-bold text-white"
                            style={{
                              background: `linear-gradient(135deg, ${costume.suitColor}, ${costume.accentColor})`,
                            }}
                          >
                            {costume.badgeText.slice(0, 3) || costume.outfitStyle.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-semibold vs-text truncate flex items-center gap-1.5">
                            {costume.name}
                            {isActive && <Check className="w-3.5 h-3.5 vs-accent-emerald shrink-0" />}
                          </div>
                          <div className="text-[11px] vs-text-muted truncate capitalize">
                            {costume.outfitStyle} · {costume.headwear.replace('_', ' ')}
                            {costume.photoMode !== 'none' && thumbUrl ? ' · Own Photo' : ''}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          title="Duplicate Costume"
                          onClick={() => handleLoadCostumeIntoEditor(costume, true)}
                          className="p-1.5 rounded-md vs-text-muted hover:vs-text hover:vs-elevated cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Delete Costume"
                          onClick={() => handleDelete(costume)}
                          className="p-1.5 rounded-md vs-text-muted hover:vs-accent-red hover:vs-elevated cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Built-In Costume Templates */}
          <div className="space-y-2">
            <span className="text-xs font-semibold uppercase tracking-wider vs-text-muted">
              Studio Costume Templates
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {COSTUME_TEMPLATES.map((preset) => {
                const builtInId = `builtin-${preset.templateId}`;
                const isActive = activeCostumeId === builtInId;
                return (
                  <button
                    key={preset.templateId}
                    type="button"
                    onClick={() => {
                      const target = BUILTIN_COSTUMES.find((b) => b.id === builtInId)!;
                      onSelectCostume(target);
                      handleLoadCostumeIntoEditor(target, false);
                    }}
                    className={`text-left rounded-lg border p-2.5 transition-colors cursor-pointer ${
                      isActive
                        ? 'border-red-500/70 vs-surface-selected'
                        : 'vs-inset vs-border hover:vs-border-strong'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold vs-text truncate">
                        {preset.label}
                      </span>
                      <span
                        className="w-3 h-3 rounded-full shrink-0 border vs-border-strong"
                        style={{ backgroundColor: preset.costume.accentColor }}
                      />
                    </div>
                    <p className="text-[11px] vs-text-muted mt-1 line-clamp-2">
                      {preset.tagline}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Column: Live Customizer + Own Photo Mapping */}
        <div className="lg:col-span-7 rounded-xl border vs-inset p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider vs-text-secondary">
              {editingExistingId ? 'Editing Saved Costume' : 'Create New Custom Costume'}
            </span>
            <span className="text-[11px] vs-accent-emerald font-medium">Live 3D preview active above</span>
          </div>

          {feedback && (
            <div
              className={`rounded-lg border px-3 py-2 text-xs ${
                feedback.type === 'error'
                  ? 'vs-alert-error'
                  : 'vs-alert-success'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* Own Photo Upload & Mapping Mode */}
          <div className="rounded-lg border vs-surface p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {activePhotoPreview ? (
                  <img
                    src={activePhotoPreview}
                    alt="Uploaded costume portrait"
                    className="w-12 h-12 rounded-lg object-cover border vs-border-strong"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-lg border border-dashed vs-inset vs-border-strong flex items-center justify-center vs-text-subtle">
                    <ImageIcon className="w-5 h-5" />
                  </div>
                )}
                <div>
                  <div className="text-xs font-semibold vs-text flex items-center gap-1.5">
                    <Camera className="w-3.5 h-3.5 vs-accent-red" />
                    Own Photo Mapping
                  </div>
                  <p className="text-[11px] vs-text-muted">
                    Upload a portrait or team logo (PNG, JPG, WebP) to turn into a talking 3D character or outfit crest.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isProcessingPhoto}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
                >
                  {isProcessingPhoto ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Processing...
                    </>
                  ) : (
                    <>
                      <Upload className="w-3.5 h-3.5" /> {activePhotoPreview ? 'Change Photo' : 'Upload Own Photo'}
                    </>
                  )}
                </button>
                {activePhotoPreview && (
                  <button
                    type="button"
                    onClick={handleClearPhoto}
                    className="px-2.5 py-1.5 rounded-lg border vs-border-strong text-xs vs-text-secondary hover:vs-text cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>

            {/* Photo Placement Mode Selector */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {PHOTO_MODES.map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  title={mode.hint}
                  disabled={mode.id !== 'none' && !activePhotoPreview}
                  onClick={() => updateDraft({ photoMode: mode.id })}
                  className={`px-2.5 py-2 rounded-lg border text-xs font-medium text-left transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    draft.photoMode === mode.id
                      ? 'border-red-500 vs-elevated'
                      : 'vs-inset vs-border vs-text-muted hover:vs-text'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </div>

          {/* Name, Base Presenter, Badge Text */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium vs-text-muted mb-1">
                Costume Name
              </label>
              <input
                type="text"
                maxLength={60}
                value={draft.name}
                onChange={(e) => updateDraft({ name: e.target.value })}
                placeholder="e.g. Neymar #10 Host"
                className="w-full rounded-lg border vs-input px-3 py-1.5 text-xs focus:outline-none focus:border-red-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium vs-text-muted mb-1">
                Base Presenter Rig
              </label>
              <select
                value={draft.baseArchetype}
                onChange={(e) =>
                  updateDraft({ baseArchetype: e.target.value as CharacterArchetype })
                }
                className="w-full rounded-lg border vs-input px-3 py-1.5 text-xs focus:outline-none focus:border-red-500 capitalize"
              >
                <option value="alex">Alex</option>
                <option value="nova">Nova</option>
                <option value="orion">Orion</option>
                <option value="vega">Vega</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium vs-text-muted mb-1">
                Chest Badge / Jersey #
              </label>
              <input
                type="text"
                maxLength={24}
                value={draft.badgeText}
                onChange={(e) => updateDraft({ badgeText: e.target.value })}
                placeholder="10, LIVE, MVP..."
                className="w-full rounded-lg border vs-input px-3 py-1.5 text-xs focus:outline-none focus:border-red-500"
              />
            </div>
          </div>

          {/* Outfit Style, Headwear, Eyewear */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium vs-text-muted mb-1">
                Outfit Silhouette
              </label>
              <select
                value={draft.outfitStyle}
                onChange={(e) =>
                  updateDraft({ outfitStyle: e.target.value as CostumeOutfitStyle })
                }
                className="w-full rounded-lg border vs-input px-3 py-1.5 text-xs focus:outline-none focus:border-red-500"
              >
                {OUTFIT_STYLES.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium vs-text-muted mb-1">
                Headwear
              </label>
              <select
                value={draft.headwear}
                onChange={(e) =>
                  updateDraft({ headwear: e.target.value as CostumeHeadwear })
                }
                className="w-full rounded-lg border vs-input px-3 py-1.5 text-xs focus:outline-none focus:border-red-500"
              >
                {HEADWEAR_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium vs-text-muted mb-1">
                Eyewear
              </label>
              <select
                value={draft.eyewear}
                onChange={(e) =>
                  updateDraft({ eyewear: e.target.value as CostumeEyewear })
                }
                className="w-full rounded-lg border vs-input px-3 py-1.5 text-xs focus:outline-none focus:border-red-500"
              >
                {EYEWEAR_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 5 Color Pickers */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {(
              [
                ['suitColor', 'Outer Suit'],
                ['shirtColor', 'Inner Shirt'],
                ['accentColor', 'Trim / Glow'],
                ['skinColor', 'Skin Tone'],
                ['hairColor', 'Hair'],
              ] as Array<[keyof Pick<CharacterCostume, 'suitColor' | 'shirtColor' | 'accentColor' | 'skinColor' | 'hairColor'>, string]>
            ).map(([field, label]) => (
              <label
                key={field}
                className="flex items-center justify-between gap-2 rounded-lg border vs-surface px-2.5 py-1.5 cursor-pointer"
              >
                <span className="text-[11px] vs-text-secondary truncate">{label}</span>
                <input
                  type="color"
                  value={draft[field]}
                  onChange={(e) => updateDraft({ [field]: e.target.value })}
                  className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer shrink-0"
                />
              </label>
            ))}
          </div>

          {/* Save Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t vs-border">
            {editingExistingId && (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => handleSave(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border vs-inset vs-border-strong hover:vs-elevated text-xs font-medium vs-text-secondary cursor-pointer disabled:opacity-60"
              >
                <Plus className="w-3.5 h-3.5" /> Save As Another Costume
              </button>
            )}
            <button
              type="button"
              disabled={isSaving}
              onClick={() => handleSave(false)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Saving...
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" />
                  {editingExistingId ? 'Update & Equip Costume' : 'Save & Equip Costume'}
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
