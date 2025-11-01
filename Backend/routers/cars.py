import os
from typing import Optional
from fastapi import HTTPException
from database.connection import connect_to_db

client = connect_to_db()
db = client[os.getenv("MONGO_DB", "carrent")]
cars_col = db["cars"]


def get_total_cars_count(seller_id: Optional[str] = None) -> int:
    """
    Get total count of cars.
    If seller_id is provided, only count cars belonging to that seller.
    """
    try:
        query = {}
        if seller_id:
            query["seller_id"] = seller_id
        
        count = cars_col.count_documents(query)
        return count
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Error counting cars: {str(e)}"
        )


def get_available_cars_count(seller_id: Optional[str] = None) -> int:
    """
    Get count of available cars.
    If seller_id is provided, only count available cars belonging to that seller.
    """
    try:
        query = {"is_available": True}
        if seller_id:
            query["seller_id"] = seller_id
        
        count = cars_col.count_documents(query)
        return count
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Error counting available cars: {str(e)}"
        )

