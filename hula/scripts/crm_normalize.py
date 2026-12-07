"""Normalization keys used only for matching. Original values are always kept as-is."""
import re
import unicodedata

FREE_MAIL = {
    "gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.in", "yahoo.co.uk", "ymail.com",
    "hotmail.com", "hotmail.co.uk", "outlook.com", "live.com", "msn.com", "icloud.com", "me.com",
    "mac.com", "aol.com", "rediffmail.com", "protonmail.com", "proton.me", "gmx.com", "gmx.de",
    "zoho.com", "zohomail.in", "mail.com", "yandex.com", "qq.com", "163.com", "126.com",
}
LEGAL_SUFFIXES = (
    "private limited", "pvt ltd", "pvt. ltd", "pvt", "limited", "ltd", "llc", "llp", "inc",
    "incorporated", "corp", "corporation", "co", "company", "gmbh", "srl", "s.r.l", "sa", "s.a",
    "bv", "b.v", "ag", "plc", "pty", "fze", "fzco", "fz-llc", "sdn bhd", "pte",
)
COUNTRY_CODES = {
    "india": "91", "in": "91", "united states": "1", "usa": "1", "us": "1", "united states of america": "1",
    "canada": "1", "united kingdom": "44", "uk": "44", "gb": "44", "england": "44", "australia": "61",
    "au": "61", "germany": "49", "france": "33", "italy": "39", "spain": "34", "netherlands": "31",
    "belgium": "32", "ireland": "353", "portugal": "351", "denmark": "45", "sweden": "46",
    "norway": "47", "finland": "358", "austria": "43", "switzerland": "41", "poland": "48",
    "united arab emirates": "971", "uae": "971", "saudi arabia": "966", "qatar": "974",
    "bangladesh": "880", "sri lanka": "94", "vietnam": "84", "singapore": "65",
    "new zealand": "64", "south africa": "27", "turkey": "90", "pakistan": "92",
}
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[a-z]{2,}$")


def clean(s):
    return unicodedata.normalize("NFKC", str(s or "")).strip()


def norm_id(v):
    s = clean(v)
    if s.lower().startswith("zcrm_"):
        s = s[5:]
    if re.fullmatch(r"\d+\.0", s):
        s = s[:-2]
    return s


def norm_email(v):
    s = clean(v).lower().strip("<>;,. ")
    s = s.replace("mailto:", "")
    return s if EMAIL_RE.match(s) else ""


def split_emails(*values):
    out = []
    for v in values:
        for part in re.split(r"[;,\s]+", clean(v)):
            e = norm_email(part)
            if e and e not in out:
                out.append(e)
    return out


def norm_domain(website="", email=""):
    s = clean(website).lower()
    if s:
        s = re.sub(r"^[a-z]+://", "", s).split("/")[0].split("?")[0].split(":")[0]
        s = re.sub(r"^www\d?\.", "", s)
        if "." in s and " " not in s:
            return s
    e = norm_email(email)
    if e:
        d = e.split("@", 1)[1]
        if d not in FREE_MAIL:
            return d
    return ""


def company_key(name):
    s = clean(name).lower()
    s = re.sub(r"https?://|www\.", "", s)
    s = re.sub(r"\.(com|in|co|net|org|io)\b", " ", s)
    s = re.sub(r"[^a-z0-9& ]+", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    changed = True
    while changed and s:
        changed = False
        for suf in LEGAL_SUFFIXES:
            if s.endswith(" " + suf):
                s = s[: -len(suf) - 1].strip()
                changed = True
    return s


def person_name_key(name):
    toks = re.sub(r"[^a-z0-9 ]+", " ", clean(name).lower()).split()
    dedup = []
    for t in toks:
        if not dedup or dedup[-1] != t:
            dedup.append(t)
    return " ".join(dedup)


def to_e164(raw, country_hint=""):
    """Return (e164, status). status: ok, assumed_in, ambiguous, invalid, empty."""
    s = clean(raw)
    if not s:
        return "", "empty"
    s = re.split(r"(?i)\s*(ext\.?|x|#)\s*\d+$", s)[0]
    plus = s.startswith("+") or s.startswith("00")
    digits = re.sub(r"\D", "", s)
    if s.startswith("00"):
        digits = digits[2:]
    if plus:
        return ("+" + digits, "ok") if 8 <= len(digits) <= 15 and digits[0] != "0" else ("", "invalid")
    cc = COUNTRY_CODES.get(clean(country_hint).lower(), "")
    if len(digits) == 12 and digits.startswith("91") and digits[2] in "6789":
        return "+" + digits, "ok"
    if len(digits) == 11 and digits.startswith("0") and digits[1] in "6789" and cc in ("", "91"):
        return "+91" + digits[1:], "assumed_in" if not cc else "ok"
    if len(digits) == 10:
        if cc == "91" or (not cc and digits[0] in "6789"):
            return "+91" + digits, "ok" if cc else "assumed_in"
        if cc == "1" and digits[0] in "23456789":
            return "+1" + digits, "ok"
        if cc:
            return "+" + cc + digits.lstrip("0"), "ok"
        return "", "ambiguous"
    if len(digits) == 11 and digits.startswith("1") and cc in ("", "1"):
        return "+" + digits, "ok" if cc else "ambiguous"
    if cc and 6 <= len(digits.lstrip("0")) <= 12:
        return "+" + cc + digits.lstrip("0"), "ok"
    if 11 <= len(digits) <= 15 and digits[0] != "0":
        return "+" + digits, "ambiguous"
    return "", "invalid"


def parse_amount(v):
    s = clean(v).replace(",", "")
    s = re.sub(r"[^\d.\-]", "", s)
    try:
        return float(s) if s not in ("", "-", ".") else None
    except ValueError:
        return None


def iso_date(v):
    s = clean(v)
    if not s:
        return ""
    m = re.match(r"(\d{4})-(\d{2})-(\d{2})", s)
    if m:
        return m.group(0)
    for pat, order in ((r"(\d{1,2})/(\d{1,2})/(\d{4})", "dmy"), (r"(\d{1,2})-(\w{3})-(\d{4})", "dbY")):
        m = re.match(pat, s)
        if m and order == "dmy":
            d, mth, y = map(int, m.groups())
            if mth > 12:
                d, mth = mth, d
            return f"{y:04d}-{mth:02d}-{d:02d}"
        if m and order == "dbY":
            months = "jan feb mar apr may jun jul aug sep oct nov dec".split()
            mon = m.group(2).lower()[:3]
            if mon in months:
                return f"{int(m.group(3)):04d}-{months.index(mon) + 1:02d}-{int(m.group(1)):02d}"
    return ""
