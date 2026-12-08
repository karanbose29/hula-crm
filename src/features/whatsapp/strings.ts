export const WHATSAPP_STRINGS = {
  received: (name: string) => `WhatsApp from ${name}`,
  receivedUnnamed: "WhatsApp received",
  sent: (name: string) => `WhatsApp sent by ${name}`,
  media: (type: string) => `[${type}]`,
  emptyMessage: "[message]",
} as const;
