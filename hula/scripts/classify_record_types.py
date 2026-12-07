"""Classify canonical organizations, persons and deals as buyer, vendor, other or unclassified.

Read-only on its inputs. Two modes:

  survey    print candidate signal values with counts (values seen fewer than
            --min-count times are hidden so no single company is identifiable)
  classify  apply an approved rules file and write record_types.csv,
            unclassified.csv and a counts summary to --out

Nothing is guessed: a record with signals for both sides stays unclassified
and is listed for a person to decide. A record with no signal stays
unclassified too, unless the rules file sets "default" (buyer, vendor or other),
an explicit decision that applies to every record without a signal. With
"vendor_org_from_supplier_contacts": true, a company whose contact has a vendor
signal gets a vendor signal too (a company with a buyer signal as well becomes
unclassified for a person to decide).
"""
import argparse
import collections
import csv
import json
import sys
from pathlib import Path

TYPES = ("buyer", "vendor", "other", "unclassified")
RULE_KEYS = {
    "buyer_deal_pipelines": list,
    "vendor_deal_pipelines": list,
    "buyer_deal_sub_pipelines": list,
    "vendor_deal_sub_pipelines": list,
    "buyer_org_labels": list,
    "vendor_org_labels": list,
    "other_org_labels": list,
    "buyer_person_custom": dict,
    "vendor_person_custom": dict,
    "default": str,
    "vendor_org_from_supplier_contacts": bool,
}
DEFAULT_TYPES = ("", "buyer", "vendor", "other")


def read_csv(path):
    if not Path(path).exists() or Path(path).stat().st_size == 0:
        return []
    with open(path, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def split_labels(value):
    return [x.strip() for x in (value or "").replace(";", ",").split(",") if x.strip()]


def custom_fields(row):
    try:
        data = json.loads(row.get("bigin_custom_fields") or "{}")
    except json.JSONDecodeError:
        return {}
    return data if isinstance(data, dict) else {}


def load_rules(path):
    rules = json.loads(Path(path).read_text(encoding="utf-8"))
    unknown = set(rules) - set(RULE_KEYS)
    if unknown:
        raise SystemExit(f"unknown rule keys: {sorted(unknown)}")
    for key, kind in RULE_KEYS.items():
        rules.setdefault(key, kind())
        if not isinstance(rules[key], kind):
            raise SystemExit(f"rule {key} must be a {kind.__name__}")
    if rules["default"] not in DEFAULT_TYPES:
        raise SystemExit(f"rule default must be one of {DEFAULT_TYPES[1:]}")
    return rules


def survey(canonical, min_count):
    deals = read_csv(canonical / "deals.csv")
    orgs = read_csv(canonical / "organizations.csv")
    people = read_csv(canonical / "people.csv")
    report = {
        "deal pipeline": collections.Counter(d.get("pipeline", "") for d in deals),
        "deal sub-pipeline": collections.Counter(d.get("sub_pipeline", "") for d in deals),
        "deal tag": collections.Counter(t for d in deals for t in split_labels(d.get("tags"))),
        "organization label": collections.Counter(l for o in orgs for l in split_labels(o.get("labels"))),
        "organization country": collections.Counter(o.get("country", "") for o in orgs),
        "person custom field name": collections.Counter(k for p in people for k in custom_fields(p)),
    }
    small_fields = collections.defaultdict(collections.Counter)
    for p in people:
        for k, v in custom_fields(p).items():
            if isinstance(v, str):
                small_fields[k][v] += 1
    for k, values in small_fields.items():
        if len(values) <= 20:
            report[f"person custom field value: {k}"] = values
    lines = []
    for title, counter in report.items():
        shown = [(v or "(blank)", n) for v, n in counter.most_common() if n >= min_count]
        hidden = sum(n for v, n in counter.items() if n < min_count)
        lines.append(f"== {title}")
        lines.extend(f"  {n:>6}  {v}" for v, n in shown)
        if hidden:
            lines.append(f"  {hidden:>6}  (values seen fewer than {min_count} times, hidden)")
    return "\n".join(lines)


def decide(signals, default=""):
    sides = set(signals)
    if not sides:
        return (default, "default rule") if default else ("unclassified", "no rule signal")
    if len(sides) > 1:
        return "unclassified", "conflicting signals: " + "+".join(sorted(sides))
    return sides.pop(), "rule"


def deal_sides(deal, rules):
    sides = set()
    for side in ("buyer", "vendor"):
        if deal.get("pipeline", "") in rules[f"{side}_deal_pipelines"]:
            sides.add(side)
        if deal.get("sub_pipeline", "") in rules[f"{side}_deal_sub_pipelines"]:
            sides.add(side)
    return sides


def classify(canonical, rules):
    deals = read_csv(canonical / "deals.csv")
    orgs = read_csv(canonical / "organizations.csv")
    people = read_csv(canonical / "people.csv")
    org_signals = collections.defaultdict(set)
    person_signals = collections.defaultdict(set)
    deal_signals = {}
    for d in deals:
        sides = deal_sides(d, rules)
        deal_signals[d["canonical_id"]] = sides
        for side in sides:
            if d.get("org_canonical_id"):
                org_signals[d["org_canonical_id"]].add(side)
            if d.get("person_canonical_id"):
                person_signals[d["person_canonical_id"]].add(side)
    for o in orgs:
        for label in split_labels(o.get("labels")):
            for side in ("buyer", "vendor", "other"):
                if label in rules[f"{side}_org_labels"]:
                    org_signals[o["canonical_id"]].add(side)
    for p in people:
        fields = custom_fields(p)
        for side in ("buyer", "vendor"):
            for name, values in rules[f"{side}_person_custom"].items():
                if fields.get(name) in values:
                    person_signals[p["canonical_id"]].add(side)
    before_contacts = {k: set(v) for k, v in org_signals.items()}
    if rules["vendor_org_from_supplier_contacts"]:
        for p in people:
            if p.get("org_canonical_id") and "vendor" in person_signals.get(p["canonical_id"], set()):
                org_signals[p["org_canonical_id"]].add("vendor")

    out, unclassified = [], []
    org_type = {}
    for o in orgs:
        kind, reason = decide(org_signals.get(o["canonical_id"], set()), rules["default"])
        if reason == "rule" and not before_contacts.get(o["canonical_id"]):
            reason = "supplier contact"
        if reason in ("rule", "supplier contact"):
            org_type[o["canonical_id"]] = kind
        out.append({"entity": "organization", "canonical_id": o["canonical_id"], "record_type": kind, "reason": reason})
    for p in people:
        own = set(person_signals.get(p["canonical_id"], set()))
        inherited = org_type.get(p.get("org_canonical_id", ""), "unclassified")
        if inherited != "unclassified":
            own.add(inherited)
        kind, reason = decide(own, rules["default"])
        if reason == "rule" and not person_signals.get(p["canonical_id"]):
            reason = "inherited from organization"
        out.append({"entity": "person", "canonical_id": p["canonical_id"], "record_type": kind, "reason": reason})
    for d in deals:
        kind, reason = decide(deal_signals[d["canonical_id"]], rules["default"])
        out.append({"entity": "deal", "canonical_id": d["canonical_id"], "record_type": kind, "reason": reason})
    names = {o["canonical_id"]: o.get("name", "") for o in orgs}
    names.update({p["canonical_id"]: p.get("full_name", "") for p in people})
    names.update({d["canonical_id"]: d.get("title", "") for d in deals})
    for row in out:
        if row["record_type"] == "unclassified":
            unclassified.append({**row, "name": names.get(row["canonical_id"], "")})
    return out, unclassified, {"organization": len(orgs), "person": len(people), "deal": len(deals)}


def summarize(out, totals):
    after = {e: collections.Counter() for e in totals}
    reasons = collections.Counter()
    for row in out:
        after[row["entity"]][row["record_type"]] += 1
        reasons[(row["entity"], row["reason"].split(":")[0])] += 1
    summary = {"before": {e: {"unclassified": n} for e, n in totals.items()},
               "after": {e: {t: after[e].get(t, 0) for t in TYPES} for e in totals},
               "reasons": {f"{e}: {r}": n for (e, r), n in sorted(reasons.items())}}
    for e, n in totals.items():
        if sum(summary["after"][e].values()) != n:
            raise SystemExit(f"record count changed for {e}: {n} in, {sum(summary['after'][e].values())} out")
    return summary


def write_csv(path, rows, fields):
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        w.writerows(rows)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("mode", choices=("survey", "classify"))
    ap.add_argument("--canonical", required=True, type=Path)
    ap.add_argument("--rules", type=Path)
    ap.add_argument("--out", type=Path)
    ap.add_argument("--min-count", type=int, default=3)
    args = ap.parse_args(argv)
    if args.mode == "survey":
        print(survey(args.canonical, args.min_count))
        return 0
    if args.rules is None or args.out is None:
        raise SystemExit("classify needs --rules and --out")
    if args.out.resolve() == args.canonical.resolve():
        raise SystemExit("--out must differ from --canonical so inputs stay untouched")
    rules = load_rules(args.rules)
    out, unclassified, totals = classify(args.canonical, rules)
    summary = summarize(out, totals)
    args.out.mkdir(parents=True, exist_ok=True)
    write_csv(args.out / "record_types.csv", out, ["entity", "canonical_id", "record_type", "reason"])
    write_csv(args.out / "unclassified.csv", unclassified, ["entity", "canonical_id", "name", "record_type", "reason"])
    (args.out / "summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
