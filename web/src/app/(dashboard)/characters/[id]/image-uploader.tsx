"use client";

import { Uploader } from "@/components/uploader";

export function CharacterImageUploader({ backendUrl, token, attach }: { backendUrl: string; token: string; attach: (assetId: string) => Promise<void> }) {
  return (
    <Uploader
      backendUrl={backendUrl}
      token={token}
      kind="character_image"
      accept="image/png,image/jpeg,image/webp"
      label="Add reference image"
      onUploaded={(id) => void attach(id)}
    />
  );
}
