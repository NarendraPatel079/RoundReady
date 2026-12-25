export interface AiServiceHealth {
  status: "ok" | "unreachable";
  latencyMs?: number;
  version?: string;
  error?: string;
}

export interface SystemHealthResponse {
  status: "ok" | "degraded";
  service: string;
  appName: string;
  version: string;
  environment: string;
  aiService: AiServiceHealth;
}

export async function fetchSystemHealth(
  baseUrl: string,
  signal?: AbortSignal
): Promise<SystemHealthResponse> {
  const response = await fetch(`${baseUrl}/api/health`, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal,
  });

  if (!response.ok) {
    throw new Error(`Backend responded with HTTP ${response.status}`);
  }

  return (await response.json()) as SystemHealthResponse;
}
