import { exchangeCodeFor, gmailOAuthDeps } from "@/features/email/gmailOAuthHttp";
import type { CalendarOAuthDeps } from "./calendarOAuth";
import { calendarRedirectUri } from "./calendarOAuth";

export function calendarOAuthDeps(): CalendarOAuthDeps {
  return {
    exchangeCode: exchangeCodeFor(calendarRedirectUri()),
    fetchIdentity: gmailOAuthDeps.fetchIdentity,
  };
}
