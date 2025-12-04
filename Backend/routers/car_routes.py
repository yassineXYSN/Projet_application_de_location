from fastapi import APIRouter, Depends, HTTPException, status, Query, Body
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel
from typing import Optional, List
from datetime import datetime
from collections import Counter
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
    category_ids: List[str]  # List of category IDs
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


class CarDetailResponse(CarResponse):
    """Extended car response with all optional fields"""
    horsepower: Optional[float] = None
    torque: Optional[float] = None
    fuel_consumption: Optional[float] = None
    purchase_price: Optional[float] = None
    likes: Optional[int] = 0
    reviews: List[dict] = []
    reservations_count: Optional[int] = 0
    total_income: Optional[float] = 0.0
    expenses: List[dict] = []
    updated_at: Optional[str] = None


class AvailabilityUpdate(BaseModel):
    is_available: bool

class PicturesOrderUpdate(BaseModel):
    pictures: List[str]


@router.get("/seller")
def get_seller_cars(user_id: str = Depends(get_current_user_id)):
    """
    Get all cars for the authenticated seller.
    Protected endpoint - requires authentication.
    """
    try:
        # Build query for cars belonging to this seller
        query = {"seller_id": ObjectId(user_id)}
        
        # Fetch cars
        cars_cursor = cars_col.find(query)
        cars_list = []
        
        # Convert ObjectId to string and create response dictionaries with populated brand and category names
        for car_doc in cars_cursor:
            # Fetch brand name
            brand_name = car_doc.get("brand", "")
            try:
                brand_id = car_doc.get("brand")
                if brand_id:
                    brand_doc = brands_col.find_one({"_id": ObjectId(brand_id)})
                    if brand_doc:
                        brand_name = brand_doc.get("name", brand_id)
            except:
                pass  # Keep original brand value if lookup fails
            
            # Fetch category names (support both single category_id and multiple category_ids)
            category_names = []
            category_ids_list = []
            
            # Check for new category_ids array first
            category_ids = car_doc.get("category_ids", [])
            if category_ids:
                for cat_id in category_ids:
                    try:
                        category_doc = categories_col.find_one({"_id": ObjectId(cat_id)})
                        if category_doc:
                            category_names.append(category_doc.get("name", str(cat_id)))
                            category_ids_list.append(str(cat_id))
                    except:
                        category_ids_list.append(str(cat_id))
            else:
                # Fallback to old category_id for backward compatibility
                category_id = car_doc.get("category_id")
                if category_id:
                    try:
                        category_doc = categories_col.find_one({"_id": ObjectId(category_id)})
                        if category_doc:
                            category_names.append(category_doc.get("name", str(category_id)))
                            category_ids_list.append(str(category_id))
                    except:
                        category_ids_list.append(str(category_id))
            
            # Use first category name for backward compatibility, or join if multiple
            category_name = ", ".join(category_names) if category_names else (category_names[0] if category_names else "")
            
            # Resolve seller display name and profile picture
            seller_display_name = car_doc.get("seller_id", "")
            seller_profile_picture = None
            try:
                seller_id = car_doc.get("seller_id")
                if seller_id:
                    seller_doc = users_col.find_one({"_id": ObjectId(seller_id)})
                    if seller_doc:
                        role = seller_doc.get("role")
                        if role == "seller" and seller_doc.get("company_name"):
                            seller_display_name = seller_doc.get("company_name")
                        else:
                            email = seller_doc.get("email", "")
                            seller_display_name = email.split("@")[0] if email else str(seller_id)
                        seller_profile_picture = seller_doc.get("profile_picture")
            except:
                pass

            car_dict = {
                "_id": str(car_doc["_id"]),
                "brand": brand_name,
                "model": car_doc.get("model", ""),
                "category": category_name,  # Return category name(s) - comma-separated if multiple
                "category_id": category_ids_list[0] if category_ids_list else str(car_doc.get("category_id", "")),  # Keep first ID for backward compatibility
                "category_ids": category_ids_list,  # Return all category IDs
                "year": car_doc.get("year", 0),
                "color": car_doc.get("color", ""),
                "seller_id": str(car_doc.get("seller_id", "")),
                "seller_name": seller_display_name,
                "seller_profile_picture": seller_profile_picture,
                "fuel_type": car_doc.get("fuel_type", ""),
                "transmission": car_doc.get("transmission", ""),
                "price_per_day": car_doc.get("price_per_day", 0.0),
                "is_available": car_doc.get("is_available", True),
                "pictures": car_doc.get("pictures", []),
                "created_at": car_doc.get("created_at").isoformat() if car_doc.get("created_at") else None
            }
            
            # Add optional fields if present
            if car_doc.get("horsepower") is not None:
                car_dict["horsepower"] = car_doc["horsepower"]
            if car_doc.get("torque") is not None:
                car_dict["torque"] = car_doc["torque"]
            if car_doc.get("fuel_consumption") is not None:
                car_dict["fuel_consumption"] = car_doc["fuel_consumption"]
            if car_doc.get("purchase_price") is not None:
                car_dict["purchase_price"] = car_doc["purchase_price"]
            
            cars_list.append(car_dict)
        
        return cars_list
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error fetching cars: {str(e)}"
        )


@router.get("")
def get_cars(
    limit: Optional[int] = Query(None, description="Limit number of results"),
    offset: Optional[int] = Query(None, description="Offset for pagination"),
    is_available: Optional[bool] = Query(None, description="Filter by availability")
):
    """
    Get all cars.
    Public endpoint - no authentication required for browsing.
    """
    try:
        # Build query
        query = {}
        if is_available is not None:
            query["is_available"] = is_available
        
        # Fetch cars
        cars_cursor = cars_col.find(query)
        cars_list = []
        
        # Convert ObjectId to string and create response dictionaries with populated brand and category names
        for car_doc in cars_cursor:
            # Safely fetch brand name
            brand_name = ""
            brand_id = car_doc.get("brand")
            if brand_id:
                try:
                    brand_doc = brands_col.find_one({"_id": ObjectId(brand_id)})
                    if brand_doc and brand_doc.get("name"):
                        brand_name = brand_doc["name"]
                    else:
                        brand_name = str(brand_id)
                except Exception:
                    brand_name = str(brand_id)

            # Safely fetch category names (support both single category_id and multiple category_ids)
            category_names = []
            category_ids_list = []
            
            # Check for new category_ids array first
            category_ids = car_doc.get("category_ids", [])
            if category_ids:
                for cat_id in category_ids:
                    try:
                        category_doc = categories_col.find_one({"_id": ObjectId(cat_id)})
                        if category_doc and category_doc.get("name"):
                            category_names.append(category_doc["name"])
                            category_ids_list.append(str(cat_id))
                    except Exception:
                        category_ids_list.append(str(cat_id))
            else:
                # Fallback to old category_id for backward compatibility
                category_id = car_doc.get("category_id")
                if category_id:
                    try:
                        category_doc = categories_col.find_one({"_id": ObjectId(category_id)})
                        if category_doc and category_doc.get("name"):
                            category_names.append(category_doc["name"])
                            category_ids_list.append(str(category_id))
                    except Exception:
                        category_ids_list.append(str(category_id))
            
            # Use first category name for backward compatibility, or join if multiple
            category_name = ", ".join(category_names) if category_names else (category_names[0] if category_names else "")

            # Safely resolve seller display name and profile picture
            seller_display_name = ""
            seller_profile_picture = None
            seller_id = car_doc.get("seller_id")
            if seller_id:
                try:
                    seller_doc = users_col.find_one({"_id": ObjectId(seller_id)})
                    if seller_doc:
                        role = seller_doc.get("role")
                        if role == "seller" and seller_doc.get("company_name"):
                            seller_display_name = seller_doc.get("company_name")
                        else:
                            email = seller_doc.get("email", "")
                            seller_display_name = email.split("@")[0] if email else str(seller_id)
                        seller_profile_picture = seller_doc.get("profile_picture")
                    else:
                        seller_display_name = str(seller_id)
                except Exception:
                    seller_display_name = str(seller_id)

            car_dict = {
                "_id": str(car_doc["_id"]),
                "brand": brand_name,
                "model": car_doc.get("model", ""),
                "category": category_name,  # Return category name(s) - comma-separated if multiple
                "category_id": category_ids_list[0] if category_ids_list else str(car_doc.get("category_id", "")),  # Keep first ID for backward compatibility
                "category_ids": category_ids_list,  # Return all category IDs
                "year": car_doc.get("year", 0),
                "color": car_doc.get("color", ""),
                "seller_id": str(car_doc.get("seller_id", "")),
                "seller_name": seller_display_name,
                "seller_profile_picture": seller_profile_picture,
                "fuel_type": car_doc.get("fuel_type", ""),
                "transmission": car_doc.get("transmission", ""),
                "price_per_day": car_doc.get("price_per_day", 0.0),
                "is_available": car_doc.get("is_available", True),
                "pictures": car_doc.get("pictures", []),
                "created_at": car_doc.get("created_at").isoformat() if car_doc.get("created_at") else None
            }
            
            # Add optional fields if present
            if car_doc.get("horsepower") is not None:
                car_dict["horsepower"] = car_doc["horsepower"]
            if car_doc.get("torque") is not None:
                car_dict["torque"] = car_doc["torque"]
            if car_doc.get("fuel_consumption") is not None:
                car_dict["fuel_consumption"] = car_doc["fuel_consumption"]
            if car_doc.get("purchase_price") is not None:
                car_dict["purchase_price"] = car_doc["purchase_price"]
            
            cars_list.append(car_dict)
        
        # Apply pagination if specified
        if offset is not None:
            cars_list = cars_list[offset:]
        if limit is not None:
            cars_list = cars_list[:limit]
        
        return cars_list
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error fetching cars: {str(e)}"
        )


@router.get("/{car_id}")
def get_car(car_id: str):
    """
    Get a specific car by ID.
    Public endpoint - no authentication required for browsing.
    """
    try:
        # Validate and fetch car
        car_doc = cars_col.find_one({"_id": ObjectId(car_id)})
        
        if not car_doc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Car not found"
            )
        
        # Fetch brand name
        brand_name = ""
        brand_id = car_doc.get("brand")
        if brand_id:
            try:
                brand_doc = brands_col.find_one({"_id": ObjectId(brand_id)})
                if brand_doc and brand_doc.get("name"):
                    brand_name = brand_doc["name"]
                else:
                    brand_name = str(brand_id)
            except Exception:
                brand_name = str(brand_id)
        
        # Fetch category names (support both single category_id and multiple category_ids)
        category_names = []
        category_ids_list = []
        
        # Check for new category_ids array first
        category_ids = car_doc.get("category_ids", [])
        if category_ids:
            for cat_id in category_ids:
                try:
                    category_doc = categories_col.find_one({"_id": ObjectId(cat_id)})
                    if category_doc and category_doc.get("name"):
                        category_names.append(category_doc["name"])
                        category_ids_list.append(str(cat_id))
                    else:
                        category_ids_list.append(str(cat_id))
                except Exception:
                    category_ids_list.append(str(cat_id))
        else:
            # Fallback to old category_id for backward compatibility
            category_id = car_doc.get("category_id")
            if category_id:
                try:
                    category_doc = categories_col.find_one({"_id": ObjectId(category_id)})
                    if category_doc and category_doc.get("name"):
                        category_names.append(category_doc["name"])
                        category_ids_list.append(str(category_id))
                    else:
                        category_ids_list.append(str(category_id))
                except Exception:
                    category_ids_list.append(str(category_id))
        
        # Use first category name for backward compatibility, or join if multiple
        category_name = ", ".join(category_names) if category_names else (category_names[0] if category_names else "")
        
        # Resolve seller display name and profile picture
        seller_display_name = ""
        seller_profile_picture = None
        seller_id = car_doc.get("seller_id")
        if seller_id:
            try:
                seller_doc = users_col.find_one({"_id": ObjectId(seller_id)})
                if seller_doc:
                    role = seller_doc.get("role")
                    if role == "seller" and seller_doc.get("company_name"):
                        seller_display_name = seller_doc.get("company_name")
                    else:
                        email = seller_doc.get("email", "")
                        seller_display_name = email.split("@")[0] if email else str(seller_id)
                    seller_profile_picture = seller_doc.get("profile_picture")
                else:
                    seller_display_name = str(seller_id)
            except Exception:
                seller_display_name = str(seller_id)

        car_dict = {
            "_id": str(car_doc["_id"]),
            "brand": brand_name,
            "model": car_doc.get("model", ""),
            "category": category_name,  # Return category name(s) - comma-separated if multiple
            "category_id": category_ids_list[0] if category_ids_list else str(car_doc.get("category_id", "")),  # Keep first ID for backward compatibility
            "category_ids": category_ids_list,  # Return all category IDs
            "year": car_doc.get("year", 0),
            "color": car_doc.get("color", ""),
            "seller_id": str(car_doc.get("seller_id", "")),
            "seller_name": seller_display_name,
            "seller_profile_picture": seller_profile_picture,
            "fuel_type": car_doc.get("fuel_type", ""),
            "transmission": car_doc.get("transmission", ""),
            "price_per_day": car_doc.get("price_per_day", 0.0),
            "is_available": car_doc.get("is_available", True),
            "pictures": car_doc.get("pictures", []),
            "created_at": car_doc.get("created_at").isoformat() if car_doc.get("created_at") else None,
            "updated_at": car_doc.get("updated_at").isoformat() if car_doc.get("updated_at") else None
        }
        
        # Add optional fields if present
        if car_doc.get("horsepower") is not None:
            car_dict["horsepower"] = car_doc["horsepower"]
        if car_doc.get("torque") is not None:
            car_dict["torque"] = car_doc["torque"]
        if car_doc.get("fuel_consumption") is not None:
            car_dict["fuel_consumption"] = car_doc["fuel_consumption"]
        if car_doc.get("purchase_price") is not None:
            car_dict["purchase_price"] = car_doc["purchase_price"]
        if car_doc.get("likes") is not None:
            car_dict["likes"] = car_doc["likes"]
        
        # Manually process reviews to convert ObjectIds and datetimes
        if car_doc.get("reviews") is not None:
            reviews_list = []
            for review in car_doc["reviews"]:
                if 'user_id' in review and isinstance(review['user_id'], ObjectId):
                    review['user_id'] = str(review['user_id'])
                if 'created_at' in review and isinstance(review['created_at'], datetime):
                    review['created_at'] = review['created_at'].isoformat()
                reviews_list.append(review)
            car_dict["reviews"] = reviews_list
        else:
            car_dict["reviews"] = []

        if car_doc.get("reservations_count") is not None:
            car_dict["reservations_count"] = car_doc["reservations_count"]
        if car_doc.get("total_income") is not None:
            car_dict["total_income"] = car_doc["total_income"]

        # Manually process expenses to convert datetimes
        if car_doc.get("expenses") is not None:
            expenses_list = []
            for expense in car_doc["expenses"]:
                if 'date' in expense and isinstance(expense['date'], datetime):
                    expense['date'] = expense['date'].isoformat()
                expenses_list.append(expense)
            car_dict["expenses"] = expenses_list
        else:
            car_dict["expenses"] = []
        
        return car_dict
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error fetching car: {str(e)}"
        )


@router.post("", status_code=status.HTTP_201_CREATED)
def create_car(car_data: CarCreateRequest, user_id: str = Depends(get_current_user_id)):
    """
    Create a new car.
    Only sellers and admins can create cars.
    """
    try:
        # Log received data for debugging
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
        
        # Verify all categories exist
        if not car_data.category_ids or len(car_data.category_ids) == 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="At least one category must be selected"
            )
        
        category_object_ids = []
        for category_id in car_data.category_ids:
            try:
                category_obj_id = ObjectId(category_id)
                category_doc = categories_col.find_one({"_id": category_obj_id})
                if not category_doc:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail=f"Category with ID {category_id} not found"
                    )
                category_object_ids.append(category_obj_id)
            except Exception as e:
                if isinstance(e, HTTPException):
                    raise e
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Invalid category ID format: {category_id} - {str(e)}"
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
            "brand": ObjectId(car_data.brand),
            "model": car_data.model,  # Store as string (model name or ID)
            "category_ids": category_object_ids,  # Store as array of ObjectIds
            "year": car_data.year,
            "color": car_data.color,
            "seller_id": ObjectId(car_data.seller_id),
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
        # Handle both category_id (old) and category_ids (new) for backward compatibility
        category_ids = created_car.get("category_ids", [])
        if not category_ids and created_car.get("category_id"):
            # Legacy support: if category_id exists but category_ids doesn't, convert it
            category_ids = [created_car.get("category_id")]
        
        response_data = {
            "_id": str(created_car["_id"]),
            "brand": str(created_car.get("brand")),
            "model": created_car.get("model", ""),
            "category_ids": [str(cat_id) for cat_id in category_ids] if category_ids else [],
            "category_id": str(category_ids[0]) if category_ids else "",  # Keep for backward compatibility
            "year": created_car.get("year", 0),
            "color": created_car.get("color", ""),
            "seller_id": str(created_car.get("seller_id")),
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


@router.patch("/{car_id}/availability")
def update_car_availability(
    car_id: str,
    payload: AvailabilityUpdate = Body(...),
    user_id: str = Depends(get_current_user_id)
):
    """
    Update a car's availability. Only the car owner (seller) or an admin may update.
    """
    try:
        # Validate car id
        try:
            obj_id = ObjectId(car_id)
        except Exception:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid car ID")

        # Fetch car
        car_doc = cars_col.find_one({"_id": obj_id})
        if not car_doc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Car not found")

        # Check permissions
        role = get_current_user_role(user_id)
        if not role:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

        if role != "admin" and str(car_doc.get("seller_id")) != user_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized to update this car")

        # Perform update
        now = datetime.utcnow()
        update_result = cars_col.update_one({"_id": obj_id}, {"$set": {"is_available": payload.is_available, "updated_at": now}})
        if update_result.matched_count == 0:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Car not found")

        # Return updated minimal response
        updated = cars_col.find_one({"_id": obj_id})
        return {
            "_id": str(updated["_id"]),
            "brand": str(updated.get("brand", "")),
            "model": updated.get("model", ""),
            "category_id": str(updated.get("category_id", "")),
            "year": updated.get("year", 0),
            "color": updated.get("color", ""),
            "seller_id": str(updated.get("seller_id", "")),
            "fuel_type": updated.get("fuel_type", ""),
            "transmission": updated.get("transmission", ""),
            "price_per_day": updated.get("price_per_day", 0.0),
            "is_available": updated.get("is_available", True),
            "pictures": updated.get("pictures", []),
            "created_at": updated.get("created_at").isoformat() if updated.get("created_at") else None,
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Error updating availability: {str(e)}")


class CarUpdateRequest(BaseModel):
    """Request model for updating car details"""
    brand: Optional[str] = None
    model: Optional[str] = None
    year: Optional[int] = None
    color: Optional[str] = None
    fuel_type: Optional[str] = None
    transmission: Optional[str] = None
    price_per_day: Optional[float] = None
    category_id: Optional[str] = None  # Keep for backward compatibility
    category_ids: Optional[List[str]] = None  # New: support multiple categories
    horsepower: Optional[float] = None
    torque: Optional[float] = None
    fuel_consumption: Optional[float] = None
    purchase_price: Optional[float] = None
    pictures: Optional[List[str]] = None  # Allow updating pictures array


@router.patch("/{car_id}")
def update_car(
    car_id: str,
    payload: CarUpdateRequest = Body(...),
    user_id: str = Depends(get_current_user_id)
):
    """
    Update car details. Only the car owner (seller) or an admin may update.
    """
    try:
        # Validate car id
        try:
            obj_id = ObjectId(car_id)
        except Exception:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid car ID")

        # Fetch car
        car_doc = cars_col.find_one({"_id": obj_id})
        if not car_doc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Car not found")

        # Check permissions
        role = get_current_user_role(user_id)
        if not role:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

        if role != "admin" and str(car_doc.get("seller_id")) != user_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized to update this car")

        # Build update dictionary
        update_data = {}
        
        # Handle brand - convert name to ObjectId
        if payload.brand is not None:
            try:
                # Try to find brand by name
                brand_doc = brands_col.find_one({"name": payload.brand})
                if brand_doc:
                    update_data["brand"] = brand_doc["_id"]
                else:
                    # If not found by name, try as ID
                    try:
                        brand_doc = brands_col.find_one({"_id": ObjectId(payload.brand)})
                        if brand_doc:
                            update_data["brand"] = ObjectId(payload.brand)
                        else:
                            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Brand '{payload.brand}' not found")
                    except:
                        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Brand '{payload.brand}' not found")
            except HTTPException:
                raise
            except Exception as e:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invalid brand: {str(e)}")
        
        # Handle model - store as string
        if payload.model is not None:
            update_data["model"] = payload.model
        
        # Handle categories - support both category_ids (array) and category_id (single) for backward compatibility
        if payload.category_ids is not None:
            # New format: multiple categories
            if not payload.category_ids or len(payload.category_ids) == 0:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="At least one category must be selected")
            
            category_object_ids = []
            for category_id in payload.category_ids:
                try:
                    category_obj_id = ObjectId(category_id)
                    category_doc = categories_col.find_one({"_id": category_obj_id})
                    if not category_doc:
                        raise HTTPException(
                            status_code=status.HTTP_400_BAD_REQUEST,
                            detail=f"Category with ID {category_id} not found"
                        )
                    category_object_ids.append(category_obj_id)
                except HTTPException:
                    raise
                except Exception as e:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail=f"Invalid category ID format: {category_id} - {str(e)}"
                    )
            update_data["category_ids"] = category_object_ids
        elif payload.category_id is not None:
            # Old format: single category (backward compatibility)
            try:
                category_doc = categories_col.find_one({"_id": ObjectId(payload.category_id)})
                if not category_doc:
                    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Category with ID {payload.category_id} not found")
                update_data["category_id"] = ObjectId(payload.category_id)
            except HTTPException:
                raise
            except Exception as e:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invalid category ID: {str(e)}")
        
        # Handle other fields
        if payload.year is not None:
            update_data["year"] = payload.year
        
        if payload.color is not None:
            update_data["color"] = payload.color
        
        if payload.fuel_type is not None:
            try:
                fuel_type_enum = FuelType(payload.fuel_type)
                update_data["fuel_type"] = fuel_type_enum.value
            except ValueError:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Invalid fuel_type: {payload.fuel_type}. Must be one of: petrol, diesel, electric, hybrid"
                )
        
        if payload.transmission is not None:
            try:
                transmission_enum = Transmission(payload.transmission)
                update_data["transmission"] = transmission_enum.value
            except ValueError:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Invalid transmission: {payload.transmission}. Must be one of: manual, automatic"
                )
        
        if payload.price_per_day is not None:
            update_data["price_per_day"] = payload.price_per_day
        
        if payload.horsepower is not None:
            update_data["horsepower"] = payload.horsepower
        
        if payload.torque is not None:
            update_data["torque"] = payload.torque
        
        if payload.fuel_consumption is not None:
            update_data["fuel_consumption"] = payload.fuel_consumption
        
        if payload.purchase_price is not None:
            update_data["purchase_price"] = payload.purchase_price
        
        if payload.pictures is not None:
            update_data["pictures"] = payload.pictures
        
        # Add updated_at timestamp
        update_data["updated_at"] = datetime.utcnow()
        
        # Perform update
        if not update_data:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No fields to update")
        
        update_result = cars_col.update_one({"_id": obj_id}, {"$set": update_data})
        if update_result.matched_count == 0:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Car not found")
        
        # Fetch and return updated car with populated fields
        updated = cars_col.find_one({"_id": obj_id})
        
        # Fetch brand name
        brand_name = ""
        brand_id = updated.get("brand")
        if brand_id:
            try:
                brand_doc = brands_col.find_one({"_id": ObjectId(brand_id)})
                if brand_doc and brand_doc.get("name"):
                    brand_name = brand_doc["name"]
                else:
                    brand_name = str(brand_id)
            except Exception:
                brand_name = str(brand_id)
        
        # Safely fetch category names (support both single category_id and multiple category_ids)
        category_names = []
        category_ids_list = []
        
        # Check for new category_ids array first
        category_ids = updated.get("category_ids", [])
        if category_ids:
            for cat_id in category_ids:
                try:
                    category_doc = categories_col.find_one({"_id": ObjectId(cat_id)})
                    if category_doc and category_doc.get("name"):
                        category_names.append(category_doc["name"])
                        category_ids_list.append(str(cat_id))
                except Exception:
                    category_ids_list.append(str(cat_id))
        else:
            # Fallback to old category_id for backward compatibility
            category_id = updated.get("category_id")
            if category_id:
                try:
                    category_doc = categories_col.find_one({"_id": ObjectId(category_id)})
                    if category_doc and category_doc.get("name"):
                        category_names.append(category_doc["name"])
                        category_ids_list.append(str(category_id))
                except Exception:
                    category_ids_list.append(str(category_id))
        
        # Use first category name for backward compatibility, or join if multiple
        category_name = ", ".join(category_names) if category_names else (category_names[0] if category_names else "")
        
        return {
            "_id": str(updated["_id"]),
            "brand": brand_name,
            "model": updated.get("model", ""),
            "category": category_name,  # Return category name(s) - comma-separated if multiple
            "category_id": category_ids_list[0] if category_ids_list else str(updated.get("category_id", "")),  # Keep first ID for backward compatibility
            "category_ids": category_ids_list,  # Return all category IDs
            "year": updated.get("year", 0),
            "color": updated.get("color", ""),
            "seller_id": str(updated.get("seller_id", "")),
            "fuel_type": updated.get("fuel_type", ""),
            "transmission": updated.get("transmission", ""),
            "price_per_day": updated.get("price_per_day", 0.0),
            "is_available": updated.get("is_available", True),
            "pictures": updated.get("pictures", []),
            "horsepower": updated.get("horsepower"),
            "torque": updated.get("torque"),
            "fuel_consumption": updated.get("fuel_consumption"),
            "purchase_price": updated.get("purchase_price"),
            "created_at": updated.get("created_at").isoformat() if updated.get("created_at") else None,
            "updated_at": updated.get("updated_at").isoformat() if updated.get("updated_at") else None
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Error updating car: {str(e)}")


@router.patch("/{car_id}/pictures-order")
def update_car_pictures_order(
    car_id: str,
    payload: PicturesOrderUpdate = Body(...),
    user_id: str = Depends(get_current_user_id)
):
    """
    Update the order of pictures for a car.
    Only the car owner (seller) or an admin may update.
    """
    try:
        try:
            obj_id = ObjectId(car_id)
        except Exception:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid car ID")

        car_doc = cars_col.find_one({"_id": obj_id})
        if not car_doc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Car not found")

        role = get_current_user_role(user_id)
        if not role:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

        if role != "admin" and str(car_doc.get("seller_id")) != user_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized to update this car")

        pictures = payload.pictures or []
        if any(not isinstance(pic, str) for pic in pictures):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="All pictures must be strings")

        original_pictures = car_doc.get("pictures", [])
        if Counter(original_pictures) != Counter(pictures):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Pictures order must contain the same images as the original gallery"
            )

        now = datetime.utcnow()
        cars_col.update_one(
            {"_id": obj_id},
            {"$set": {"pictures": pictures, "updated_at": now}}
        )

        updated = cars_col.find_one({"_id": obj_id})
        return {
            "_id": str(updated["_id"]),
            "pictures": updated.get("pictures", []),
            "updated_at": updated.get("updated_at").isoformat() if updated.get("updated_at") else None
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Error updating gallery order: {str(e)}")

