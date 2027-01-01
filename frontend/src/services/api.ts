import type { RepositoryScanResponse } from '../types/repository';

export async function scanRepository(path: string): Promise<RepositoryScanResponse> {
  const response = await fetch('/api/repositories/scan', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ path }),
  });

  if (!response.ok) {
    let message = `Scan failed with status ${response.status}.`;
    try {
      const errorBody = (await response.json()) as { detail?: string };
      if (typeof errorBody.detail === 'string' && errorBody.detail.trim().length > 0) {
        message = errorBody.detail;
      }
    } catch {
      // Keep default status message when body is not JSON.
    }
    throw new Error(message);
  }

  return (await response.json()) as RepositoryScanResponse;
}
