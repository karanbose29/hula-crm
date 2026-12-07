export const ACTOR_TYPES = ["human", "ai_agent", "system"] as const;
export type ActorType = (typeof ACTOR_TYPES)[number];

export const ACTOR_GUC = {
  id: "app.actor_id",
  viaClient: "app.via_client_id",
} as const;
