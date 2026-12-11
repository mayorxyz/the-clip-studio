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

export interface ClipError {
  clip: string;
  reason: string;
}

export interface PipelineStatus {
  running: boolean;
  total: number;
  done: number;
  percent: number;
  current_clip: string | null;
  returncode: number | null;
  output: string;
  clip_errors?: ClipError[];
  last_run?: string | null;
  log?: string[];
  message?: string;
}

// lib/types.ts  (or wherever your Clip type is defined)

export interface Clip {
  id: string;
  series?: string;
  episode?: string;
  output_file?: string;
  input_file?: string;
  thumbnail?: string;
  caption?: string;
  description?: string;
  status: string;
  hashtags?: string[];
  bucket?: string;
  date_clipped?: string;
  duration?: number | null;
  output_exists?: boolean;
  // ... other fields

  file_size?: number | null;
}

export interface Config {
  clips_json_path: string;
  video_output_dir: string;
  video_input_dir: string;
  source_video_dir: string;
  pipeline_script: string;
  tiktok_access_token?: string | null;
}

export interface ImportResult {
  imported: number;
  skipped: number;
  failed: number;
  errors?: { clip?: string; reason: string }[];
  batch_id?: string;
}

export interface FolderVideo {
  filename: string;
  path: string;
  size?: number | null;
  modified?: string | null;
  duration?: number | null;
  caption?: string | null;
  description?: string | null;
  hashtags?: string[];
  status?: string;
}