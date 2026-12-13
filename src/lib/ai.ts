/** Typed wrappers for the on-device AI commands (src-tauri/src/ai). */
import { Channel, invoke } from "@tauri-apps/api/core";

export interface ModelStatus {
  id: string;
  name: string;
  tier: string;
  description: string;
  fileName: string;
  size: number;
  minRamGb: number;
  recommendedRamGb: number;
  context: number;
  license: string;
  source: string;
  installed: boolean;
  partialBytes: number;
}

export interface Device {
  id: string;
  name: string;
  memoryMib: number | null;
}

export interface AiStatus {
  hardware: {
    totalRam: number;
    availableRam: number;
    cpu: string;
    cpuCores: number;
    os: string;
    arch: string;
    freeDisk: number;
  };
  devices: Device[];
  runtime: { available: boolean; installed: boolean; version: string; backend: string | null; downloadSize: number };
  models: ModelStatus[];
  recommendedModel: string | null;
  activeModel: string | null;
  engine: { running: boolean; modelId: string | null };
  storageDir: string;
  storageUsed: number;
  downloading: boolean;
}

export interface DownloadProgress {
  phase: "engine" | "model";
  downloaded: number;
  total: number;
}

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export type ChatEvent =
  | { type: "token"; text: string }
  | {
      type: "done";
      promptTokens: number | null;
      completionTokens: number | null;
      tokensPerSecond: number | null;
      finishReason: string | null;
    }
  | { type: "error"; message: string };

export const aiStatus = () => invoke<AiStatus>("ai_status");

export function downloadModel(modelId: string, onProgress: (p: DownloadProgress) => void): Promise<void> {
  const channel = new Channel<DownloadProgress>();
  channel.onmessage = onProgress;
  return invoke("ai_download_model", { modelId, onProgress: channel });
}

export const cancelDownload = () => invoke("ai_cancel_download");
export const deleteModel = (modelId: string) => invoke("ai_delete_model", { modelId });
export const setActiveModel = (modelId: string) => invoke("ai_set_active_model", { modelId });
export const startEngine = () => invoke<AiStatus["engine"]>("ai_start");
export const stopEngine = () => invoke("ai_stop");
export const removeAllAi = () => invoke("ai_remove_all");

let nextRequest = 1;

/**
 * Streams an answer. Resolves when the answer is complete, cancelled or failed;
 * call `cancel()` to stop early.
 */
export function chat(
  messages: ChatMessage[],
  onEvent: (event: ChatEvent) => void,
  options?: { maxTokens?: number; temperature?: number },
): { cancel: () => void; finished: Promise<void> } {
  const requestId = `chat-${Date.now()}-${nextRequest++}`;
  const channel = new Channel<ChatEvent>();
  channel.onmessage = onEvent;
  const finished = invoke<void>("ai_chat", { requestId, messages, options: options ?? null, onEvent: channel }).catch(
    () => {
      // Errors are also delivered as an "error" event.
    },
  );
  return { cancel: () => void invoke("ai_cancel_chat", { requestId }), finished };
}

export function formatSize(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`;
  return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}
