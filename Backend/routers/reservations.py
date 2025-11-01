import os
from datetime import date
from typing import Optional
from fastapi import HTTPException
from database.connection import connect_to_db
from database.models import ReservationStatus
from bson import ObjectId

client = connect_to_db()
db = client[os.getenv("MONGO_DB", "carrent")]
reservations_col = db["reservations"]
cars_col = db["cars"]


def get_active_reservations_count(seller_id: Optional[str] = None) -> int:
    """
    Get count of active reservations (confirmed and pending).
    If seller_id is provided, only count reservations for cars belonging to that seller.
    """
    try:
        # If seller_id is provided, first get all car IDs for this seller
        if seller_id:
            car_ids = [str(doc["_id"]) for doc in cars_col.find(
                {"seller_id": seller_id},
                {"_id": 1}
            )]
            
            if not car_ids:
                return 0
            
            # Count reservations for these cars with active statuses
            query = {
                "car_id": {"$in": car_ids},
                "status": {"$in": [ReservationStatus.confirmed.value, ReservationStatus.pending.value]}
            }
        else:
            # Count all active reservations
            query = {
                "status": {"$in": [ReservationStatus.confirmed.value, ReservationStatus.pending.value]}
            }
        
        count = reservations_col.count_documents(query)
        return count
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Error counting active reservations: {str(e)}"
        )


def get_total_income(seller_id: Optional[str] = None) -> float:
    """
    Get total income from completed reservations.
    If seller_id is provided, only count income from cars belonging to that seller.
    """
    try:
        # If seller_id is provided, first get all car IDs for this seller
        if seller_id:
            car_ids = [str(doc["_id"]) for doc in cars_col.find(
                {"seller_id": seller_id},
                {"_id": 1}
            )]
            
            if not car_ids:
                return 0.0
            
            # Sum total_price from completed reservations for these cars
            pipeline = [
                {
                    "$match": {
                        "car_id": {"$in": car_ids},
                        "status": ReservationStatus.completed.value
                    }
                },
                {
                    "$group": {
                        "_id": None,
                        "total": {"$sum": "$total_price"}
                    }
                }
            ]
        else:
            # Sum all completed reservations
            pipeline = [
                {
                    "$match": {
                        "status": ReservationStatus.completed.value
                    }
                },
                {
                    "$group": {
                        "_id": None,
                        "total": {"$sum": "$total_price"}
                    }
                }
            ]
        
        result = list(reservations_col.aggregate(pipeline))
        total_income = result[0]["total"] if result else 0.0
        return float(total_income)
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Error calculating total income: {str(e)}"
        )

