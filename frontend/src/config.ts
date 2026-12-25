import appConfig from "@app-config";
import { normalizeBaseUrl } from "@/utils/normalizeBaseUrl";

export const APP_NAME = appConfig.name;
export const APP_VERSION = appConfig.version;
export const API_BASE_URL = normalizeBaseUrl(
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8101"
);
