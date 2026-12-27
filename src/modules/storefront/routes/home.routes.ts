import { Router, type NextFunction, type Response } from 'express';
import { sendSuccess } from '../../../shared/index.ts';
import type { HomeService } from '../service/home.service.ts';

export function createHomeRouter(homeService: HomeService): Router {
  const router = Router();

  router.get('/', async (_req, res: Response, next: NextFunction) => {
    try {
      const data = await homeService.getHomeData();
      res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
      sendSuccess(res, data);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
