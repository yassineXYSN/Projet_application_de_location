from dotenv import load_dotenv
from pymongo.mongo_client import MongoClient
import os

load_dotenv()  # Load from .env file

DB_USER = os.getenv("DB_USER")
DB_PASS = os.getenv("DB_PASS")
DB_CLUSTER = os.getenv("DB_CLUSTER")

MONGODB_URI = f"mongodb+srv://{DB_USER}:{DB_PASS}@{DB_CLUSTER}.mongodb.net/"

def connect_to_db():
    client = MongoClient(MONGODB_URI)
    return client   

def test_connection():
    test_client = MongoClient(MONGODB_URI)
    try:
        print("✅ Connected to MongoDB")
    except Exception as e:
        raise Exception(f"❌ Error connecting to MongoDB: {e}")