"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

type Props = {
  backendUrl: string;
  token: string;
  kind: "reference_video" | "reference_image" | "character_image" | "audio";
  accept: string;
  label: string;
  projectId?: string;
  onUploaded?: (assetId: string) => void;
};

/** Uploads straight to the backend with the user's token, showing progress. The backend checks every file. */
export function Uploader({ backendUrl, token, kind, accept, label, projectId, onUploaded }: Props) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  function send(file: File) {
    const form = new FormData();
    form.append("file", file);
    form.append("kind", kind);
    if (projectId) form.append("project_id", projectId);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${backendUrl}/api/assets`);
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.upload.onprogress = (e) => e.lengthComputable && setProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      setProgress(null);
      let body: { id?: string; duplicate?: boolean; detail?: string } = {};
      try {
        body = JSON.parse(xhr.responseText);
      } catch {}
      if (xhr.status === 201 && body.id) {
        setMessage(body.duplicate ? "This file was already uploaded — using the existing copy." : "Uploaded.");
        onUploaded?.(body.id);
        router.refresh();
      } else {
        setMessage(body.detail ? `Upload refused: ${body.detail}` : "Upload failed.");
      }
      if (input.current) input.current.value = "";
    };
    xhr.onerror = () => {
      setProgress(null);
      setMessage("Could not reach the backend. Is it running? (pnpm dev:api)");
    };
    setMessage(null);
    setProgress(0);
    xhr.send(form);
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <label className="cursor-pointer rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white">
        {progress === null ? label : `Uploading… ${progress}%`}
        <input
          ref={input}
          type="file"
          accept={accept}
          className="hidden"
          disabled={progress !== null}
          onChange={(e) => e.target.files?.[0] && send(e.target.files[0])}
        />
      </label>
      {message && <span className="text-sm text-zinc-600">{message}</span>}
    </div>
  );
}
