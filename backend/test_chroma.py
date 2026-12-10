
import chromadb
from sentence_transformers import SentenceTransformer

# Load embedding model
model = SentenceTransformer("all-MiniLM-L6-v2")

# Create a local ChromaDB database
client = chromadb.PersistentClient(path="./chroma_db")

# Create a collection
collection = client.get_or_create_collection(
    name="hr_policies"
)

# Sample HR policies
documents = [
    "Employees get 12 days of casual leave annually.",
    "Employees can work from home twice a week.",
    "Maternity leave is available according to company policy."
]

# Generate embeddings
embeddings = model.encode(documents).tolist()

# Store documents and embeddings
collection.add(
    ids=["policy1", "policy2", "policy3"],
    documents=documents,
    embeddings=embeddings
)

print("Documents stored successfully!")

# Search for a policy
question = "How many casual leaves do employees get?"

question_embedding = model.encode(question).tolist()

results = collection.query(
    query_embeddings=[question_embedding],
    n_results=2
)

print("\nSearch results:")

for document in results["documents"][0]:
    print("-", document)
