import type { NextFunction, Request, Response } from 'express';
import HttpError from '../lib/error.js';
import { accessFor, can } from '../lib/rbac/access.js';

export const requirePermission = (...required: string[]) =>
  async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) return next(HttpError.unauthorized('Unauthenticated.'));

      const access = await accessFor(Number(req.user.id));
      const missing = required.filter((permission) => !can(access, permission));
      if (missing.length) return next(HttpError.forbidden(`Missing permission: ${missing.join(', ')}`));

      req.access = access;
      next();
    } catch (error) {
      next(error);
    }
  };
