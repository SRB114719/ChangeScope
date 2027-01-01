import type { DependencyGraphResponse } from '../types/graph';
import type { ImpactAnalysisResponse } from '../types/impact';
import type { RepositoryScanResponse } from '../types/repository';
import type { TestImpactResponse } from '../types/testImpact';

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

export async function analyzeRepositoryImpact(
  path: string,
  baseRef?: string,
  targetRef?: string,
): Promise<ImpactAnalysisResponse> {
  const payload: { path: string; base_ref?: string; target_ref?: string } = { path };
  if (baseRef && baseRef.trim()) {
    payload.base_ref = baseRef.trim();
  }
  if (targetRef && targetRef.trim()) {
    payload.target_ref = targetRef.trim();
  }

  return postJson<ImpactAnalysisResponse>(
    '/api/repositories/impact',
    payload,
    'Change impact analysis failed',
  );
}

export async function analyzeTestImpact(
  path: string,
  baseRef?: string,
  targetRef?: string,
): Promise<TestImpactResponse> {
  const payload: { path: string; base_ref?: string; target_ref?: string } = { path };
  if (baseRef && baseRef.trim()) {
    payload.base_ref = baseRef.trim();
  }
  if (targetRef && targetRef.trim()) {
    payload.target_ref = targetRef.trim();
  }

  return postJson<TestImpactResponse>(
    '/api/repositories/test-impact',
    payload,
    'Test impact analysis failed',
  );
}
