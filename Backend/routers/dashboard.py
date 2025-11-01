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

