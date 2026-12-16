export const CAPABILITIES = {
  image: { label: "Image", unit: "per image" },
  video_second: { label: "Video", unit: "per second of video" },
  voice_1k_chars: { label: "Voice", unit: "per 1,000 characters" },
  transcription_minute: { label: "Transcription", unit: "per audio minute" },
} as const;
export type Capability = keyof typeof CAPABILITIES;

export type Price = {
  id: string; provider_label: string; capability: Capability; unit_cost_usd: string | null; source_url: string | null;
  checked_on: string | null; notes: string; is_default: boolean; archived_at: string | null;
};
