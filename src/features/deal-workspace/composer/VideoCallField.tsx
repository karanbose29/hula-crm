"use client";
import { ExternalLink, Video, X } from "lucide-react";
import type React from "react";
import { Input } from "@/components/ui/Input";

interface Props {
  value: string;
  onChange: (v: string) => void;
}

const LABEL = "Video call link";
const PLACEHOLDER = "Paste a Google Meet link";
const JOIN_LABEL = "Join video call";
const REMOVE_LABEL = "Remove video call link";

function isOpenableLink(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === "https:" && url.hostname.includes(".");
}

export function VideoCallField({ value, onChange }: Props): React.ReactNode {
  return (
    <div className="flex items-center gap-1.5 text-sm">
      <Video aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground" />
      <Input
        type="url"
        inputMode="url"
        aria-label={LABEL}
        placeholder={PLACEHOLDER}
        value={value}
        onChange={(e) => onChange(e.target.value.trim())}
      />
      {isOpenableLink(value) && (
        <a
          href={value}
          target="_blank"
          rel="noreferrer noopener"
          aria-label={JOIN_LABEL}
          className="shrink-0 rounded text-muted-foreground hover:text-foreground"
        >
          <ExternalLink aria-hidden="true" className="h-4 w-4" />
        </a>
      )}
      {value !== "" && (
        <button
          type="button"
          aria-label={REMOVE_LABEL}
          onClick={() => onChange("")}
          className="shrink-0 rounded text-muted-foreground hover:text-foreground"
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
