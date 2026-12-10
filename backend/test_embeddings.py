
from sentence_transformers import SentenceTransformer
from sklearn.metrics.pairwise import cosine_similarity

model = SentenceTransformer("all-MiniLM-L6-v2")

sentences = [
    "Employees are entitled to 12 days of casual leave per year.",
    "How many casual leaves can an employee take annually?",
    "What is the company's work from home policy?"
]

embeddings = model.encode(sentences)

similarity = cosine_similarity(
    [embeddings[0]],
    embeddings[1:]
)

print("Similarity scores:")
print("Question 1:", similarity[0][0])
print("Question 2:", similarity[0][1])
