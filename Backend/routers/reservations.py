import os
from datetime import date, datetime
from typing import Optional
from fastapi import HTTPException, APIRouter, Depends, status, Body, BackgroundTasks
from routers.auth import send_email
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from jose import jwt, JWTError
from database.connection import connect_to_db
from database.models import ReservationStatus
from bson import ObjectId
from pydantic import BaseModel

client = connect_to_db()
db = client[os.getenv("MONGO_DB", "carrent")]
reservations_col = db["reservations"]
cars_col = db["cars"]
users_col = db["users"]

# Router setup (defined later, we need to ensure the variable exists if used later, but here we define it)
# Wait, 'router' was defined at line 19 in original.
# The previous edit kept 'router = ...' ? No, I replaced it.
# Let's put 'router' definition here.

router = APIRouter(prefix="/reservations", tags=["reservations"])
auth_scheme = HTTPBearer(auto_error=False)

SECRET_KEY = os.getenv("JWT_SECRET")
ALGORITHM = os.getenv("JWT_ALGORITHM")


# -- Serialization helpers -------------------------------------------------
def _serialize_val(v):
    """Recursively convert types that aren't JSON serializable by FastAPI.

    - ObjectId -> str
    - datetime/date -> ISO string
    - dict/list -> recurse
    """
    # Import here to avoid top-level import issues in some test environments
    try:
        from bson import ObjectId as _OID
    except Exception:
        _OID = ObjectId

    if isinstance(v, _OID):
        return str(v)
    if isinstance(v, (datetime, date)):
        return v.isoformat()
    if isinstance(v, dict):
        return {k: _serialize_val(val) for k, val in v.items()}
    if isinstance(v, list):
        return [_serialize_val(x) for x in v]
    return v


def _serialize_doc(doc: dict) -> dict:
    if doc is None:
        return doc
    return {k: _serialize_val(v) for k, v in doc.items()}

# -------------------------------------------------------------------------


def _decode_token(token: str) -> dict:
    try:
        return jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    except JWTError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")


def get_current_user_id(credentials: HTTPAuthorizationCredentials | None = Depends(auth_scheme)) -> str:
    if not credentials or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated. Please provide a valid bearer token.")
    claims = _decode_token(credentials.credentials)
    user_id = claims.get("sub")
    if not user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token. User ID not found in token.")
    return user_id


def get_current_user_role(user_id: str) -> Optional[str]:
    """Get the role of the current user."""
    try:
        from bson import ObjectId
        user = users_col.find_one({"_id": ObjectId(user_id)}, {"role": 1})
        if user:
            return user.get("role")
        return None
    except Exception:
        return None


class StatusUpdateRequest(BaseModel):
    status: str

# Helper for email template
def create_reservation_status_email(user_name: str, status: str, car_model: str, start_date: str, end_date: str) -> str:
    color = "#28a745" if status == "confirmed" else "#dc3545"
    status_display = status.capitalize()
    
    return f"""
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="utf-8">
        <style>
            body {{ font-family: Arial, sans-serif; line-height: 1.6; color: #333; }}
            .container {{ max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #ddd; border-radius: 5px; }}
            .header {{ background-color: {color}; color: white; padding: 15px; text-align: center; border-radius: 5px 5px 0 0; }}
            .content {{ padding: 20px; }}
            .footer {{ text-align: center; font-size: 12px; color: #777; margin-top: 20px; }}
            .details {{ background-color: #f9f9f9; padding: 15px; border-radius: 5px; margin: 15px 0; }}
        </style>
    </head>
    <body>
        <div class="container">
            <div class="header">
                <h2>Reservation {status_display}</h2>
            </div>
            <div class="content">
                <p>Hello {user_name},</p>
                <p>Your reservation for <strong>{car_model}</strong> has been <strong>{status}</strong>.</p>
                
                <div class="details">
                    <p><strong>Car:</strong> {car_model}</p>
                    <p><strong>Status:</strong> <span style="color: {color}; font-weight: bold;">{status_display}</span></p>
                    <p><strong>From:</strong> {start_date}</p>
                    <p><strong>To:</strong> {end_date}</p>
                </div>
                
                <p>Thank you for choosing us!</p>
            </div>
            <div class="footer">
                <p>&copy; 2025 CarRent. All rights reserved.</p>
            </div>
        </div>
    </body>
    </html>
    """

@router.patch("/{reservation_id}")
def update_reservation_status(
    reservation_id: str, 
    payload: StatusUpdateRequest = Body(...), 
    user_id: str = Depends(get_current_user_id),
    background_tasks: BackgroundTasks = BackgroundTasks() # Add BackgroundTasks
):
    """Update the status of a reservation."""
    try:
        import logging
        logger = logging.getLogger(__name__)
        
        logger.info(f"[DEBUG] update_reservation_status called - reservation_id: {reservation_id}, user_id: {user_id}, status: {payload.status}")
        
        new_status = payload.status
        if not new_status:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Missing status")

        # Validate reservation_id
        try:
            reservation_obj_id = ObjectId(reservation_id)
        except Exception:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid reservation ID")

        # Find reservation
        reservation = reservations_col.find_one({"_id": reservation_obj_id})
        if not reservation:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Reservation not found")

        logger.info(f"[DEBUG] Found reservation - car_id: {reservation.get('car_id')}, user_id: {reservation.get('user_id')}")

        # Handle car_id - it might be stored as string or ObjectId
        car_id = reservation.get("car_id")
        if not car_id:
            raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Reservation has no car_id")

        # Convert car_id to ObjectId if it's a string
        try:
            if isinstance(car_id, str):
                car_obj_id = ObjectId(car_id)
            else:
                car_obj_id = car_id
        except Exception:
            raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Invalid car_id in reservation")

        # Find car
        car = cars_col.find_one({"_id": car_obj_id})
        if not car:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Car not found for this reservation")

        # Check authorization - user must be the seller of the car or an admin
        user_role = get_current_user_role(user_id)
        seller_id = car.get("seller_id")
        
        # Convert seller_id to string for comparison
        seller_id_str = str(seller_id) if seller_id else None
        
        logger.info(f"[DEBUG] Authorization check - user_role: {user_role}, seller_id: {seller_id_str}, user_id: {user_id}")
        
        if user_role != "admin" and seller_id_str != user_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN, 
                detail="You are not authorized to update this reservation. Only the car owner or an admin can update reservations."
            )

        # Update reservation status
        from datetime import datetime
        update_result = reservations_col.update_one(
            {"_id": reservation_obj_id}, 
            {"$set": {"status": new_status, "updated_at": datetime.utcnow()}}
        )
        
        if update_result.matched_count == 0:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Reservation not found")
        
        # Send Email Notification
        if new_status in ["confirmed", "refused", "canceled"]:
            try:
                # Get User Details
                res_user_id = reservation.get("user_id")
                res_user = users_col.find_one({"_id": ObjectId(res_user_id)})
                
                if res_user and res_user.get("email"):
                    user_email = res_user.get("email")
                    user_name = res_user.get("first_name", "Customer")
                    # Car is already fetched as 'car' variable above
                    car_doc_email = car 
                    
                    # Handle brand which might be ObjectId or string (if populated)
                    # In this function, 'car' comes from find_one, so fields are raw. 
                    # Brand is likely ObjectId reference unless we looked it up, 
                    # but database/models.py says brand: PyObjectId.
                    # Ideally we should resolve brand name, but for now we'll use what we have
                    # or try to look it up if it's an ID.
                    
                    brand_val = car_doc_email.get('brand', '')
                    
                    # Try to resolve brand name if it looks like an ObjectId
                    try:
                        # If brand_val is likely an ObjectId or string repr of it
                        if isinstance(brand_val, ObjectId) or (isinstance(brand_val, str) and len(brand_val) == 24):
                            brand_doc = db["brands"].find_one({"_id": ObjectId(brand_val)})
                            if brand_doc:
                                brand_val = brand_doc.get("name", brand_val)
                    except Exception as e:
                        logger.warning(f"[DEBUG] Failed to resolve brand name: {e}")

                    model_val = car_doc_email.get('model', '')
                    car_model_str = f"{brand_val} {model_val}"
                    
                    # Format dates
                    start_date = reservation.get("start_date")
                    end_date = reservation.get("end_date")
                    if isinstance(start_date, datetime): start_date = start_date.date()
                    if isinstance(end_date, datetime): end_date = end_date.date()
                    
                    subject = f"Reservation Status Update: {new_status.capitalize()}"
                    html_content = create_reservation_status_email(
                        user_name=str(user_name),
                        status=new_status,
                        car_model=str(car_model_str),
                        start_date=str(start_date),
                        end_date=str(end_date)
                    )
                    
                    background_tasks.add_task(send_email, user_email, subject, html_content)
                    logger.info(f"[DEBUG] Queued email notification for {user_email}")
            except Exception as e:
                logger.error(f"[ERROR] Failed to queue email notification: {str(e)}")
                # Don't fail the request if email fails
        
        logger.info(f"[DEBUG] Reservation status updated successfully")
        return {"message": "Reservation status updated successfully", "status": new_status}
        
    except HTTPException:
        raise
    except Exception as e:
        import logging
        import traceback
        logger = logging.getLogger(__name__)
        logger.error(f"[DEBUG] Exception in update_reservation_status: {str(e)}")
        traceback.print_exc()
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"An error occurred while updating reservation status: {str(e)}")


@router.delete("/{reservation_id}")
def delete_reservation(
    reservation_id: str,
    user_id: str = Depends(get_current_user_id)
):
    """Delete a reservation. Only canceled reservations can be deleted."""
    try:
        import logging
        logger = logging.getLogger(__name__)
        
        logger.info(f"[DEBUG] delete_reservation called - reservation_id: {reservation_id}, user_id: {user_id}")
        
        # Validate reservation_id
        try:
            reservation_obj_id = ObjectId(reservation_id)
        except Exception:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid reservation ID")

        # Find reservation
        reservation = reservations_col.find_one({"_id": reservation_obj_id})
        if not reservation:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Reservation not found")

        logger.info(f"[DEBUG] Found reservation - status: {reservation.get('status')}, car_id: {reservation.get('car_id')}")

        # Only allow deleting canceled reservations
        if reservation.get("status") != "canceled":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Only canceled reservations can be deleted"
            )

        # Handle car_id - it might be stored as string or ObjectId
        car_id = reservation.get("car_id")
        if not car_id:
            raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Reservation has no car_id")

        # Convert car_id to ObjectId if it's a string
        try:
            if isinstance(car_id, str):
                car_obj_id = ObjectId(car_id)
            else:
                car_obj_id = car_id
        except Exception:
            raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Invalid car_id in reservation")

        # Find car
        car = cars_col.find_one({"_id": car_obj_id})
        if not car:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Car not found for this reservation")

        # Check authorization - user must be the seller of the car or an admin
        user_role = get_current_user_role(user_id)
        seller_id = car.get("seller_id")
        
        # Convert seller_id to string for comparison
        seller_id_str = str(seller_id) if seller_id else None
        
        logger.info(f"[DEBUG] Authorization check - user_role: {user_role}, seller_id: {seller_id_str}, user_id: {user_id}")
        
        if user_role != "admin" and seller_id_str != user_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN, 
                detail="You are not authorized to delete this reservation. Only the car owner or an admin can delete reservations."
            )

        # Delete reservation
        delete_result = reservations_col.delete_one({"_id": reservation_obj_id})
        
        if delete_result.deleted_count == 0:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Reservation not found")
        
        logger.info(f"[DEBUG] Reservation deleted successfully")
        return {"message": "Reservation deleted successfully"}
        
    except HTTPException:
        raise
    except Exception as e:
        import logging
        import traceback
        logger = logging.getLogger(__name__)
        logger.error(f"[DEBUG] Exception in delete_reservation: {str(e)}")
        traceback.print_exc()
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"An error occurred while deleting reservation: {str(e)}")


@router.get("/seller")
def get_reservations_for_seller(user_id: str = Depends(get_current_user_id)):
    """Get all reservations for the current seller with car and user details."""
    try:
        import logging
        logger = logging.getLogger(__name__)
        
        logger.info(f"[DEBUG] get_reservations_for_seller called with user_id: {user_id}")
        
        # Debug: Count total reservations
        total_count = reservations_col.count_documents({})
        logger.info(f"[DEBUG] Total reservations in database: {total_count}")
        
        # Debug: Check what car_id format is used in reservations
        sample_res = list(reservations_col.find({}).limit(5))
        logger.info(f"[DEBUG] Sample reservation car_id types: {[type(r.get('car_id')).__name__ + ' - ' + str(r.get('car_id')) for r in sample_res]}")
        
        # Debug: Get seller's cars
        seller_cars = list(cars_col.find({"seller_id": ObjectId(user_id)}, {"_id": 1}))
        seller_car_ids = [car["_id"] for car in seller_cars]
        logger.info(f"[DEBUG] Seller has {len(seller_car_ids)} cars: {[str(cid) for cid in seller_car_ids]}")
        
        # Debug: Check reservations directly for these cars
        direct_query = {"car_id": {"$in": seller_car_ids}}
        direct_count = reservations_col.count_documents(direct_query)
        logger.info(f"[DEBUG] Reservations directly matching seller's car_ids: {direct_count}")
        
        pipeline = [
            {
                "$lookup": {
                    "from": "cars",
                    "localField": "car_id",
                    "foreignField": "_id",
                    "as": "car"
                }
            },
            {
                "$unwind": "$car"
            },
            {
                "$match": {"car.seller_id": ObjectId(user_id)}
            },
            {
                "$lookup": {
                    "from": "users",
                    "localField": "user_id",
                    "foreignField": "_id",
                    "as": "user"
                }
            },
            {
                "$unwind": "$user"
            },
            {
                "$project": {
                    "car.seller_id": 0,
                    "user.password": 0
                }
            }
        ]
        
        logger.info(f"[DEBUG] Executing aggregation pipeline...")
        reservations = list(reservations_col.aggregate(pipeline))
        logger.info(f"[DEBUG] Found {len(reservations)} reservations after aggregation")
        
        if reservations:
            logger.info(f"[DEBUG] First reservation: ID={reservations[0].get('_id')}, Car={reservations[0].get('car', {}).get('brand', 'N/A')}, Status={reservations[0].get('status')}")
        
        serialized = [_serialize_doc(res) for res in reservations]
        logger.info(f"[DEBUG] Returning {len(serialized)} serialized reservations")
        
        return serialized
    except Exception as e:
        import logging
        import traceback
        logger = logging.getLogger(__name__)
        logger.error(f"[DEBUG] Exception in get_reservations_for_seller: {str(e)}")
        traceback.print_exc()
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))


@router.get("/car/{car_id}")
def get_reservations_by_car(car_id: str):
    """Get all reservations for a specific car."""
    try:
        # car_id is stored as an ObjectId in the DB
        try:
            car_obj_id = car_id
        except Exception:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid car ID")

        reservations = reservations_col.find({"car_id": car_obj_id})
        return [_serialize_doc(res) for res in reservations]
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))


@router.post("", status_code=status.HTTP_201_CREATED)
def create_reservation(payload: dict, user_id: str = Depends(get_current_user_id)):
    """
    Create a reservation for a car. Status defaults to pending.
    Only customers can create reservations.
    Expected payload: { car_id, start_date, end_date, pickup_location, dropoff_location }
    Dates as ISO strings YYYY-MM-DD.
    """
    try:
        # Check user role - only customers can create reservations
        user_role = get_current_user_role(user_id)
        if not user_role:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User not found"
            )
        
        if user_role != "customer":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied. Only customers can create reservations."
            )
        
        car_id = payload.get("car_id")
        start_date_str = payload.get("start_date")
        end_date_str = payload.get("end_date")
        pickup_location = payload.get("pickup_location")
        dropoff_location = payload.get("dropoff_location")

        if not car_id or not start_date_str or not end_date_str or not pickup_location or not dropoff_location:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Missing required fields")

        # Validate dates
        try:
            start_dt = date.fromisoformat(start_date_str)
            end_dt = date.fromisoformat(end_date_str)
        except Exception:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid date format. Use YYYY-MM-DD")

        if end_dt <= start_dt:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="End date must be after start date")

        # Validate car
        try:
            from bson import ObjectId
            car_obj_id = ObjectId(car_id)
        except Exception:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid car ID")

        car_doc = cars_col.find_one({"_id": car_obj_id})
        if not car_doc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Car not found")

        # Compute total price
        days = (end_dt - start_dt).days
        price_per_day = float(car_doc.get("price_per_day", 0.0))
        total_price = round(days * price_per_day, 2)

        now = datetime.utcnow()
        res_doc = {
            "user_id": user_id,   
            "car_id": car_id,
            "start_date": datetime.combine(start_dt, datetime.min.time()),
            "end_date": datetime.combine(end_dt, datetime.min.time()),
            "pickup_location": pickup_location,
            "dropoff_location": dropoff_location,
            "status": ReservationStatus.pending.value,
            "total_price": total_price,
            "created_at": now,
            "updated_at": now
        }

        result = reservations_col.insert_one(res_doc)
        if not result.inserted_id:
            raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Failed to create reservation")

        # Build a serializable response: convert ObjectId and datetime values to strings
        res_doc_with_id = {"_id": result.inserted_id, **res_doc}
        return _serialize_doc(res_doc_with_id)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Error creating reservation: {str(e)}")


def get_active_reservations_count(seller_id: Optional[str] = None) -> int:
    """
    Get count of active reservations (confirmed and pending).
    If seller_id is provided, only count reservations for cars belonging to that seller.
    """
    try:
        # If seller_id is provided, first get all car IDs for this seller
        if seller_id:
            # Convert seller_id to ObjectId
            seller_cars = list(cars_col.find({"seller_id": ObjectId(seller_id)}, {"_id": 1}))
            car_ids_obj = [car["_id"] for car in seller_cars]
            
            if not car_ids_obj:
                return 0
            
            # Create list of car_ids as strings too
            car_ids_str = [str(cid) for cid in car_ids_obj]
            
            # Count reservations for these cars with active statuses
            query = {
                "$or": [
                    {"car_id": {"$in": car_ids_obj}},
                    {"car_id": {"$in": car_ids_str}}
                ],
                "status": {"$in": [ReservationStatus.confirmed.value, ReservationStatus.pending.value]}
            }
        else:
            # Count all active reservations
            query = {
                "status": {"$in": [ReservationStatus.confirmed.value, ReservationStatus.pending.value]}
            }
        
        count = reservations_col.count_documents(query)
        return count
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Error counting active reservations: {str(e)}"
        )


def get_total_income(seller_id: Optional[str] = None) -> float:
    """
    Get total income from completed and confirmed reservations.
    If seller_id is provided, only count income from cars belonging to that seller.
    """
    try:
        # If seller_id is provided, first get all car IDs for this seller
        if seller_id:
            # Convert seller_id to ObjectId
            seller_cars = list(cars_col.find({"seller_id": ObjectId(seller_id)}, {"_id": 1}))
            car_ids_obj = [car["_id"] for car in seller_cars]
            
            if not car_ids_obj:
                return 0.0
            
            # Create list of car_ids as strings too
            car_ids_str = [str(cid) for cid in car_ids_obj]
            
            # Sum total_price from completed/confirmed reservations for these cars
            pipeline = [
                {
                    "$match": {
                        "$or": [
                            {"car_id": {"$in": car_ids_obj}},
                            {"car_id": {"$in": car_ids_str}}
                        ],
                        "status": {"$in": [ReservationStatus.completed.value, ReservationStatus.confirmed.value]}
                    }
                },
                {
                    "$group": {
                        "_id": None,
                        "total": {"$sum": "$total_price"}
                    }
                }
            ]
        else:
            # Sum all completed/confirmed reservations
            pipeline = [
                {
                    "$match": {
                        "status": {"$in": [ReservationStatus.completed.value, ReservationStatus.confirmed.value]}
                    }
                },
                {
                    "$group": {
                        "_id": None,
                        "total": {"$sum": "$total_price"}
                    }
                }
            ]
        
        result = list(reservations_col.aggregate(pipeline))
        total_income = result[0]["total"] if result else 0.0
        return float(total_income)
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Error calculating total income: {str(e)}"
        )

