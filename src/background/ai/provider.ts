import type { AiAvailabilityStatus } from '../../shared/messages';

export interface CategoryAiInput {
  domain: string;
  title: string;
  description?: string;
  categories: Array<{ id: string; label: string }>;
}

export interface CategoryAiProvider {
  getAvailability(): Promise<AiAvailabilityStatus>;
  ensureModelReady(onProgress: (progress: number) => void, signal?: AbortSignal): Promise<void>;
  classify(input: CategoryAiInput): Promise<string | null>;
}
