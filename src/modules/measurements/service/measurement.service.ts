import { ConflictError, NotFoundError, ValidationError } from '../../../shared/index.ts';
import type { MeasurementProfile } from '../../../shared/repository/entities.ts';
import type { MeasurementRepositories } from '../repository/measurement.repository.ts';
import {
  type ConvertMeasurementsDto,
  convertMeasurementRecord,
  type CreateMeasurementProfileDto,
  MEASUREMENT_GUIDE,
  type MeasurementGuideView,
  type MeasurementUnit,
  type UpdateMeasurementProfileDto,
  validateMeasurementsMap,
} from '../schema/measurement.schema.ts';

export class MeasurementService {
  private readonly repos: MeasurementRepositories;

  constructor(repos: MeasurementRepositories) {
    this.repos = repos;
  }

  getGuide(): MeasurementGuideView {
    return MEASUREMENT_GUIDE;
  }

  private async getOwnedProfileOrThrow(
    userId: number,
    profileId: number,
  ): Promise<MeasurementProfile> {
    const profile = await this.repos.measurement_profiles.findById(profileId);
    if (!profile || profile.user_id !== userId) {
      throw new NotFoundError('Measurement profile not found');
    }
    return profile;
  }

  private async assertUniqueLabel(
    userId: number,
    label: string,
    excludeId?: number,
  ): Promise<void> {
    const normalized = label.trim().toLowerCase();
    const existing = await this.repos.measurement_profiles.findByUserId(userId);
    const conflict = existing.find(
      (p) => p.id !== excludeId && p.label.trim().toLowerCase() === normalized,
    );
    if (conflict) {
      throw new ConflictError(`A measurement profile named "${label.trim()}" already exists`);
    }
  }

  async listProfiles(userId: number, unit?: MeasurementUnit): Promise<MeasurementProfile[]> {
    const profiles = await this.repos.measurement_profiles.findByUserId(userId);
    const sorted = [...profiles].sort((a, b) => a.id - b.id);
    if (!unit) {
      return sorted;
    }
    return sorted.map((profile) =>
      profile.unit === unit
        ? profile
        : {
            ...profile,
            unit,
            measurements: convertMeasurementRecord(profile.measurements, profile.unit, unit),
          },
    );
  }

  async getProfile(
    userId: number,
    profileId: number,
    unit?: MeasurementUnit,
  ): Promise<MeasurementProfile> {
    const profile = await this.getOwnedProfileOrThrow(userId, profileId);
    if (!unit || profile.unit === unit) {
      return profile;
    }
    return {
      ...profile,
      unit,
      measurements: convertMeasurementRecord(profile.measurements, profile.unit, unit),
    };
  }

  /**
   * Cross-module read for custom stitching requests & assigned tailors.
   */
  async getProfileSummaryForStitching(
    ownerUserId: number,
    profileId: number,
  ): Promise<MeasurementProfile | null> {
    const profile = await this.repos.measurement_profiles.findById(profileId);
    if (!profile || profile.user_id !== ownerUserId) {
      return null;
    }
    return profile;
  }

  async createProfile(
    userId: number,
    dto: CreateMeasurementProfileDto,
  ): Promise<MeasurementProfile> {
    const label = dto.label.trim();
    await this.assertUniqueLabel(userId, label);
    const measurements = validateMeasurementsMap(dto.measurements, dto.unit);

    return this.repos.measurement_profiles.create({
      user_id: userId,
      label,
      unit: dto.unit,
      measurements,
    });
  }

  async updateProfile(
    userId: number,
    profileId: number,
    dto: UpdateMeasurementProfileDto,
  ): Promise<MeasurementProfile> {
    const existing = await this.getOwnedProfileOrThrow(userId, profileId);

    const nextLabel = dto.label !== undefined ? dto.label.trim() : existing.label;
    if (dto.label !== undefined) {
      await this.assertUniqueLabel(userId, nextLabel, profileId);
    }

    const nextUnit = dto.unit ?? existing.unit;
    let nextMeasurements: Record<string, number>;

    if (dto.measurements !== undefined) {
      nextMeasurements = validateMeasurementsMap(dto.measurements, nextUnit);
    } else if (dto.unit !== undefined && dto.unit !== existing.unit) {
      nextMeasurements =
        dto.convert_values === false
          ? validateMeasurementsMap(existing.measurements, dto.unit)
          : convertMeasurementRecord(existing.measurements, existing.unit, dto.unit);
    } else {
      nextMeasurements = existing.measurements;
    }

    if (dto.label === undefined && dto.unit === undefined && dto.measurements === undefined) {
      throw new ValidationError('At least one field must be provided to update profile');
    }

    const updated = await this.repos.measurement_profiles.update(profileId, {
      label: nextLabel,
      unit: nextUnit,
      measurements: nextMeasurements,
    });
    if (!updated) {
      throw new NotFoundError('Measurement profile not found');
    }
    return updated;
  }

  async deleteProfile(userId: number, profileId: number): Promise<{ deleted: true }> {
    await this.getOwnedProfileOrThrow(userId, profileId);
    await this.repos.measurement_profiles.delete(profileId);
    return { deleted: true };
  }

  convertPayload(dto: ConvertMeasurementsDto): {
    unit: MeasurementUnit;
    measurements: Record<string, number>;
  } {
    const validated = validateMeasurementsMap(dto.measurements, dto.from_unit);
    return {
      unit: dto.to_unit,
      measurements: convertMeasurementRecord(validated, dto.from_unit, dto.to_unit),
    };
  }
}
