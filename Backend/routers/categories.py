from fastapi import APIRouter, HTTPException, status
from typing import List
from pydantic import BaseModel, Field
import os
from database.connection import connect_to_db

router = APIRouter(prefix="/categories", tags=["categories"])

client = connect_to_db()
db = client[os.getenv("MONGO_DB", "carrent")]
categories_col = db["carcategories"]


class CategoryResponse(BaseModel):
    # Use 'id' as field name but alias to '_id' for JSON serialization
    id: str = Field(alias="_id", serialization_alias="_id")
    name: str
    description: str
    
    class Config:
        populate_by_name = True


@router.get("")
def get_categories():
    """
    Get all car categories.
    Returns a list of all available categories.
    """
    try:
        categories_cursor = categories_col.find({})
        categories_list = []
        
        # Convert ObjectId to string and create response dictionaries
        for category_doc in categories_cursor:
            # Explicitly construct dictionary with _id to ensure it's included in JSON response
            category_dict = {
                "_id": str(category_doc["_id"]),
                "name": category_doc.get("name", ""),
                "description": category_doc.get("description", "")
            }
            categories_list.append(category_dict)
        
        # Sort categories alphabetically by name
        categories_list.sort(key=lambda x: x.get("name", ""))
        
        return categories_list
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error fetching categories: {str(e)}"
        )


@router.get("/{category_id}")
def get_category(category_id: str):
    """
    Get a specific category by ID.
    """
    try:
        from bson import ObjectId
        
        category = categories_col.find_one({"_id": ObjectId(category_id)})
        
        if not category:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Category not found"
            )
        
        category["_id"] = str(category["_id"])
        return category
    except Exception as e:
        if isinstance(e, HTTPException):
            raise e
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error fetching category: {str(e)}"
        )
