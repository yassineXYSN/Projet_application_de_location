from fastapi import APIRouter, HTTPException, status, Query
from typing import List, Optional
from pydantic import BaseModel, Field
import os
from database.connection import connect_to_db

router = APIRouter(prefix="/models", tags=["models"])

client = connect_to_db()
db = client[os.getenv("MONGO_DB", "carrent")]
models_col = db["models"]


class ModelResponse(BaseModel):
    # Use 'id' as field name but alias to '_id' for JSON serialization
    id: str = Field(alias="_id", serialization_alias="_id")
    name: str
    brand_id: str
    
    class Config:
        populate_by_name = True
        # Ensure _id and brand_id are included in JSON output
        json_schema_extra = {
            "example": {
                "_id": "507f1f77bcf86cd799439011",
                "name": "Camry",
                "brand_id": "507f1f77bcf86cd799439012"
            }
        }


@router.get("")
def get_models(brand_id: Optional[str] = Query(None, description="Filter models by brand ID")):
    """
    Get all car models.
    If brand_id is provided, returns only models for that brand.
    """
    try:
        query = {}
        if brand_id:
            from bson import ObjectId
            try:
                query["brand_id"] = brand_id  # brand_id is stored as string in our collection
            except Exception:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Invalid brand_id format"
                )
        
        models_cursor = models_col.find(query)
        models_list = []
        
        # Convert ObjectId to string and ensure brand_id is a string
        for model_doc in models_cursor:
            # Explicitly construct dictionary with _id and brand_id to ensure they're included in JSON response
            model_dict = {
                "_id": str(model_doc["_id"]),
                "name": model_doc.get("name", ""),
                "brand_id": str(model_doc.get("brand_id", "")) if model_doc.get("brand_id") else ""
            }
            models_list.append(model_dict)
        
        # Sort models alphabetically by name
        models_list.sort(key=lambda x: x.get("name", ""))
        
        return models_list
    except Exception as e:
        if isinstance(e, HTTPException):
            raise e
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error fetching models: {str(e)}"
        )


@router.get("/{model_id}")
def get_model(model_id: str):
    """
    Get a specific model by ID.
    """
    try:
        from bson import ObjectId
        
        model = models_col.find_one({"_id": ObjectId(model_id)})
        
        if not model:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Model not found"
            )
        
        model["_id"] = str(model["_id"])
        return model
    except Exception as e:
        if isinstance(e, HTTPException):
            raise e
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error fetching model: {str(e)}"
        )
