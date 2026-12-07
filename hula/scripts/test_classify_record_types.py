"""Tests for classify_record_types with invented data only."""
import csv
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import classify_record_types as crt  # noqa: E402


def write(path, rows):
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)


class ClassifyTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.canonical = root / "canonical"
        self.canonical.mkdir()
        write(self.canonical / "organizations.csv", [
            {"canonical_id": "o-buyer", "name": "Brand A", "labels": "", "country": "US"},
            {"canonical_id": "o-vendor", "name": "Mill B", "labels": "Factory", "country": "IN"},
            {"canonical_id": "o-both", "name": "Mixed C", "labels": "Factory", "country": "IN"},
            {"canonical_id": "o-none", "name": "Quiet D", "labels": "", "country": "IN"},
        ])
        write(self.canonical / "people.csv", [
            {"canonical_id": "p1", "full_name": "Buyer Person", "org_canonical_id": "o-buyer", "bigin_custom_fields": "{}"},
            {"canonical_id": "p2", "full_name": "Mill Person", "org_canonical_id": "o-vendor", "bigin_custom_fields": "{}"},
            {"canonical_id": "p3", "full_name": "Loose Person", "org_canonical_id": "", "bigin_custom_fields": "{}"},
            {"canonical_id": "p4", "full_name": "Tagged Person", "org_canonical_id": "",
             "bigin_custom_fields": json.dumps({"Contact Type": "Vendor"})},
        ])
        write(self.canonical / "deals.csv", [
            {"canonical_id": "d1", "pipeline": "Sales", "org_canonical_id": "o-buyer", "person_canonical_id": "p1", "tags": ""},
            {"canonical_id": "d2", "pipeline": "Sales", "org_canonical_id": "o-both", "person_canonical_id": "", "tags": ""},
            {"canonical_id": "d3", "pipeline": "Unknown", "org_canonical_id": "o-none", "person_canonical_id": "", "tags": ""},
        ])
        self.rules = {"buyer_deal_pipelines": ["Sales"], "vendor_org_labels": ["Factory"],
                      "vendor_person_custom": {"Contact Type": ["Vendor"]}}

    def tearDown(self):
        self.tmp.cleanup()

    def classify(self):
        out, unclassified, totals = crt.classify(self.canonical, crt.load_rules(self.write_rules()))
        return {r["canonical_id"]: r for r in out}, unclassified, totals

    def write_rules(self):
        path = Path(self.tmp.name) / "rules.json"
        path.write_text(json.dumps(self.rules))
        return path

    def test_applies_only_approved_rules(self):
        by_id, _, _ = self.classify()
        self.assertEqual(by_id["o-buyer"]["record_type"], "buyer")
        self.assertEqual(by_id["o-vendor"]["record_type"], "vendor")
        self.assertEqual(by_id["o-none"]["record_type"], "unclassified")

    def test_conflicting_signals_stay_unclassified(self):
        by_id, _, _ = self.classify()
        self.assertEqual(by_id["o-both"]["record_type"], "unclassified")
        self.assertTrue(by_id["o-both"]["reason"].startswith("conflicting signals"))

    def test_persons_inherit_only_rule_classified_organizations(self):
        by_id, _, _ = self.classify()
        self.assertEqual(by_id["p1"]["record_type"], "buyer")
        self.assertEqual(by_id["p2"]["record_type"], "vendor")
        self.assertEqual(by_id["p2"]["reason"], "inherited from organization")
        self.assertEqual(by_id["p3"]["record_type"], "unclassified")
        self.assertEqual(by_id["p4"]["record_type"], "vendor")

    def test_no_record_is_lost_and_counts_add_up(self):
        out, unclassified, totals = crt.classify(self.canonical, crt.load_rules(self.write_rules()))
        summary = crt.summarize(out, totals)
        self.assertEqual(sum(summary["after"]["organization"].values()), 4)
        self.assertEqual(sum(summary["after"]["person"].values()), 4)
        self.assertEqual(summary["before"]["person"], {"unclassified": 4})
        self.assertEqual({u["canonical_id"] for u in unclassified}, {"o-both", "o-none", "p3"})

    def test_empty_rules_classify_nothing(self):
        self.rules = {}
        by_id, _, _ = self.classify()
        self.assertEqual({r["record_type"] for r in by_id.values()}, {"unclassified"})

    def test_default_rule_fills_only_records_without_a_signal(self):
        self.rules["default"] = "buyer"
        by_id, unclassified, _ = self.classify()
        self.assertEqual(by_id["o-none"]["record_type"], "buyer")
        self.assertEqual(by_id["o-none"]["reason"], "default rule")
        self.assertEqual(by_id["p3"]["record_type"], "buyer")
        self.assertEqual(by_id["o-vendor"]["record_type"], "vendor")
        self.assertEqual(by_id["o-both"]["record_type"], "unclassified")
        self.assertEqual({u["canonical_id"] for u in unclassified}, {"o-both"})

    def test_default_rule_must_be_a_record_type(self):
        self.rules = {"default": "unclassified"}
        with self.assertRaises(SystemExit):
            crt.load_rules(self.write_rules())

    def test_unknown_rule_key_is_refused(self):
        self.rules = {"guess_everything": True}
        with self.assertRaises(SystemExit):
            crt.load_rules(self.write_rules())

    def test_survey_hides_rare_values(self):
        text = crt.survey(self.canonical, min_count=2)
        self.assertIn("Sales", text)
        self.assertNotIn("Unknown", text)
        self.assertIn("hidden", text)

    def test_classify_refuses_to_write_over_its_inputs(self):
        with self.assertRaises(SystemExit):
            crt.main(["classify", "--canonical", str(self.canonical), "--rules", str(self.write_rules()),
                      "--out", str(self.canonical)])


if __name__ == "__main__":
    unittest.main()
