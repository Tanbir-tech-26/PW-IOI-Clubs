import { auth } from './lib/firebase';

// In-memory session token holder (never written to localStorage or sessionStorage)
let authToken: string | null = null;
let onUnauthorizedCallback: (() => void) | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export function setUnauthorizedHandler(cb: (() => void) | null) {
  onUnauthorizedCallback = cb;
}

async function resolveBearerToken(): Promise<string | null> {
  if (!authToken) return null;
  // Refresh Firebase JWT in memory if user is signed in via Google
  if (authToken.split('.').length === 3 && auth.currentUser) {
    try {
      authToken = await auth.currentUser.getIdToken();
    } catch {
      // fall back to current in-memory token
    }
  }
  return authToken;
}

export class ApiError extends Error {
  status: number;
  isNetworkError: boolean;
  constructor(message: string, status = 0, isNetworkError = false) {
    super(message);
    this.status = status;
    this.isNetworkError = isNetworkError;
  }
}

export async function apiRequest<T = any>(
  endpoint: string,
  options: {
    method?: string;
    body?: any;
    skipAuth?: boolean;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (!options.skipAuth) {
    const token = await resolveBearerToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  let response: Response;
  try {
    response = await fetch(`/api${endpoint}`, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(
      'Unable to reach the college server. Please check your network connection and retry.',
      0,
      true,
    );
  }

  if (response.status === 401 && !options.skipAuth) {
    authToken = null;
    if (onUnauthorizedCallback) onUnauthorizedCallback();
  }

  const text = await response.text();
  let parsed: any = {};
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { error: text || 'Unexpected server response.' };
  }

  if (!response.ok) {
    throw new ApiError(
      parsed?.error || `Request failed with status ${response.status}`,
      response.status,
      false,
    );
  }

  return parsed as T;
}

export async function downloadAuthenticatedFile(endpoint: string, fallbackFilename: string) {
  const headers: Record<string, string> = {};
  const token = await resolveBearerToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const response = await fetch(`/api${endpoint}`, { headers });
  if (!response.ok) {
    throw new ApiError('Failed to download file from server.', response.status);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fallbackFilename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
