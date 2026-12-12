from __future__ import annotations

import io
import re
import zipfile
from pathlib import PurePath
from typing import Literal

import fitz
from docx import Document
from docx.document import Document as DocumentType
from docx.oxml.table import CT_Tbl
from docx.oxml.text.paragraph import CT_P
from docx.table import Table
from docx.text.paragraph import Paragraph
from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from pydantic import BaseModel
from starlette.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

MAX_UPLOAD_BYTES = 10 * 1024 * 1024
MAX_REQUEST_BYTES = MAX_UPLOAD_BYTES + 64 * 1024
MAX_PAGES = 100
MAX_TEXT_CHARACTERS = 500_000
MAX_DOCX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024
MAX_DOCX_ENTRIES = 1_000
PDF_MIME = "application/pdf"
DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"

app = FastAPI(title="AI Resume Screening Parser", version="1.0.0")


class ParsedResume(BaseModel):
    filename: str
    fileType: Literal["pdf", "docx"]
    text: str
    characterCount: int
    pageCount: int | None
    truncated: bool
    warnings: list[str]


@app.middleware("http")
async def limit_parse_request_size(request: Request, call_next):
    if request.url.path == "/parse":
        content_length = request.headers.get("content-length")
        if content_length and content_length.isdigit() and int(content_length) > MAX_REQUEST_BYTES:
            return JSONResponse(status_code=413, content={"detail": "Upload exceeds the 10 MB file size limit."})
    return await call_next(request)


@app.get("/health")
def health_check() -> dict[str, str]:
    return {"status": "ok", "service": "resume-screening-ai"}


@app.post("/parse", response_model=ParsedResume)
async def parse_resume(file: UploadFile = File(...)) -> ParsedResume:
    filename = _safe_filename(file.filename or "")
    suffix = PurePath(filename).suffix.lower()
    content_type = (file.content_type or "application/octet-stream").lower()

    if suffix not in {".pdf", ".docx"}:
        raise HTTPException(status_code=415, detail="Only PDF and DOCX resumes are supported.")

    expected_type = PDF_MIME if suffix == ".pdf" else DOCX_MIME
    if content_type not in {expected_type, "application/octet-stream"}:
        raise HTTPException(status_code=415, detail="The uploaded file type does not match its filename.")

    data = await file.read(MAX_UPLOAD_BYTES + 1)
    await file.close()
    if not data:
        raise HTTPException(status_code=400, detail="The uploaded file is empty.")
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Upload exceeds the 10 MB file size limit.")

    if suffix == ".pdf":
        if not data.lstrip().startswith(b"%PDF-"):
            raise HTTPException(status_code=400, detail="The file does not contain a valid PDF signature.")
        text, page_count, truncated = await run_in_threadpool(_extract_pdf, data)
        file_type: Literal["pdf", "docx"] = "pdf"
    else:
        if not data.startswith(b"PK\x03\x04"):
            raise HTTPException(status_code=400, detail="The file does not contain a valid DOCX archive.")
        text, page_count, truncated = await run_in_threadpool(_extract_docx, data)
        file_type = "docx"

    warnings: list[str] = []
    if not text:
        warnings.append("No selectable text was found. Scanned pages may need OCR before evaluation.")
    if truncated:
        warnings.append(f"Extracted text was limited to {MAX_TEXT_CHARACTERS:,} characters.")

    return ParsedResume(
        filename=filename,
        fileType=file_type,
        text=text,
        characterCount=len(text),
        pageCount=page_count,
        truncated=truncated,
        warnings=warnings,
    )


def _safe_filename(filename: str) -> str:
    basename = re.split(r"[\\/]", filename)[-1].strip()
    basename = "".join(char for char in basename if char.isprintable() and char not in "\x00")
    if not basename or len(basename) > 255:
        raise HTTPException(status_code=400, detail="A valid filename is required.")
    return basename


def _normalize_text(text: str) -> tuple[str, bool]:
    text = text.replace("\x00", " ").replace("\r\n", "\n").replace("\r", "\n").replace("\u00a0", " ")
    text = re.sub(r"[\t\f\v ]+", " ", text)
    text = re.sub(r" *\n *", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    truncated = len(text) > MAX_TEXT_CHARACTERS
    if truncated:
        text = text[:MAX_TEXT_CHARACTERS].rstrip()
    return text, truncated


def _extract_pdf(data: bytes) -> tuple[str, int, bool]:
    try:
        with fitz.open(stream=data, filetype="pdf") as document:
            if document.needs_pass:
                raise HTTPException(status_code=400, detail="Password-protected PDFs are not supported.")
            if document.page_count > MAX_PAGES:
                raise HTTPException(status_code=413, detail=f"PDFs may contain at most {MAX_PAGES} pages.")
            page_count = document.page_count
            raw_text = "\n\n".join(page.get_text("text", sort=True) for page in document)
    except HTTPException:
        raise
    except (fitz.FileDataError, RuntimeError, ValueError) as error:
        raise HTTPException(status_code=400, detail="The PDF is corrupt or could not be read.") from error
    text, truncated = _normalize_text(raw_text)
    return text, page_count, truncated


def _iter_docx_blocks(document: DocumentType):
    for child in document.element.body.iterchildren():
        if isinstance(child, CT_P):
            yield Paragraph(child, document)
        elif isinstance(child, CT_Tbl):
            yield Table(child, document)


def _extract_docx(data: bytes) -> tuple[str, None, bool]:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            entries = archive.infolist()
            if len(entries) > MAX_DOCX_ENTRIES:
                raise HTTPException(status_code=413, detail="The DOCX archive contains too many entries.")
            expanded_size = sum(entry.file_size for entry in entries)
            if expanded_size > MAX_DOCX_UNCOMPRESSED_BYTES:
                raise HTTPException(status_code=413, detail="The DOCX archive expands beyond the permitted size.")
            if "[Content_Types].xml" not in archive.namelist() or "word/document.xml" not in archive.namelist():
                raise HTTPException(status_code=400, detail="The uploaded DOCX document is invalid.")
            for entry in entries:
                if entry.file_size > 1_000_000 and entry.file_size / max(entry.compress_size, 1) > 100:
                    raise HTTPException(status_code=413, detail="The DOCX archive has an unsafe compression ratio.")

        document = Document(io.BytesIO(data))
        blocks: list[str] = []
        for block in _iter_docx_blocks(document):
            if isinstance(block, Paragraph):
                if block.text.strip():
                    blocks.append(block.text)
            else:
                for row in block.rows:
                    cells = [re.sub(r"\s+", " ", cell.text).strip() for cell in row.cells]
                    if any(cells):
                        blocks.append(" | ".join(cells))
        raw_text = "\n".join(blocks)
    except HTTPException:
        raise
    except (zipfile.BadZipFile, KeyError, ValueError, OSError) as error:
        raise HTTPException(status_code=400, detail="The DOCX document is corrupt or could not be read.") from error
    except Exception as error:
        # python-docx can raise package-specific exceptions for malformed Office XML.
        raise HTTPException(status_code=400, detail="The DOCX document is corrupt or could not be read.") from error
    text, truncated = _normalize_text(raw_text)
    return text, None, truncated
