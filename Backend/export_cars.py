import os
from datetime import datetime, timedelta
from dotenv import load_dotenv
from pymongo import MongoClient
from bson import ObjectId
from database.connection import connect_to_db

# Load environment variables
load_dotenv()

# Connect to MongoDB
client = connect_to_db()
db = client[os.getenv("MONGO_DB", "carrent")]

cars_col = db["cars"]
reservations_col = db["reservations"]
categories_col = db["carcategories"]
brands_col = db["brands"]


def get_category_names(category_ids):
    """Get category names from category IDs"""
    if not category_ids:
        return []
    
    category_names = []
    for cat_id in category_ids:
        try:
            category = categories_col.find_one({"_id": ObjectId(cat_id)})
            if category:
                category_names.append(category.get("name", "Unknown"))
        except:
            pass
    return category_names


def get_brand_name(brand_id):
    """Get brand name from brand ID"""
    try:
        brand = brands_col.find_one({"_id": ObjectId(brand_id)})
        if brand:
            return brand.get("name", "Unknown")
    except:
        pass
    return "Unknown"


def get_unavailable_days(car_id, days_ahead=365):
    """
    Get unavailable days for a car based on reservations.
    Returns a list of reserved date ranges as dictionaries with 'from' and 'to' keys.
    """
    # Convert car_id to ObjectId for querying
    try:
        car_obj_id = ObjectId(car_id)
    except Exception as e:
        print(f"Error converting car_id to ObjectId: {e}")
        return []
    
    # First, check what car_id format is used in reservations
    sample_res = list(reservations_col.find({}).limit(5))
    # Try querying with ObjectId
    query_obj = {
        "car_id": car_obj_id,
        "status": {"$in": ["pending", "confirmed"]}
    }
    reservations_obj = list(reservations_col.find(query_obj))
    
    # Try querying with string
    query_str = {
        "car_id": car_id,
        "status": {"$in": ["pending", "confirmed"]}
    }
    reservations_str = list(reservations_col.find(query_str))
    
    # Use whichever query returned results
    reservations = reservations_obj if reservations_obj else reservations_str
    
    # Collect all reservation date ranges
    reservation_ranges = []
    
    for reservation in reservations:
        start_date = reservation.get("start_date")
        end_date = reservation.get("end_date")
        
        
        if start_date and end_date:
            # Convert to date objects if they're datetime objects
            if isinstance(start_date, datetime):
                start_date = start_date.date()
            elif isinstance(start_date, str):
                try:
                    start_date = datetime.fromisoformat(start_date.replace('Z', '+00:00')).date()
                except:
                    continue
            
            if isinstance(end_date, datetime):
                end_date = end_date.date()
            elif isinstance(end_date, str):
                try:
                    end_date = datetime.fromisoformat(end_date.replace('Z', '+00:00')).date()
                except:
                    continue
            
            # Add this reservation range
            reservation_ranges.append({
                "from": start_date.isoformat(),
                "to": end_date.isoformat()
            })
    
    # Sort by start date
    reservation_ranges.sort(key=lambda x: x["from"])
    
    
    return reservation_ranges


def export_cars():
    """Export all cars with the requested format"""
    cars_list = []
    
    # Fetch all cars
    cars = cars_col.find({})
    
    for car in cars:
        # Get brand name
        brand = get_brand_name(car.get("brand", ""))
        
        # Get category names
        category_ids = car.get("category_ids", [])
        if not category_ids and car.get("category_id"):
            category_ids = [car.get("category_id")]
        categories = get_category_names(category_ids)
        
        # Get unavailable days (reserved periods)
        unavailability = get_unavailable_days(str(car["_id"]))
        
        # Create car dictionary
        car_dict = {
            "id": str(car["_id"]),
            "brand": brand,
            "model": car.get("model", "Unknown"),
            "year": car.get("year", 0),
            "color": car.get("color", "Unknown"),
            "fuel_type": car.get("fuel_type", "Unknown"),
            "transmission": car.get("transmission", "Unknown"),
            "price_per_day": car.get("price_per_day", 0.0),
            "unavailability": unavailability,  # List of reserved date ranges
            "fuel_consumption": car.get("fuel_consumption"),
            "horsepower": car.get("horsepower"),
            "torque": car.get("torque"),
            "categories": categories  # List of category names
        }
        
        cars_list.append(car_dict)
    
    return cars_list


if __name__ == "__main__":
    print("Fetching cars from database...\n")
    
    cars = export_cars()
    
    print(f"Found {len(cars)} cars:\n")
    
    # Print the list
    import pprint
    pprint.pprint(cars, width=120, compact=False)
    
    print(f"\n\nTotal cars exported: {len(cars)}")

    import requests


    webhook_url = "https://yassinrchtourou01.app.n8n.cloud/webhook/car-inventory"

    response = requests.post(webhook_url, json=cars)

    print(response.text)
