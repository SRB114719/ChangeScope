import type { DependencyGraphResponse } from '../types/graph';
import type { RepositoryScanResponse } from '../types/repository';

async function postJson<T>(url: string, body: unknown, fallbackErrorPrefix: string): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    let message = `${fallbackErrorPrefix} (status ${response.status}).`;
    try {
      const errorBody = (await response.json()) as { detail?: string };
      if (typeof errorBody.detail === 'string' && errorBody.detail.trim().length > 0) {
        message = errorBody.detail;
      }
    } catch {
      // Keep default status message when response body is not JSON.
    }
    throw new Error(message);
  }

  return (await response.json()) as T;
}

export async function scanRepository(path: string): Promise<RepositoryScanResponse> {
  return postJson<RepositoryScanResponse>(
    '/api/repositories/scan',
    { path },
    'Repository scan failed',
  );
}

export async function generateDependencyGraph(path: string): Promise<DependencyGraphResponse> {
  return postJson<DependencyGraphResponse>(
    '/api/repositories/graph',
    { path },
    'Dependency graph generation failed',
  );
}
