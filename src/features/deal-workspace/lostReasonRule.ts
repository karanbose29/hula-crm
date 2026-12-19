import { OTHER_LOST_REASON } from "@/constants/boardCard";

export function hasUsableLostReason(presetName: string | null, text: string | null): boolean {
  const hasText = text !== null && text.trim() !== "";
  if (presetName === null) return hasText;
  if (presetName.trim().toLowerCase() === OTHER_LOST_REASON) return hasText;
  return true;
}
