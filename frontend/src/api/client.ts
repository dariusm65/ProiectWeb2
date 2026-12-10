export type UserRole = 'visitor' | 'subscriber' | 'curator' | 'admin';

export interface SessionUser {
  id: string;
  email: string;
  role: UserRole;
}

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function fetchCsrfToken(): Promise<string> {
  const res = await fetch('/api/auth/csrf', {
    method: 'GET',
    credentials: 'include'
  });
  if (!res.ok) {
    throw new ApiError('Unable to initialize security token. Refresh the page and try again.', res.status);
  }
  const body = (await res.json()) as { csrfToken: string };
  return body.csrfToken;
}

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { error?: string };
    return body.error ?? fallback;
  } catch {
    return fallback;
  }
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const res = await fetch('/api/auth/me', {
    method: 'GET',
    credentials: 'include'
  });
  if (res.status === 401) {
    return null;
  }
  if (!res.ok) {
    throw new ApiError(
      await parseErrorMessage(res, 'Could not load current session.'),
      res.status
    );
  }
  const data = (await res.json()) as { user: SessionUser };
  return data.user;
}

export async function signIn(email: string, password: string): Promise<SessionUser> {
  const csrfToken = await fetchCsrfToken();
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-CSRF-Token': csrfToken
    },
    body: JSON.stringify({ email, password })
  });
  if (!res.ok) {
    throw new ApiError(
      await parseErrorMessage(res, 'Sign-in failed. Check your credentials and try again.'),
      res.status
    );
  }
  const data = (await res.json()) as { user: SessionUser };
  return data.user;
}

export async function registerAccount(
  email: string,
  password: string
): Promise<SessionUser> {
  const csrfToken = await fetchCsrfToken();
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-CSRF-Token': csrfToken
    },
    body: JSON.stringify({ email, password })
  });
  if (!res.ok) {
    throw new ApiError(
      await parseErrorMessage(res, 'Account creation failed. Review the fields and try again.'),
      res.status
    );
  }
  const data = (await res.json()) as { user: SessionUser };
  return data.user;
}

export async function signOut(): Promise<void> {
  const csrfToken = await fetchCsrfToken();
  const res = await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'X-CSRF-Token': csrfToken
    }
  });
  if (!res.ok && res.status !== 401) {
    throw new ApiError(
      await parseErrorMessage(res, 'Could not sign out cleanly. Try again.'),
      res.status
    );
  }
}

export async function probeRbacTier(
  tier: UserRole
): Promise<{ status: number; allowed: boolean }> {
  const res = await fetch(`/api/rbac/${tier}`, {
    method: 'GET',
    credentials: 'include'
  });
  return {
    status: res.status,
    allowed: res.ok
  };
}
