"""Runs many independent PDF text extractors over one file and prints their output as JSON.

Used by the red-team suite as a bridge to Python libraries. Each extractor is optional: when its
library is not installed it reports "skipped" instead of failing, so the suite never passes silently.

    python extract_text.py file.pdf [password]
"""
import json
import subprocess
import sys

# Libraries sometimes print warnings to stdout; keep stdout clean for the JSON result.
REAL_STDOUT = sys.stdout
sys.stdout = sys.stderr

path = sys.argv[1]
password = sys.argv[2] if len(sys.argv) > 2 else None


def pymupdf_text():
    import pymupdf as fitz
    doc = fitz.open(path)
    if password and doc.needs_pass:
        doc.authenticate(password)
    return " ".join(page.get_text() for page in doc)


def pymupdf_annots():
    import pymupdf as fitz
    doc = fitz.open(path)
    if password and doc.needs_pass:
        doc.authenticate(password)
    out = []
    for page in doc:
        for annot in page.annots() or []:
            out.append(annot.info.get("content", ""))
        for widget in page.widgets() or []:
            out.append(str(widget.field_value))
    return " ".join(out)


def pdfminer_text():
    from pdfminer.high_level import extract_text
    return extract_text(path, password=password or "")


def pypdf_text():
    from pypdf import PdfReader
    reader = PdfReader(path, password=password)
    return " ".join((page.extract_text() or "") for page in reader.pages)


def pypdf_fields():
    from pypdf import PdfReader
    reader = PdfReader(path, password=password)
    out = [str(v) for v in (reader.get_fields() or {}).values()]
    for page in reader.pages:
        for annot in page.get("/Annots", []) or []:
            obj = annot.get_object()
            out += [str(obj.get("/Contents", "")), str(obj.get("/V", ""))]
    return " ".join(out)


def pdfplumber_text():
    import pdfplumber
    with pdfplumber.open(path, password=password) as pdf:
        return " ".join((page.extract_text() or "") for page in pdf.pages)


def pdfium_text():
    import pypdfium2 as pdfium
    doc = pdfium.PdfDocument(path, password=password)
    return " ".join(page.get_textpage().get_text_range() for page in doc)


def pikepdf_objects():
    """Every object and decoded stream, as `qpdf --qdf` would print them."""
    import pikepdf
    pdf = pikepdf.open(path, password=password or "")
    out = []
    for obj in pdf.objects:
        try:
            if isinstance(obj, pikepdf.Stream):
                out.append(obj.read_bytes().decode("latin-1"))
            else:
                out.append(str(obj))
        except Exception:
            pass
    return " ".join(out)


def poppler_raw():
    cmd = ["pdftotext", "-raw"] + (["-upw", password] if password else []) + [path, "-"]
    return subprocess.run(cmd, capture_output=True, text=True, check=True).stdout


EXTRACTORS = {
    "pymupdf.text": pymupdf_text,
    "pymupdf.annots": pymupdf_annots,
    "pdfminer": pdfminer_text,
    "pypdf.text": pypdf_text,
    "pypdf.fields": pypdf_fields,
    "pdfplumber": pdfplumber_text,
    "pdfium": pdfium_text,
    "pikepdf.objects": pikepdf_objects,
}

report = {}
for name, fn in EXTRACTORS.items():
    try:
        report[name] = {"status": "ok", "text": fn()}
    except ImportError as exc:
        report[name] = {"status": "skipped", "text": "", "reason": f"not installed: {exc.name}"}
    except Exception as exc:  # noqa: BLE001 - an extractor failing on a hardened file is a result, not a crash
        report[name] = {"status": "error", "text": "", "reason": f"{type(exc).__name__}: {str(exc)[:120]}"}

json.dump(report, REAL_STDOUT)
