import jwt, { type SignOptions } from 'jsonwebtoken';

export type UserRole = 'fan' | 'admin';

export interface AuthUser {
  id: number;
  email: string;
  name: string;
  role: UserRole;
}

interface JwtPayloadShape {
  sub: string;
  email: string;
  name: string;
  role: UserRole;
}

export function signAuthToken(
  user: AuthUser,
  secret: string,
  expiresIn: string | number
): string {
  const payload: JwtPayloadShape = {
    sub: String(user.id),
    email: user.email,
    name: user.name,
    role: user.role,
  };

  return jwt.sign(payload, secret, {
    algorithm: 'HS256',
    expiresIn: expiresIn as SignOptions['expiresIn'],
  });
}

export function verifyAuthToken(token: string, secret: string): AuthUser {
  const decoded = jwt.verify(token, secret, { algorithms: ['HS256'] });
  if (typeof decoded !== 'object' || decoded === null) {
    throw new Error('Invalid token payload');
  }

  const sub = Number(decoded.sub);
  const email = typeof decoded.email === 'string' ? decoded.email : '';
  const name = typeof decoded.name === 'string' ? decoded.name : '';
  const role = decoded.role === 'admin' || decoded.role === 'fan' ? decoded.role : null;

  if (!Number.isInteger(sub) || sub <= 0 || !email || !name || !role) {
    throw new Error('Malformed token claims');
  }

  return { id: sub, email, name, role };
}
