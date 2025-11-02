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
        from datetime import date
        from database.models import ReservationStatus
        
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
        
        # Get reservations collection
        reservations_col = db["reservations"]
        cars_col = db["cars"]
        users_col = db["users"]
        
        # Build query for active reservations
        # Get reservations that are pending or confirmed and haven't ended yet
        # We'll filter by status and then check dates in Python to handle both date objects and strings
        
        # If seller_id is provided, first get all car IDs for this seller
        if seller_id:
            car_ids = [str(doc["_id"]) for doc in cars_col.find(
                {"seller_id": seller_id},
                {"_id": 1}
            )]
            
            if not car_ids:
                return []
            
            # Get active reservations for these cars (pending or confirmed status)
            query = {
                "car_id": {"$in": car_ids},
                "status": {"$in": [ReservationStatus.confirmed.value, ReservationStatus.pending.value]}
            }
        else:
            # Get all active reservations for admin
            query = {
                "status": {"$in": [ReservationStatus.confirmed.value, ReservationStatus.pending.value]}
            }
        
        # Fetch reservations
        reservations_cursor = reservations_col.find(query).sort("start_date", 1).limit(20)
        reservations = list(reservations_cursor)
        
        # Filter by date in Python (handles both date objects and ISO strings)
        today = date.today()
        filtered_reservations = []
        
        for res in reservations:
            # Handle both date objects and ISO string dates
            end_date_value = res.get("end_date")
            if end_date_value:
                if isinstance(end_date_value, date):
                    end_date_obj = end_date_value
                elif isinstance(end_date_value, str):
                    try:
                        end_date_obj = date.fromisoformat(end_date_value)
                    except ValueError:
                        continue
                else:
                    continue
                
                # Only include reservations that haven't ended yet
                if end_date_obj >= today:
                    filtered_reservations.append(res)
        
        # Enrich with car and customer data
        enriched_reservations = []
        for res in filtered_reservations:
            # Get car details
            car = None
            try:
                car_doc = cars_col.find_one({"_id": ObjectId(res["car_id"])})
                if car_doc:
                    car = {
                        "brand": car_doc.get("brand", "Unknown"),
                        "model": car_doc.get("model", "Unknown"),
                        "year": car_doc.get("year", 0),
                        "color": car_doc.get("color", ""),
                        "pictures": car_doc.get("pictures", [])
                    }
            except Exception:
                pass
            
            # Get customer details
            customer = None
            try:
                customer_doc = users_col.find_one({"_id": ObjectId(res["user_id"])}, {"first_name": 1, "last_name": 1, "company_name": 1, "email": 1, "phone_number": 1})
                if customer_doc:
                    name = customer_doc.get("company_name") if customer_doc.get("company_name") else f"{customer_doc.get('first_name', '')} {customer_doc.get('last_name', '')}".strip()
                    customer = {
                        "name": name or "Unknown",
                        "email": customer_doc.get("email", ""),
                        "phone_number": customer_doc.get("phone_number", "")
                    }
            except Exception:
                pass
            
            # Get location names (if available)
            locations_col = db["locations"]
            pickup_location = None
            dropoff_location = None
            try:
                if res.get("pickup_location_id"):
                    pickup_loc = locations_col.find_one({"_id": ObjectId(res["pickup_location_id"])})
                    if pickup_loc:
                        pickup_location = pickup_loc.get("name", "")
            except Exception:
                pass
            
            try:
                if res.get("dropoff_location_id"):
                    dropoff_loc = locations_col.find_one({"_id": ObjectId(res["dropoff_location_id"])})
                    if dropoff_loc:
                        dropoff_location = dropoff_loc.get("name", "")
            except Exception:
                pass
            
            enriched_reservation = {
                "_id": str(res["_id"]),
                "user_id": str(res["user_id"]),
                "car_id": str(res["car_id"]),
                "car": car,
                "customer": customer,
                "start_date": res["start_date"].isoformat() if hasattr(res["start_date"], "isoformat") else str(res["start_date"]),
                "end_date": res["end_date"].isoformat() if hasattr(res["end_date"], "isoformat") else str(res["end_date"]),
                "pickup_location": pickup_location,
                "dropoff_location": dropoff_location,
                "status": res["status"],
                "total_price": res["total_price"],
                "created_at": res.get("created_at").isoformat() if res.get("created_at") and hasattr(res.get("created_at"), "isoformat") else None
            }
            
            enriched_reservations.append(enriched_reservation)
        
        return enriched_reservations
    
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"An error occurred while fetching current reservations: {str(e)}"
        )

