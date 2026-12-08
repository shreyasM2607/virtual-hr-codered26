from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
import fitz

app = FastAPI(title="VirtualHR API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Split text into overlapping chunks
def split_into_chunks(text, chunk_size=500, overlap=100):
    chunks = []
    start = 0

    while start < len(text):
        end = start + chunk_size
        chunk = text[start:end].strip()

        if chunk:
            chunks.append(chunk)

        start += chunk_size - overlap

    return chunks


@app.get("/")
def home():
    return {"message": "VirtualHR API is running!"}


@app.get("/health")
def health_check():
    return {"status": "healthy"}


@app.post("/upload")
async def upload_document(file: UploadFile = File(...)):

    if not file.filename.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=400,
            detail="Only PDF files are supported"
        )

    contents = await file.read()

    try:
        document = fitz.open(
            stream=contents,
            filetype="pdf"
        )

        pages = []

        for page_number, page in enumerate(document, start=1):
            pages.append({
                "page": page_number,
                "text": page.get_text()
            })

        document.close()

        chunks = []

        for page in pages:
            page_chunks = split_into_chunks(page["text"])

            for chunk in page_chunks:
                chunks.append({
                    "page": page["page"],
                    "text": chunk
                })

    except Exception:
        raise HTTPException(
            status_code=400,
            detail="Could not read this PDF"
        )

    return {
        "filename": file.filename,
        "pages": len(pages),
        "total_chunks": len(chunks),
        "chunks": chunks
    }
