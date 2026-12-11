export const PILOT_SOURCE = "hula_sales_pilot";
export const PILOT_ROLLBACK_SOURCE = "hula_sales_pilot_rollback";
export const PILOT_PROVIDER_LABEL = "public website check";
export const PILOT_SAMPLE_SIZE = 40;

export const PILOT_FIELDS = ["domain", "industry", "linkedin_url"] as const;
export type PilotField = (typeof PILOT_FIELDS)[number];

export const PILOT_COLUMN: Readonly<Record<PilotField, "domain" | "industry" | "linkedinUrl">> = {
  domain: "domain",
  industry: "industry",
  linkedin_url: "linkedinUrl",
};

export const FREE_MAIL_DOMAINS: ReadonlySet<string> = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.co.in",
  "yahoo.co.uk",
  "ymail.com",
  "hotmail.com",
  "hotmail.co.uk",
  "outlook.com",
  "live.com",
  "msn.com",
  "aol.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "proton.me",
  "protonmail.com",
  "gmx.com",
  "gmx.de",
  "web.de",
  "mail.com",
  "zoho.com",
  "rediffmail.com",
  "qq.com",
  "163.com",
  "126.com",
  "yandex.com",
  "yandex.ru",
  "mail.ru",
]);
