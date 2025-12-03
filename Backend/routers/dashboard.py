from datetime import datetime, time, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel
from typing import Optional
import os
from jose import JWTError, jwt
from bson import ObjectId

from routers import cars, reservations
from routers.reservations import _serialize_doc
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
        import logging
        
        logger = logging.getLogger(__name__)
        
        logger.info(f"[DEBUG] get_current_reservations called with user_id: {user_id}")
        
        user_role = get_current_user_role(user_id)
        logger.info(f"[DEBUG] User role: {user_role}")
        
        if not user_role:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User not found"
            )
        
        reservations_col = db["reservations"]
        cars_col = db["cars"]
        
        # Debug: Count total reservations in database
        total_reservations_count = reservations_col.count_documents({})
        logger.info(f"[DEBUG] Total reservations in database: {total_reservations_count}")
        
        # Debug: Show sample reservations
        sample_reservations = list(reservations_col.find({}).limit(3))
        logger.info(f"[DEBUG] Sample reservations (first 3): {[str(r.get('_id', 'N/A')) + ' - car_id: ' + str(r.get('car_id', 'N/A')) + ' - status: ' + str(r.get('status', 'N/A')) for r in sample_reservations]}")
        
        seller_car_ids = []
        if user_role == "seller":
            # Find cars belonging to the seller and get their ObjectIds
            seller_cars = list(cars_col.find({"seller_id": ObjectId(user_id)}, {"_id": 1}))
            seller_car_ids = [car["_id"] for car in seller_cars]
            logger.info(f"[DEBUG] Seller has {len(seller_car_ids)} cars. Car IDs: {[str(cid) for cid in seller_car_ids]}")
            
            # Debug: Check reservations for these cars (before date filtering)
            reservations_for_seller_cars = list(reservations_col.find({"car_id": {"$in": seller_car_ids}}))
            logger.info(f"[DEBUG] Reservations for seller's cars (all statuses): {len(reservations_for_seller_cars)}")
            for res in reservations_for_seller_cars:
                logger.info(f"[DEBUG]   - Reservation ID: {res.get('_id')}, Car ID: {res.get('car_id')}, Status: {res.get('status')}, Start: {res.get('start_date')}, End: {res.get('end_date')}")
        else:
            logger.info(f"[DEBUG] User is admin, will fetch all reservations")
        
        utc_now = datetime.now(timezone.utc)
        # Use naive datetime for comparison since DB dates appear to be naive
        today_start = datetime.combine(utc_now.date(), time.min)
        
        logger.info(f"[DEBUG] Current date: {today_start}")

        # Show pending, confirmed, and canceled reservations (regardless of date)
        match_query: dict = {
            "status": {"$in": ["pending", "confirmed", "canceled"]}
        }
        
        if user_role == "seller":
            # Handle car_id as either string or ObjectId
            # Convert seller_car_ids to both ObjectId and string formats for matching
            seller_car_ids_str = [str(cid) for cid in seller_car_ids]
            
            # Combine the $or condition with car_id filter
            # Match car_id as either ObjectId or string
            match_query = {
                "$and": [
                    {"status": {"$in": ["pending", "confirmed", "canceled"]}},
                    {
                        "$or": [
                            {"car_id": {"$in": seller_car_ids}},  # Match ObjectId
                            {"car_id": {"$in": seller_car_ids_str}}  # Match string
                        ]
                    }
                ]
            }
        
        logger.info(f"[DEBUG] Match query: {match_query}")
        
        # Debug: Count matching reservations before aggregation
        match_count = reservations_col.count_documents(match_query)
        logger.info(f"[DEBUG] Reservations matching query (before aggregation): {match_count}")
        
        pipeline = [
            {"$match": match_query},
            {
                "$addFields": {
                    # Convert car_id to ObjectId if it's a string, for proper lookup
                    # Use $convert with error handling in case of invalid ObjectId strings
                    "car_id_obj": {
                        "$cond": {
                            "if": {"$eq": [{"$type": "$car_id"}, "string"]},
                            "then": {
                                "$convert": {
                                    "input": "$car_id",
                                    "to": "objectId",
                                    "onError": "$car_id",  # Keep original if conversion fails
                                    "onNull": "$car_id"
                                }
                            },
                            "else": "$car_id"
                        }
                    }
                }
            },
            {
                "$lookup": {
                    "from": "cars",
                    "localField": "car_id_obj",
                    "foreignField": "_id",
                    "as": "car"
                }
            },
            {"$unwind": "$car"},
            {
                "$addFields": {
                    # Convert brand_id to ObjectId for lookup
                    "brand_id_obj": {
                        "$cond": {
                            "if": {"$eq": [{"$type": "$car.brand"}, "string"]},
                            "then": {
                                "$convert": {
                                    "input": "$car.brand",
                                    "to": "objectId",
                                    "onError": None,
                                    "onNull": None
                                }
                            },
                            "else": "$car.brand"
                        }
                    },
                    # Also handle user_id conversion if needed
                    "user_id_obj": {
                        "$cond": {
                            "if": {"$eq": [{"$type": "$user_id"}, "string"]},
                            "then": {
                                "$convert": {
                                    "input": "$user_id",
                                    "to": "objectId",
                                    "onError": "$user_id",
                                    "onNull": "$user_id"
                                }
                            },
                            "else": "$user_id"
                        }
                    }
                }
            },
            {
                "$lookup": {
                    "from": "brands",
                    "localField": "brand_id_obj",
                    "foreignField": "_id",
                    "as": "brand"
                }
            },
            {"$unwind": {"path": "$brand", "preserveNullAndEmptyArrays": True}},
            {
                "$lookup": {
                    "from": "users",
                    "localField": "user_id_obj",
                    "foreignField": "_id",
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
                        "_id": "$car._id",
                        "brand": {"$ifNull": ["$brand.name", "$car.brand"]},
                        "model": "$car.model",
                        "year": "$car.year",
                        "color": "$car.color", 
                        "pictures": "$car.pictures",
                        "price_per_day": "$car.price_per_day",
                        "plate_number": "$car.plate_number"
                    },
                    "customer": {
                        "_id": "$user._id",
                        "name": {
                            "$trim": {
                                "input": {
                                    "$concat": [
                                        {"$ifNull": ["$user.first_name", ""]},
                                        " ",
                                        {"$ifNull": ["$user.last_name", ""]}
                                    ]
                                }
                            }
                        },
                        "first_name": "$user.first_name",
                        "last_name": "$user.last_name",
                        "email": "$user.email",
                        "phone_number": "$user.phone_number",
                        "profile_picture": "$user.profile_picture",
                        "address": "$user.address",
                        "company_name": "$user.company_name"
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
        
        reservations = list(reservations_col.aggregate(pipeline))
        logger.info(f"[DEBUG] Reservations after aggregation: {len(reservations)}")
        
        serialized_reservations = [_serialize_doc(res) for res in reservations]
        
        logger.info(f"[DEBUG] Returning {len(serialized_reservations)} reservations")
        if serialized_reservations:
            logger.info(f"[DEBUG] First reservation sample: ID={serialized_reservations[0].get('_id')}, Car={serialized_reservations[0].get('car', {}).get('brand', 'N/A')}, Status={serialized_reservations[0].get('status')}")
            
        return serialized_reservations
    
    except HTTPException:
        raise
    except Exception as e:
        import traceback
        import logging
        logger = logging.getLogger(__name__)
        logger.error(f"[DEBUG] Exception in get_current_reservations: {str(e)}")
        traceback.print_exc()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"An error occurred while fetching current reservations: {str(e)}"
        )


@router.get("/reservations/debug")
def get_reservations_debug(user_id: str = Depends(get_current_user_id)):
    """
    Debug endpoint: Get all reservations with detailed information for debugging.
    No filters applied - shows everything.
    """
    try:
        import logging
        from bson import ObjectId
        
        logger = logging.getLogger(__name__)
        logger.info(f"[DEBUG] get_reservations_debug called with user_id: {user_id}")
        
        user_role = get_current_user_role(user_id)
        logger.info(f"[DEBUG] User role: {user_role}")
        
        reservations_col = db["reservations"]
        cars_col = db["cars"]
        
        # Get all reservations
        all_reservations = list(reservations_col.find({}))
        logger.info(f"[DEBUG] Total reservations in DB: {len(all_reservations)}")
        
        # Get seller's cars if seller
        seller_car_ids = []
        if user_role == "seller":
            seller_cars = list(cars_col.find({"seller_id": ObjectId(user_id)}, {"_id": 1}))
            seller_car_ids = [car["_id"] for car in seller_cars]
            logger.info(f"[DEBUG] Seller car IDs (ObjectId): {[str(cid) for cid in seller_car_ids]}")
        
        debug_info = {
            "total_reservations": len(all_reservations),
            "user_id": user_id,
            "user_role": user_role,
            "seller_car_ids": [str(cid) for cid in seller_car_ids] if seller_car_ids else None,
            "reservations": []
        }
        
        for res in all_reservations[:10]:  # Limit to first 10 for readability
            car_id = res.get("car_id")
            car_id_type = type(car_id).__name__
            car_id_str = str(car_id)
            
            # Check if car_id matches seller's cars
            matches_seller = False
            if user_role == "seller" and seller_car_ids:
                if isinstance(car_id, ObjectId):
                    matches_seller = car_id in seller_car_ids
                else:
                    # Try converting string to ObjectId for comparison
                    try:
                        car_id_obj = ObjectId(car_id)
                        matches_seller = car_id_obj in seller_car_ids
                    except:
                        matches_seller = car_id_str in [str(cid) for cid in seller_car_ids]
            
            debug_info["reservations"].append({
                "_id": str(res.get("_id")),
                "car_id": car_id_str,
                "car_id_type": car_id_type,
                "user_id": str(res.get("user_id")),
                "status": res.get("status"),
                "start_date": str(res.get("start_date")),
                "end_date": str(res.get("end_date")),
                "matches_seller": matches_seller if user_role == "seller" else "N/A",
                "total_price": res.get("total_price")
            })
        
        return debug_info
    
    except Exception as e:
        import logging
        import traceback
        logger = logging.getLogger(__name__)
        logger.error(f"[DEBUG] Exception in get_reservations_debug: {str(e)}")
        traceback.print_exc()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error: {str(e)}"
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
        
        user_role = get_current_user_role(user_id)
        
        if not user_role:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User not found"
            )
        
        reservations_col = db["reservations"]
        cars_col = db["cars"]
        
        seller_car_ids = []
        if user_role == "seller":
            seller_cars = list(cars_col.find({"seller_id": ObjectId(user_id)}, {"_id": 1}))
            seller_car_ids = [car["_id"] for car in seller_cars]
        
        match_query = {}
        if user_role == "seller":
            # Handle car_id as either string or ObjectId
            seller_car_ids_str = [str(cid) for cid in seller_car_ids]
            match_query = {
                "$or": [
                    {"car_id": {"$in": seller_car_ids}},  # Match ObjectId
                    {"car_id": {"$in": seller_car_ids_str}}  # Match string
                ]
            }
        
        pipeline = [
            {"$match": match_query},
            {
                "$addFields": {
                    # Convert car_id to ObjectId if it's a string
                    "car_id_obj": {
                        "$cond": {
                            "if": {"$eq": [{"$type": "$car_id"}, "string"]},
                            "then": {
                                "$convert": {
                                    "input": "$car_id",
                                    "to": "objectId",
                                    "onError": "$car_id"
                                }
                            },
                            "else": "$car_id"
                        }
                    }
                }
            },
            {
                "$lookup": {
                    "from": "cars",
                    "localField": "car_id_obj",
                    "foreignField": "_id",
                    "as": "car"
                }
            },
            {"$unwind": "$car"},
            {
                "$addFields": {
                    # Convert user_id to ObjectId if it's a string
                    "user_id_obj": {
                        "$cond": {
                            "if": {"$eq": [{"$type": "$user_id"}, "string"]},
                            "then": {
                                "$convert": {
                                    "input": "$user_id",
                                    "to": "objectId",
                                    "onError": "$user_id"
                                }
                            },
                            "else": "$user_id"
                        }
                    }
                }
            },
            {
                "$lookup": {
                    "from": "users",
                    "localField": "user_id_obj",
                    "foreignField": "_id",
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
        
        return [_serialize_doc(res) for res in reservations]
    
    except HTTPException:
        raise
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"An error occurred while fetching all reservations: {str(e)}"
        )


@router.get("/users/{target_user_id}")
def get_user_profile(target_user_id: str, user_id: str = Depends(get_current_user_id)):
    """
    Get full profile information for a specific user (customer).
    Accessible to sellers (for their customers) and admins.
    """
    try:
        from bson import ObjectId
        import logging

        logger = logging.getLogger(__name__)
        logger.info(f"[DEBUG] get_user_profile called by user {user_id} for target {target_user_id}")

        user_role = get_current_user_role(user_id)
        if not user_role:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User not found"
            )

        if user_role not in ("seller", "admin"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied. Seller or admin role required."
            )

        try:
            target_obj_id = ObjectId(target_user_id)
        except Exception:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid user identifier"
            )

        users_collection = db["users"]
        reservations_collection = db["reservations"]
        cars_collection = db["cars"]

        user_doc = users_collection.find_one(
            {"_id": target_obj_id},
            {
                "first_name": 1,
                "last_name": 1,
                "company_name": 1,
                "email": 1,
                "role": 1,
                "phone_number": 1,
                "address": 1,
                "profile_picture": 1,
                "national_id": 1,
                "national_id_type": 1,
                "national_id_front_image": 1,
                "national_id_back_image": 1,
                "created_at": 1,
                "updated_at": 1
            }
        )

        if not user_doc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Target user not found"
            )

        match_query = {"user_id": target_user_id}

        if user_role == "seller":
            seller_cars = list(cars_collection.find({"seller_id": ObjectId(user_id)}, {"_id": 1}))
            seller_car_ids = [str(car["_id"]) for car in seller_cars]

            if not seller_car_ids:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="You do not have access to this customer's reservations."
                )

            match_query["car_id"] = {"$in": seller_car_ids}

        stats_pipeline = [
            {"$match": match_query},
            {
                "$group": {
                    "_id": "$status",
                    "count": {"$sum": 1}
                }
            }
        ]

        stats_results = list(reservations_collection.aggregate(stats_pipeline))
        stats_map = {result["_id"]: result["count"] for result in stats_results}

        stats = {
            "total_reservations": sum(stats_map.values()),
            "pending_reservations": stats_map.get("pending", 0),
            "confirmed_reservations": stats_map.get("confirmed", 0),
            "canceled_reservations": stats_map.get("canceled", 0),
            "completed_reservations": stats_map.get("completed", 0)
        }

        recent_pipeline = [
            {"$match": match_query},
            {"$sort": {"start_date": -1}},
            {"$limit": 5},
            {
                "$addFields": {
                    "car_id_obj": {
                        "$cond": {
                            "if": {"$eq": [{"$type": "$car_id"}, "string"]},
                            "then": {
                                "$convert": {
                                    "input": "$car_id",
                                    "to": "objectId",
                                    "onError": None,
                                    "onNull": None
                                }
                            },
                            "else": "$car_id"
                        }
                    }
                }
            },
            {
                "$lookup": {
                    "from": "cars",
                    "localField": "car_id_obj",
                    "foreignField": "_id",
                    "as": "car"
                }
            },
            {"$unwind": {"path": "$car", "preserveNullAndEmptyArrays": True}},
            {
                "$project": {
                    "_id": 1,
                    "car_id": 1,
                    "status": 1,
                    "start_date": 1,
                    "end_date": 1,
                    "total_price": 1,
                    "pickup_location": 1,
                    "dropoff_location": 1,
                    "car": {
                        "_id": "$car._id",
                        "brand": "$car.brand",
                        "model": "$car.model",
                        "year": "$car.year",
                        "color": "$car.color",
                        "pictures": "$car.pictures",
                        "price_per_day": "$car.price_per_day"
                    }
                }
            }
        ]

        recent_reservations = list(reservations_collection.aggregate(recent_pipeline))

        response = {
            "profile": _serialize_doc(user_doc),
            "stats": stats,
            "recent_reservations": [_serialize_doc(res) for res in recent_reservations]
        }

        return response

    except HTTPException:
        raise
    except Exception as e:
        import logging
        import traceback
        logger = logging.getLogger(__name__)
        logger.error(f"[DEBUG] Exception in get_user_profile: {str(e)}")
        traceback.print_exc()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"An error occurred while fetching user profile: {str(e)}"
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


# ===== Chart Data Endpoints =====

# Response models for charts
class RevenueChartData(BaseModel):
    labels: list[str]
    data: list[float]


class StatusChartData(BaseModel):
    labels: list[str]
    data: list[int]
    colors: list[str]


class UtilizationChartData(BaseModel):
    labels: list[str]
    data: list[float]


@router.get("/charts/revenue-trend", response_model=RevenueChartData)
def get_revenue_trend_chart(months: int = 6, user_id: str = Depends(get_current_user_id)):
    """
    Get monthly revenue trend data for chart visualization.
    - months: Number of months to show (default: 6, max: 12)
    - Returns: Monthly revenue data for line chart
    """
    try:
        from bson import ObjectId
        from collections import defaultdict
        from dateutil.relativedelta import relativedelta
        
        # Validate months parameter
        if months < 1 or months > 12:
            months = 6
        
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
            seller_cars = list(cars_col.find({"seller_id": ObjectId(seller_id)}, {"_id": 1}))
            seller_car_ids = [str(car["_id"]) for car in seller_cars]
        
        # Calculate date range
        now = datetime.now()
        start_date = now - relativedelta(months=months)
        
        # Build match query - include both completed and confirmed for revenue
        # Use start_date for filtering to show when rentals actually happened
        match_query = {
            "status": {"$in": ["completed", "confirmed"]},
            "start_date": {"$gte": start_date}
        }
        if seller_id:
            match_query["car_id"] = {"$in": seller_car_ids}
        
        # Aggregate revenue by month using start_date
        pipeline = [
            {"$match": match_query},
            {
                "$group": {
                    "_id": {
                        "year": {"$year": "$start_date"},
                        "month": {"$month": "$start_date"}
                    },
                    "total_revenue": {"$sum": "$total_price"}
                }
            },
            {"$sort": {"_id.year": 1, "_id.month": 1}}
        ]
        
        results = list(reservations_col.aggregate(pipeline))
        
        # Create month labels and data for the last N months
        labels = []
        data = []
        revenue_map = {(r["_id"]["year"], r["_id"]["month"]): r["total_revenue"] for r in results}
        
        for i in range(months):
            month_date = now - relativedelta(months=months - 1 - i)
            month_label = month_date.strftime("%b %Y")
            month_key = (month_date.year, month_date.month)
            
            labels.append(month_label)
            data.append(float(revenue_map.get(month_key, 0)))
        
        return RevenueChartData(labels=labels, data=data)
    
    except HTTPException:
        raise
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"An error occurred while fetching revenue trend: {str(e)}"
        )


@router.get("/charts/reservation-status", response_model=StatusChartData)
def get_reservation_status_chart(user_id: str = Depends(get_current_user_id)):
    """
    Get reservation status breakdown for donut chart visualization.
    Returns: Status counts with labels and colors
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
            seller_cars = list(cars_col.find({"seller_id": ObjectId(seller_id)}, {"_id": 1}))
            seller_car_ids = [str(car["_id"]) for car in seller_cars]
        
        # Build match query
        match_query = {}
        if seller_id:
            match_query["car_id"] = {"$in": seller_car_ids}
        
        # Get all reservations and count by status
        all_reservations = list(reservations_col.find(match_query, {"status": 1}))
        status_counts = Counter(res.get("status", "unknown") for res in all_reservations)
        
        # Define status order and colors
        status_config = {
            "pending": {"label": "Pending", "color": "#f59e0b"},
            "confirmed": {"label": "Confirmed", "color": "#10b981"},
            "started": {"label": "Started", "color": "#68c2d9"},
            "ended": {"label": "Ended", "color": "#8b5cf6"},
            "completed": {"label": "Completed", "color": "#4a9eff"},
            "canceled": {"label": "Canceled", "color": "#ef4444"},
            "refused": {"label": "Refused", "color": "#f87171"}
        }
        
        # Build response data
        labels = []
        data = []
        colors = []
        
        for status, config in status_config.items():
            count = status_counts.get(status, 0)
            if count > 0:  # Only include statuses with data
                labels.append(config["label"])
                data.append(count)
                colors.append(config["color"])
        
        # If no data, return empty chart
        if not labels:
            labels = ["No Data"]
            data = [1]
            colors = ["#3a4050"]
        
        return StatusChartData(labels=labels, data=data, colors=colors)
    
    except HTTPException:
        raise
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"An error occurred while fetching reservation status: {str(e)}"
        )


@router.get("/charts/fleet-utilization", response_model=UtilizationChartData)
def get_fleet_utilization_chart(user_id: str = Depends(get_current_user_id)):
    """
    Get fleet utilization percentage per car for bar chart visualization.
    Utilization = (number of reservations / days since car creation) * average rental days * 100
    Returns: Car labels and utilization percentages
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
        
        # Determine seller_id based on role
        seller_id = None
        if user_role == "seller":
            seller_id = user_id
        elif user_role != "admin":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied. Seller or admin role required."
            )
        
        cars_col = db["cars"]
        brands_col = db["brands"]
        reservations_col = db["reservations"]
        
        # Build car query
        car_query = {}
        if seller_id:
            car_query["seller_id"] = ObjectId(seller_id)
        
        # Get all cars with their brands
        pipeline = [
            {"$match": car_query},
            {
                "$addFields": {
                    "brand_obj": {
                        "$cond": {
                            "if": {"$eq": [{"$type": "$brand"}, "string"]},
                            "then": {
                                "$convert": {
                                    "input": "$brand",
                                    "to": "objectId",
                                    "onError": None,
                                    "onNull": None
                                }
                            },
                            "else": "$brand"
                        }
                    }
                }
            },
            {
                "$lookup": {
                    "from": "brands",
                    "localField": "brand_obj",
                    "foreignField": "_id",
                    "as": "brand_info"
                }
            },
            {"$unwind": {"path": "$brand_info", "preserveNullAndEmptyArrays": True}},
            {
                "$project": {
                    "_id": 1,
                    "brand_name": {"$ifNull": ["$brand_info.name", "Unknown"]},
                    "model": 1,
                    "year": 1,
                    "reservations_count": {"$ifNull": ["$reservations_count", 0]},
                    "created_at": 1
                }
            },
            {"$limit": 10}  # Limit to top 10 cars for readability
        ]
        
        cars_data = list(cars_col.aggregate(pipeline))
        
        if not cars_data:
            return UtilizationChartData(labels=["No Cars"], data=[0])
        
        labels = []
        data = []
        
        for car in cars_data:
            # Create label: "Brand Model (Year)"
            label = f"{car['brand_name']} {car['model']} ({car['year']})"
            labels.append(label)
            
            # Calculate utilization based on reservations_count
            # Simple metric: assume each car should average 1 reservation per month
            car_id_str = str(car["_id"])
            
            # Count actual reservations for this car
            reservation_count = reservations_col.count_documents({"car_id": car_id_str})
            
            # Calculate months since car creation
            if car.get("created_at"):
                months_active = max(1, (datetime.now() - car["created_at"]).days / 30)
                expected_reservations = months_active  # Expect 1 reservation per month
                utilization = min(100, (reservation_count / expected_reservations) * 100)
            else:
                # If no created_at, use reservations_count as rough estimate
                utilization = min(100, reservation_count * 10)  # Rough estimate
            
            data.append(round(utilization, 2))
        
        return UtilizationChartData(labels=labels, data=data)
    
    except HTTPException:
        raise
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"An error occurred while fetching fleet utilization: {str(e)}"
        )