export const NEXT_STEP_COPY = {
  none: "No next step",
  today: "Today",
  untitled: "Activity",
  overdue: (days: number): string => `Overdue ${String(days)}d`,
} as const;

export const CARD_ALERT_COPY = {
  productTypeUnknown: "Product type unknown",
  noValue: "No value",
} as const;

export const IDLE_COPY = {
  short: (days: number): string => `Idle ${String(days)}d`,
  label: (days: number): string => `Idle ${String(days)} days in this stage`,
} as const;

export const OTHER_LOST_REASON = "other";

export const LOST_FORM_COPY = {
  title: "Mark as lost",
  reasonLabel: "Lost reason",
  reasonPlaceholder: "Choose a reason",
  commentLabel: "Details",
  commentRequiredLabel: "Describe the reason",
  noPresetLabel: "Why was this deal lost?",
  chooseReason: "Choose why this deal was lost.",
  describeOther: "Describe the reason.",
  describeNoPreset: "Describe why this deal was lost.",
  cancel: "Cancel",
  confirm: "Mark as lost",
} as const;

export const BOARD_TOAST_COPY = {
  won: (title: string): string => `Marked "${title}" as won`,
  lost: (title: string, reason: string): string => `Marked "${title}" as lost: ${reason}`,
  moved: (title: string, pipeline: string, stage: string): string =>
    `Moved "${title}" to ${pipeline}, ${stage}`,
  movedBack: "Moved back.",
  undo: "Undo",
  undone: "Undone. The deal is open again.",
  saveFailed: "Couldn't save. The deal is back where it was.",
  undoFailed: "Couldn't undo. Open the deal to change it.",
} as const;

export const MOVE_DIALOG_COPY = {
  title: "Move deal",
  currentPipeline: "Current pipeline",
  currentPipelineGroup: (name: string): string => `${name}, current pipeline`,
  otherPipelines: "Other pipelines",
  stageCount: (n: number): string => `${String(n)} ${n === 1 ? "stage" : "stages"}`,
  stageLabel: (name: string, index: number, total: number, current: boolean): string =>
    `${name}, stage ${String(index + 1)} of ${String(total)}${current ? ", current stage" : ""}`,
  cancel: "Cancel",
} as const;

export const PHONE_STEPS_COPY = {
  title: "Next steps",
  overdue: "Overdue",
  today: "Today",
  none: "No next step",
  empty: "Nothing overdue or due today. Every open deal has a next step.",
  done: "Done",
  addStep: "Add step",
  doneToast: (title: string): string => `Marked "${title}" done`,
  addedToast: (title: string): string => `Added next step for "${title}"`,
  dialogTitle: "Add next step",
  subjectLabel: "What's the next step?",
  dueLabel: "Due",
  subjectRequired: "Describe the next step.",
  save: "Add step",
  cancel: "Cancel",
  dueToday: "Today",
  dueTomorrow: "Tomorrow",
  dueNextWeek: "Next week",
} as const;
