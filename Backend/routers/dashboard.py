from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel
from typing import Optional
import os
from jose import JWTError, jwt
from bson import ObjectId

from routers import cars, reservations
from database.connection import connect_to_db

router = APIRouter(prefix="/dashboard", tags=["dashboard"])

# Reuse auth scheme from auth router
auth_scheme = HTTPBearer(auto_error=False)

client = connect_to_db()
db = client[os.getenv("MONGO_DB", "carrent")]
users_col = db["users"]

# Get auth config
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
    """
    Extract user ID from bearer token.
    Returns None if no credentials provided, raises exception if token is invalid.
    """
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


# Response model
class DashboardStatsResponse(BaseModel):
    total_cars: int
    available_cars: int
    active_reservations: int
    total_income: float


@router.get("/stats", response_model=DashboardStatsResponse)
def get_dashboard_stats(user_id: str = Depends(get_current_user_id)):
    """
    Get dashboard statistics for the authenticated user.
    - If user is seller: returns stats for their cars only
    - If user is admin: returns stats for all cars
    - Otherwise: returns 401 error
    """
    try:
        # Get user role
        user_role = get_current_user_role(user_id)
        
        if not user_role:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User not found"
            )
        
        # Determine seller_id based on role
        seller_id = None
        if user_role == "seller":
            seller_id = user_id
        elif user_role != "admin":
            # Only sellers and admins can access dashboard
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied. Seller or admin role required."
            )
        
        # Get stats using functions from cars and reservations routers
        total_cars = cars.get_total_cars_count(seller_id=seller_id)
        available_cars = cars.get_available_cars_count(seller_id=seller_id)
        active_reservations = reservations.get_active_reservations_count(seller_id=seller_id)
        total_income = reservations.get_total_income(seller_id=seller_id)
        
        return DashboardStatsResponse(
            total_cars=total_cars,
            available_cars=available_cars,
            active_reservations=active_reservations,
            total_income=total_income
        )
    
    except HTTPException:
        # Re-raise HTTP exceptions as-is
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"An error occurred while fetching dashboard stats: {str(e)}"
        )


@router.get("/reservations/current")
def get_current_reservations(user_id: str = Depends(get_current_user_id)):
    """
    Get current active reservations (pending and confirmed) for the authenticated user.
    - If user is seller: returns reservations for their cars only
    - If user is admin: returns all active reservations
    """
    try:
        from bson import ObjectId
        from datetime import datetime, time
        
        print(f"=== COMPREHENSIVE DEBUG START ===")
        print(f"user_id: {user_id}")
        
        # Get user role
        user_role = get_current_user_role(user_id)
        print(f"user_role: {user_role}")
        
        if not user_role:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User not found"
            )
        
        reservations_col = db["reservations"]
        cars_col = db["cars"]
        users_col = db["users"]
        
        # Get seller's car IDs if user is seller
        seller_car_ids = []
        if user_role == "seller":
            seller_cars = list(cars_col.find({"seller_id": user_id}, {"_id": 1}))
            # Convert ObjectId to string to match reservations car_id format
            seller_car_ids = [str(car["_id"]) for car in seller_cars]
            print(f"Seller car IDs: {seller_car_ids}")
        
        # Build the query with proper date comparison
        today_start = datetime.combine(datetime.now().date(), time.min)
        print(f"Today start (for comparison): {today_start}")
        
        match_query = {
            "status": {"$in": ["confirmed", "pending"]},
            "end_date": {"$gte": today_start}
        }
        
        if user_role == "seller":
            match_query["car_id"] = {"$in": seller_car_ids}
        
        print(f"Final match_query: {match_query}")
        
        # Use pipeline lookup to handle the data type conversion
        pipeline = [
            {"$match": match_query},
            {
                "$lookup": {
                    "from": "cars",
                    "let": {"reservation_car_id": "$car_id"},
                    "pipeline": [
                        {
                            "$addFields": {
                                "car_id_str": {"$toString": "$_id"}
                            }
                        },
                        {
                            "$match": {
                                "$expr": {
                                    "$eq": ["$car_id_str", "$$reservation_car_id"]
                                }
                            }
                        }
                    ],
                    "as": "car"
                }
            },
            {"$unwind": "$car"},
            {
                "$lookup": {
                    "from": "users", 
                    "let": {"reservation_user_id": "$user_id"},
                    "pipeline": [
                        {
                            "$addFields": {
                                "user_id_str": {"$toString": "$_id"}
                            }
                        },
                        {
                            "$match": {
                                "$expr": {
                                    "$eq": ["$user_id_str", "$$reservation_user_id"]
                                }
                            }
                        }
                    ],
                    "as": "user"
                }
            },
            {"$unwind": "$user"},
            {
                "$project": {
                    "_id": 1,
                    "user_id": 1,
                    "car_id": 1,
                    "car": {
                        "brand": "$car.brand",
                        "model": "$car.model",
                        "year": "$car.year",
                        "color": "$car.color", 
                        "pictures": "$car.pictures"
                    },
                    "customer": {
                        "name": {"$concat": ["$user.first_name", " ", "$user.last_name"]},
                        "email": "$user.email",
                        "phone_number": "$user.phone_number"
                    },
                    "start_date": 1,
                    "end_date": 1,
                    "pickup_location": 1,
                    "dropoff_location": 1,
                    "status": 1,
                    "total_price": 1,
                    "created_at": 1,
                    "updated_at": 1
                }
            }
        ]
        
        print(f"Executing pipeline...")
        reservations = list(reservations_col.aggregate(pipeline))
        print(f"Found {len(reservations)} reservations")
        
        # Convert ObjectIds to strings
        for res in reservations:
            res["_id"] = str(res["_id"])
            res["car_id"] = str(res["car_id"])
            res["user_id"] = str(res["user_id"])
            
        return reservations
    
    except HTTPException:
        raise
    except Exception as e:
        print(f"ERROR: {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"An error occurred while fetching current reservations: {str(e)}"
        )


@router.get("/reservations/all")
def get_all_reservations(user_id: str = Depends(get_current_user_id)):
    """
    Get all reservations (all statuses) for analytics.
    - If user is seller: returns reservations for their cars only
    - If user is admin: returns all reservations
    """
    try:
        from bson import ObjectId
        
        # Get user role
        user_role = get_current_user_role(user_id)
        
        if not user_role:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User not found"
            )
        
        reservations_col = db["reservations"]
        cars_col = db["cars"]
        users_col = db["users"]
        
        # Get seller's car IDs if user is seller
        seller_car_ids = []
        if user_role == "seller":
            seller_cars = list(cars_col.find({"seller_id": user_id}, {"_id": 1}))
            seller_car_ids = [str(car["_id"]) for car in seller_cars]
        
        # Build the match query
        match_query = {}
        if user_role == "seller":
            match_query["car_id"] = {"$in": seller_car_ids}
        
        # Use pipeline lookup to handle the data type conversion
        pipeline = [
            {"$match": match_query},
            {
                "$lookup": {
                    "from": "cars",
                    "let": {"reservation_car_id": "$car_id"},
                    "pipeline": [
                        {
                            "$addFields": {
                                "car_id_str": {"$toString": "$_id"}
                            }
                        },
                        {
                            "$match": {
                                "$expr": {
                                    "$eq": ["$car_id_str", "$$reservation_car_id"]
                                }
                            }
                        }
                    ],
                    "as": "car"
                }
            },
            {"$unwind": "$car"},
            {
                "$lookup": {
                    "from": "users", 
                    "let": {"reservation_user_id": "$user_id"},
                    "pipeline": [
                        {
                            "$addFields": {
                                "user_id_str": {"$toString": "$_id"}
                            }
                        },
                        {
                            "$match": {
                                "$expr": {
                                    "$eq": ["$user_id_str", "$$reservation_user_id"]
                                }
                            }
                        }
                    ],
                    "as": "user"
                }
            },
            {"$unwind": "$user"},
            {
                "$project": {
                    "_id": 1,
                    "user_id": 1,
                    "car_id": 1,
                    "car": {
                        "brand": "$car.brand",
                        "model": "$car.model",
                        "year": "$car.year",
                        "color": "$car.color", 
                        "pictures": "$car.pictures"
                    },
                    "customer": {
                        "name": {"$concat": ["$user.first_name", " ", "$user.last_name"]},
                        "email": "$user.email",
                        "phone_number": "$user.phone_number"
                    },
                    "start_date": 1,
                    "end_date": 1,
                    "pickup_location": 1,
                    "dropoff_location": 1,
                    "status": 1,
                    "total_price": 1,
                    "created_at": 1,
                    "updated_at": 1
                }
            },
            {"$sort": {"created_at": -1}}  # Sort by most recent first
        ]
        
        reservations = list(reservations_col.aggregate(pipeline))
        
        # Convert ObjectIds to strings
        for res in reservations:
            res["_id"] = str(res["_id"])
            res["car_id"] = str(res["car_id"])
            res["user_id"] = str(res["user_id"])
            
        return reservations
    
    except HTTPException:
        raise
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"An error occurred while fetching all reservations: {str(e)}"
        )


# Analytics response model
class AnalyticsResponse(BaseModel):
    reservations_by_status: dict
    total_reservations: int
    average_reservation_value: float
    utilization_rate: float
    availability_rate: float
    revenue_per_car: float


@router.get("/analytics", response_model=AnalyticsResponse)
def get_analytics(user_id: str = Depends(get_current_user_id)):
    """
    Get comprehensive analytics for the authenticated user.
    - If user is seller: returns analytics for their cars only
    - If user is admin: returns analytics for all cars
    """
    try:
        from bson import ObjectId
        from collections import Counter
        
        # Get user role
        user_role = get_current_user_role(user_id)
        
        if not user_role:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User not found"
            )
        
        # Determine seller_id based on role
        seller_id = None
        if user_role == "seller":
            seller_id = user_id
        elif user_role != "admin":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied. Seller or admin role required."
            )
        
        reservations_col = db["reservations"]
        cars_col = db["cars"]
        
        # Get seller's car IDs if user is seller
        seller_car_ids = []
        if seller_id:
            seller_cars = list(cars_col.find({"seller_id": seller_id}, {"_id": 1}))
            seller_car_ids = [str(car["_id"]) for car in seller_cars]
        
        # Get all reservations for analytics
        # Note: car_id in reservations is stored as string (from reservation creation)
        match_query = {}
        if seller_id:
            match_query["car_id"] = {"$in": seller_car_ids}
        
        all_reservations = list(reservations_col.find(match_query))
        
        # Calculate analytics
        total_reservations = len(all_reservations)
        
        # Reservations by status
        status_counts = Counter(res.get("status", "unknown") for res in all_reservations)
        reservations_by_status = dict(status_counts)
        
        # Average reservation value
        total_value = sum(float(res.get("total_price", 0)) for res in all_reservations)
        average_reservation_value = total_value / total_reservations if total_reservations > 0 else 0.0
        
        # Get fleet stats
        total_cars = cars.get_total_cars_count(seller_id=seller_id)
        available_cars = cars.get_available_cars_count(seller_id=seller_id)
        active_reservations = reservations.get_active_reservations_count(seller_id=seller_id)
        total_income = reservations.get_total_income(seller_id=seller_id)
        
        # Utilization rate (active reservations / total cars)
        utilization_rate = (active_reservations / total_cars * 100) if total_cars > 0 else 0.0
        
        # Availability rate (available cars / total cars)
        availability_rate = (available_cars / total_cars * 100) if total_cars > 0 else 0.0
        
        # Revenue per car
        revenue_per_car = (total_income / total_cars) if total_cars > 0 else 0.0
        
        return AnalyticsResponse(
            reservations_by_status=reservations_by_status,
            total_reservations=total_reservations,
            average_reservation_value=round(average_reservation_value, 2),
            utilization_rate=round(utilization_rate, 2),
            availability_rate=round(availability_rate, 2),
            revenue_per_car=round(revenue_per_car, 2)
        )
    
    except HTTPException:
        raise
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"An error occurred while fetching analytics: {str(e)}"
        )