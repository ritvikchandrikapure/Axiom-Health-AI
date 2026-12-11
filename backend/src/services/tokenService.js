import { getEnv } from '../config/env.js';
import { createTokenService } from '../utils/tokens.js';

let svc;
export const getTokens = () => (svc ??= createTokenService({ secret: getEnv().JWT_ACCESS_SECRET }));
export const resetTokens = () => { svc = undefined; };
