export type ClipStatus =
  | "pending"
  | "approved"
  | "drafted"
  | "posted"
  | "failed"
  | "rejected"
  | "queued"
  | "uploading"
  | "uploaded";

export interface Clip {
  id: string;
  series?: string;
  episode?: string | number;
  bucket?: string;
  status: ClipStatus;
  caption?: string;
  description?: string;
  hashtags?: string[];
  filename?: string;
  thumbnail?: string;
  date_clipped?: string | null;
  date_drafted?: string | null;
  date_posted?: string | null;
  error?: string | null;
  batch_id?: string;
}

export interface PipelineStatus {
  running: boolean;
  last_run?: string | null;
  progress?: number;
  log?: string[];
  message?: string;
}

export interface ImportResult {
  imported: number;
  skipped: number;
  failed: number;
  errors?: { clip?: string; reason: string }[];
  batch_id?: string;
}
