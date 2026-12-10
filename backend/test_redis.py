import os
import redis
from dotenv import load_dotenv

load_dotenv(override=True)

client = redis.from_url(
    os.getenv("REDIS_URL"),
    decode_responses=True
)

print("Redis connection:", client.ping())