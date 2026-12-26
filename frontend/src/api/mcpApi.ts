import { apiRequest } from "@/api/client";

export interface McpToolSpec {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface McpCapabilities {
  transport: string;
  serverName: string;
  protocolVersion: string;
  tools: McpToolSpec[];
  resources: Array<{ uri: string; name: string; description: string }>;
  promptCatalog: Record<string, unknown> | null;
}

export interface McpCallResponse {
  ok: boolean;
  transport: string;
  name: string;
  args: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: string;
}

export function fetchMcpCapabilities(token: string, signal?: AbortSignal) {
  return apiRequest<McpCapabilities>("/api/mcp/tools", {
    method: "GET",
    token,
    signal,
  });
}

export function callMcpTool(
  token: string,
  params: { name: string; args: Record<string, unknown> }
) {
  return apiRequest<McpCallResponse>("/api/mcp/call", {
    method: "POST",
    token,
    body: JSON.stringify(params),
  });
}
