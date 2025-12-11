"""
Database Migration Script: Convert Base64 Images to File References

This script:
1. Connects to MongoDB
2. Finds all users with base64-encoded profile pictures
3. Finds all cars with base64-encoded pictures (in pictures array)
4. Extracts base64 images, saves them as files in static/uploads/
5. Updates database records with file paths instead of base64 data

Usage:
    python migrate_images_to_files.py [--dry-run]
    
Options:
    --dry-run    Show what would be changed without making actual changes
"""

import os
import sys
import base64
import hashlib
from datetime import datetime
from pathlib import Path
import argparse
from pymongo import MongoClient
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

# Configuration
# Match logic in connection.py and auth.py
DEFAULT_URI = os.getenv("DB_USER", "mongodb://localhost:27017/")
MONGODB_URI = os.getenv("MONGODB_URI", DEFAULT_URI)

# Match logic in routers/auth.py
DATABASE_NAME = os.getenv("MONGO_DB", "carrent")
# fallback if user was using DATABASE_NAME in env
if not os.getenv("MONGO_DB") and os.getenv("DATABASE_NAME"):
    DATABASE_NAME = os.getenv("DATABASE_NAME")

UPLOAD_DIR = Path("static/uploads")
PROFILE_PICTURES_DIR = UPLOAD_DIR / "profile_pictures"
CAR_PICTURES_DIR = UPLOAD_DIR / "car_pictures"

# Create upload directories if they don't exist
PROFILE_PICTURES_DIR.mkdir(parents=True, exist_ok=True)
CAR_PICTURES_DIR.mkdir(parents=True, exist_ok=True)


def is_base64_image(data_string):
    """Check if a string is a base64-encoded image (starts with data:image/)"""
    if not isinstance(data_string, str):
        return False
    return data_string.startswith('data:image/')


def extract_image_data(data_url):
    """
    Extract image format and base64 data from a data URL
    Returns: (format, base64_data) or (None, None) if invalid
    """
    if not data_url.startswith('data:image/'):
        return None, None
    
    # Format: data:image/png;base64,iVBORw0KGgoAAAANSUhEUg...
    try:
        header, data = data_url.split(',', 1)
        # Extract format from header (e.g., "data:image/png;base64" -> "png")
        image_format = header.split('/')[1].split(';')[0]
        return image_format, data
    except (ValueError, IndexError):
        print(f"Error parsing data URL header")
        return None, None


def save_base64_image(base64_data, image_format, save_dir, prefix="img"):
    """
    Save base64 image data to a file
    Returns: relative path to the saved file (e.g., "static/uploads/profile_pictures/abc123.png")
    """
    try:
        # Decode base64 data
        image_bytes = base64.b64decode(base64_data)
        
        # Generate unique filename using hash of image content
        image_hash = hashlib.md5(image_bytes).hexdigest()[:12]
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        filename = f"{prefix}_{timestamp}_{image_hash}.{image_format}"
        
        # Full path to save file
        file_path = save_dir / filename
        
        # Save image
        with open(file_path, 'wb') as f:
            f.write(image_bytes)
        
        # Return relative path (from backend root)
        relative_path = str(file_path)
        print(f"  [OK] Saved image: {relative_path} ({len(image_bytes)} bytes)", flush=True)
        return relative_path
    
    except Exception as e:
        print(f"  [ERROR] Error saving image: {e}", flush=True)
        return None


def migrate_user_profile_pictures(db, dry_run=False):
    """Migrate user profile pictures from base64 to files"""
    print("\n" + "="*60)
    print("MIGRATING USER PROFILE PICTURES")
    print("="*60)
    
    users_collection = db.users
    
    # Find all users with profile_picture field
    all_users = list(users_collection.find(
        {"profile_picture": {"$exists": True, "$ne": None}},
        {"_id": 1, "email": 1, "profile_picture": 1}
    ))
    
    # Filter for base64-encoded images in Python (more reliable than MongoDB regex)
    users_with_base64 = [
        user for user in all_users 
        if user.get('profile_picture') and is_base64_image(str(user.get('profile_picture', '')))
    ]
    
    print(f"\nFound {len(users_with_base64)} users with base64-encoded profile pictures")
    print(f"(out of {len(all_users)} total users with profile_picture field)")
    
    
    updated_count = 0
    error_count = 0
    
    for user in users_with_base64:
        user_id = user.get('_id')
        profile_picture = user.get('profile_picture', '')
        email = user.get('email', 'unknown')
        
        print(f"\n[User {updated_count + 1}/{len(users_with_base64)}] {email}")
        print(f"  Current: {profile_picture[:50]}...")
        
        # Extract and save image
        image_format, base64_data = extract_image_data(profile_picture)
        
        if not image_format or not base64_data:
            print(f"  [ERROR] Failed to parse image data", flush=True)
            error_count += 1
            continue
        
        # Save image to file
        file_path = save_base64_image(
            base64_data, 
            image_format, 
            PROFILE_PICTURES_DIR, 
            prefix=f"user_{user_id}"
        )
        
        if not file_path:
            error_count += 1
            continue
        
        # Update database
        if not dry_run:
            result = users_collection.update_one(
                {"_id": user_id},
                {"$set": {"profile_picture": file_path}}
            )
            
            if result.modified_count > 0:
                print(f"  [OK] Updated database: {file_path}", flush=True)
                updated_count += 1
            else:
                print(f"  [ERROR] Database update failed", flush=True)
                error_count += 1
        else:
            print(f"  [DRY RUN] Would update to: {file_path}")
            updated_count += 1
    
    print(f"\n{'='*60}")
    print(f"USER PROFILE PICTURES SUMMARY:")
    print(f"  Total found: {len(users_with_base64)}")
    print(f"  Successfully migrated: {updated_count}")
    print(f"  Errors: {error_count}")
    print(f"{'='*60}")
    
    return updated_count, error_count


def migrate_car_pictures(db, dry_run=False):
    """Migrate car pictures from base64 to files"""
    print("\n" + "="*60)
    print("MIGRATING CAR PICTURES")
    print("="*60)
    
    cars_collection = db.cars
    
    # Find all cars with pictures array
    all_cars = list(cars_collection.find(
        {"pictures": {"$exists": True, "$ne": []}},
        {"_id": 1, "brand": 1, "model": 1, "pictures": 1}
    ))
    
    # Filter for cars that have at least one base64-encoded picture
    cars_with_base64 = [
        car for car in all_cars
        if any(is_base64_image(str(pic)) for pic in car.get('pictures', []))
    ]
    
    print(f"\nFound {len(cars_with_base64)} cars with base64-encoded pictures")
    print(f"(out of {len(all_cars)} total cars with pictures field)")
    
    
    updated_count = 0
    error_count = 0
    total_images = 0
    
    for car in cars_with_base64:
        car_id = car.get('_id')
        brand = car.get('brand', 'unknown')
        model = car.get('model', 'unknown')
        pictures = car.get('pictures', [])
        
        print(f"\n[Car {updated_count + 1}/{len(cars_with_base64)}] {brand} {model}")
        print(f"  Pictures array has {len(pictures)} items")
        
        new_pictures = []
        car_has_errors = False
        
        for idx, picture in enumerate(pictures):
            print(f"  Processing picture {idx + 1}/{len(pictures)}...")
            
            if is_base64_image(picture):
                total_images += 1
                print(f"    Base64 image: {picture[:50]}...")
                
                # Extract and save image
                image_format, base64_data = extract_image_data(picture)
                
                if not image_format or not base64_data:
                    print(f"    [ERROR] Failed to parse image data", flush=True)
                    new_pictures.append(picture)  # Keep original on error
                    car_has_errors = True
                    continue
                
                # Save image to file
                file_path = save_base64_image(
                    base64_data,
                    image_format,
                    CAR_PICTURES_DIR,
                    prefix=f"car_{car_id}_{idx}"
                )
                
                if file_path:
                    new_pictures.append(file_path)
                else:
                    new_pictures.append(picture)  # Keep original on error
                    car_has_errors = True
            else:
                # Not base64, keep as-is (already a path or URL)
                print(f"    Keeping existing path: {picture[:50]}")
                new_pictures.append(picture)
        
        # Update database if we processed any base64 images
        if len(new_pictures) > 0 and not dry_run:
            result = cars_collection.update_one(
                {"_id": car_id},
                {"$set": {"pictures": new_pictures}}
            )
            
            if result.modified_count > 0:
                print(f"  [OK] Updated database with {len(new_pictures)} pictures", flush=True)
                updated_count += 1
            else:
                print(f"  [ERROR] Database update failed", flush=True)
                error_count += 1
        elif len(new_pictures) > 0:
            print(f"  [DRY RUN] Would update with {len(new_pictures)} pictures")
            updated_count += 1
        
        if car_has_errors:
            error_count += 1
    
    print(f"\n{'='*60}")
    print(f"CAR PICTURES SUMMARY:")
    print(f"  Total cars found: {len(cars_with_base64)}")
    print(f"  Total base64 images processed: {total_images}")
    print(f"  Successfully migrated: {updated_count}")
    print(f"  Cars with errors: {error_count}")
    print(f"{'='*60}")
    
    return updated_count, error_count


def main():
    parser = argparse.ArgumentParser(description='Migrate base64 images to files')
    parser.add_argument('--dry-run', action='store_true', 
                        help='Show what would be changed without making actual changes')
    args = parser.parse_args()
    
    print("\n" + "="*60)
    print("DATABASE IMAGE MIGRATION SCRIPT")
    print("="*60)
    print(f"Mode: {'DRY RUN (no changes will be made)' if args.dry_run else 'LIVE (changes will be made)'}")
    print(f"MongoDB URI: {MONGODB_URI}")
    print(f"Database: {DATABASE_NAME}")
    print(f"Upload directory: {UPLOAD_DIR}")
    print("="*60)
    
    # Connect to MongoDB
    try:
        client = MongoClient(MONGODB_URI)
        db = client[DATABASE_NAME]
        
        # Test connection
        client.server_info()
        print("\n[OK] Connected to MongoDB successfully", flush=True)
        
        # Debug connection
        print(f"Server version: {client.server_info().get('version')}", flush=True)
        print(f"Available databases: {client.list_database_names()}", flush=True)
        print(f"Using database: {DATABASE_NAME}", flush=True)
        
        if DATABASE_NAME not in client.list_database_names():
            print(f"\n[WARNING] Database '{DATABASE_NAME}' not found in list of databases!", flush=True)
            print("Please check DATABASE_NAME in your .env file.", flush=True)
        
        db = client[DATABASE_NAME]
        print(f"Collections in {DATABASE_NAME}: {db.list_collection_names()}", flush=True)
        
        # Check users count directly
        print(f"Total documents in 'users': {db.users.count_documents({})}", flush=True)
        print(f"Total documents in 'cars': {db.cars.count_documents({})}", flush=True)

    except Exception as e:
        print(f"\n[ERROR] Failed to connect to MongoDB: {e}", flush=True)
        sys.exit(1)
    
    try:
        # Migrate user profile pictures
        user_updated, user_errors = migrate_user_profile_pictures(db, dry_run=args.dry_run)
        
        # Migrate car pictures
        car_updated, car_errors = migrate_car_pictures(db, dry_run=args.dry_run)
        
        # Final summary
        print("\n" + "="*60)
        print("FINAL SUMMARY")
        print("="*60)
        print(f"Users updated: {user_updated}")
        print(f"Cars updated: {car_updated}")
        print(f"Total errors: {user_errors + car_errors}")
        
        if args.dry_run:
            print("\nThis was a DRY RUN. No changes were made to the database.")
            print("Run without --dry-run to apply changes.")
        else:
            print("\n[OK] Migration complete!", flush=True)
        
        print("="*60)
    
    except Exception as e:
        print(f"\n✗ Migration failed: {e}")
        import traceback
        traceback.print_exc()
        sys.exit(1)
    
    finally:
        client.close()


if __name__ == "__main__":
    main()
