from fastapi import APIRouter, HTTPException, status
from typing import List
from pydantic import BaseModel, Field
import os
from database.connection import connect_to_db

router = APIRouter(prefix="/brands", tags=["brands"])

client = connect_to_db()
db = client[os.getenv("MONGO_DB", "carrent")]
brands_col = db["brands"]


class BrandResponse(BaseModel):
    # Use 'id' as field name but alias to '_id' for JSON serialization
    id: str = Field(alias="_id", serialization_alias="_id")
    name: str
    country: str
    
    class Config:
        populate_by_name = True
        # Ensure _id is included in JSON output
        json_schema_extra = {
            "example": {
                "_id": "507f1f77bcf86cd799439011",
                "name": "Toyota",
                "country": "Japan"
            }
        }


@router.get("")
def get_brands():
    """
    Get all car brands.
    Returns a list of all available brands.
    """
    try:
        brands_cursor = brands_col.find({})
        brands_list = []
        
        # Convert ObjectId to string and create response objects
        for brand_doc in brands_cursor:
            # Explicitly construct dictionary with _id to ensure it's included in JSON response
            brand_dict = {
                "_id": str(brand_doc["_id"]),
                "name": brand_doc.get("name", ""),
                "country": brand_doc.get("country", "")
            }
            brands_list.append(brand_dict)
        
        # Sort brands alphabetically by name
        brands_list.sort(key=lambda x: x.get("name", ""))
        
        return brands_list
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error fetching brands: {str(e)}"
        )


@router.get("/{brand_id}")
def get_brand(brand_id: str):
    """
    Get a specific brand by ID.
    """
    try:
        from bson import ObjectId
        
        brand = brands_col.find_one({"_id": ObjectId(brand_id)})
        
        if not brand:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Brand not found"
            )
        
        brand["_id"] = str(brand["_id"])
        return brand
    except Exception as e:
        if isinstance(e, HTTPException):
            raise e
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error fetching brand: {str(e)}"
        )
