import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import type { PublicUser, User, UserRole } from './types';

// Read signing secret from env, falling back to an ephemeral in-memory secret per boot.
const ACCESS_SECRET = process.env.JWT_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const REFRESH_SECRET = crypto
  .createHash('sha256')
  .update(ACCESS_SECRET + ':refresh')
  .digest('hex');

const ACCESS_TTL_SEC = 60 * 60 * 2; // 2 hours
const REFRESH_TTL_SEC = 60 * 60 * 24 * 7; // 7 days

export interface TokenPayload {
  sub: string;
  email: string;
  role: UserRole;
  typ: 'access' | 'refresh';
  jti: string;
  iat: number;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  auth?: TokenPayload;
  user?: User;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const keyBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}

export function sanitizeUser(user: User): PublicUser {
  const { passwordHash: _removed, ...rest } = user;
  return rest;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64').toString('utf8');
}

function signJwt(payload: TokenPayload, secret: string): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64UrlEncode(JSON.stringify(payload));
  const data = `${header}.${body}`;
  const sig = crypto.createHmac('sha256', secret).update(data).digest();
  return `${data}.${base64UrlEncode(sig)}`;
}

function verifyJwt(token: string, secret: string): TokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const data = `${header}.${body}`;
    const expected = base64UrlEncode(crypto.createHmac('sha256', secret).update(data).digest());
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const payload = JSON.parse(base64UrlDecode(body)) as TokenPayload;
    if (typeof payload.exp !== 'number' || payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function issueTokenPair(user: Pick<User, 'id' | 'email' | 'role'>): {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
} {
  const now = Math.floor(Date.now() / 1000);
  const accessPayload: TokenPayload = {
    sub: user.id,
    email: user.email,
    role: user.role,
    typ: 'access',
    jti: crypto.randomUUID(),
    iat: now,
    exp: now + ACCESS_TTL_SEC,
  };
  const refreshPayload: TokenPayload = {
    sub: user.id,
    email: user.email,
    role: user.role,
    typ: 'refresh',
    jti: crypto.randomUUID(),
    iat: now,
    exp: now + REFRESH_TTL_SEC,
  };
  return {
    accessToken: signJwt(accessPayload, ACCESS_SECRET),
    refreshToken: signJwt(refreshPayload, REFRESH_SECRET),
    expiresIn: ACCESS_TTL_SEC,
  };
}

export function verifyAccessToken(token: string): TokenPayload | null {
  const payload = verifyJwt(token, ACCESS_SECRET);
  if (!payload || payload.typ !== 'access') return null;
  return payload;
}

export function verifyRefreshToken(token: string): TokenPayload | null {
  const payload = verifyJwt(token, REFRESH_SECRET);
  if (!payload || payload.typ !== 'refresh') return null;
  return payload;
}

export function extractBearer(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

export function createAuthMiddleware(getUserById: (id: string) => User | undefined, isRevoked: (jti: string) => boolean) {
  function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
    const token = extractBearer(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const payload = verifyAccessToken(token);
    if (!payload || isRevoked(payload.jti)) {
      res.status(401).json({ error: 'Session expired or invalid' });
      return;
    }
    const user = getUserById(payload.sub);
    if (!user || !user.active) {
      res.status(401).json({ error: 'Account not found or inactive' });
      return;
    }
    req.auth = payload;
    req.user = user;
    next();
  }

  function requireRole(...roles: UserRole[]) {
    return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
      requireAuth(req, res, () => {
        if (!req.user || !roles.includes(req.user.role)) {
          res.status(403).json({ error: 'Forbidden: insufficient permissions' });
          return;
        }
        next();
      });
    };
  }

  return { requireAuth, requireRole };
}

export function verifyWebhookSignature(rawBody: string, signatureHeader: string | undefined, secret: string): boolean {
  if (!secret) return true;
  if (!signatureHeader) return false;
  try {
    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    const provided = signatureHeader.replace(/^sha256=/, '').trim();
    const expBuf = Buffer.from(expected, 'hex');
    const provBuf = Buffer.from(provided, 'hex');
    if (expBuf.length !== provBuf.length) return false;
    return crypto.timingSafeEqual(expBuf, provBuf);
  } catch {
    return false;
  }
}
