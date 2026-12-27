import type {
  MeasurementProfilesRepository,
  RepositoryRegistry,
} from '../../../shared/repository/interfaces.ts';

export interface MeasurementRepositories {
  measurement_profiles: MeasurementProfilesRepository;
}

export function pickMeasurementRepositories(registry: RepositoryRegistry): MeasurementRepositories {
  return {
    measurement_profiles: registry.measurement_profiles,
  };
}
