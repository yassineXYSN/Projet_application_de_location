"""
Script to populate the database with categories, brands, and models.
Usage: python populate_data.py [--clear]
Options:
    --clear: Clear existing data before inserting
"""
import os
import sys
from bson import ObjectId
from datetime import datetime
from dotenv import load_dotenv
from database.connection import connect_to_db

# Load environment variables
load_dotenv()

# Database connection
client = connect_to_db()
db_name = os.getenv("MONGO_DB", "carrent")
db = client[db_name]

# Collections
categories_col = db["carcategories"]
brands_col = db["brands"]
models_col = db["models"]  # If you have a separate models collection
use_models_collection = True  # Set to False if you don't want to use models collection


def clear_existing_data():
    """Clear existing categories, brands, and models"""
    print("🗑️  Clearing existing data...")
    categories_col.delete_many({})
    brands_col.delete_many({})
    if use_models_collection and models_col is not None:
        models_col.delete_many({})
    print("✅ Existing data cleared")
    
    # Verify deletion
    brands_count = brands_col.count_documents({})
    models_count = models_col.count_documents({}) if use_models_collection and models_col is not None else 0
    if brands_count > 0 or models_count > 0:
        print(f"   ⚠️  Warning: {brands_count} brands and {models_count} models still exist")
    else:
        print("   ✅ All data successfully cleared")


def insert_categories():
    """Insert car categories"""
    categories = [
        {
            "name": "Economy",
            "description": "Affordable and fuel-efficient vehicles perfect for city driving",
            "created_at": datetime.now(),
            "updated_at": datetime.now()
        },
        {
            "name": "Compact",
            "description": "Small to medium-sized vehicles with good fuel economy",
            "created_at": datetime.now(),
            "updated_at": datetime.now()
        },
        {
            "name": "Mid-size",
            "description": "Comfortable sedans and SUVs with ample interior space",
            "created_at": datetime.now(),
            "updated_at": datetime.now()
        },
        {
            "name": "Full-size",
            "description": "Larger vehicles with maximum comfort and space",
            "created_at": datetime.now(),
            "updated_at": datetime.now()
        },
        {
            "name": "Luxury",
            "description": "Premium vehicles with high-end features and amenities",
            "created_at": datetime.now(),
            "updated_at": datetime.now()
        },
        {
            "name": "SUV",
            "description": "Sport Utility Vehicles ideal for families and outdoor adventures",
            "created_at": datetime.now(),
            "updated_at": datetime.now()
        },
        {
            "name": "Van/Minivan",
            "description": "Large vehicles perfect for group travel and cargo",
            "created_at": datetime.now(),
            "updated_at": datetime.now()
        },
        {
            "name": "Sports",
            "description": "High-performance vehicles for sporty driving experience",
            "created_at": datetime.now(),
            "updated_at": datetime.now()
        },
        {
            "name": "Convertible",
            "description": "Open-top vehicles for a fun driving experience",
            "created_at": datetime.now(),
            "updated_at": datetime.now()
        },
        {
            "name": "Electric",
            "description": "Environmentally friendly electric and hybrid vehicles",
            "created_at": datetime.now(),
            "updated_at": datetime.now()
        }
    ]
    
    print("📦 Inserting categories...")
    inserted = categories_col.insert_many(categories)
    print(f"✅ Inserted {len(inserted.inserted_ids)} categories")
    return {cat["name"]: str(inserted.inserted_ids[i]) for i, cat in enumerate(categories)}


def insert_brands():
    """Insert car brands"""
    brands = [
        {"name": "Toyota", "country": "Japan"},
        {"name": "BMW", "country": "Germany"},
        {"name": "Mercedes-Benz", "country": "Germany"},
        {"name": "Audi", "country": "Germany"},
        {"name": "Volkswagen", "country": "Germany"},
        {"name": "Ford", "country": "United States"},
        {"name": "Chevrolet", "country": "United States"},
        {"name": "Honda", "country": "Japan"},
        {"name": "Nissan", "country": "Japan"},
        {"name": "Hyundai", "country": "South Korea"},
        {"name": "Kia", "country": "South Korea"},
        {"name": "Peugeot", "country": "France"},
        {"name": "Renault", "country": "France"},
        {"name": "SEAT", "country": "Spain"},
        {"name": "Škoda", "country": "Czech Republic"},
        {"name": "Opel", "country": "Germany"},
        {"name": "Fiat", "country": "Italy"},
        {"name": "Mazda", "country": "Japan"},
        {"name": "Subaru", "country": "Japan"},
        {"name": "Volvo", "country": "Sweden"},
        {"name": "Porsche", "country": "Germany"},
        {"name": "Tesla", "country": "United States"},
        {"name": "Jaguar", "country": "United Kingdom"},
        {"name": "Land Rover", "country": "United Kingdom"},
        {"name": "Jeep", "country": "United States"}
    ]
    
    print("🚗 Inserting brands...")
    
    # Check for existing brands and build brand_map
    brand_map = {}
    for brand in brands:
        existing = brands_col.find_one({"name": brand["name"]})
        if existing:
            # Brand already exists, use its ID
            brand_map[brand["name"]] = str(existing["_id"])
            print(f"   ⚠️  Brand '{brand['name']}' already exists, using existing ID: {brand_map[brand['name']]}")
        else:
            # Brand doesn't exist, insert it
            result = brands_col.insert_one(brand)
            if result.inserted_id:
                brand_map[brand["name"]] = str(result.inserted_id)
                print(f"   ✅ Inserted brand '{brand['name']}' with ID: {brand_map[brand['name']]}")
    
    print(f"✅ Processed {len(brand_map)} brands")
    return brand_map


def insert_models(brand_map):
    """Insert car models associated with brands"""
    # Map brand names to their IDs
    toyota_id = brand_map.get("Toyota")
    bmw_id = brand_map.get("BMW")
    mercedes_id = brand_map.get("Mercedes-Benz")
    audi_id = brand_map.get("Audi")
    volkswagen_id = brand_map.get("Volkswagen")
    ford_id = brand_map.get("Ford")
    chevrolet_id = brand_map.get("Chevrolet")
    honda_id = brand_map.get("Honda")
    nissan_id = brand_map.get("Nissan")
    hyundai_id = brand_map.get("Hyundai")
    kia_id = brand_map.get("Kia")
    peugeot_id = brand_map.get("Peugeot")
    renault_id = brand_map.get("Renault")
    
    models = []
    
    # Toyota Models
    if toyota_id:
        models.extend([
            {"name": "Camry", "brand_id": toyota_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "Corolla", "brand_id": toyota_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "RAV4", "brand_id": toyota_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "Highlander", "brand_id": toyota_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "Prius", "brand_id": toyota_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "Land Cruiser", "brand_id": toyota_id, "created_at": datetime.now(), "updated_at": datetime.now()},
        ])
    
    # BMW Models
    if bmw_id:
        models.extend([
            {"name": "X5", "brand_id": bmw_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "X3", "brand_id": bmw_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "Series 3", "brand_id": bmw_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "Series 5", "brand_id": bmw_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "Series 7", "brand_id": bmw_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "X1", "brand_id": bmw_id, "created_at": datetime.now(), "updated_at": datetime.now()},
        ])
    
    # Mercedes-Benz Models
    if mercedes_id:
        models.extend([
            {"name": "C-Class", "brand_id": mercedes_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "E-Class", "brand_id": mercedes_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "S-Class", "brand_id": mercedes_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "GLC", "brand_id": mercedes_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "GLE", "brand_id": mercedes_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "A-Class", "brand_id": mercedes_id, "created_at": datetime.now(), "updated_at": datetime.now()},
        ])
    
    # Audi Models
    if audi_id:
        models.extend([
            {"name": "A3", "brand_id": audi_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "A4", "brand_id": audi_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "A6", "brand_id": audi_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "Q5", "brand_id": audi_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "Q7", "brand_id": audi_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "A5", "brand_id": audi_id, "created_at": datetime.now(), "updated_at": datetime.now()},
        ])
    
    # Volkswagen Models
    if volkswagen_id:
        models.extend([
            {"name": "Golf", "brand_id": volkswagen_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "Passat", "brand_id": volkswagen_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "Tiguan", "brand_id": volkswagen_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "Polo", "brand_id": volkswagen_id, "created_at": datetime.now(), "updated_at": datetime.now()},
        ])
    
    # Ford Models
    if ford_id:
        models.extend([
            {"name": "Fiesta", "brand_id": ford_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "Focus", "brand_id": ford_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "Mustang", "brand_id": ford_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "Explorer", "brand_id": ford_id, "created_at": datetime.now(), "updated_at": datetime.now()},
        ])
    
    # Honda Models
    if honda_id:
        models.extend([
            {"name": "Civic", "brand_id": honda_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "Accord", "brand_id": honda_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "CR-V", "brand_id": honda_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "HR-V", "brand_id": honda_id, "created_at": datetime.now(), "updated_at": datetime.now()},
        ])
    
    # Nissan Models
    if nissan_id:
        models.extend([
            {"name": "Altima", "brand_id": nissan_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "Sentra", "brand_id": nissan_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "Rogue", "brand_id": nissan_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "Pathfinder", "brand_id": nissan_id, "created_at": datetime.now(), "updated_at": datetime.now()},
        ])
    
    # Hyundai Models
    if hyundai_id:
        models.extend([
            {"name": "Elantra", "brand_id": hyundai_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "Sonata", "brand_id": hyundai_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "Tucson", "brand_id": hyundai_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "Santa Fe", "brand_id": hyundai_id, "created_at": datetime.now(), "updated_at": datetime.now()},
        ])
    
    # Kia Models
    if kia_id:
        models.extend([
            {"name": "Optima", "brand_id": kia_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "Sorento", "brand_id": kia_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "Sportage", "brand_id": kia_id, "created_at": datetime.now(), "updated_at": datetime.now()},
        ])
    
    # Peugeot Models
    if peugeot_id:
        models.extend([
            {"name": "208", "brand_id": peugeot_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "308", "brand_id": peugeot_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "3008", "brand_id": peugeot_id, "created_at": datetime.now(), "updated_at": datetime.now()},
        ])
    
    # Renault Models
    if renault_id:
        models.extend([
            {"name": "Clio", "brand_id": renault_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "Megane", "brand_id": renault_id, "created_at": datetime.now(), "updated_at": datetime.now()},
            {"name": "Kadjar", "brand_id": renault_id, "created_at": datetime.now(), "updated_at": datetime.now()},
        ])
    
    if models and use_models_collection:
        print("🚙 Inserting models...")
        
        # Verify brand_map has valid IDs by checking the database
        print("   🔍 Verifying brand IDs...")
        verified_models = []
        for model in models:
            brand_name = None
            # Find which brand this model belongs to
            for name, brand_id in brand_map.items():
                if model["brand_id"] == brand_id:
                    brand_name = name
                    break
            
            # Verify the brand_id exists in the database
            try:
                brand_doc = brands_col.find_one({"_id": ObjectId(model["brand_id"])})
                if brand_doc:
                    verified_models.append(model)
                    print(f"   ✅ Model '{model['name']}' -> Brand ID {model['brand_id']} ({brand_name or 'Unknown'}) is valid")
                else:
                    print(f"   ❌ Model '{model['name']}' -> Brand ID {model['brand_id']} NOT FOUND in database! Skipping...")
            except Exception as e:
                print(f"   ❌ Error verifying model '{model['name']}': {e}")
        
        if not verified_models:
            print("   ⚠️  No valid models to insert (all brand_ids are invalid)")
            return
        
        try:
            # Check if models collection exists and has documents
            existing_count = models_col.count_documents({})
            if existing_count > 0:
                print(f"   ⚠️  Models collection already has {existing_count} documents")
                # Only prompt if not in clear mode (which would have cleared it)
                if "--clear" not in sys.argv and "-c" not in sys.argv:
                    try:
                        response = input("   Do you want to add more models? (y/n): ").strip().lower()
                        if response != 'y':
                            print("   ⏭️  Skipping models insertion")
                            return
                    except (EOFError, KeyboardInterrupt):
                        # Handle non-interactive mode
                        print("   ⏭️  Skipping models insertion (non-interactive mode)")
                        return
            
            inserted = models_col.insert_many(verified_models)
            print(f"✅ Inserted {len(inserted.inserted_ids)} models")
            
            # Verify insertion by checking brand_id matches
            print("   🔍 Verifying inserted models...")
            for inserted_id, model in zip(inserted.inserted_ids, verified_models):
                inserted_model = models_col.find_one({"_id": inserted_id})
                if inserted_model:
                    brand_exists = brands_col.find_one({"_id": ObjectId(inserted_model["brand_id"])})
                    if brand_exists:
                        print(f"   ✅ Model '{inserted_model['name']}' correctly references brand '{brand_exists.get('name', 'Unknown')}'")
                    else:
                        print(f"   ❌ Model '{inserted_model['name']}' has invalid brand_id: {inserted_model['brand_id']}")
        except Exception as e:
            print(f"⚠️  Could not insert models into separate collection: {e}")
            import traceback
            traceback.print_exc()
            print("   Note: Models are typically stored as strings in the Car document")
            print("   You can still use model names directly when creating cars")
    else:
        print("⚠️  No models to insert")


def main():
    """Main function to populate the database"""
    clear_flag = "--clear" in sys.argv or "-c" in sys.argv
    
    print("=" * 60)
    print("📊 POPULATING DATABASE WITH CATEGORIES, BRANDS, AND MODELS")
    print("=" * 60)
    print()
    
    try:
        # Clear existing data if requested
        if clear_flag:
            clear_existing_data()
            print()
        
        # Insert categories
        category_map = insert_categories()
        print()
        
        # Insert brands
        brand_map = insert_brands()
        print()
        
        # Insert models (if you have a separate models collection)
        insert_models(brand_map)
        print()
        
        # Summary
        print("=" * 60)
        print("✅ DATABASE POPULATION COMPLETE!")
        print("=" * 60)
        print(f"📦 Categories: {categories_col.count_documents({})}")
        print(f"🚗 Brands: {brands_col.count_documents({})}")
        if use_models_collection and models_col is not None:
            print(f"🚙 Models: {models_col.count_documents({})}")
        print()
        print("💡 Tip: Use --clear flag to clear existing data before inserting")
        print()
        
    except Exception as e:
        print(f"❌ Error: {e}")
        import traceback
        traceback.print_exc()
        sys.exit(1)
    finally:
        client.close()


if __name__ == "__main__":
    main()

