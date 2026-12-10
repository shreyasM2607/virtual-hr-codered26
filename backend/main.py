
import redis
import os
import uuid

from dotenv import load_dotenv
from google import genai
from contextlib import asynccontextmanager
from pydantic import BaseModel

from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from sentence_transformers import SentenceTransformer
import chromadb
import fitz

load_dotenv()


# Initialize resources once when the API starts
@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.embedding_model = SentenceTransformer(
        "all-MiniLM-L6-v2"
    )

    app.state.gemini_client = genai.Client(
        api_key=os.getenv("GEMINI_API_KEY")
    )

    app.state.chroma_client = chromadb.PersistentClient(
        path="./chroma_db"
    )

    app.state.collection = (
        app.state.chroma_client.get_or_create_collection(
            name="hr_policies"
        )
    )

    redis_url = os.getenv("REDIS_URL")

    if not redis_url:
        raise RuntimeError("REDIS_URL is missing from .env")

    app.state.redis = redis.from_url(
        redis_url,
        decode_responses=True
    )

    app.state.redis.ping()
    print("Redis connected successfully!")

    yield


app = FastAPI(
    title="VirtualHR API",
    lifespan=lifespan
)


app.add_middleware(
    CORSMiddleware,
    allow_origins=[
    "http://localhost:8443",
    "https://localhost:8443",
    "http://127.0.0.1:8443",
    "https://127.0.0.1:8443",
    "http://localhost:5173",
    ],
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

        chunks = []

        for page_number, page in enumerate(document, start=1):
            page_text = page.get_text()
            page_chunks = split_into_chunks(page_text)

            for chunk in page_chunks:
                chunks.append({
                    "page": page_number,
                    "text": chunk
                })

        document.close()

        if not chunks:
            raise HTTPException(
                status_code=400,
                detail="No readable text found in this PDF"
            )

        model = app.state.embedding_model
        collection = app.state.collection

        texts = [chunk["text"] for chunk in chunks]

        embeddings = model.encode(texts).tolist()

        ids = [str(uuid.uuid4()) for _ in chunks]

        metadata = [
            {
                "filename": file.filename,
                "page": chunk["page"]
            }
            for chunk in chunks
        ]

        collection.add(
            ids=ids,
            documents=texts,
            embeddings=embeddings,
            metadatas=metadata
        )

    except HTTPException:
        raise

    except Exception as error:
        raise HTTPException(
            status_code=400,
            detail=f"Could not process PDF: {str(error)}"
        )

    return {
        "filename": file.filename,
        "total_chunks": len(chunks),
        "message": "PDF successfully processed and stored"
    }


@app.get("/search")
def search_documents(question: str):
    model = app.state.embedding_model
    collection = app.state.collection

    question_embedding = model.encode(question).tolist()

    results = collection.query(
        query_embeddings=[question_embedding],
        n_results=3
    )

    return {
        "question": question,
        "results": results["documents"][0],
        "metadata": results["metadatas"][0]
    }


class ChatRequest(BaseModel):
    question: str
    session_id: str


@app.post("/chat")
def chat(request: ChatRequest):
    model = app.state.embedding_model
    collection = app.state.collection
    gemini = app.state.gemini_client
    redis_client = app.state.redis

    session_key = f"chat:{request.session_id}"

    history = redis_client.lrange(session_key, -6, -1)
    conversation_history = "\n".join(history)

    if not conversation_history:
        conversation_history = "No previous conversation."

    # Convert question into embedding
    question_embedding = model.encode(
        request.question
    ).tolist()

    # Retrieve relevant chunks
    results = collection.query(
        query_embeddings=[question_embedding],
        n_results=3
    )

    documents = results["documents"][0]
    metadata = results["metadatas"][0]

    # Prepare context
    context = ""

    for i, document in enumerate(documents):
        page = metadata[i]["page"]
        context += f"\n[Page {page}]\n{document}\n"

    # Ask Gemini to generate an answer
    prompt = f"""
    You are a helpful HR assistant.

    Use the conversation history to understand follow-up questions.
    Answer using ONLY the HR document context below.
    If the answer is not present in the context, say you don't
    have enough information.

    Previous conversation:
    {conversation_history}

    HR document context:
    {context}

    Current user question:
    {request.question}
    """

    response = gemini.models.generate_content(
        model="gemini-3.6-flash",
        contents=prompt
    )

    print("Actual model used:", response.model_version)

    # Extract Gemini token usage
    usage = response.usage_metadata

    input_tokens = (
        usage.prompt_token_count or 0 if usage else 0
    )

    visible_output_tokens = (
        usage.candidates_token_count or 0 if usage else 0
    )

    thinking_tokens = (
        getattr(usage, "thoughts_token_count", 0) or 0
        if usage else 0
    )

    # Thinking tokens are billed as output tokens
    output_tokens = visible_output_tokens + thinking_tokens

    total_tokens = input_tokens + output_tokens

    # Estimated Gemini 3.6 Flash paid-tier cost
    input_cost = input_tokens * 0.75 / 1_000_000
    output_cost = output_tokens * 3.75 / 1_000_000

    request_cost = input_cost + output_cost

    # Store cumulative usage for this conversation
    usage_key = f"usage:{request.session_id}"

    redis_client.hincrby(
        usage_key, "input_tokens", input_tokens
    )

    redis_client.hincrby(
        usage_key, "output_tokens", output_tokens
    )

    redis_client.hincrby(
        usage_key, "thinking_tokens", thinking_tokens
    )

    redis_client.hincrby(
        usage_key, "total_tokens", total_tokens
    )

    redis_client.hincrbyfloat(
        usage_key, "cost_usd", request_cost
    )

    # Store conversation history
    redis_client.rpush(
        session_key,
        f"User: {request.question}",
        f"Assistant: {response.text}"
    )

    return {
        "question": request.question,
        "answer": response.text,
        "sources": list({(item.get("filename"), item.get("page")): item for item in metadata }.values()),
        "usage": {
            "input_tokens": input_tokens,
            "visible_output_tokens": visible_output_tokens,
            "thinking_tokens": thinking_tokens,
            "billable_output_tokens": output_tokens,
            "total_tokens": total_tokens,
            "estimated_cost_usd": round(request_cost, 8)
        }
    }
