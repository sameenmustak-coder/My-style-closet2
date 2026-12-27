import type { FormEvent } from 'react';
import { BookOpen, Ruler } from 'lucide-react';
import type { MeasurementProfile } from '../../../shared/repository/entities.ts';
import { Button, FormField, TextInput } from '../../../shared/ui/index.ts';
import type { FieldErrors } from '../../account/services/validators.ts';
import {
  CM_PER_INCH,
  convertMeasurementValue,
  MEASUREMENT_GUIDE,
  MEASUREMENT_GUIDE_FIELDS,
  type MeasurementFieldKey,
  type MeasurementUnit,
} from '../schema/measurement.schema.ts';

export interface MeasurementDraft {
  id: number | null;
  label: string;
  unit: MeasurementUnit;
  values: Record<MeasurementFieldKey, string>;
}

export const EMPTY_MEASUREMENT_VALUES: Record<MeasurementFieldKey, string> = {
  bust: '',
  waist: '',
  hip: '',
  length: '',
  shoulder: '',
  sleeve_length: '',
  armhole: '',
  neck_depth: '',
};

export const EMPTY_MEASUREMENT_DRAFT: MeasurementDraft = {
  id: null,
  label: '',
  unit: 'inch',
  values: { ...EMPTY_MEASUREMENT_VALUES },
};

export function measurementDraftFromProfile(profile: MeasurementProfile): MeasurementDraft {
  const values: Record<MeasurementFieldKey, string> = { ...EMPTY_MEASUREMENT_VALUES };
  for (const field of MEASUREMENT_GUIDE_FIELDS) {
    const val = profile.measurements[field.key];
    values[field.key] = val !== undefined ? String(val) : '';
  }
  return {
    id: profile.id,
    label: profile.label,
    unit: profile.unit,
    values,
  };
}

export function convertDraftUnit(
  draft: MeasurementDraft,
  targetUnit: MeasurementUnit,
): MeasurementDraft {
  if (draft.unit === targetUnit) {
    return draft;
  }
  const nextValues: Record<MeasurementFieldKey, string> = { ...draft.values };
  for (const field of MEASUREMENT_GUIDE_FIELDS) {
    const raw = draft.values[field.key].trim();
    if (!raw) {
      continue;
    }
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      nextValues[field.key] = String(convertMeasurementValue(parsed, draft.unit, targetUnit));
    }
  }
  return {
    ...draft,
    unit: targetUnit,
    values: nextValues,
  };
}

export function validateMeasurementDraft(draft: MeasurementDraft): {
  errors: FieldErrors;
  measurements: Record<string, number>;
} {
  const errors: FieldErrors = {};
  const measurements: Record<string, number> = {};

  const label = draft.label.trim();
  if (label.length < 1 || label.length > 60) {
    errors.label = 'Enter a profile name (1–60 characters), e.g. My Kurti Fit.';
  }

  for (const field of MEASUREMENT_GUIDE_FIELDS) {
    const raw = draft.values[field.key]?.trim() ?? '';
    if (!raw) {
      if (field.required) {
        errors[field.key] = `${field.label} is required.`;
      }
      continue;
    }

    const num = Number(raw);
    if (!Number.isFinite(num)) {
      errors[field.key] = `${field.label} must be a valid number.`;
      continue;
    }

    const min = draft.unit === 'inch' ? field.minInch : field.minCm;
    const max = draft.unit === 'inch' ? field.maxInch : field.maxCm;
    if (num < min || num > max) {
      errors[field.key] = `${field.label} must be between ${min} and ${max} ${draft.unit}.`;
      continue;
    }

    measurements[field.key] = Math.round(num * 100) / 100;
  }

  return { errors, measurements };
}

export interface MeasurementProfilesPanelProps {
  profiles: MeasurementProfile[];
  displayUnit: MeasurementUnit;
  formOpen: boolean;
  guideOpen: boolean;
  draft: MeasurementDraft;
  errors: FieldErrors;
  saving?: boolean;
  pendingDeleteId: number | null;
  onDisplayUnitChange: (unit: MeasurementUnit) => void;
  onToggleGuide: () => void;
  onOpenNew: () => void;
  onEdit: (profile: MeasurementProfile) => void;
  onCloseForm: () => void;
  onDraftChange: (patch: Partial<Pick<MeasurementDraft, 'label'>>) => void;
  onDraftUnitChange: (unit: MeasurementUnit) => void;
  onFieldValueChange: (key: MeasurementFieldKey, value: string) => void;
  onSave: () => void;
  onRequestDelete: (id: number | null) => void;
  onConfirmDelete: (id: number) => void;
}

export function MeasurementProfilesPanel({
  profiles,
  displayUnit,
  formOpen,
  guideOpen,
  draft,
  errors,
  saving = false,
  pendingDeleteId,
  onDisplayUnitChange,
  onToggleGuide,
  onOpenNew,
  onEdit,
  onCloseForm,
  onDraftChange,
  onDraftUnitChange,
  onFieldValueChange,
  onSave,
  onRequestDelete,
  onConfirmDelete,
}: MeasurementProfilesPanelProps) {
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSave();
  };

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-deep">Measurement profiles</h2>
          <p className="mt-1 text-xs text-muted">
            Save named body measurements once and reuse them on custom stitching requests.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Measurement display unit"
            className="inline-flex rounded-[8px] border border-line bg-cream p-0.5"
          >
            {(['inch', 'cm'] as const).map((unit) => {
              const active = displayUnit === unit;
              return (
                <button
                  key={unit}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onDisplayUnitChange(unit)}
                  className={[
                    'rounded-[6px] px-2.5 py-1 text-xs font-semibold transition',
                    active ? 'bg-wine text-white' : 'text-ink-soft hover:text-wine',
                  ].join(' ')}
                >
                  {unit === 'inch' ? 'Inches' : 'cm'}
                </button>
              );
            })}
          </div>

          <Button variant="outline" size="sm" type="button" onClick={onToggleGuide}>
            <BookOpen size={14} aria-hidden="true" />
            {guideOpen ? 'Hide guide' : 'How to measure'}
          </Button>

          {!formOpen ? (
            <Button size="sm" type="button" onClick={onOpenNew}>
              Add profile
            </Button>
          ) : null}
        </div>
      </div>

      {guideOpen ? (
        <aside
          aria-label="How to measure guide"
          className="mt-5 rounded-[12px] border border-line bg-cream p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 font-display text-lg font-semibold text-deep">
              <Ruler size={16} aria-hidden="true" />
              How to measure accurately
            </h3>
            <span className="text-xs font-medium text-sage-ink tabular-nums">
              1 inch = {CM_PER_INCH} cm
            </span>
          </div>

          <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-ink-soft">
            {MEASUREMENT_GUIDE.tips.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {MEASUREMENT_GUIDE.fields.map((field) => (
              <div
                key={field.key}
                className="rounded-[8px] border border-line bg-surface p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-deep">
                    {field.label}
                    {field.required ? ' *' : ''}
                  </span>
                  <span className="text-[11px] text-muted tabular-nums">
                    {field.minInch}–{field.maxInch} in ({field.minCm}–{field.maxCm} cm)
                  </span>
                </div>
                <p className="mt-1 leading-relaxed text-ink-soft">{field.howToMeasure}</p>
              </div>
            ))}
          </div>
        </aside>
      ) : null}

      {formOpen ? (
        <form
          onSubmit={handleSubmit}
          noValidate
          className="mt-6 rounded-[12px] border border-line bg-cream p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-display text-lg font-semibold text-deep">
              {draft.id ? 'Edit measurement profile' : 'New measurement profile'}
            </h3>

            <div
              role="group"
              aria-label="Form unit"
              className="inline-flex items-center gap-1 rounded-[8px] border border-line bg-surface p-0.5"
            >
              {(['inch', 'cm'] as const).map((unit) => {
                const active = draft.unit === unit;
                return (
                  <button
                    key={unit}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onDraftUnitChange(unit)}
                    className={[
                      'rounded-[6px] px-2.5 py-1 text-xs font-semibold transition',
                      active ? 'bg-wine text-white' : 'text-ink-soft hover:text-wine',
                    ].join(' ')}
                  >
                    {unit === 'inch' ? 'Use inches' : 'Use cm'}
                  </button>
                );
              })}
            </div>
          </div>

          <FormField
            label="Profile name"
            htmlFor="measure-label"
            required
            error={errors.label}
            className="mt-4 max-w-md"
          >
            <TextInput
              id="measure-label"
              value={draft.label}
              onChange={(e) => onDraftChange({ label: e.target.value })}
              placeholder="e.g. My Kurti Fit, Saree Blouse"
              aria-invalid={Boolean(errors.label)}
            />
          </FormField>

          <p className="mt-5 text-xs font-semibold tracking-[0.06em] text-deep uppercase">
            Core measurements ({draft.unit})
          </p>
          <div className="mt-2 grid gap-4 sm:grid-cols-2">
            {MEASUREMENT_GUIDE_FIELDS.filter((field) => field.required).map((field) => {
              const min = draft.unit === 'inch' ? field.minInch : field.minCm;
              const max = draft.unit === 'inch' ? field.maxInch : field.maxCm;
              return (
                <FormField
                  key={field.key}
                  label={`${field.label} (${draft.unit})`}
                  htmlFor={`measure-${field.key}`}
                  required
                  hint={`Allowed: ${min}–${max} ${draft.unit}`}
                  error={errors[field.key]}
                >
                  <TextInput
                    id={`measure-${field.key}`}
                    type="number"
                    step="0.1"
                    inputMode="decimal"
                    value={draft.values[field.key]}
                    onChange={(e) => onFieldValueChange(field.key, e.target.value)}
                    placeholder={`${min} – ${max}`}
                    aria-invalid={Boolean(errors[field.key])}
                  />
                </FormField>
              );
            })}
          </div>

          <p className="mt-5 text-xs font-semibold tracking-[0.06em] text-deep uppercase">
            Optional tailoring details ({draft.unit})
          </p>
          <div className="mt-2 grid gap-4 sm:grid-cols-2">
            {MEASUREMENT_GUIDE_FIELDS.filter((field) => !field.required).map((field) => {
              const min = draft.unit === 'inch' ? field.minInch : field.minCm;
              const max = draft.unit === 'inch' ? field.maxInch : field.maxCm;
              return (
                <FormField
                  key={field.key}
                  label={`${field.label} (${draft.unit})`}
                  htmlFor={`measure-${field.key}`}
                  hint={`Optional · ${min}–${max} ${draft.unit}`}
                  error={errors[field.key]}
                >
                  <TextInput
                    id={`measure-${field.key}`}
                    type="number"
                    step="0.1"
                    inputMode="decimal"
                    value={draft.values[field.key]}
                    onChange={(e) => onFieldValueChange(field.key, e.target.value)}
                    placeholder={`${min} – ${max}`}
                    aria-invalid={Boolean(errors[field.key])}
                  />
                </FormField>
              );
            })}
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={saving}>
              {saving
                ? 'Saving...'
                : draft.id
                  ? 'Update measurement profile'
                  : 'Save measurement profile'}
            </Button>
            <Button variant="soft" size="sm" type="button" onClick={onCloseForm}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}

      {profiles.length > 0 ? (
        <ul className="mt-6 divide-y divide-line">
          {profiles.map((profile) => {
            const convertedNote =
              profile.unit !== displayUnit
                ? `Saved in ${profile.unit} · shown in ${displayUnit}`
                : `Unit: ${profile.unit}`;
            return (
              <li
                key={profile.id}
                className="flex flex-col justify-between gap-4 py-4 sm:flex-row sm:items-start"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <p className="text-sm font-semibold text-deep">{profile.label}</p>
                    <span className="text-xs text-sage-ink">{convertedNote}</span>
                  </div>

                  <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-4">
                    {MEASUREMENT_GUIDE_FIELDS.map((field) => {
                      const rawValue = profile.measurements[field.key];
                      if (rawValue === undefined) {
                        return null;
                      }
                      const displayed = convertMeasurementValue(
                        rawValue,
                        profile.unit,
                        displayUnit,
                      );
                      return (
                        <div key={field.key} className="rounded-[6px] bg-cream px-2.5 py-1.5">
                          <dt className="text-[11px] text-muted">{field.label}</dt>
                          <dd className="font-semibold text-deep tabular-nums">
                            {displayed} {displayUnit}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => onEdit(profile)}>
                    Edit
                  </Button>
                  {pendingDeleteId === profile.id ? (
                    <>
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => onConfirmDelete(profile.id)}
                      >
                        Confirm delete
                      </Button>
                      <Button variant="soft" size="sm" onClick={() => onRequestDelete(null)}>
                        Cancel
                      </Button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onRequestDelete(profile.id)}
                      className="px-2 py-1 text-xs font-semibold text-danger underline-offset-4 hover:underline"
                    >
                      Delete
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-6 text-sm text-muted">
          No measurement profiles saved yet. Add a named profile for faster custom stitching.
        </p>
      )}
    </div>
  );
}
