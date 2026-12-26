import { FileText, Loader2, X } from "lucide-react";
import type { FileQuota, FileRecord } from "@/types/chat";
import { formatFileSize } from "@/utils/formatFileSize";

interface FileAttachmentsBarProps {
  files: FileRecord[];
  quota: FileQuota;
  uploadingFileName: string | null;
  uploadProgress: number;
  onDeleteFile: (fileId: string) => Promise<void>;
}

export function FileAttachmentsBar({
  files,
  quota,
  uploadingFileName,
  uploadProgress,
  onDeleteFile,
}: FileAttachmentsBarProps) {
  if (files.length === 0 && !uploadingFileName) {
    return null;
  }

  return (
    <div className="space-y-2 pb-1">
      {uploadingFileName && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs dark:border-blue-900/60 dark:bg-blue-950/30">
          <div className="mb-1 flex items-center justify-between gap-2 text-blue-800 dark:text-blue-300">
            <span className="inline-flex min-w-0 items-center gap-1.5 font-medium">
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
              <span className="truncate">
                {uploadProgress < 100
                  ? `Uploading ${uploadingFileName}…`
                  : `Extracting & embedding ${uploadingFileName}…`}
              </span>
            </span>
            <span className="shrink-0 font-semibold">{uploadProgress}%</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-blue-200 dark:bg-blue-900">
            <div
              className="h-full rounded-full bg-blue-600 transition-all dark:bg-blue-400"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      {files.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {files.map((file) => (
            <span
              key={file.id}
              className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
            >
              <FileText className="h-3 w-3 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span className="max-w-40 truncate font-medium">{file.fileName}</span>
              <span className="text-slate-400">
                {file.chunkCount}c · {formatFileSize(file.sizeBytes)}
              </span>
              <button
                type="button"
                onClick={() => void onDeleteFile(file.id)}
                aria-label={`Remove ${file.fileName}`}
                className="cursor-pointer rounded-full p-0.5 text-slate-400 transition hover:bg-red-100 hover:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-300"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          <span className="ml-auto text-[11px] text-slate-500 dark:text-slate-400">
            {quota.usedFiles}/{quota.maxFilesPerUser} files
          </span>
        </div>
      )}
    </div>
  );
}
