import type { NextFunction, Request, Response } from 'express';
import HttpError from '../lib/error.js';
import { accessFor, can } from '../lib/rbac/access.js';

export async function adminOnly(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    if (req.user?.isAdmin) return next();
    if (req.user && can(await accessFor(Number(req.user.id)), 'admin.access')) return next();
    next(HttpError.forbidden('Admin access required.'));
  } catch (error) {
    next(error);
  }
}
