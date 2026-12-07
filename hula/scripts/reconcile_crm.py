#!/usr/bin/env python3
"""Reconcile the Pipedrive and Zoho Bigin exports into one canonical, de-duplicated data set.

Raw exports are opened read-only and checksummed before and after the run, and the run stops
if any checksum changes. Every source record is mapped to exactly one canonical record, and
none are dropped. Output: canonical CSVs, source_record_mappings.csv, merge_log.csv, and
DEDUP_REPORT.md. The report carries only source IDs, counts and rule names, no names, emails
or phone numbers, so it can be shared for review.

Run:  python3 -I scripts/reconcile_crm.py --pipedrive-dir DIR --bigin-dir DIR --out DIR
"""
import argparse
import collections
import csv
import json
import sys
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from crm_normalize import (  # noqa: E402
    clean, company_key, iso_date, norm_domain, norm_email, norm_id, parse_amount,
    person_name_key, split_emails, to_e164,
)
from crm_sources import load_sources, primary_file, sha256  # noqa: E402

NAMESPACE = uuid.UUID("6f1c3f7e-2b7a-4f53-9a51-8d1a3c2e9b10")
SHARED_KEY_LIMIT = 3
WON = {"won", "closed won", "closed-won", "deal won"}
LOST = {"lost", "closed lost", "closed-lost", "deal lost"}


class UnionFind:
    def __init__(self):
        self.parent = {}
        self.rules = collections.defaultdict(set)

    def add(self, k):
        self.parent.setdefault(k, k)

    def find(self, k):
        while self.parent[k] != k:
            self.parent[k] = self.parent[self.parent[k]]
            k = self.parent[k]
        return k

    def union(self, a, b, rule):
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            self.parent[rb] = ra
            self.rules[ra] |= self.rules.pop(rb, set())
        self.rules[ra].add(rule)
        return ra != rb

    def clusters(self):
        out = collections.defaultdict(list)
        for k in self.parent:
            out[self.find(k)].append(k)
        return out


def g(row, *cols):
    for c in cols:
        v = clean(row.get(c, ""))
        if v:
            return v
    return ""


def canon_id(entity, members):
    return str(uuid.uuid5(NAMESPACE, entity + "|" + "|".join(sorted(members))))


def link_by_key(uf, records, keyfn, rule, distinct_fn, stats):
    buckets = collections.defaultdict(list)
    for r in records:
        for k in keyfn(r):
            if k:
                buckets[k].append(r)
    for k, rs in buckets.items():
        if len(rs) < 2:
            continue
        if len({distinct_fn(r) for r in rs if distinct_fn(r)}) > SHARED_KEY_LIMIT:
            stats["shared_keys_skipped"][rule] += 1
            continue
        for r in rs[1:]:
            if uf.union(rs[0]["key"], r["key"], rule):
                stats["merges_by_rule"][rule] += 1


def build_orgs(src, stats):
    recs = []
    for f in src["pd_orgs"]:
        for row in f["rows"]:
            recs.append({"key": "pipedrive:org:" + norm_id(row.get("ID")), "sys": "pipedrive",
                         "sid": norm_id(row.get("ID")), "row": row, "file": f["file"],
                         "name": g(row, "Name"), "domain": norm_domain(g(row, "Website", "Website#2")),
                         "created": g(row, "Organization created"), "modified": g(row, "Update time")})
    for f in src["bg_companies"]:
        for row in f["rows"]:
            recs.append({"key": "zoho_bigin:org:" + norm_id(row.get("Company Id")), "sys": "zoho_bigin",
                         "sid": norm_id(row.get("Company Id")), "row": row, "file": f["file"],
                         "name": g(row, "Company Name"), "domain": norm_domain(g(row, "Website")),
                         "legacy": norm_id(row.get("Org ID")), "created": g(row, "Created Time"),
                         "modified": g(row, "Modified Time")})
    uf = UnionFind()
    for r in recs:
        r["ckey"] = company_key(r["name"])
        uf.add(r["key"])
    pd_by_id = {r["sid"]: r for r in recs if r["sys"] == "pipedrive"}
    for r in recs:
        p = pd_by_id.get(r.get("legacy", ""))
        if r["sys"] == "zoho_bigin" and p:
            agree = (not r["ckey"] or not p["ckey"] or r["ckey"] == p["ckey"]
                     or (r["domain"] and r["domain"] == p["domain"]))
            if agree:
                if uf.union(p["key"], r["key"], "org_legacy_id"):
                    stats["merges_by_rule"]["org_legacy_id"] += 1
            else:
                stats["conflicts"]["org_legacy_id_name_mismatch"] += 1
    link_by_key(uf, recs, lambda r: [r["domain"]], "org_domain", lambda r: r["ckey"], stats)
    link_by_key(uf, recs, lambda r: [r["ckey"]] if len(r["ckey"]) >= 3 else [], "org_name_key",
                lambda r: r["domain"], stats)
    return recs, uf


def person_fields(r):
    row = r["row"]
    if r["sys"] == "pipedrive":
        emails = split_emails(g(row, "Email - Work", "Email"), g(row, "Email - Home"), g(row, "Email - Other"))
        phones = [g(row, c) for c in ("Phone - Work", "Phone - Mobile", "Phone - Home", "Phone - Other")]
        country = g(row, "Country", "Country of Postal address")
        name = g(row, "Name") or " ".join(x for x in (g(row, "First name"), g(row, "Last name")) if x)
        org = norm_id(row.get("Organization ID"))
    else:
        emails = split_emails(g(row, "Email"), g(row, "Email - General"), g(row, "Secondary Email"))
        phones = [g(row, c) for c in ("Mobile", "Phone", "Other Phone", "Home Phone")]
        country = g(row, "Mailing Country")
        name = g(row, "Contact Name") or " ".join(x for x in (g(row, "First Name"), g(row, "Last Name")) if x)
        org = norm_id(row.get("Company Name.id"))
    e164 = []
    for p in phones:
        if p:
            num, status = to_e164(p, country)
            e164.append({"source": p, "e164": num, "status": status})
    return emails, e164, country, name, org


def build_people(src, org_of, stats):
    pd_file = primary_file(src["pd_people_files"], ["ID", "Email - Work"])
    stats["primary_files"]["pipedrive_people"] = pd_file["file"]
    pd_ids = {norm_id(r.get("ID")) for r in pd_file["rows"]}
    for f in src["pd_people_files"]:
        if f is pd_file:
            continue
        idcol = "ID" if "ID" in f["headers"] else "Contact ID"
        extra = {norm_id(r.get(idcol)) for r in f["rows"]} - pd_ids
        stats["variant_files"][f["file"]] = {"rows": len(f["rows"]), "ids_not_in_primary": len(extra)}
    recs = []
    for row in pd_file["rows"]:
        recs.append({"key": "pipedrive:person:" + norm_id(row.get("ID")), "sys": "pipedrive",
                     "sid": norm_id(row.get("ID")), "row": row, "file": pd_file["file"],
                     "created": g(row, "Person created"), "modified": g(row, "Update time")})
    for f in src["bg_contacts"]:
        for row in f["rows"]:
            recs.append({"key": "zoho_bigin:person:" + norm_id(row.get("Contact Id")), "sys": "zoho_bigin",
                         "sid": norm_id(row.get("Contact Id")), "row": row, "file": f["file"],
                         "legacy": norm_id(row.get("Customer ID")), "created": g(row, "Created Time"),
                         "modified": g(row, "Modified Time")})
    uf = UnionFind()
    for r in recs:
        r["emails"], r["phones"], r["country"], r["name"], r["org_sid"] = person_fields(r)
        r["nkey"] = person_name_key(r["name"])
        r["org_cluster"] = org_of.get(f"{r['sys']}:org:{r['org_sid']}", "")
        uf.add(r["key"])
        for p in r["phones"]:
            stats["phone_status"][p["status"]] += 1
    pd_by_id = {r["sid"]: r for r in recs if r["sys"] == "pipedrive"}
    for r in recs:
        p = pd_by_id.get(r.get("legacy", ""))
        if r["sys"] == "zoho_bigin" and p:
            agree = (not r["emails"] or not p["emails"] or set(r["emails"]) & set(p["emails"])
                     or r["nkey"] == p["nkey"])
            if agree:
                if uf.union(p["key"], r["key"], "person_legacy_id"):
                    stats["merges_by_rule"]["person_legacy_id"] += 1
            else:
                stats["conflicts"]["person_legacy_id_email_mismatch"] += 1
    link_by_key(uf, recs, lambda r: r["emails"], "person_email", lambda r: r["nkey"], stats)
    link_by_key(uf, recs, lambda r: [f"{p['e164']}|{r['nkey']}" for p in r["phones"]
                                     if p["e164"] and r["nkey"]], "person_phone_and_name",
                lambda r: r["org_cluster"], stats)
    link_name_within_org(uf, recs, stats)
    stats["_name_only_pairs"] = unique_name_only_pairs(uf, recs, stats)
    for r in recs:
        d = stats["diagnostics"]
        d[f"people:{r['sys']}:records"] += 1
        d[f"people:{r['sys']}:has_email"] += bool(r["emails"])
        d[f"people:{r['sys']}:has_phone_e164"] += any(p["e164"] for p in r["phones"])
        d[f"people:{r['sys']}:has_org_link"] += bool(r["org_cluster"])
        d[f"people:{r['sys']}:has_multiword_name"] += len(r["nkey"].split()) >= 2
        if r["sys"] == "zoho_bigin":
            d["people:zoho_bigin:has_customer_id"] += bool(r.get("legacy"))
            d["people:zoho_bigin:customer_id_equals_a_pipedrive_person_id"] += r.get("legacy", "") in pd_by_id
    return recs, uf


def unique_name_only_pairs(uf, recs, stats):
    """Pairs of (pipedrive key, bigin key) whose clusters are single-source and whose two-or-more
    word name occurs exactly once on each side. Reported as possible duplicates, never merged."""
    systems = collections.defaultdict(set)
    for r in recs:
        systems[uf.find(r["key"])].add(r["sys"])
    buckets = collections.defaultdict(lambda: {"pipedrive": set(), "zoho_bigin": set()})
    for r in recs:
        root = uf.find(r["key"])
        if len(systems[root]) == 1 and len(r["nkey"].split()) >= 2:
            buckets[r["nkey"]][r["sys"]].add(root)
    pairs = [(next(iter(b["pipedrive"])), next(iter(b["zoho_bigin"])))
             for b in buckets.values() if len(b["pipedrive"]) == 1 and len(b["zoho_bigin"]) == 1]
    stats["diagnostics"]["people:unique_name_only_candidates_not_merged"] += len(pairs)
    return pairs


def link_name_within_org(uf, recs, stats):
    """Cross-source only: same full name (two or more words) at the same canonical company,
    and exactly one record on each side, so namesakes are never guessed between."""
    buckets = collections.defaultdict(lambda: {"pipedrive": [], "zoho_bigin": []})
    for r in recs:
        if r["org_cluster"] and len(r["nkey"].split()) >= 2:
            buckets[(r["nkey"], r["org_cluster"])][r["sys"]].append(r)
    for side in buckets.values():
        pd, bg = side["pipedrive"], side["zoho_bigin"]
        if len(pd) == 1 and len(bg) == 1:
            if uf.union(pd[0]["key"], bg[0]["key"], "person_full_name_within_company"):
                stats["merges_by_rule"]["person_full_name_within_company"] += 1
        elif pd and bg:
            stats["conflicts"]["person_name_within_company_ambiguous_not_merged"] += 1


def merged_bigin_deals(src, stats):
    by_id, order = {}, sorted(src["bg_deal_files"], key=lambda f: len(f["rows"]), reverse=True)
    for f in order:
        stats["variant_files"][f["file"] + f" ({len(f['rows'])} rows)"] = {"rows": len(f["rows"])}
        for row in f["rows"]:
            did = norm_id(row.get("Deal Id"))
            if did not in by_id:
                by_id[did] = {"row": dict(row), "files": [f["file"]]}
                continue
            cur = by_id[did]
            cur["files"].append(f["file"])
            stats["bigin_deal_rows_overlapping"]["total"] += 1
            for k, v in row.items():
                if clean(v) and not clean(cur["row"].get(k, "")):
                    cur["row"][k] = v
                elif clean(v) and clean(cur["row"].get(k)) != clean(v) and k in ("Stage", "Pipeline", "Amount", "Deal Owner"):
                    stats["conflicts"][f"bigin_deal_export_disagree_{k}"] += 1
    return by_id


def deal_status(stage):
    s = clean(stage).lower()
    if s in WON or "won" in s.split():
        return "won"
    if s in LOST or "lost" in s.split():
        return "lost"
    return "open"


def build_deals(src, org_of, person_of, stats, args):
    files = src["pd_deal_files"]
    named = [f for f in files if f["file"] == args.pd_deals_file]
    pd_file = named[0] if named else primary_file(files, ["ID", "Deal created", "Currency of Value"])
    stats["primary_files"]["pipedrive_deals"] = pd_file["file"]
    pd_rows = {norm_id(r.get("ID")): (r, pd_file["file"]) for r in pd_file["rows"]}
    for f in files:
        if f is pd_file:
            continue
        extra = 0
        for r in f["rows"]:
            did = norm_id(r.get("ID"))
            if did and did not in pd_rows:
                pd_rows[did] = (r, f["file"])
                extra += 1
        stats["variant_files"][f["file"]] = {"rows": len(f["rows"]), "ids_not_in_primary_added": extra}
    bg = merged_bigin_deals(src, stats)
    recs = []
    for did, (row, fname) in pd_rows.items():
        recs.append({"key": "pipedrive:deal:" + did, "sys": "pipedrive", "sid": did, "row": row, "file": fname,
                     "title": g(row, "Title"),
                     "person": person_of.get("pipedrive:person:" + norm_id(row.get("Contact person ID")), ""),
                     "org": org_of.get("pipedrive:org:" + norm_id(row.get("Organization ID")), "")})
    for did, d in bg.items():
        row = d["row"]
        recs.append({"key": "zoho_bigin:deal:" + did, "sys": "zoho_bigin", "sid": did, "row": row,
                     "file": "+".join(sorted(set(d["files"]))), "title": g(row, "Deal Name"),
                     "legacy": norm_id(row.get("Lead ID")),
                     "person": person_of.get("zoho_bigin:person:" + norm_id(row.get("Contact Name.id")), ""),
                     "org": org_of.get("zoho_bigin:org:" + norm_id(row.get("Company Name.id")), "")})
    uf = UnionFind()
    for r in recs:
        r["tkey"] = person_name_key(r["title"])
        uf.add(r["key"])
    pd_by_id = {r["sid"]: r for r in recs if r["sys"] == "pipedrive"}
    linked_pd = set()
    for r in recs:
        p = pd_by_id.get(r.get("legacy", ""))
        if r["sys"] == "zoho_bigin" and p:
            if r["tkey"] == p["tkey"] or (r["person"] and r["person"] == p["person"]) or (r["org"] and r["org"] == p["org"]):
                uf.union(p["key"], r["key"], "deal_legacy_id")
                stats["merges_by_rule"]["deal_legacy_id"] += 1
                linked_pd.add(p["key"])
            else:
                stats["conflicts"]["deal_legacy_id_mismatch"] += 1
    cand = collections.defaultdict(lambda: {"pipedrive": [], "zoho_bigin": []})
    for r in recs:
        if r["tkey"] and not (r["sys"] == "pipedrive" and r["key"] in linked_pd):
            anchor = r["person"] or r["org"]
            if anchor:
                cand[(r["tkey"], anchor)][r["sys"]].append(r)
    for (_, _), side in cand.items():
        if len(side["pipedrive"]) == 1 and len(side["zoho_bigin"]) == 1:
            if uf.find(side["pipedrive"][0]["key"]) != uf.find(side["zoho_bigin"][0]["key"]):
                uf.union(side["pipedrive"][0]["key"], side["zoho_bigin"][0]["key"], "deal_title_and_contact")
                stats["merges_by_rule"]["deal_title_and_contact"] += 1
        elif len(side["pipedrive"]) + len(side["zoho_bigin"]) > 2 and side["pipedrive"] and side["zoho_bigin"]:
            stats["conflicts"]["deal_title_ambiguous_not_merged"] += 1
    return recs, uf


def load_fx(path):
    rates = collections.defaultdict(list)
    if path:
        with open(path, newline="") as f:
            for row in csv.DictReader(f):
                rates[row["currency"].upper()].append((row["date"], float(row["usd_per_unit"])))
        for v in rates.values():
            v.sort()
    return rates


def fx_lookup(rates, currency, date):
    series = rates.get(currency.upper())
    if not series or not date:
        return None, None
    before = [x for x in series if x[0] <= date]
    hit = before[-1] if before else series[0]
    return hit[1], hit[0]


def cluster_map(entity, recs, uf):
    by_key = {r["key"]: r for r in recs}
    clusters, key_to_cid, out = uf.clusters(), {}, []
    for root, members in clusters.items():
        cid = canon_id(entity, members)
        ms = [by_key[m] for m in members]
        bigin = sorted([m for m in ms if m["sys"] == "zoho_bigin"], key=lambda m: m.get("modified", ""), reverse=True)
        pd = sorted([m for m in ms if m["sys"] == "pipedrive"], key=lambda m: m.get("modified", ""), reverse=True)
        primary = (bigin or pd)[0]
        for m in members:
            key_to_cid[m] = cid
        out.append({"cid": cid, "members": ms, "primary": primary, "bigin": bigin, "pd": pd,
                    "rules": sorted(uf.rules.get(root, set()))})
    return out, key_to_cid


def jl(v):
    return json.dumps(v, ensure_ascii=False)


def canonical_orgs(clusters):
    rows = []
    for c in clusters:
        p, allm = c["primary"], c["members"]
        rows.append({
            "canonical_id": c["cid"], "name": p["name"], "name_source_system": p["sys"],
            "domain": next((m["domain"] for m in [p] + allm if m["domain"]), ""),
            "website": g(p["row"], "Website", "Website#2"), "phone": g(p["row"], "Phone"),
            "country": g(p["row"], "Billing Country", "Country of Address"),
            "address": g(p["row"], "Address", "Full/combined address of Address", "Billing Street"),
            "owner_source": g(p["row"], "Company Owner", "Owner"),
            "labels": g(p["row"], "Labels", "Tag", "Label"), "description": g(p["row"], "Description"),
            "created_at": min((m["created"] for m in allm if m["created"]), default=""),
            "source_ids": jl([m["key"] for m in allm]), "member_count": len(allm),
            "match_rules": "|".join(c["rules"]),
        })
    return rows


def canonical_people(clusters, org_cid_of, dup_of, stats):
    rows = []
    bigin_custom = ["Contact Type", "Program Interest", "Lifecycle Stage", "Lead Temperature", "Region",
                    "Deal Year", "Lead Source", "Email Opt Out", "Email Status", "Unsubscribed Mode",
                    "Unsubscribed Time", "Customer ID", "Tag"]
    for c in clusters:
        p, allm = c["primary"], c["members"]
        emails, phones = [], []
        for m in [p] + allm:
            emails += [e for e in m["emails"] if e not in emails]
            phones += [x for x in m["phones"] if x not in phones]
        row = p["row"]
        first = g(row, "First Name", "First name")
        last = g(row, "Last Name", "Last name")
        custom = {k: g(b["row"], k) for b in c["bigin"] for k in bigin_custom if g(b["row"], k)}
        org = next((org_cid_of.get(f"{m['sys']}:org:{m['org_sid']}") for m in [p] + allm
                    if org_cid_of.get(f"{m['sys']}:org:{m['org_sid']}")), "")
        rows.append({
            "canonical_id": c["cid"], "first_name": first, "last_name": last,
            "full_name": " ".join(x for x in (first, last) if x) or p["name"],
            "source_full_name": p["name"], "primary_email": emails[0] if emails else "",
            "emails": jl(emails), "phones": jl(phones),
            "phones_e164": jl(sorted({x["e164"] for x in phones if x["e164"]})),
            "org_canonical_id": org, "title": g(row, "Title", "Job title"), "country": p["country"],
            "owner_source": g(row, "Contact Owner", "Owner"), "linkedin": g(row, "LinkedIn"),
            "bigin_custom_fields": jl(custom),
            "review_flags": "|".join(people_flags(emails, phones, org, c["cid"] in dup_of, stats)),
            "possible_duplicate_of": dup_of.get(c["cid"], ""),
            "created_at": min((m["created"] for m in allm if m["created"]), default=""),
            "source_ids": jl([m["key"] for m in allm]), "member_count": len(allm),
            "match_rules": "|".join(c["rules"]),
        })
    return rows


def people_flags(emails, phones, org, is_dup, stats):
    flags = [f for f, missing in (("no_email", not emails), ("no_phone", not any(p["e164"] for p in phones)),
                                  ("no_company", not org)) if missing]
    if "no_email" in flags or "no_company" in flags:
        flags.append("needs_enrichment")
        stats["review"]["people_needing_enrichment"] += 1
    if is_dup:
        flags.append("possible_duplicate")
        stats["review"]["people_flagged_possible_duplicate"] += 1
    return flags


def money(c, rates, args, stats):
    b = c["bigin"][0]["row"] if c["bigin"] else None
    d = c["pd"][0]["row"] if c["pd"] else None
    amount = parse_amount(g(b, "Amount")) if b else None
    currency, origin = args.bigin_currency, "zoho_bigin"
    if (amount is None or amount == 0) and d is not None and parse_amount(g(d, "Value")):
        amount, currency, origin = parse_amount(g(d, "Value")), g(d, "Currency of Value") or "USD", "pipedrive"
    if amount is None:
        stats["fx_status"]["no_amount"] += 1
        stats["review"]["deals_needing_manual_amount"] += 1
        return {"amount_usd": "", "amount_source": "", "currency_source": "", "amount_origin": "",
                "legacy_currency_value": "", "fx_status": "no_amount", "amount_review": "missing_amount"}
    if currency.upper() == "USD":
        stats["fx_status"]["usd"] += 1
        return {"amount_usd": f"{amount:.2f}", "amount_source": amount, "currency_source": "USD",
                "amount_origin": origin, "legacy_currency_value": "", "fx_status": "usd", "amount_review": ""}
    when = iso_date(g(d, "Won time", "Deal created") if d else "") or iso_date(g(b, "Created Time") if b else "")
    rate, rate_date = fx_lookup(rates, currency, when)
    legacy = {"amount": amount, "currency": currency.upper(), "fx_rate_to_usd": rate,
              "fx_rate_date": rate_date, "fx_source": args.fx_source if rate else None, "origin": origin}
    status = "converted" if rate else "fx_pending"
    stats["fx_status"][status] += 1
    if not rate:
        stats["review"]["deals_needing_manual_amount"] += 1
    return {"amount_usd": f"{amount * rate:.2f}" if rate else "", "amount_source": amount,
            "currency_source": currency.upper(), "amount_origin": origin,
            "legacy_currency_value": jl(legacy), "fx_status": status,
            "amount_review": "" if rate else "currency_not_converted"}


def canonical_deals(clusters, rates, args, stats):
    rows = []
    for c in clusters:
        b = c["bigin"][0]["row"] if c["bigin"] else None
        d = c["pd"][0]["row"] if c["pd"] else None
        truth = b if b is not None else d
        pd_status = g(d, "Status") if d else ""
        stage = g(truth, "Stage")
        status = deal_status(stage) if b is not None else (pd_status.lower() or "open")
        status_source = "zoho_bigin" if b is not None else "pipedrive_only"
        tags = g(truth, "Tag", "Label")
        if b is not None and d is not None and pd_status.lower() == "won" and status == "open":
            stats["diagnostics"]["deals:pipedrive_won_but_bigin_open"] += 1
        if b is not None and d is not None and pd_status.lower() in ("won", "lost") and status == "open":
            edited = iso_date(g(b, "Modified Time")) > iso_date(g(b, "Created Time"))
            stats["diagnostics"]["deals:pipedrive_closed_but_bigin_open"] += 1
            stats["diagnostics"]["deals:pipedrive_closed_but_bigin_open:" + ("edited_in_bigin_after_creation" if edited else "never_edited_in_bigin")] += 1
            if pd_status.lower() == "lost":
                status, status_source = "lost", "pipedrive_lost_recovered"
                tags = ", ".join(x for x in (tags, "recovered-lost") if x)
                stats["recovered"]["pipedrive_lost_status_restored"] += 1
        stats["deal_status"][status] += 1
        if len(c["bigin"]) > 1:
            stats["conflicts"]["multiple_bigin_deals_in_cluster"] += 1
        rows.append({
            "canonical_id": c["cid"], "title": g(truth, "Deal Name", "Title"),
            "truth_source": "zoho_bigin" if b is not None else "pipedrive_only",
            "pipeline": g(truth, "Pipeline"), "sub_pipeline": g(b, "Sub-Pipeline") if b else "",
            "stage": stage, "status": status, "status_source": status_source,
            "owner_source": g(truth, "Deal Owner", "Owner"),
            **money(c, rates, args, stats),
            "close_date": iso_date(g(truth, "Closing Date", "Expected close date", "Deal closed on")),
            "person_canonical_id": c.get("person_cid", ""), "org_canonical_id": c.get("org_cid", ""),
            "tags": tags, "description": g(b, "Description") if b else "",
            "lost_reason": g(truth, "Lost reason") or (g(d, "Lost reason") if d else ""), "source_channel": g(truth, "Source channel"),
            "region": g(b, "Region") if b else "", "course_type": g(b, "Course Type") if b else "",
            "deal_year": g(b, "Deal Year") if b else "", "product_type": g(d, "Product Type") if d else "",
            "pd_pipeline": g(d, "Pipeline") if d else "", "pd_stage": g(d, "Stage") if d else "",
            "pd_status": pd_status, "pd_total_activities": g(d, "Total activities") if d else "",
            "pd_email_messages": g(d, "Email messages count") if d else "",
            "created_at": g(truth, "Created Time", "Deal created"),
            "won_time": g(d, "Won time") if d else "", "lost_time": g(d, "Lost time") if d else "",
            "source_ids": jl([m["key"] for m in c["members"]]), "member_count": len(c["members"]),
            "match_rules": "|".join(c["rules"]),
        })
    return rows


def body_key(text):
    return person_name_key(text)[:500]


def build_notes(src, pmap, dmap, omap, stats):
    out, seen = [], {}
    for f in src.get("pd_people_primary", []):
        for row in f["rows"]:
            text = g(row, "Notes")
            if text:
                parent = pmap.get("pipedrive:person:" + norm_id(row.get("ID")), "")
                out.append(("pipedrive", "person_notes_field:" + norm_id(row.get("ID")), "person", parent, text, g(row, "Update time"), ""))
    for f in src.get("pd_notes", []):
        for row in f["rows"]:
            parent = (dmap.get("pipedrive:deal:" + norm_id(row.get("Deal ID")))
                      or pmap.get("pipedrive:person:" + norm_id(row.get("Person ID")))
                      or omap.get("pipedrive:org:" + norm_id(row.get("Organization ID"))) or "")
            kind = "deal" if row.get("Deal ID") else "person" if row.get("Person ID") else "organization"
            out.append(("pipedrive", norm_id(row.get("ID")), kind, parent, g(row, "Content", "Note"), g(row, "Add time", "Created"), g(row, "User", "Author")))
    for f in src.get("bg_notes", []):
        for row in f["rows"]:
            pid = norm_id(row.get("Parent ID") or row.get("Parent Id"))
            parent = dmap.get("zoho_bigin:deal:" + pid) or pmap.get("zoho_bigin:person:" + pid) or omap.get("zoho_bigin:org:" + pid) or ""
            out.append(("zoho_bigin", norm_id(row.get("Note Id")), "unknown", parent, g(row, "Note Content", "Note"), g(row, "Created Time"), g(row, "Note Owner", "Created By")))
    rows = []
    for sys_, sid, kind, parent, text, ts, author in out:
        k = (parent, body_key(text))
        if parent and k in seen:
            stats["merges_by_rule"]["note_same_parent_same_body"] += 1
            seen[k]["source_ids"].append(f"{sys_}:note:{sid}")
            continue
        rec = {"canonical_id": canon_id("note", [f"{sys_}:note:{sid}"]), "parent_type": kind,
               "parent_canonical_id": parent, "body": text, "created_at": ts, "author_source": author,
               "source_ids": [f"{sys_}:note:{sid}"]}
        if not parent:
            stats["orphans"]["notes_without_parent"] += 1
        seen[k] = rec
        rows.append(rec)
    for r in rows:
        r["source_ids"] = jl(r["source_ids"])
    return rows


def unique_index(rows, field, keyfn):
    idx = collections.defaultdict(set)
    for r in rows:
        k = keyfn(r[field])
        if k:
            idx[k].add(r["canonical_id"])
    return idx


def link_by_related_name(text, indexes):
    for rule, idx, kfn in indexes:
        hits = idx.get(kfn(text), set())
        if len(hits) == 1:
            return rule, next(iter(hits))
    return "standalone", ""


def build_activities(src, pmap, dmap, omap, stats, deal_rows=(), ppl_rows=(), org_rows=()):
    rows, by_id, seen = [], {}, {}
    indexes = [("related_to_unique_deal_title", unique_index(deal_rows, "title", person_name_key), person_name_key),
               ("related_to_unique_person_name", unique_index(ppl_rows, "full_name", person_name_key), person_name_key),
               ("related_to_unique_org_name", unique_index(org_rows, "name", company_key), company_key)]
    for f in src.get("bg_tasks", []):
        for row in f["rows"]:
            tid = norm_id(row.get("Task Id"))
            if tid in by_id:
                stats["merges_by_rule"]["task_same_id"] += 1
                continue
            rel = norm_id(row.get("Related To.id"))
            deal = dmap.get("zoho_bigin:deal:" + rel, "")
            org = omap.get("zoho_bigin:org:" + rel, "")
            person = pmap.get("zoho_bigin:person:" + norm_id(row.get("Contact Name.id")), "") or pmap.get("zoho_bigin:person:" + rel, "")
            stats["diagnostics"]["tasks:has_related_to_id"] += bool(rel)
            stats["diagnostics"]["tasks:has_contact_id"] += bool(norm_id(row.get("Contact Name.id")))
            stats["diagnostics"]["tasks:resolved_to_deal_person_or_org"] += bool(deal or org or person)
            link_rule = "source_id" if (deal or org or person) else "standalone"
            if link_rule == "standalone" and g(row, "Related To"):
                stats["diagnostics"]["tasks:has_related_to_text_without_id"] += 1
                link_rule, cid = link_by_related_name(g(row, "Related To"), indexes)
                if link_rule != "standalone":
                    stats["diagnostics"]["tasks:linked_by_related_to_name"] += 1
                    deal = cid if link_rule.endswith("deal_title") else deal
                    person = cid if link_rule.endswith("person_name") else person
                    org = cid if link_rule.endswith("org_name") else org
            rec = {"canonical_id": canon_id("activity", ["zoho_bigin:task:" + tid]), "type": g(row, "Type of Activity") or "task",
                   "subject": g(row, "Subject"), "description": g(row, "Description"), "due_date": iso_date(g(row, "Due Date")),
                   "status": g(row, "Status"), "done": g(row, "Status").lower() in ("completed", "done"),
                   "done_at": g(row, "Closed Time", "Marked as done time"), "priority": g(row, "Priority"),
                   "owner_source": g(row, "Task Owner"), "deal_canonical_id": deal, "person_canonical_id": person,
                   "org_canonical_id": org, "created_at": g(row, "Created Time"), "link_rule": link_rule,
                   "source_ids": ["zoho_bigin:task:" + tid]}
            by_id[tid] = rec
            seen[(deal or person or org, body_key(rec["subject"]), rec["due_date"])] = rec
            rows.append(rec)
    for f in src.get("pd_activities", []):
        for row in f["rows"]:
            aid = norm_id(row.get("ID"))
            deal = dmap.get("pipedrive:deal:" + norm_id(row.get("Deal ID")), "")
            person = pmap.get("pipedrive:person:" + norm_id(row.get("Contact person ID") or row.get("Person ID")), "")
            org = omap.get("pipedrive:org:" + norm_id(row.get("Organization ID")), "")
            k = (deal or person or org, body_key(g(row, "Subject")), iso_date(g(row, "Due date")))
            if k[0] and k in seen:
                seen[k]["source_ids"].append("pipedrive:activity:" + aid)
                stats["merges_by_rule"]["activity_same_parent_subject_due"] += 1
                continue
            rec = {"canonical_id": canon_id("activity", ["pipedrive:activity:" + aid]), "type": g(row, "Type") or "task",
                   "subject": g(row, "Subject"), "description": g(row, "Note"), "due_date": iso_date(g(row, "Due date")),
                   "status": "done" if g(row, "Done").lower() in ("done", "true", "1", "yes") else "open",
                   "done": g(row, "Done").lower() in ("done", "true", "1", "yes"), "done_at": g(row, "Marked as done time"),
                   "priority": g(row, "Priority"), "owner_source": g(row, "Assigned to user", "Owner"),
                   "deal_canonical_id": deal, "person_canonical_id": person, "org_canonical_id": org,
                   "created_at": g(row, "Add time"), "link_rule": "source_id" if k[0] else "standalone",
                   "source_ids": ["pipedrive:activity:" + aid]}
            stats["recovered"]["pipedrive_activities_not_in_bigin"] += 1
            seen[k] = rec
            rows.append(rec)
    for r in rows:
        if not (r["deal_canonical_id"] or r["person_canonical_id"] or r["org_canonical_id"]):
            stats["orphans"]["activities_without_parent_imported_standalone"] += 1
        r["source_ids"] = jl(r["source_ids"])
    return rows


def build_stage_history(src, dmap, stats):
    rows, seen = [], set()
    for f in src.get("bg_stage_history", []):
        for row in f["rows"]:
            sid = norm_id(row.get("Stage History Id"))
            if sid in seen:
                stats["merges_by_rule"]["stage_history_same_id"] += 1
                continue
            seen.add(sid)
            rows.append({"source_id": "zoho_bigin:stage_history:" + sid,
                         "deal_canonical_id": dmap.get("zoho_bigin:deal:" + norm_id(row.get("Deal Name.id")), ""),
                         "stage": g(row, "Stage"), "moved_to": g(row, "Moved To"),
                         "duration_days": g(row, "Stage Duration (Calendar Days)"),
                         "modified_by_source": g(row, "Modified By"), "modified_at": g(row, "Modified Time"),
                         "amount": g(row, "Amount"), "closing_date": iso_date(g(row, "Closing Date"))})
            if not rows[-1]["deal_canonical_id"]:
                stats["orphans"]["stage_history_without_deal"] += 1
    return rows


def write_csv(path, rows):
    if not rows:
        Path(path).write_text("")
        return
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)


def coverage(entity, clusters, args, stats):
    cov = collections.Counter()
    created = collections.Counter()
    for c in clusters:
        for b in c["bigin"]:
            day = iso_date(b.get("created") or g(b["row"], "Created Time"))
            if day:
                created[day] += 1
    mig = args.migration_date or (created.most_common(1)[0][0] if created else "")
    for c in clusters:
        has_b, has_p = bool(c["bigin"]), bool(c["pd"])
        cov["pipedrive_records"] += len(c["pd"])
        cov["bigin_records"] += len(c["bigin"])
        if has_p and has_b:
            cov["pipedrive_carried_into_bigin"] += len(c["pd"])
        elif has_p:
            cov["pipedrive_missing_from_bigin_recovered"] += len(c["pd"])
        if has_b and not has_p:
            later = any(iso_date(b.get("created") or g(b["row"], "Created Time")) > mig for b in c["bigin"]) if mig else False
            cov["bigin_only_created_after_migration" if later else "bigin_only_created_on_or_before_migration"] += len(c["bigin"])
    cov["pipedrive_accounted_pct"] = round(100.0 * (cov["pipedrive_carried_into_bigin"] + cov["pipedrive_missing_from_bigin_recovered"]) / cov["pipedrive_records"], 2) if cov["pipedrive_records"] else 100.0
    stats["coverage"][entity] = dict(cov)
    stats["migration_date"][entity] = (mig, "given" if args.migration_date else "inferred: busiest Bigin created-date (import burst)")


def activity_gap(deal_rows, act_rows, stats):
    per_deal = collections.Counter(a["deal_canonical_id"] for a in act_rows if a["deal_canonical_id"])
    gap_deals = gap_total = 0
    for d in deal_rows:
        try:
            pd_total = int(float(d["pd_total_activities"] or 0))
        except ValueError:
            pd_total = 0
        missing = pd_total - per_deal.get(d["canonical_id"], 0)
        if missing > 0:
            gap_deals += 1
            gap_total += missing
    stats["gaps"]["deals_where_pipedrive_had_more_activities_than_now_present"] = gap_deals
    stats["gaps"]["activities_missing_vs_pipedrive_counts"] = gap_total


def report(path, stats, before, counts, clusters_by_entity, args):
    L = ["# CRM dedup and reconciliation report", "",
         f"Generated by `scripts/reconcile_crm.py`. No names, emails or phone numbers appear here: only source IDs, counts and rule names.", "",
         "## Inputs (read-only, SHA-256 checked before and after the run)", "", "| File | SHA-256 | Unchanged after run |", "|---|---|---|"]
    L += [f"| {Path(p).name} | `{h[:16]}…` | yes |" for p, h in sorted(before.items())]
    L += ["", "Primary file chosen where several variants exist: " + ", ".join(f"{k}=`{v}`" for k, v in stats["primary_files"].items()), "",
          "| Variant file | Details |", "|---|---|"]
    L += [f"| {k} | {json.dumps(v)} |" for k, v in stats["variant_files"].items()]
    L += ["", "## Counts before and after", "", "| Entity | Pipedrive in | Bigin in | Total in | Canonical out | Merged away |", "|---|---|---|---|---|---|"]
    for e, (pd_n, bg_n, out_n) in counts.items():
        L.append(f"| {e} | {pd_n} | {bg_n} | {pd_n + bg_n} | {out_n} | {pd_n + bg_n - out_n} |")
    L += ["", "## Cross-source verification", ""]
    for e, cov in stats["coverage"].items():
        mig = stats["migration_date"][e]
        L += [f"### {e}", f"Migration date used: `{mig[0]}` ({mig[1]})", "", "| Measure | Count |", "|---|---|"]
        L += [f"| {k} | {v} |" for k, v in cov.items()]
        L.append("")
    sections = [("Merges by rule", "merges_by_rule"), ("Shared keys not used for merging (would chain unrelated records)", "shared_keys_skipped"),
                ("Conflicts (left unmerged, review)", "conflicts"), ("Orphans (kept, parent not found)", "orphans"),
                ("Recovered from Pipedrive", "recovered"), ("Gaps", "gaps"), ("Phone normalization", "phone_status"),
                ("Currency conversion", "fx_status"), ("Deal status", "deal_status"),
                ("Needs manual review after go-live", "review"), ("Match-key coverage", "diagnostics")]
    for title, key in sections:
        L += [f"## {title}", "", "| Item | Count |", "|---|---|"]
        L += [f"| {k} | {v} |" for k, v in sorted(stats[key].items())] or ["| (none) | 0 |"]
        L.append("")
    L += ["## Missing exports (cannot be reconciled until supplied)", ""]
    L += [f"- {m}" for m in stats["missing_exports"]] or ["- none"]
    L += ["", "## Appendix: every merged record", "", "Each line is one canonical record built from more than one source record.", ""]
    for e, clusters in clusters_by_entity.items():
        merged = [c for c in clusters if len(c["members"]) > 1]
        L += [f"### {e} ({len(merged)} canonical records with merges)", "", "| Canonical ID | Source records | Rules |", "|---|---|---|"]
        L += [f"| `{c['cid']}` | {', '.join(m['key'] for m in c['members'])} | {', '.join(c['rules'])} |" for c in merged]
        L.append("")
    Path(path).write_text("\n".join(L), encoding="utf-8")


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--pipedrive-dir", default="data/pipedrive_export")
    ap.add_argument("--bigin-dir", default="data/bigin_export")
    ap.add_argument("--out", default="data/merged_canonical")
    ap.add_argument("--report", default="", help="default: <out>/DEDUP_REPORT.md")
    ap.add_argument("--pd-deals-file", default="deals-June2026.xlsx")
    ap.add_argument("--bigin-currency", default="USD")
    ap.add_argument("--fx-rates", default="", help="CSV with date,currency,usd_per_unit")
    ap.add_argument("--fx-source", default="ECB euro reference rates")
    ap.add_argument("--migration-date", default="", help="YYYY-MM-DD of the Pipedrive to Bigin import")
    args = ap.parse_args(argv)

    pd_dir, bg_dir, out = (Path(p).resolve() for p in (args.pipedrive_dir, args.bigin_dir, args.out))
    for raw in (pd_dir, bg_dir):
        if out == raw or raw in out.parents:
            raise SystemExit(f"refusing: output {out} is inside raw export folder {raw}")
    inputs = sorted(p for d in (pd_dir, bg_dir) for p in d.iterdir() if p.suffix in (".xlsx", ".zip"))
    before = {str(p): sha256(p) for p in inputs}

    stats = collections.defaultdict(collections.Counter)
    for k in ("primary_files", "variant_files", "coverage", "migration_date"):
        stats[k] = {}
    src = load_sources(pd_dir, bg_dir)
    stats["missing_exports"] = [m for m, k in (
        ("Pipedrive notes export (notes-*.xlsx): historical deal/person notes cannot be recovered", "pd_notes"),
        ("Pipedrive activities export (activities-*.xlsx): dropped activities can be counted but not restored", "pd_activities"),
        ("Bigin Notes export (Notes_*.zip)", "bg_notes"),
        ("Bigin Events and Calls exports (only Tasks present)", "bg_events"),
        ("Bigin Products export", "bg_products"),
    ) if k not in src]

    org_recs, org_uf = build_orgs(src, stats)
    org_clusters, org_cid = cluster_map("org", org_recs, org_uf)
    org_cluster_of = {k: v for k, v in org_cid.items()}
    src["pd_people_primary"] = [primary_file(src["pd_people_files"], ["ID", "Email - Work"])]
    ppl_recs, ppl_uf = build_people(src, org_cluster_of, stats)
    ppl_clusters, ppl_cid = cluster_map("person", ppl_recs, ppl_uf)
    deal_recs, deal_uf = build_deals(src, org_cid, ppl_cid, stats, args)
    deal_clusters, deal_cid = cluster_map("deal", deal_recs, deal_uf)
    for c in deal_clusters:
        c["person_cid"] = next((m["person"] for m in c["bigin"] + c["pd"] if m["person"]), "")
        c["org_cid"] = next((m["org"] for m in c["bigin"] + c["pd"] if m["org"]), "")

    rates = load_fx(args.fx_rates)
    org_rows = canonical_orgs(org_clusters)
    dup_of = {}
    for pk, bk in stats.pop("_name_only_pairs", []):
        a, b = ppl_cid[pk], ppl_cid[bk]
        dup_of[a], dup_of[b] = b, a
    ppl_rows = canonical_people(ppl_clusters, org_cid, dup_of, stats)
    deal_rows = canonical_deals(deal_clusters, rates, args, stats)
    note_rows = build_notes(src, ppl_cid, deal_cid, org_cid, stats)
    act_rows = build_activities(src, ppl_cid, deal_cid, org_cid, stats, deal_rows, ppl_rows, org_rows)
    hist_rows = build_stage_history(src, deal_cid, stats)
    for name, cl in (("organizations", org_clusters), ("people", ppl_clusters), ("deals", deal_clusters)):
        coverage(name, cl, args, stats)
    activity_gap(deal_rows, act_rows, stats)

    mappings, merge_log = [], []
    for entity, clusters in (("organization", org_clusters), ("person", ppl_clusters), ("deal", deal_clusters)):
        for c in clusters:
            for m in c["members"]:
                mappings.append({"entity": entity, "canonical_id": c["cid"], "source_system": m["sys"],
                                 "source_record_id": m["sid"], "source_file": m["file"],
                                 "is_primary": m is c["primary"], "merged_from": len(c["members"]) > 1})
            if len(c["members"]) > 1:
                merge_log.append({"entity": entity, "canonical_id": c["cid"], "rules": "|".join(c["rules"]),
                                  "source_records": jl([m["key"] for m in c["members"]])})
    total_src = len(org_recs) + len(ppl_recs) + len(deal_recs)
    if len(mappings) != total_src:
        raise SystemExit(f"accounting error: {total_src} source records but {len(mappings)} mappings")

    out.mkdir(parents=True, exist_ok=True)
    for name, rows in (("organizations", org_rows), ("people", ppl_rows), ("deals", deal_rows), ("notes", note_rows),
                       ("activities", act_rows), ("stage_history", hist_rows), ("source_record_mappings", mappings),
                       ("people_possible_duplicates", [{"canonical_id": a, "possible_duplicate_of": b, "rule": "unique_full_name_only"}
                                                       for a, b in sorted(dup_of.items()) if a < b]),
                       ("merge_log", merge_log)):
        write_csv(out / f"{name}.csv", rows)

    after = {str(p): sha256(p) for p in inputs}
    if after != before:
        raise SystemExit("RAW EXPORT CHANGED DURING RUN: stop and investigate")

    def n(recs, s):
        return sum(1 for r in recs if r["sys"] == s)
    counts = {"organizations": (n(org_recs, "pipedrive"), n(org_recs, "zoho_bigin"), len(org_rows)),
              "people": (n(ppl_recs, "pipedrive"), n(ppl_recs, "zoho_bigin"), len(ppl_rows)),
              "deals": (n(deal_recs, "pipedrive"), n(deal_recs, "zoho_bigin"), len(deal_rows))}
    report(args.report or out / "DEDUP_REPORT.md", stats, before, counts,
           {"organizations": org_clusters, "people": ppl_clusters, "deals": deal_clusters}, args)
    print("RECONCILE OK")
    for e, (p, b, o) in counts.items():
        print(f"{e}: pipedrive={p} bigin={b} canonical={o} merged_away={p + b - o} "
              f"pipedrive_accounted={stats['coverage'][e]['pipedrive_accounted_pct']}%")
    print(f"notes={len(note_rows)} activities={len(act_rows)} stage_history={len(hist_rows)}")
    print(f"conflicts={sum(stats['conflicts'].values())} missing_exports={len(stats['missing_exports'])}")
    print(f"report: {args.report or out / 'DEDUP_REPORT.md'}")


if __name__ == "__main__":
    main()
