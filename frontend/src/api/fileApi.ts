import { ApiError, apiRequest } from "@/api/client";
import { API_BASE_URL } from "@/config";
import type { FileQuota, FileRecord } from "@/types/chat";

export interface ListFilesResponse {
  files: FileRecord[];
  quota: FileQuota;
}

export interface UploadFileResponse {
  file: FileRecord;
  quota: FileQuota;
}

export interface DeleteFileResponse {
  status: string;
  fileId: string;
  deletedChunks: number;
  quota: FileQuota;
}

export function listFiles(token: string, chatId: string, signal?: AbortSignal) {
  return apiRequest<ListFilesResponse>(
    `/api/files?chatId=${encodeURIComponent(chatId)}`,
    { method: "GET", token, signal }
  );
}

export function deleteFile(token: string, fileId: string) {
  return apiRequest<DeleteFileResponse>(`/api/files/${fileId}`, {
    method: "DELETE",
    token,
  });
}

/** Uses XMLHttpRequest because fetch does not expose upload progress events. */
export function uploadFile(
  token: string,
  params: {
    chatId: string;
    file: File;
    onProgress?: (percent: number) => void;
  }
): Promise<UploadFileResponse> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const formData = new FormData();
    formData.append("chatId", params.chatId);
    formData.append("file", params.file);

    xhr.open("POST", `${API_BASE_URL}/api/files`);
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && params.onProgress) {
        params.onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      try {
        const body = JSON.parse(xhr.responseText || "{}") as UploadFileResponse & {
          error?: string;
        };
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(body);
        } else {
          reject(
            new ApiError(
              xhr.status,
              body.error ?? `Upload failed (HTTP ${xhr.status})`
            )
          );
        }
      } catch {
        reject(new ApiError(xhr.status, `Upload failed (HTTP ${xhr.status})`));
      }
    };

    xhr.onerror = () => reject(new Error("Network error while uploading file."));
    xhr.send(formData);
  });
}
