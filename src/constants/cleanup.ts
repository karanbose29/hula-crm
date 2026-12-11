export const DEAL_WORD = /(?<![\p{L}\p{N}])deals?(?![\p{L}\p{N}])/giu;
export const TITLE_SEPARATOR =
  /(\s*[|,/]\s*|\s+[-\u2013\u2014:]\s+|\s+[-\u2013\u2014]|[-\u2013\u2014]\s+)/;
export const BRACKETED_PART = /\s*\(([^()]*)\)/g;
export const EDGE_PUNCTUATION = /^[\s\-\u2013\u2014|,/:&]+|[\s\-\u2013\u2014|,/:&]+$/g;
export const TRAILING_COUNTRY_MAX_WORDS = 3;
export const SHORT_COUNTRY_LENGTH = 2;
export const MIN_REMOVABLE_NAME_LENGTH = 3;
export const PHONE_MATCH_DIGITS = 9;
export const PHONE_MIN_DIGITS = 7;
export const CLEANUP_BATCH_SIZE = 200;
export const CLEANUP_KIND = {
  merge: "merge",
  review: "same name, needs review",
  personName: "person name",
  companyName: "company name",
  dealTitle: "deal title",
  repeatedContactPoint: "repeated email or phone",
} as const;
export const CLEANUP_NAME_FIELD = "name";
export const CLEANUP_TITLE_FIELD = "title";
export const MIN_NAME_WORDS_TO_MERGE = 2;
export const CLEANUP_EMAILS_FIELD = "emails";
export const CLEANUP_PHONES_FIELD = "phones";
