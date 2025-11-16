from dotenv import load_dotenv
from pymongo.mongo_client import MongoClient
import os

load_dotenv()  # Load from .env file

DB_USER = os.getenv("DB_USER")

MONGODB_URI = f"{DB_USER}"

def connect_to_db():
    client = MongoClient(MONGODB_URI)
    return client   

def test_connection():
    test_client = MongoClient(MONGODB_URI)
    try:
        print("✅ Connected to MongoDB")
    except Exception as e:
        raise Exception(f"❌ Error connecting to MongoDB: {e}")