import os
from typing import Optional
from datetime import datetime, date, timezone, time
from fastapi import HTTPException
from database.connection import connect_to_db
from bson import ObjectId

client = connect_to_db()
db = client[os.getenv("MONGO_DB", "carrent")]
cars_col = db["cars"]
reservations_col = db["reservations"]


def get_total_cars_count(seller_id: Optional[str] = None) -> int:
    """
    Get total count of cars.
    If seller_id is provided, only count cars belonging to that seller.
    """
    try:
        query = {}
        if seller_id:
            # Convert seller_id to ObjectId if it's a string
            try:
                if isinstance(seller_id, str):
                    query["seller_id"] = ObjectId(seller_id)
                else:
                    query["seller_id"] = seller_id
            except Exception:
                query["seller_id"] = seller_id
        
        count = cars_col.count_documents(query)
        return count
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Error counting cars: {str(e)}"
        )


def get_currently_reserved_cars_count(seller_id: Optional[str] = None) -> int:
    """
    Get count of cars that are currently reserved/unavailable.
    A car is considered reserved if it has a confirmed reservation where:
    - start_date <= today (started before or on today)
    - end_date >= today (ends after or on today)
    If seller_id is provided, only count cars belonging to that seller.
    """
    try:
        # Get current date range (start and end of today in UTC)
        # Use naive datetime for comparison since DB dates appear to be naive
        utc_now = datetime.now(timezone.utc)
        today_start = datetime.combine(utc_now.date(), time.min)
        today_end = datetime.combine(utc_now.date(), time.max)
        
        # Build base query for confirmed reservations that are active today
        # Reservation is active if: start_date <= today AND end_date >= today
        base_query = {
            "status": "confirmed",
            "start_date": {"$lte": today_end},
            "end_date": {"$gte": today_start}
        }
        
        # If seller_id is provided, filter by seller's cars
        if seller_id:
            # Get seller's car IDs
            try:
                seller_obj_id = ObjectId(seller_id) if isinstance(seller_id, str) else seller_id
            except Exception:
                seller_obj_id = seller_id
            
            seller_cars = list(cars_col.find({"seller_id": seller_obj_id}, {"_id": 1}))
            seller_car_ids = [str(car["_id"]) for car in seller_cars]
            
            if not seller_car_ids:
                return 0
            
            # Match car_id as either ObjectId or string
            reservation_query = {
                **base_query,
                "$or": [
                    {"car_id": {"$in": [ObjectId(cid) for cid in seller_car_ids]}},
                    {"car_id": {"$in": seller_car_ids}}
                ]
            }
        else:
            reservation_query = base_query
        
        # Get unique car IDs from active reservations
        pipeline = [
            {"$match": reservation_query},
            {
                "$group": {
                    "_id": "$car_id"
                }
            }
        ]
        
        result = list(reservations_col.aggregate(pipeline))
        return len(result)
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Error counting reserved cars: {str(e)}"
        )


def get_available_cars_count(seller_id: Optional[str] = None) -> int:
    """
    Get count of available cars.
    Available cars = Total cars - Currently reserved cars.
    If seller_id is provided, only count cars belonging to that seller.
    """
    try:
        total_cars = get_total_cars_count(seller_id=seller_id)
        reserved_cars = get_currently_reserved_cars_count(seller_id=seller_id)
        available_cars = total_cars - reserved_cars
        # Ensure non-negative
        return max(0, available_cars)
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Error counting available cars: {str(e)}"
        )

