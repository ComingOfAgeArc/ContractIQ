import { rateLimit } from 'express-rate-limit';

const limiter = (limit, windowMinutes, what) =>
  rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: `Too many ${what}. Please wait a minute and try again.` },
  });

export const aiLimiter = limiter(20, 1, 'AI requests');
export const searchLimiter = limiter(60, 1, 'searches');
export const uploadLimiter = limiter(10, 10, 'uploads');
