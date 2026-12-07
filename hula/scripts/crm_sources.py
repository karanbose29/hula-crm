"""Read-only loaders for the Pipedrive (.xlsx) and Zoho Bigin (.zip of .csv) exports.

Standard library only. Nothing here opens a file for writing.
"""
import csv
import datetime as dt
import hashlib
import io
import re
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
T = "{%s}t" % NS["m"]


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _col_index(ref):
    letters = re.match(r"[A-Z]+", ref).group()
    n = 0
    for ch in letters:
        n = n * 26 + ord(ch) - 64
    return n - 1


def _date_style_ids(z):
    if "xl/styles.xml" not in z.namelist():
        return set()
    root = ET.fromstring(z.read("xl/styles.xml"))
    custom = {}
    for nf in root.findall(".//m:numFmts/m:numFmt", NS):
        custom[int(nf.get("numFmtId"))] = nf.get("formatCode", "")
    builtin_dates = set(range(14, 23)) | set(range(45, 48))
    out = set()
    xfs = root.find("m:cellXfs", NS)
    for i, xf in enumerate(xfs.findall("m:xf", NS) if xfs is not None else []):
        fid = int(xf.get("numFmtId", "0"))
        if fid in builtin_dates or is_date_format(custom.get(fid, "")):
            out.add(i)
    return out


def is_date_format(code):
    """True when an Excel number format renders a date. Quoted text, escaped characters and
    bracketed sections ([Red], [$USD], [$-409]) are ignored, so currency formats do not count."""
    s = re.sub(r'"[^"]*"', "", code or "")
    s = re.sub(r"\\.", "", s)
    s = re.sub(r"\[[^\]]*\]", "", s).lower()
    return "general" not in s and bool(re.search(r"[dy]", s))


EXCEL_MAX_SERIAL = 2958465


def excel_serial_to_iso(v):
    """Convert an Excel date serial to ISO. Anything that cannot be a date is returned as written."""
    try:
        n = float(v)
    except (TypeError, ValueError):
        return v
    if not 0 < n <= EXCEL_MAX_SERIAL:
        return v
    d = dt.datetime(1899, 12, 30) + dt.timedelta(days=n)
    return d.date().isoformat() if d.time() == dt.time(0) else d.isoformat(timespec="seconds")


def read_xlsx(path):
    """Return (headers, rows). Duplicate headers get a suffix: 'Website', 'Website#2'."""
    with zipfile.ZipFile(path) as z:
        shared = []
        if "xl/sharedStrings.xml" in z.namelist():
            for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall("m:si", NS):
                shared.append("".join(t.text or "" for t in si.iter(T)))
        date_styles = _date_style_ids(z)
        sheet = sorted(n for n in z.namelist() if re.match(r"xl/worksheets/sheet\d+\.xml$", n))[0]
        root = ET.fromstring(z.read(sheet))
    grid = []
    for row in root.findall(".//m:sheetData/m:row", NS):
        cells = {}
        for c in row.findall("m:c", NS):
            idx = _col_index(c.get("r")) if c.get("r") else len(cells)
            t, v = c.get("t"), c.find("m:v", NS)
            if t == "s" and v is not None:
                val = shared[int(v.text)]
            elif t == "inlineStr":
                val = "".join(x.text or "" for x in c.iter(T))
            elif v is None:
                val = ""
            elif t in (None, "n") and int(c.get("s", "0")) in date_styles:
                val = excel_serial_to_iso(v.text)
            else:
                val = v.text
            cells[idx] = val
        width = max(cells) + 1 if cells else 0
        grid.append([cells.get(i, "") for i in range(width)])
    if not grid:
        return [], []
    headers, seen = [], {}
    for h in grid[0]:
        h = (h or "").strip()
        seen[h] = seen.get(h, 0) + 1
        headers.append(h if seen[h] == 1 else f"{h}#{seen[h]}")
    rows = []
    for g in grid[1:]:
        if not any(str(x).strip() for x in g):
            continue
        rows.append({h: (g[i] if i < len(g) else "") for i, h in enumerate(headers)})
    return headers, rows


def read_zip_csv(path):
    with zipfile.ZipFile(path) as z:
        name = [n for n in z.namelist() if n.lower().endswith(".csv")][0]
        text = z.read(name).decode("utf-8-sig", errors="replace")
    reader = csv.DictReader(io.StringIO(text))
    return reader.fieldnames or [], [dict(r) for r in reader]


def find_one(directory, pattern, required=True):
    hits = sorted(Path(directory).glob(pattern))
    if not hits and required:
        raise SystemExit(f"missing input: {directory}/{pattern}")
    return hits


def load_sources(pd_dir, bg_dir):
    """Load every export. Returns dict of entity -> list of (file, headers, rows)."""
    src = {}

    def add(key, path, loader):
        headers, rows = loader(path)
        src.setdefault(key, []).append({"file": Path(path).name, "path": str(path), "headers": headers, "rows": rows})

    for p in find_one(pd_dir, "organizations-*.xlsx"):
        add("pd_orgs", p, read_xlsx)
    for p in find_one(pd_dir, "people-*.xlsx"):
        add("pd_people_files", p, read_xlsx)
    for p in find_one(pd_dir, "deals-*.xlsx"):
        add("pd_deal_files", p, read_xlsx)
    for p in find_one(bg_dir, "Companies_*.zip"):
        add("bg_companies", p, read_zip_csv)
    for p in find_one(bg_dir, "Contacts_*.zip"):
        add("bg_contacts", p, read_zip_csv)
    for p in find_one(bg_dir, "Pipelines_2*.zip"):
        add("bg_deal_files", p, read_zip_csv)
    for p in find_one(bg_dir, "Pipelines_Stage_History_*.zip", required=False):
        add("bg_stage_history", p, read_zip_csv)
    for p in find_one(bg_dir, "Tasks_*.zip", required=False):
        add("bg_tasks", p, read_zip_csv)
    for p in find_one(bg_dir, "Notes_*.zip", required=False):
        add("bg_notes", p, read_zip_csv)
    for p in find_one(pd_dir, "notes-*.xlsx", required=False):
        add("pd_notes", p, read_xlsx)
    for p in find_one(pd_dir, "activities-*.xlsx", required=False):
        add("pd_activities", p, read_xlsx)
    return src


def primary_file(files, must_have):
    """Pick the raw export among several variants: the one carrying every must_have column,
    preferring the most columns, then the most rows."""
    ok = [f for f in files if all(c in f["headers"] for c in must_have)]
    if not ok:
        raise SystemExit(f"no file has columns {must_have}: {[f['file'] for f in files]}")
    return sorted(ok, key=lambda f: (len(f["headers"]), len(f["rows"])), reverse=True)[0]
