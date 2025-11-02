from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel
from typing import Optional, List
from datetime import datetime
import os
from jose import JWTError, jwt
from bson import ObjectId

from database.connection import connect_to_db
from database.models import FuelType, Transmission

router = APIRouter(prefix="/cars", tags=["cars"])

auth_scheme = HTTPBearer(auto_error=False)

client = connect_to_db()
db = client[os.getenv("MONGO_DB", "carrent")]
cars_col = db["cars"]
users_col = db["users"]
brands_col = db["brands"]
categories_col = db["carcategories"]

SECRET_KEY = os.getenv("JWT_SECRET")
ALGORITHM = os.getenv("JWT_ALGORITHM")


def _decode_token(token: str) -> dict:
    """Decode and validate JWT token."""
    try:
        data = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        return data
    except JWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token"
        )


def get_current_user_id(credentials: HTTPAuthorizationCredentials | None = Depends(auth_scheme)) -> Optional[str]:
    """Extract user ID from bearer token."""
    if not credentials or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated. Please provide a valid bearer token."
        )
    
    claims = _decode_token(credentials.credentials)
    user_id = claims.get("sub")
    
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token. User ID not found in token."
        )
    
    return user_id


def get_current_user_role(user_id: str) -> Optional[str]:
    """Get user role from database."""
    try:
        user = users_col.find_one({"_id": ObjectId(user_id)}, {"role": 1})
        if user:
            return user.get("role", "customer")
        return None
    except Exception:
        return None


class CarCreateRequest(BaseModel):
    brand: str  # Brand ID
    model: str  # Model ID or model name as string
    category_id: str
    year: int
    color: str
    seller_id: str
    fuel_type: str  # Will be validated
    transmission: str  # Will be validated
    price_per_day: float
    is_available: bool = True  # Default to True (always available by default)
    horsepower: Optional[float] = None
    torque: Optional[float] = None
    fuel_consumption: Optional[float] = None
    purchase_price: Optional[float] = None
    pictures: Optional[List[str]] = []  # Image URLs or base64 strings


class CarResponse(BaseModel):
    _id: str
    brand: str
    model: str
    category_id: str
    year: int
    color: str
    seller_id: str
    fuel_type: str
    transmission: str
    price_per_day: float
    is_available: bool
    pictures: List[str]
    created_at: Optional[str] = None


@router.post("", status_code=status.HTTP_201_CREATED)
def create_car(car_data: CarCreateRequest, user_id: str = Depends(get_current_user_id)):
    """
    Create a new car.
    Only sellers and admins can create cars.
    """
    try:
        # Log received data for debugging
        print(f"[CarRoutes] Received car data: {car_data.model_dump() if hasattr(car_data, 'model_dump') else car_data}")
        # Check user role
        user_role = get_current_user_role(user_id)
        
        if not user_role:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User not found"
            )
        
        # Only sellers and admins can create cars
        if user_role not in ["seller", "admin"]:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied. Only sellers and admins can create cars."
            )
        
        # For sellers, ensure they can only create cars for themselves
        if user_role == "seller" and car_data.seller_id != user_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Sellers can only create cars for themselves."
            )
        
        # Validate fuel_type
        try:
            fuel_type_enum = FuelType(car_data.fuel_type)
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid fuel_type: {car_data.fuel_type}. Must be one of: petrol, diesel, electric, hybrid"
            )
        
        # Validate transmission
        try:
            transmission_enum = Transmission(car_data.transmission)
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid transmission: {car_data.transmission}. Must be one of: manual, automatic"
            )
        
        # Verify brand exists
        try:
            brand_doc = brands_col.find_one({"_id": ObjectId(car_data.brand)})
            if not brand_doc:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Brand with ID {car_data.brand} not found"
                )
        except Exception as e:
            if isinstance(e, HTTPException):
                raise e
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid brand ID format: {str(e)}"
            )
        
        # Verify category exists
        try:
            category_doc = categories_col.find_one({"_id": ObjectId(car_data.category_id)})
            if not category_doc:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Category with ID {car_data.category_id} not found"
                )
        except Exception as e:
            if isinstance(e, HTTPException):
                raise e
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid category ID format: {str(e)}"
            )
        
        # Verify seller exists
        try:
            seller_doc = users_col.find_one({"_id": ObjectId(car_data.seller_id)})
            if not seller_doc:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Seller with ID {car_data.seller_id} not found"
                )
            
            # Verify seller role
            seller_role = seller_doc.get("role")
            if seller_role != "seller":
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"User with ID {car_data.seller_id} is not a seller"
                )
        except Exception as e:
            if isinstance(e, HTTPException):
                raise e
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid seller ID format: {str(e)}"
            )
        
        # Prepare car document
        now = datetime.utcnow()
        car_doc = {
            "brand": car_data.brand,
            "model": car_data.model,  # Store as string (model name or ID)
            "category_id": car_data.category_id,
            "year": car_data.year,
            "color": car_data.color,
            "seller_id": car_data.seller_id,
            "fuel_type": fuel_type_enum.value,
            "transmission": transmission_enum.value,
            "price_per_day": car_data.price_per_day,
            "is_available": car_data.is_available,  # Defaults to True in Pydantic model
            "pictures": car_data.pictures or [],
            "likes": 0,
            "reviews": [],
            "reservations_count": 0,
            "total_income": 0.0,
            "expenses": [],
            "created_at": now,
            "updated_at": now
        }
        
        # Add optional fields if provided (check is not None to allow 0 values)
        if car_data.horsepower is not None:
            car_doc["horsepower"] = car_data.horsepower
        if car_data.torque is not None:
            car_doc["torque"] = car_data.torque
        if car_data.fuel_consumption is not None:
            car_doc["fuel_consumption"] = car_data.fuel_consumption
        if car_data.purchase_price is not None:
            car_doc["purchase_price"] = car_data.purchase_price
        
        # Log car document for debugging (excluding base64 pictures)
        car_doc_log = {k: v for k, v in car_doc.items() if k != "pictures" or len(v) == 0}
        if "pictures" in car_doc:
            car_doc_log["pictures"] = f"[{len(car_doc['pictures'])} image(s)]"
        print(f"[CarRoutes] Creating car with data: {car_doc_log}")
        
        # Insert car into database
        result = cars_col.insert_one(car_doc)
        
        if not result.inserted_id:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to create car. Please try again."
            )
        
        # Fetch created car
        created_car = cars_col.find_one({"_id": result.inserted_id})
        if not created_car:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to retrieve created car. Please try again."
            )
        
        # Format response - ensure all required fields are present
        created_car["_id"] = str(created_car["_id"])
        
        # Convert created_at to ISO string if present
        if created_car.get("created_at"):
            created_car["created_at"] = created_car["created_at"].isoformat() if hasattr(created_car["created_at"], "isoformat") else str(created_car["created_at"])
        
        # Ensure pictures is a list (not None)
        if not created_car.get("pictures"):
            created_car["pictures"] = []
        
        # Create response dictionary with only the fields expected by CarResponse
        response_data = {
            "_id": created_car["_id"],
            "brand": created_car.get("brand", ""),
            "model": created_car.get("model", ""),
            "category_id": created_car.get("category_id", ""),
            "year": created_car.get("year", 0),
            "color": created_car.get("color", ""),
            "seller_id": created_car.get("seller_id", ""),
            "fuel_type": created_car.get("fuel_type", ""),
            "transmission": created_car.get("transmission", ""),
            "price_per_day": created_car.get("price_per_day", 0.0),
            "is_available": created_car.get("is_available", True),
            "pictures": created_car.get("pictures", []),
            "created_at": created_car.get("created_at")
        }
        
        return response_data
    
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"An error occurred while creating the car: {str(e)}"
        )

