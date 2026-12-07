export const ACTOR_TYPES = ["human", "ai_agent", "system"] as const;
export type ActorType = (typeof ACTOR_TYPES)[number];

export const ACTOR_GUC = {
  type: "app.actor_type",
  id: "app.actor_id",
  label: "app.actor_label",
  viaClient: "app.via_client_id",
} as const;
