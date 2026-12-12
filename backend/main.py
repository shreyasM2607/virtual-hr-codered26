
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

from sentence_transformers import SentenceTransformer, CrossEncoder
import chromadb
import pymupdf as fitz

load_dotenv()


# Initialize resources once when the API starts
@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.embedding_model = SentenceTransformer(
        "all-MiniLM-L6-v2"
    )
    # Local cross-encoder used to rerank retrieved policy chunks.
    app.state.reranker = CrossEncoder(
        "cross-encoder/ms-marco-MiniLM-L-6-v2"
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
    embedding_requests = int(number("embedding_requests"))
    cache_lookup_requests = int(number("cache_lookup_requests"))
    retrieval_requests = int(number("retrieval_requests"))
    reranking_requests = int(number("reranking_requests"))
    prompt_preparation_requests = int(number("prompt_preparation_requests"))
    llm_generation_requests = int(number("llm_generation_requests"))
    ingestion_embedding_batches = int(number("ingestion_embedding_batches"))
    document_uploads = int(number("document_uploads"))
    document_processing_requests = int(number("document_processing_requests"))
    vector_insert_requests = int(number("vector_insert_requests"))

    total_local_processing_time_ms = (
        number("total_question_embedding_time_ms")
        + number("total_cache_lookup_time_ms")
        + number("stage_v2_total_retrieval_time_ms")
        + number("stage_v2_total_reranking_time_ms")
        + number("total_prompt_preparation_time_ms")
        + number("total_ingestion_embedding_time_ms")
        + number("total_document_processing_time_ms")
        + number("total_vector_insert_time_ms")
    )

    total_api_cost_usd = number("total_api_cost_usd")
    estimated_cost_saved_usd = number("estimated_cost_saved_usd")
    estimated_api_cost_without_cache = (
        total_api_cost_usd + estimated_cost_saved_usd
    )
    cache_api_savings_percent = (
        estimated_cost_saved_usd / estimated_api_cost_without_cache * 100
    ) if estimated_api_cost_without_cache else 0.0

    return {
        "chat_requests": chat_requests,
        "cache_hits": cache_hits,
        "cache_misses": cache_misses,
        "cache_hit_rate_percent": round(cache_hits / chat_requests * 100, 2) if chat_requests else 0,
        "llm_requests": llm_requests,
        "total_api_cost_usd": round(total_api_cost_usd, 10),
        "estimated_cost_saved_usd": round(estimated_cost_saved_usd, 10),
        "estimated_api_cost_without_cache_usd": round(
            estimated_api_cost_without_cache, 10
        ),
        "cache_api_savings_percent": round(cache_api_savings_percent, 2),
        "average_response_time_ms": round(number("total_response_time_ms") / chat_requests, 2) if chat_requests else 0,
        "average_retrieval_time_ms": round(number("stage_v2_total_retrieval_time_ms") / retrieval_requests, 2) if retrieval_requests else 0,
        "average_reranking_time_ms": round(number("stage_v2_total_reranking_time_ms") / reranking_requests, 2) if reranking_requests else 0,
        "embedding_requests": embedding_requests,
        "average_question_embedding_time_ms": round(number("total_question_embedding_time_ms") / embedding_requests, 2) if embedding_requests else 0,
        "cache_lookup_requests": cache_lookup_requests,
        "average_cache_lookup_time_ms": round(number("total_cache_lookup_time_ms") / cache_lookup_requests, 2) if cache_lookup_requests else 0,
        "reranking_requests": reranking_requests,
        "prompt_preparation_requests": prompt_preparation_requests,
        "average_prompt_preparation_time_ms": round(number("total_prompt_preparation_time_ms") / prompt_preparation_requests, 2) if prompt_preparation_requests else 0,
        "llm_generation_requests": llm_generation_requests,
        "average_llm_generation_time_ms": round(number("total_llm_generation_time_ms") / llm_generation_requests, 2) if llm_generation_requests else 0,
        "document_uploads": document_uploads,
        "document_processing_requests": document_processing_requests,
        "average_document_processing_time_ms": round(number("total_document_processing_time_ms") / document_processing_requests, 2) if document_processing_requests else 0,
        "vector_insert_requests": vector_insert_requests,
        "average_vector_insert_time_ms": round(number("total_vector_insert_time_ms") / vector_insert_requests, 2) if vector_insert_requests else 0,
        "ingestion_embedding_batches": ingestion_embedding_batches,
        "average_ingestion_embedding_time_ms": round(number("total_ingestion_embedding_time_ms") / ingestion_embedding_batches, 2) if ingestion_embedding_batches else 0,
        "total_local_processing_time_ms": round(total_local_processing_time_ms, 2),
    }


@app.post("/upload")
async def upload_document(file: UploadFile = File(...)):

    if not file.filename.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=400,
            detail="Only PDF files are supported"
        )

    contents = await file.read()
    document_processing_started = time.perf_counter()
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

        document_processing_time_ms = (
            time.perf_counter() - document_processing_started
        ) * 1000

        metrics_key = "metrics:global"
        app.state.redis.hincrby(
            metrics_key, "document_processing_requests", 1
        )
        app.state.redis.hincrbyfloat(
            metrics_key,
            "total_document_processing_time_ms",
            document_processing_time_ms
        )

        model = app.state.embedding_model     
        collection = app.state.collection


        texts = [chunk["text"] for chunk in chunks]

        ingestion_embedding_started = time.perf_counter()
        embeddings = model.encode(texts).tolist()
        ingestion_embedding_time_ms = (
            time.perf_counter() - ingestion_embedding_started
        ) * 1000
        app.state.redis.hincrby("metrics:global", "ingestion_embedding_batches", 1)
        app.state.redis.hincrbyfloat(
            "metrics:global", "total_ingestion_embedding_time_ms",
            ingestion_embedding_time_ms
        )

        ids = [str(uuid.uuid4()) for _ in chunks]

        metadata = [
            {
                "filename": file.filename,
                "page": chunk["page"]
            }
            for chunk in chunks
        ]

        vector_insert_started = time.perf_counter()

        collection.add(
            ids=ids,
            documents=texts,
            embeddings=embeddings,
            metadatas=metadata
        )

        vector_insert_time_ms = (
            time.perf_counter() - vector_insert_started
        ) * 1000

        app.state.redis.hincrby(
            metrics_key, "vector_insert_requests", 1
        )
        app.state.redis.hincrbyfloat(
            metrics_key,
            "total_vector_insert_time_ms",
            vector_insert_time_ms
        )

    except HTTPException:
        raise

    except Exception as error:
        raise HTTPException(
            status_code=400,
            detail=f"Could not process PDF: {str(error)}"
        )

    app.state.redis.hincrby("metrics:global", "document_uploads", 1)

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
    # off = normal app traffic; the other modes isolate benchmark paths.
    benchmark_mode: str = "off"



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
    allowed_benchmark_modes = (
        "off", "baseline", "optimized", "rerank_off", "rerank_on"
    )
    if request.benchmark_mode not in allowed_benchmark_modes:
        raise HTTPException(
            status_code=400,
            detail=(
                "benchmark_mode must be 'off', 'baseline', 'optimized', "
                "'rerank_off', or 'rerank_on'"
            )
        )

    request_started = time.perf_counter()
    model = app.state.embedding_model
    collection = app.state.collection
    gemini = app.state.gemini_client
    groq_client = app.state.groq_client
    groq_model = app.state.groq_model
    redis_client = app.state.redis
    cache_collection = app.state.cache_collection
    # Keep both benchmark paths separate from normal app metrics.
    metrics_key = {
        "off": "metrics:global",
        "baseline": "metrics:benchmark_baseline",
        "optimized": "metrics:benchmark_optimized",
        "rerank_off": "metrics:benchmark_rerank_off",
        "rerank_on": "metrics:benchmark_rerank_on",
    }[request.benchmark_mode]
    session_key = f"chat:{request.session_id}"

    redis_client.hincrby(metrics_key, "chat_requests", 1)

    history = redis_client.lrange(session_key, -6, -1)
    conversation_history = "\n".join(history)
    if not conversation_history:
        conversation_history = "No previous conversation."
    has_history = bool(history)

    # Stage 0: Embed the incoming question.
    embedding_started = time.perf_counter()
    question_embedding = model.encode(request.question).tolist()
    embedding_time_ms = (time.perf_counter() - embedding_started) * 1000
    redis_client.hincrby(metrics_key, "embedding_requests", 1)
    redis_client.hincrbyfloat(
        metrics_key, "total_question_embedding_time_ms", embedding_time_ms
    )

    question_topic = get_cache_topic(request.question)
    cached = None
    cache_lookup_time_ms = 0.0

    # Only normal/optimized traffic uses the semantic cache. The reranking
    # benchmark modes always bypass cache so both paths call the LLM.
    cache_enabled = request.benchmark_mode in ("off", "optimized")
    if cache_enabled and not has_history and question_topic:
        cache_lookup_started = time.perf_counter()
        cached = find_cached_answer(
            cache_collection, question_embedding, question_topic
        )
        cache_lookup_time_ms = (
            time.perf_counter() - cache_lookup_started
        ) * 1000
        redis_client.hincrby(metrics_key, "cache_lookup_requests", 1)
        redis_client.hincrbyfloat(
            metrics_key, "total_cache_lookup_time_ms", cache_lookup_time_ms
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
            "benchmark_mode": "optimized" if request.benchmark_mode != "baseline" else "baseline",
            "performance": {
                "response_time_ms": round(response_time_ms, 2),
                "embedding_time_ms": round(embedding_time_ms, 2),
                "cache_lookup_time_ms": round(cache_lookup_time_ms, 2),
                "retrieval_time_ms": 0,
                "reranking_time_ms": 0,
                "llm_generation_time_ms": 0
            }
        }

    if cache_enabled:
        redis_client.hincrby(metrics_key, "cache_misses", 1)

    # Stage 1: Retrieve a wider candidate set from ChromaDB.
    retrieval_started = time.perf_counter()
    results = collection.query(
        query_embeddings=[question_embedding],
        n_results=10
    )
    retrieval_time_ms = (time.perf_counter() - retrieval_started) * 1000
    redis_client.hincrbyfloat(
        metrics_key, "stage_v2_total_retrieval_time_ms", retrieval_time_ms
    )
    redis_client.hincrby(metrics_key, "retrieval_requests", 1)

    candidate_documents = results["documents"][0] or []
    candidate_metadata = results["metadatas"][0] or []

    # In the isolated reranking benchmark, both modes retrieve the same top 10
    # candidates and generate an LLM answer. Only rerank_on applies CrossEncoder.
    # The original baseline mode also keeps its no-reranking behavior.
    if request.benchmark_mode in ("baseline", "rerank_off"):
        documents = candidate_documents[:3]
        metadata = candidate_metadata[:3]
        reranking_time_ms = 0.0
    else:
        reranking_started = time.perf_counter()
        reranker = app.state.reranker

        if candidate_documents:
            pairs = [
                (request.question, document)
                for document in candidate_documents
            ]
            scores = reranker.predict(pairs)
            ranked_indices = sorted(
                range(len(candidate_documents)),
                key=lambda index: float(scores[index]),
                reverse=True
            )[:3]

            documents = [
                candidate_documents[index] for index in ranked_indices
            ]
            metadata = [
                candidate_metadata[index] for index in ranked_indices
            ]
        else:
            documents = []
            metadata = []

        reranking_time_ms = (
            time.perf_counter() - reranking_started
        ) * 1000
        redis_client.hincrbyfloat(
            metrics_key, "stage_v2_total_reranking_time_ms", reranking_time_ms
        )
        redis_client.hincrby(metrics_key, "reranking_requests", 1)

    # Stage 3: Prepare the context and final prompt.
    prompt_preparation_started = time.perf_counter()
    context = ""
    for i, document in enumerate(documents):
        page = metadata[i]["page"]
        context += f"\\n[Page {page}]\\n{document}\\n"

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

    prompt_preparation_time_ms = (
        time.perf_counter() - prompt_preparation_started
    ) * 1000
    redis_client.hincrby(metrics_key, "prompt_preparation_requests", 1)
    redis_client.hincrbyfloat(
        metrics_key, "total_prompt_preparation_time_ms",
        prompt_preparation_time_ms
    )

    # Stage 4: Generate the answer with Gemini, falling back to Groq on rate limits.
    llm_generation_started = time.perf_counter()
    try:
        # TEMPORARY TEST: simulate Gemini rate limiting
        #raise Exception("429 RESOURCE_EXHAUSTED simulated")

        # Restore this line after testing:
        result = generate_with_gemini(gemini, prompt)

    except Exception as error:
        if not is_rate_limit_error(error):
            raise HTTPException(
                status_code=502,
                detail=f"Gemini request failed: {str(error)}"
            )

        print("Gemini rate limit reached. Switching to Groq.")

        try:
            result = generate_with_groq(
                groq_client, groq_model, prompt
            )
        except Exception as groq_error:
            raise HTTPException(
                status_code=502,
                detail=f"Both Gemini and Groq failed. Groq error: {str(groq_error)}"
            )

    llm_generation_time_ms = (
        time.perf_counter() - llm_generation_started
    ) * 1000
    redis_client.hincrby(metrics_key, "llm_generation_requests", 1)
    redis_client.hincrbyfloat(
        metrics_key, "total_llm_generation_time_ms", llm_generation_time_ms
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

    # Cache only normal/optimized standalone answers. Never cache isolated
    # benchmark requests; this keeps reranking comparisons independent.
    if cache_enabled and not has_history and question_topic:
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
        "benchmark_mode": request.benchmark_mode if request.benchmark_mode != "off" else "normal",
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
            "embedding_time_ms": round(embedding_time_ms, 2),
            "cache_lookup_time_ms": round(cache_lookup_time_ms, 2),
            "retrieval_time_ms": round(retrieval_time_ms, 2),
            "reranking_time_ms": round(reranking_time_ms, 2),
            "prompt_preparation_time_ms": round(prompt_preparation_time_ms, 2),
            "llm_generation_time_ms": round(llm_generation_time_ms, 2)
        }
    }
