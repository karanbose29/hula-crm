"""Synthetic-data tests for reconcile_crm.py. All records are invented (example.test domains).

Run: python3 -I scripts/test_reconcile_crm.py
"""
import csv
import io
import json
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape

sys.path.insert(0, str(Path(__file__).resolve().parent))
import reconcile_crm  # noqa: E402
from crm_normalize import company_key, person_name_key, to_e164  # noqa: E402
from crm_sources import excel_serial_to_iso, is_date_format  # noqa: E402


def write_xlsx(path, headers, rows):
    def col(i):
        s = ""
        i += 1
        while i:
            i, r = divmod(i - 1, 26)
            s = chr(65 + r) + s
        return s

    def row_xml(n, vals):
        cells = "".join(f'<c r="{col(i)}{n}" t="inlineStr"><is><t>{escape(str(v))}</t></is></c>' for i, v in enumerate(vals))
        return f'<row r="{n}">{cells}</row>'

    body = row_xml(1, headers) + "".join(row_xml(i + 2, [r.get(h, "") for h in headers]) for i, r in enumerate(rows))
    sheet = ('<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/'
             f'spreadsheetml/2006/main"><sheetData>{body}</sheetData></worksheet>')
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("xl/worksheets/sheet1.xml", sheet)


def write_zip_csv(path, headers, rows):
    buf = io.StringIO()
    w = csv.DictWriter(buf, fieldnames=headers)
    w.writeheader()
    for r in rows:
        w.writerow({h: r.get(h, "") for h in headers})
    with zipfile.ZipFile(path, "w") as z:
        z.writestr(Path(path).stem + ".csv", buf.getvalue())


PD_ORG_H = ["ID", "Name", "Owner", "Organization created", "Update time", "Website", "Website"]
PD_PPL_H = ["ID", "Name", "Organization ID", "Owner", "First name", "Last name", "Email - Work", "Email - Home",
            "Email - Other", "Phone - Work", "Phone - Mobile", "Country", "Notes", "Person created", "Update time"]
PD_DEAL_H = ["ID", "Title", "Owner", "Pipeline", "Stage", "Status", "Deal created", "Update time", "Won time",
             "Value", "Currency of Value", "Organization ID", "Contact person ID", "Total activities"]
BG_CO_H = ["Company Id", "Company Owner", "Company Name", "Phone", "Website", "Created Time", "Modified Time", "Org ID"]
BG_CT_H = ["Contact Id", "Contact Owner", "First Name", "Last Name", "Email", "Mobile", "Company Name.id",
           "Created Time", "Modified Time", "Contact Name", "Mailing Country", "Customer ID", "Lead Temperature"]
BG_DEAL_H = ["Deal Id", "Deal Owner", "Deal Name", "Company Name.id", "Contact Name.id", "Stage", "Amount",
             "Created Time", "Modified Time", "Pipeline", "Lead ID"]
BG_TASK_H = ["Task Id", "Task Owner", "Subject", "Due Date", "Related To.id", "Related To", "Contact Name.id", "Status", "Created Time"]


def build_fixture(root):
    pd, bg = root / "pd", root / "bg"
    pd.mkdir()
    bg.mkdir()
    write_xlsx(pd / "organizations-1.xlsx", PD_ORG_H, [
        {"ID": "1", "Name": "Alpha Textiles Pvt Ltd", "Website": "https://www.alpha.example.test"},
        {"ID": "2", "Name": "Beta Fashion", "Website": ""},
        {"ID": "3", "Name": "Gamma Only In Pipedrive", "Website": ""},
    ])
    write_xlsx(pd / "people-1.xlsx", PD_PPL_H, [
        {"ID": "10", "Name": "Asha Rao", "Organization ID": "1", "Email - Work": "Asha@Alpha.example.test",
         "Phone - Mobile": "98765 43210", "Notes": "Met at trade fair", "Person created": "2024-01-02"},
        {"ID": "11", "Name": "Ben Ng", "Organization ID": "2", "Email - Work": "ben@beta.example.test"},
        {"ID": "12", "Name": "Lost Person", "Email - Work": "lost@nowhere.example.test"},
        {"ID": "13", "Name": "Chitra Menon", "Organization ID": "1"},
        {"ID": "14", "Name": "Sales", "Organization ID": "1"},
        {"ID": "15", "Name": "Dev Kumar"},
    ])
    write_xlsx(pd / "deals-June2026.xlsx", PD_DEAL_H, [
        {"ID": "100", "Title": "Alpha AW25", "Status": "open", "Value": "1000", "Currency of Value": "EUR",
         "Deal created": "2025-01-10", "Organization ID": "1", "Contact person ID": "10", "Total activities": "3"},
        {"ID": "101", "Title": "Beta SS26", "Status": "won", "Value": "500", "Currency of Value": "USD",
         "Organization ID": "2", "Contact person ID": "11"},
        {"ID": "102", "Title": "Old Lost Deal", "Status": "lost", "Contact person ID": "12"},
        {"ID": "103", "Title": "Beta Reorder", "Status": "lost", "Contact person ID": "11"},
    ])
    write_zip_csv(bg / "Companies_1.zip", BG_CO_H, [
        {"Company Id": "zcrm_900", "Company Name": "Alpha Textiles", "Website": "alpha.example.test",
         "Created Time": "2025-06-01 10:00:00", "Org ID": "1"},
        {"Company Id": "zcrm_901", "Company Name": "Beta Fashion LLC", "Created Time": "2025-06-01 10:00:00"},
        {"Company Id": "zcrm_902", "Company Name": "Delta New Brand", "Created Time": "2025-09-01 10:00:00"},
    ])
    write_zip_csv(bg / "Contacts_1.zip", BG_CT_H, [
        {"Contact Id": "zcrm_500", "First Name": "Asha", "Last Name": "Rao", "Contact Name": "Asha Asha Rao",
         "Email": "asha@alpha.example.test", "Company Name.id": "zcrm_900", "Created Time": "2025-06-01 10:00:00",
         "Lead Temperature": "Hot"},
        {"Contact Id": "zcrm_501", "First Name": "Asha", "Last Name": "Rao", "Contact Name": "Asha Rao",
         "Mobile": "+91 98765-43210", "Created Time": "2025-06-01 10:00:00"},
        {"Contact Id": "zcrm_502", "Contact Name": "Ben Ng", "Email": "ben@beta.example.test",
         "Company Name.id": "zcrm_901", "Created Time": "2025-06-01 10:00:00"},
        {"Contact Id": "zcrm_503", "Contact Name": "New Buyer", "Email": "buyer@delta.example.test",
         "Company Name.id": "zcrm_902", "Created Time": "2025-09-05 10:00:00"},
        {"Contact Id": "zcrm_504", "First Name": "Chitra", "Last Name": "Menon", "Contact Name": "Chitra Menon",
         "Company Name.id": "zcrm_900", "Created Time": "2025-06-01 10:00:00"},
        {"Contact Id": "zcrm_505", "Contact Name": "Sales", "Company Name.id": "zcrm_900",
         "Created Time": "2025-06-01 10:00:00"},
        {"Contact Id": "zcrm_506", "Contact Name": "Dev Kumar", "Created Time": "2025-06-01 10:00:00"},
    ] + [{"Contact Id": f"zcrm_60{i}", "Contact Name": f"Desk {i}", "Email": "info@shared.example.test",
          "Created Time": "2025-06-01 10:00:00"} for i in range(5)])
    for name, rows in (("Pipelines_2026_a.zip", [
        {"Deal Id": "zcrm_700", "Deal Name": "Alpha AW25", "Stage": "Costing-1", "Amount": "0", "Lead ID": "100",
         "Company Name.id": "zcrm_900", "Contact Name.id": "zcrm_500", "Pipeline": "Sales Pipeline",
         "Created Time": "2025-06-01 10:00:00"},
        {"Deal Id": "zcrm_701", "Deal Name": "Beta SS26", "Stage": "Closed Won", "Amount": "500",
         "Contact Name.id": "zcrm_502", "Pipeline": "Sales Pipeline", "Created Time": "2025-06-01 10:00:00"},
    ]), ("Pipelines_2026_b.zip", [
        {"Deal Id": "zcrm_700", "Deal Name": "Alpha AW25", "Stage": "Costing-1", "Pipeline": "Sales Pipeline"},
        {"Deal Id": "zcrm_702", "Deal Name": "Beta SS26", "Stage": "Lead In", "Amount": "50",
         "Contact Name.id": "zcrm_503", "Pipeline": "Outbound", "Created Time": "2025-09-06 10:00:00"},
        {"Deal Id": "zcrm_703", "Deal Name": "Beta Reorder", "Stage": "Follow Up-1", "Amount": "10",
         "Contact Name.id": "zcrm_502", "Pipeline": "Sales Pipeline", "Created Time": "2025-06-01 10:00:00"},
    ])):
        write_zip_csv(bg / name, BG_DEAL_H, rows)
    write_zip_csv(bg / "Tasks_1.zip", BG_TASK_H, [
        {"Task Id": "zcrm_800", "Subject": "Send costing", "Related To.id": "zcrm_700", "Status": "Completed"},
        {"Task Id": "zcrm_801", "Subject": "Chase reorder", "Related To": "Beta Reorder"},
        {"Task Id": "zcrm_802", "Subject": "Intro call", "Related To": "Chitra Menon"},
        {"Task Id": "zcrm_803", "Subject": "Follow up on Beta SS26", "Related To": "Beta SS26"},
        {"Task Id": "zcrm_804", "Subject": "Old reminder"},
    ])
    fx = root / "fx.csv"
    fx.write_text("date,currency,usd_per_unit\n2025-01-09,EUR,1.03\n2025-02-01,EUR,1.05\n")
    return pd, bg, fx


class NormalizeTests(unittest.TestCase):
    def test_indian_ten_digit_mobile_defaults_to_plus_91(self):
        self.assertEqual(to_e164("98765 43210"), ("+919876543210", "assumed_in"))

    def test_international_number_keeps_its_country_code(self):
        self.assertEqual(to_e164("+44 20 7946 0958")[0], "+442079460958")

    def test_us_number_uses_country_hint(self):
        self.assertEqual(to_e164("(212) 555-0175", "United States"), ("+12125550175", "ok"))

    def test_ten_digit_non_mobile_without_country_is_ambiguous_not_guessed(self):
        self.assertEqual(to_e164("2125550175"), ("", "ambiguous"))

    def test_company_key_strips_legal_suffix_and_domain(self):
        self.assertEqual(company_key("Alpha Textiles Pvt. Ltd."), company_key("alpha textiles"))

    def test_repeated_name_tokens_collapse_only_in_the_key(self):
        self.assertEqual(person_name_key("Akshay Akshay Patel"), "akshay patel")


class XlsxDateTests(unittest.TestCase):
    def test_currency_and_colour_formats_are_not_dates(self):
        for code in ('"$"#,##0.00', '#,##0.00 [$USD]', '[Red]#,##0', '#,##0_);[Red](#,##0)', "0.00 \\d\\a\\y\\s"):
            self.assertFalse(is_date_format(code), code)

    def test_real_date_formats_are_dates(self):
        for code in ("dd/mm/yyyy", "yyyy-mm-dd hh:mm:ss", "d-mmm-yy", "[$-409]mmmm d, yyyy"):
            self.assertTrue(is_date_format(code), code)

    def test_number_too_large_for_a_date_is_kept_as_written(self):
        self.assertEqual(excel_serial_to_iso("12166437034"), "12166437034")

    def test_plausible_serial_becomes_iso_date(self):
        self.assertEqual(excel_serial_to_iso("45658"), "2025-01-01")


class ReconcileTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        root = Path(cls.tmp.name)
        pd, bg, fx = build_fixture(root)
        cls.out = root / "out"
        reconcile_crm.main(["--pipedrive-dir", str(pd), "--bigin-dir", str(bg), "--out", str(cls.out),
                            "--fx-rates", str(fx), "--migration-date", "2025-06-01"])

        def load(n):
            with open(cls.out / f"{n}.csv", newline="") as f:
                return list(csv.DictReader(f))
        cls.load = staticmethod(load)
        cls.people, cls.orgs, cls.deals = load("people"), load("organizations"), load("deals")
        cls.maps = load("source_record_mappings")
        cls.report = (cls.out / "DEDUP_REPORT.md").read_text()

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def find(self, rows, source_key):
        return [r for r in rows if source_key in json.loads(r["source_ids"])]

    def test_every_source_record_maps_to_exactly_one_canonical_record(self):
        keys = [(m["entity"], m["source_system"], m["source_record_id"]) for m in self.maps]
        self.assertEqual(len(keys), len(set(keys)))
        self.assertEqual(len(keys), 6 + 18 + 8)

    def test_person_merges_on_email_and_on_phone_plus_name_across_sources(self):
        rows = self.find(self.people, "pipedrive:person:10")
        self.assertEqual(len(rows), 1)
        self.assertEqual(set(json.loads(rows[0]["source_ids"])),
                         {"pipedrive:person:10", "zoho_bigin:person:500", "zoho_bigin:person:501"})

    def test_person_without_email_merges_on_full_name_within_the_same_company(self):
        rows = self.find(self.people, "pipedrive:person:13")
        self.assertEqual(set(json.loads(rows[0]["source_ids"])), {"pipedrive:person:13", "zoho_bigin:person:504"})

    def test_single_word_name_in_the_same_company_is_not_enough_to_merge(self):
        self.assertEqual(len(self.find(self.people, "pipedrive:person:14")[0]["source_ids"].split(",")), 1)

    def test_pipedrive_lost_status_is_recovered_onto_the_bigin_deal_and_its_stage(self):
        row = self.find(self.deals, "zoho_bigin:deal:703")[0]
        self.assertIn("pipedrive:deal:103", row["source_ids"])
        self.assertEqual((row["pipeline"], row["stage"], row["status"], row["status_source"]),
                         ("Sales Pipeline", "Follow Up-1", "lost", "pipedrive_lost_recovered"))
        self.assertIn("recovered-lost", row["tags"])

    def test_bigin_status_stays_when_pipedrive_was_not_lost(self):
        row = self.find(self.deals, "zoho_bigin:deal:700")[0]
        self.assertEqual((row["status"], row["status_source"]), ("open", "zoho_bigin"))

    def test_no_contact_is_dropped_and_name_only_lookalikes_are_flagged_not_merged(self):
        pd_row = self.find(self.people, "pipedrive:person:15")[0]
        bg_row = self.find(self.people, "zoho_bigin:person:506")[0]
        self.assertNotEqual(pd_row["canonical_id"], bg_row["canonical_id"])
        self.assertEqual(pd_row["possible_duplicate_of"], bg_row["canonical_id"])
        self.assertEqual(bg_row["possible_duplicate_of"], pd_row["canonical_id"])
        self.assertIn("needs_enrichment", bg_row["review_flags"])
        self.assertIn("no_email", bg_row["review_flags"])

    def test_orphan_tasks_link_by_unique_related_to_name_else_stay_standalone(self):
        acts = {json.loads(a["source_ids"])[0]: a for a in self.load("activities")}
        deal703 = self.find(self.deals, "zoho_bigin:deal:703")[0]["canonical_id"]
        chitra = self.find(self.people, "zoho_bigin:person:504")[0]["canonical_id"]
        self.assertEqual((acts["zoho_bigin:task:801"]["deal_canonical_id"], acts["zoho_bigin:task:801"]["link_rule"]),
                         (deal703, "related_to_unique_deal_title"))
        self.assertEqual(acts["zoho_bigin:task:802"]["person_canonical_id"], chitra)
        for standalone in ("zoho_bigin:task:803", "zoho_bigin:task:804"):
            a = acts[standalone]
            self.assertEqual((a["deal_canonical_id"], a["person_canonical_id"], a["org_canonical_id"], a["link_rule"]),
                             ("", "", "", "standalone"))

    def test_deals_without_a_usable_usd_amount_are_flagged_for_manual_entry(self):
        lost = self.find(self.deals, "pipedrive:deal:102")[0]
        self.assertEqual(lost["amount_review"], "missing_amount")
        alpha = self.find(self.deals, "pipedrive:deal:100")[0]
        self.assertEqual(alpha["amount_review"], "")
        self.assertIn("| deals_needing_manual_amount | ", self.report)

    def test_status_disagreement_between_pipedrive_and_bigin_is_counted(self):
        self.assertIn("| deals:pipedrive_closed_but_bigin_open | 1 |", self.report)

    def test_unique_name_only_candidates_are_counted_but_not_merged(self):
        self.assertIn("| people:unique_name_only_candidates_not_merged | ", self.report)

    def test_match_key_coverage_is_reported_as_counts(self):
        self.assertIn("## Match-key coverage", self.report)
        self.assertIn("| people:pipedrive:has_email | 3 |", self.report)

    def test_shared_generic_email_does_not_chain_unrelated_people(self):
        desks = [r for r in self.people if any(k.startswith("zoho_bigin:person:60") for k in json.loads(r["source_ids"]))]
        self.assertEqual(len(desks), 5)

    def test_bigin_custom_fields_and_source_name_are_preserved(self):
        row = self.find(self.people, "zoho_bigin:person:500")[0]
        self.assertEqual(json.loads(row["bigin_custom_fields"]).get("Lead Temperature"), "Hot")
        self.assertIn("+919876543210", json.loads(row["phones_e164"]))

    def test_org_merges_on_legacy_id_and_on_name_key(self):
        self.assertEqual(len(self.find(self.orgs, "pipedrive:org:1")[0]["source_ids"].split(",")), 2)
        self.assertIn("zoho_bigin:org:901", self.find(self.orgs, "pipedrive:org:2")[0]["source_ids"])

    def test_deals_with_same_name_but_different_contacts_are_not_merged(self):
        beta = [r for r in self.deals if r["title"] == "Beta SS26"]
        self.assertEqual(len(beta), 2)

    def test_bigin_is_truth_for_stage_and_pipedrive_value_is_converted_to_usd(self):
        row = self.find(self.deals, "pipedrive:deal:100")[0]
        self.assertIn("zoho_bigin:deal:700", row["source_ids"])
        self.assertEqual(row["stage"], "Costing-1")
        self.assertEqual(row["amount_usd"], "1030.00")
        legacy = json.loads(row["legacy_currency_value"])
        self.assertEqual((legacy["amount"], legacy["currency"], legacy["fx_rate_date"]), (1000.0, "EUR", "2025-01-09"))

    def test_pipedrive_only_deal_is_recovered_not_dropped(self):
        row = self.find(self.deals, "pipedrive:deal:102")[0]
        self.assertEqual((row["truth_source"], row["status"]), ("pipedrive_only", "lost"))

    def test_overlapping_bigin_exports_collapse_by_deal_id(self):
        self.assertEqual(len([m for m in self.maps if m["source_record_id"] == "700"]), 1)

    def test_activity_gap_and_recovered_note_are_reported(self):
        self.assertIn("| activities_missing_vs_pipedrive_counts | 2 |", self.report)
        self.assertIn("| tasks:linked_by_related_to_name | 2 |", self.report)
        notes = self.load("notes")
        self.assertEqual(len(notes), 1)

    def test_report_contains_no_personal_values(self):
        for secret in ("asha@", "Asha", "98765", "info@shared"):
            self.assertNotIn(secret, self.report)

    def test_report_lists_net_new_bigin_records_after_migration(self):
        self.assertIn("| bigin_only_created_after_migration | 1 |", self.report)


if __name__ == "__main__":
    unittest.main(verbosity=1)
