import type {
  NotificationsRepository,
  QuotationsRepository,
  RepositoryRegistry,
  ReturnRequestsRepository,
  StitchDesignImagesRepository,
  StitchProgressRepository,
  StitchRequestsRepository,
} from '../../../shared/repository/interfaces.ts';

export interface StitchingRepositories {
  stitch_requests: StitchRequestsRepository;
  quotations: QuotationsRepository;
  stitch_design_images: StitchDesignImagesRepository;
  stitch_progress: StitchProgressRepository;
  return_requests: ReturnRequestsRepository;
  notifications: NotificationsRepository;
}

export function pickStitchingRepositories(registry: RepositoryRegistry): StitchingRepositories {
  return {
    stitch_requests: registry.stitch_requests,
    quotations: registry.quotations,
    stitch_design_images: registry.stitch_design_images,
    stitch_progress: registry.stitch_progress,
    return_requests: registry.return_requests,
    notifications: registry.notifications,
  };
}
