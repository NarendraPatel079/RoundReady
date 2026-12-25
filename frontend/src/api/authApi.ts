import { apiRequest } from "@/api/client";
import type { PublicUser, UsageSummary } from "@/types/chat";

export interface AuthResponse {
  token: string;
  user: PublicUser;
  usage: UsageSummary;
}

export interface MeResponse {
  user: PublicUser;
  usage: UsageSummary;
}

export function signup(input: { name: string; email: string; password: string }) {
  return apiRequest<AuthResponse>("/api/auth/signup", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function login(input: { email: string; password: string }) {
  return apiRequest<AuthResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function logout(token: string) {
  return apiRequest<{ status: string }>("/api/auth/logout", {
    method: "POST",
    token,
  });
}

export function fetchMe(token: string, signal?: AbortSignal) {
  return apiRequest<MeResponse>("/api/auth/me", {
    method: "GET",
    token,
    signal,
  });
}
