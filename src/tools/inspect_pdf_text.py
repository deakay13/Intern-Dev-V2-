import argparse
import json
import re
from pathlib import Path


def word_count(text: str) -> int:
    return len(re.findall(r"[\w\u00C0-\u1EF9]+", text, flags=re.UNICODE))


def classify(pages: list[dict], total_text_chars: int, total_images: int) -> str:
    content_pages = [
        page for page in pages
        if page["textCharCount"] > 0 or page["imageCount"] > 0
    ]
    needs_ocr_pages = [page for page in content_pages if page["needsOcr"]]
    text_pages = [page for page in content_pages if page["textCharCount"] >= 20]

    if not content_pages or (total_text_chars == 0 and total_images == 0):
        return "no_ocrable_content"
    if not needs_ocr_pages and total_text_chars >= 20:
        return "text_complete"
    if needs_ocr_pages and text_pages:
        return "text_mixed"
    if needs_ocr_pages and len(needs_ocr_pages) == len(content_pages):
        return "scan_only"
    return "no_ocrable_content"


def inspect_with_pdfplumber(input_path: Path, max_pages: int | None = None) -> dict:
    import pdfplumber

    pages = []
    with pdfplumber.open(str(input_path)) as pdf:
        page_count = len(pdf.pages)
        inspected_pages = pdf.pages[:max_pages] if max_pages and max_pages > 0 else pdf.pages
        for index, page in enumerate(inspected_pages):
            text = page.extract_text() or ""
            image_count = len(page.images or [])
            text_char_count = len(text.strip())
            pages.append({
                "page": index + 1,
                "textCharCount": text_char_count,
                "wordCount": word_count(text),
                "imageCount": image_count,
                "needsOcr": text_char_count < 20 and image_count > 0
            })

    total_text_chars = sum(page["textCharCount"] for page in pages)
    total_words = sum(page["wordCount"] for page in pages)
    total_images = sum(page["imageCount"] for page in pages)
    return {
        "classification": classify(pages, total_text_chars, total_images),
        "method": "pdfplumber",
        "pageCount": page_count,
        "inspectedPageCount": len(pages),
        "totalTextCharCount": total_text_chars,
        "totalWordCount": total_words,
        "totalImageCount": total_images,
        "needsOcrPageCount": sum(1 for page in pages if page["needsOcr"]),
        "pages": pages
    }


def failure_result(classification: str, error: Exception) -> dict:
    return {
        "classification": classification,
        "method": "pdfplumber",
        "pageCount": None,
        "inspectedPageCount": 0,
        "totalTextCharCount": 0,
        "totalWordCount": 0,
        "totalImageCount": 0,
        "needsOcrPageCount": 0,
        "pages": [],
        "error": str(error)
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Inspect PDF text and image coverage.")
    parser.add_argument("--input", required=True)
    parser.add_argument("--max-pages", type=int, default=None)
    args = parser.parse_args()

    try:
        result = inspect_with_pdfplumber(Path(args.input), args.max_pages)
    except ModuleNotFoundError as error:
        result = failure_result("dependency_error", error)
    except Exception as error:
        result = failure_result("invalid_pdf", error)

    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
