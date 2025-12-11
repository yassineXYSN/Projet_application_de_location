"""
Quick diagnostic script to check what's in the database
"""
import os
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv()

MONGODB_URI = os.getenv("MONGODB_URI", "mongodb://localhost:27017/")
DATABASE_NAME = os.getenv("DATABASE_NAME", "location")

client = MongoClient(MONGODB_URI)
db = client[DATABASE_NAME]

print("="*60)
print("DATABASE DIAGNOSTIC")
print("="*60)

# Check users collection
print("\n--- USERS COLLECTION ---")
users_count = db.users.count_documents({})
print(f"Total users: {users_count}")

# Get a sample user with profile picture
sample_user = db.users.find_one({"profile_picture": {"$exists": True, "$ne": None}})
if sample_user:
    pp = sample_user.get('profile_picture', '')
    print(f"\nSample user profile_picture:")
    print(f"  Email: {sample_user.get('email')}")
    print(f"  Type: {type(pp)}")
    print(f"  Starts with 'data:image/': {str(pp).startswith('data:image/')}")
    print(f"  First 100 chars: {str(pp)[:100]}")
else:
    print("No users with profile_picture found")

# Check cars collection
print("\n--- CARS COLLECTION ---")
cars_count = db.cars.count_documents({})
print(f"Total cars: {cars_count}")

# Get a sample car with pictures
sample_car = db.cars.find_one({"pictures": {"$exists": True, "$ne": []}})
if sample_car:
    pictures = sample_car.get('pictures', [])
    print(f"\nSample car pictures:")
    print(f"  Brand/Model: {sample_car.get('brand')} {sample_car.get('model')}")
    print(f"  Pictures count: {len(pictures)}")
    if pictures:
        first_pic = pictures[0]
        print(f"  First picture type: {type(first_pic)}")
        print(f"  Starts with 'data:image/': {str(first_pic).startswith('data:image/')}")
        print(f"  First 100 chars: {str(first_pic)[:100]}")
else:
    print("No cars with pictures found")

# Try different query methods
print("\n--- TESTING QUERIES ---")

# Test 1: Direct string match
users_with_data_prefix = db.users.count_documents({
    "profile_picture": {"$regex": "^data:image/"}
})
print(f"Users with regex '^data:image/': {users_with_data_prefix}")

# Test 2: Check if field contains substring
users_with_base64 = list(db.users.find(
    {"profile_picture": {"$exists": True}},
    {"email": 1, "profile_picture": 1}
).limit(5))

print(f"\nFirst 5 users with profile_picture field:")
for user in users_with_base64:
    pp = user.get('profile_picture', '')
    is_base64 = str(pp).startswith('data:image/')
    print(f"  {user.get('email')}: base64={is_base64}, length={len(str(pp))}")

client.close()
