import { LOST_FORM_COPY, OTHER_LOST_REASON } from "@/constants/boardCard";

export interface LostFormInput {
  reasonId: string;
  comment: string;
  options: Array<{ id: string; name: string }>;
}

export function isOtherReason(input: LostFormInput): boolean {
  const chosen = input.options.find((o) => o.id === input.reasonId);
  return chosen?.name.trim().toLowerCase() === OTHER_LOST_REASON;
}

export function lostFormError(input: LostFormInput): string | null {
  const hasComment = input.comment.trim() !== "";
  if (input.options.length === 0) return hasComment ? null : LOST_FORM_COPY.describeNoPreset;
  if (input.reasonId === "") return LOST_FORM_COPY.chooseReason;
  if (isOtherReason(input) && !hasComment) return LOST_FORM_COPY.describeOther;
  return null;
}
