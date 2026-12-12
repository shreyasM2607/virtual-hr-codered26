
import redis
import os
import uuid
import json
import time
from dotenv import load_dotenv
from google import genai
from contextlib import asynccontextmanager
from pydantic import BaseModel
from groq import Groq

from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from sentence_transformers import SentenceTransformer
import chromadb
import pymupdf as fitz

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
    groq_api_key = os.getenv("GROQ_API_KEY")

    if not groq_api_key:
        raise RuntimeError("GROQ_API_KEY is missing from .env")

    app.state.groq_client = Groq(api_key=groq_api_key)
    app.state.groq_model = os.getenv(
        "GROQ_MODEL",
        "openai/gpt-oss-20b"
    )

    app.state.chroma_client = chromadb.PersistentClient(
        path="./chroma_db"
    )

    app.state.collection = (
        app.state.chroma_client.get_or_create_collection(
            name="hr_policies"
        )
    )
    app.state.cache_collection = (
    app.state.chroma_client.get_or_create_collection(
        name="hr_semantic_cache",
        metadata={"hnsw:space": "cosine"}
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


@app.get("/metrics")
def get_metrics():
    """Return aggregate performance and estimated cost metrics."""
    metrics = app.state.redis.hgetall("metrics:global")

    def number(name):
        try:
            return float(metrics.get(name, 0))
        except (TypeError, ValueError):
            return 0.0

    chat_requests = int(number("chat_requests"))
    cache_hits = int(number("cache_hits"))
    cache_misses = int(number("cache_misses"))
    llm_requests = int(number("llm_requests"))

    return {
        "chat_requests": chat_requests,
        "cache_hits": cache_hits,
        "cache_misses": cache_misses,
        "cache_hit_rate_percent": round(
            cache_hits / chat_requests * 100, 2
        ) if chat_requests else 0,
        "llm_requests": llm_requests,
        "total_api_cost_usd": round(number("total_api_cost_usd"), 10),
        "estimated_cost_saved_usd": round(
            number("estimated_cost_saved_usd"), 10
        ),
        "average_response_time_ms": round(
            number("total_response_time_ms") / chat_requests, 2
        ) if chat_requests else 0,
        "average_retrieval_time_ms": round(
            number("total_retrieval_time_ms") / cache_misses, 2
        ) if cache_misses else 0
    }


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



def is_rate_limit_error(error):
    status = (
        getattr(error, "status_code", None)
        or getattr(error, "code", None)
        or getattr(getattr(error, "response", None), "status_code", None)
    )

    error_text = str(error).upper()

    return (
      str(status) in ("429", "503")
      or "RESOURCE_EXHAUSTED" in error_text
      or "TOO MANY REQUESTS" in error_text
      or "UNAVAILABLE" in error_text
   )


def calculate_cost(input_tokens, output_tokens, provider):
    if provider == "gemini":
        input_rate = float(os.getenv("GEMINI_INPUT_RATE", "0.75"))
        output_rate = float(os.getenv("GEMINI_OUTPUT_RATE", "3.75"))
    else:
        input_rate = float(os.getenv("GROQ_INPUT_RATE", "0.17"))
        output_rate = float(os.getenv("GROQ_OUTPUT_RATE", "0.36"))

    input_cost = input_tokens * input_rate / 1_000_000
    output_cost = output_tokens * output_rate / 1_000_000

    return input_cost + output_cost

def get_cache_topic(question):
    question = question.lower()

    topics = {
        "casual_leave": ["casual leave"],
        "sick_leave": ["sick leave"],
        "earned_leave": ["earned leave"],
        "work_from_home": [
            "work from home",
            "work-from-home",
            "wfh",
            "remote work"
        ],
        "public_holidays": [
            "public holiday",
            "public holidays"
        ],
        "health_insurance": [
            "health insurance",
            "medical insurance"
        ],
        "learning_allowance": [
            "learning allowance",
            "training allowance"
        ],
        "internet_allowance": [
            "internet allowance"
        ],
        "notice_period": [
            "notice period"
        ]
    }

    matched_topics = [
        topic
        for topic, keywords in topics.items()
        if any(keyword in question for keyword in keywords)
    ]

    # Ambiguous or multi-topic questions should not be cached.
    if len(matched_topics) != 1:
        return None

    return matched_topics[0]

def find_cached_answer(cache_collection, question_embedding, question_topic):
    results = cache_collection.query(
        query_embeddings=[question_embedding],
        n_results=1,
        include=["metadatas", "distances"]
    )

    if not results["ids"][0]:
        return None

    distance = results["distances"][0][0]
    print(f"Cache similarity distance: {distance:.4f}")
    # Lower cosine distance means a closer match.
    if distance > 0.12:
        return None

    metadata = results["metadatas"][0][0]
    if metadata.get("topic") != question_topic:
      return None

    return {
        "answer": metadata["answer"],
        "provider": metadata["provider"],
        "model": metadata["model"],
        "sources": json.loads(metadata["sources"]),
        "estimated_cost_usd": metadata.get("estimated_cost_usd", 0)
    }


def generate_with_gemini(gemini, prompt):
    response = gemini.models.generate_content(
        model="gemini-3.6-flash",
        contents=prompt
    )

    usage = response.usage_metadata

    input_tokens = (
        getattr(usage, "prompt_token_count", 0) or 0
        if usage else 0
    )

    visible_output_tokens = (
        getattr(usage, "candidates_token_count", 0) or 0
        if usage else 0
    )

    thinking_tokens = (
        getattr(usage, "thoughts_token_count", 0) or 0
        if usage else 0
    )

    output_tokens = visible_output_tokens + thinking_tokens

    return {
        "answer": response.text,
        "provider": "gemini",
        "model": response.model_version or "gemini-3.6-flash",
        "input_tokens": input_tokens,
        "visible_output_tokens": visible_output_tokens,
        "thinking_tokens": thinking_tokens,
        "output_tokens": output_tokens,
        "total_tokens": input_tokens + output_tokens
    }


def generate_with_groq(groq_client, model_name, prompt):
    response = groq_client.chat.completions.create(
        model=model_name,
        messages=[
            {
                "role": "user",
                "content": prompt
            }
        ]
    )

    usage = response.usage

    input_tokens = usage.prompt_tokens if usage else 0
    output_tokens = usage.completion_tokens if usage else 0

    details = getattr(usage, "completion_tokens_details", None)
    thinking_tokens = (
        getattr(details, "reasoning_tokens", 0) or 0
        if details else 0
    )

    return {
        "answer": response.choices[0].message.content,
        "provider": "groq",
        "model": response.model or model_name,
        "input_tokens": input_tokens,
        "visible_output_tokens": output_tokens - thinking_tokens,
        "thinking_tokens": thinking_tokens,
        "output_tokens": output_tokens,
        "total_tokens": input_tokens + output_tokens
    }


@app.post("/chat")
def chat(request: ChatRequest):
    request_started = time.perf_counter()
    model = app.state.embedding_model
    collection = app.state.collection
    gemini = app.state.gemini_client
    groq_client = app.state.groq_client
    groq_model = app.state.groq_model
    redis_client = app.state.redis
    cache_collection = app.state.cache_collection
    metrics_key = "metrics:global"
    session_key = f"chat:{request.session_id}"

    redis_client.hincrby(metrics_key, "chat_requests", 1)

    history = redis_client.lrange(session_key, -6, -1)
    conversation_history = "\n".join(history)
    if not conversation_history:
        conversation_history = "No previous conversation."
    has_history = bool(history)

    # Embed the question and check semantic cache for standalone questions.
    question_embedding = model.encode(request.question).tolist()
    question_topic = get_cache_topic(request.question)
    cached = None

    if not has_history and question_topic:
        cached = find_cached_answer(
            cache_collection, question_embedding, question_topic
        )

    if cached:
        redis_client.hincrby(metrics_key, "cache_hits", 1)
        saved_cost = float(cached.get("estimated_cost_usd", 0) or 0)
        redis_client.hincrbyfloat(
            metrics_key, "estimated_cost_saved_usd", saved_cost
        )
        response_time_ms = (time.perf_counter() - request_started) * 1000
        redis_client.hincrbyfloat(
            metrics_key, "total_response_time_ms", response_time_ms
        )
        return {
            "question": request.question,
            "answer": cached["answer"],
            "provider": cached["provider"],
            "model": cached["model"],
            "sources": cached["sources"],
            "usage": {
                "provider": "cache",
                "model": "semantic-cache",
                "input_tokens": 0,
                "visible_output_tokens": 0,
                "thinking_tokens": 0,
                "billable_output_tokens": 0,
                "total_tokens": 0,
                "estimated_cost_usd": 0
            },
            "cache_hit": True,
            "performance": {
                "response_time_ms": round(response_time_ms, 2),
                "retrieval_time_ms": 0
            }
        }

    redis_client.hincrby(metrics_key, "cache_misses", 1)

    # Retrieve relevant HR document chunks.
    retrieval_started = time.perf_counter()
    results = collection.query(
        query_embeddings=[question_embedding],
        n_results=3
    )
    retrieval_time_ms = (time.perf_counter() - retrieval_started) * 1000
    redis_client.hincrbyfloat(
        metrics_key, "total_retrieval_time_ms", retrieval_time_ms
    )

    documents = results["documents"][0]
    metadata = results["metadatas"][0]
    context = ""
    for i, document in enumerate(documents):
        page = metadata[i]["page"]
        context += f"\n[Page {page}]\n{document}\n"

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

    # Try Gemini first. Use Groq only when Gemini is rate-limited.
    try:
        result = generate_with_gemini(gemini, prompt)
    except Exception as error:
        if not is_rate_limit_error(error):
            raise HTTPException(
                status_code=502,
                detail=f"Gemini request failed: {str(error)}"
            )
        print("Gemini rate limit reached. Switching to Groq.")
        try:
            result = generate_with_groq(groq_client, groq_model, prompt)
        except Exception as groq_error:
            raise HTTPException(
                status_code=502,
                detail=f"Both Gemini and Groq failed. Groq error: {str(groq_error)}"
            )

    provider = result["provider"]
    model_used = result["model"]
    input_tokens = result["input_tokens"]
    output_tokens = result["output_tokens"]
    thinking_tokens = result["thinking_tokens"]
    total_tokens = result["total_tokens"]
    request_cost = calculate_cost(input_tokens, output_tokens, provider)

    # Existing per-session and per-provider usage accounting.
    usage_key = f"usage:{request.session_id}"
    redis_client.hincrby(usage_key, "input_tokens", input_tokens)
    redis_client.hincrby(usage_key, "output_tokens", output_tokens)
    redis_client.hincrby(usage_key, "thinking_tokens", thinking_tokens)
    redis_client.hincrby(usage_key, "total_tokens", total_tokens)
    redis_client.hincrbyfloat(usage_key, "cost_usd", request_cost)

    provider_key = f"usage:{request.session_id}:{provider}"
    redis_client.hincrby(provider_key, "input_tokens", input_tokens)
    redis_client.hincrby(provider_key, "output_tokens", output_tokens)
    redis_client.hincrby(provider_key, "thinking_tokens", thinking_tokens)
    redis_client.hincrby(provider_key, "total_tokens", total_tokens)
    redis_client.hincrbyfloat(provider_key, "cost_usd", request_cost)
    redis_client.hincrby(provider_key, "requests", 1)

    # Aggregate metrics across all sessions.
    redis_client.hincrby(metrics_key, "llm_requests", 1)
    redis_client.hincrbyfloat(
        metrics_key, "total_api_cost_usd", request_cost
    )

    redis_client.rpush(
        session_key,
        f"User: {request.question}",
        f"Assistant: {result['answer']}"
    )

    sources = list({
        (item.get("filename"), item.get("page")): item
        for item in metadata
    }.values())

    # Cache successful answers to standalone questions.
    if not has_history and question_topic:
        cache_collection.add(
            ids=[str(uuid.uuid4())],
            embeddings=[question_embedding],
            documents=[request.question],
            metadatas=[{
                "answer": result["answer"],
                "provider": provider,
                "model": model_used,
                "topic": question_topic,
                "sources": json.dumps(sources),
                "estimated_cost_usd": request_cost
            }]
        )

    response_time_ms = (time.perf_counter() - request_started) * 1000
    redis_client.hincrbyfloat(
        metrics_key, "total_response_time_ms", response_time_ms
    )

    return {
        "question": request.question,
        "answer": result["answer"],
        "cache_hit": False,
        "provider": provider,
        "model": model_used,
        "sources": sources,
        "usage": {
            "provider": provider,
            "model": model_used,
            "input_tokens": input_tokens,
            "visible_output_tokens": result["visible_output_tokens"],
            "thinking_tokens": thinking_tokens,
            "billable_output_tokens": output_tokens,
            "total_tokens": total_tokens,
            "estimated_cost_usd": round(request_cost, 10)
        },
        "performance": {
            "response_time_ms": round(response_time_ms, 2),
            "retrieval_time_ms": round(retrieval_time_ms, 2)
        }
    }
