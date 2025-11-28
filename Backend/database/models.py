from __future__ import annotations

from datetime import date, datetime
from enum import Enum
from typing import List, Optional

from bson import ObjectId
from pydantic import BaseModel, Field, ConfigDict, GetCoreSchemaHandler
from pydantic_core import core_schema
from typing import List, Optional, Any


class PyObjectId(ObjectId):
    @classmethod
    def __get_pydantic_core_schema__(
        cls, source_type: Any, handler: GetCoreSchemaHandler
    ) -> core_schema.CoreSchema:
        
        str_schema = core_schema.chain_schema(
            [
                core_schema.str_schema(),
                core_schema.no_info_plain_validator_function(cls.validate),
            ]
        )

        return core_schema.json_or_python_schema(
            json_schema=str_schema,
            python_schema=core_schema.union_schema(
                [
                    core_schema.is_instance_schema(ObjectId),
                    str_schema,
                ]
            ),
            serialization=core_schema.plain_serializer_function_ser_schema(str),
        )

    @classmethod
    def validate(cls, v):
        if not ObjectId.is_valid(v):
            raise ValueError("Invalid objectid")
        return ObjectId(v)


class BaseDocument(BaseModel):
    """Common Mongo-style base with PyObjectId `_id`."""

    id: Optional[PyObjectId] = Field(default=None, alias="_id")

    model_config = ConfigDict(
        populate_by_name=True,
        from_attributes=True,
    )


# ===== Enums =====
class UserRole(str, Enum):
    customer = "customer"
    admin = "admin"
    seller = "seller"


class NationalIdType(str, Enum):
    passport = "passport"
    national_id = "national_id"


class FuelType(str, Enum):
    petrol = "petrol"
    diesel = "diesel"
    electric = "electric"
    hybrid = "hybrid"


class Transmission(str, Enum):
    manual = "manual"
    automatic = "automatic"


class ReservationStatus(str, Enum):
    pending = "pending"
    confirmed = "confirmed"
    refused = "refused"
    canceled = "canceled"
    completed = "completed"
    started = "started"
    ended = "ended"


# ===== Users =====
# Base User class with common fields for all user types
class User(BaseDocument):
    address: str
    phone_number: str
    email: str
    password_hash: str
    role: UserRole = UserRole.customer
    profile_picture: Optional[str] = None
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


# Customer class - inherits from User and adds customer-specific fields
class Customer(User):
    first_name: str
    last_name: str
    birth_date: date
    national_id: str
    national_id_type: NationalIdType = NationalIdType.national_id
    national_id_front_image: Optional[str] = None
    national_id_back_image: Optional[str] = None
    rental_history: List[str] = Field(default_factory=list)


# Seller class - inherits from User and adds seller-specific fields
class Seller(User):
    company_name: str


# Admin class - inherits from User (can add admin-specific fields later)
class Admin(User):
    pass


# ===== Locations =====
class Location(BaseDocument):
    name: str
    address: str
    city: str
    country: str
    latitude: Optional[float] = None
    longitude: Optional[float] = None


# ===== Brands =====
class Brand(BaseDocument):
    name: str
    country: str


# ===== Car Categories =====
class CarCategory(BaseDocument):
    name: str
    description: str


# ===== Cars =====
class CarReview(BaseModel):
    user_id: PyObjectId
    rating: float
    comment: Optional[str] = None
    created_at: Optional[datetime] = None

    model_config = ConfigDict(
        populate_by_name=True,
        from_attributes=True,
        arbitrary_types_allowed=True,
    )


class CarExpense(BaseModel):
    description: str
    amount: float
    date: Optional[datetime] = None


class Car(BaseDocument):
    brand: PyObjectId  # references Brand._id
    model: str
    category_id: PyObjectId  # references CarCategory._id
    year: int
    color: str
    seller_id: PyObjectId
    fuel_type: FuelType
    transmission: Transmission
    torque: Optional[float] = None
    horsepower: Optional[float] = None
    fuel_consumption: Optional[float] = None
    price_per_day: float
    purchase_price: Optional[float] = None
    likes: Optional[int] = 0
    pictures: List[str] = Field(default_factory=list)
    reviews: List[CarReview] = Field(default_factory=list)
    reservations_count: Optional[int] = 0
    total_income: Optional[float] = 0.0
    expenses: List[CarExpense] = Field(default_factory=list)
    is_available: bool
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
    


# ===== Reservations =====
class Reservation(BaseDocument):
    user_id: PyObjectId
    car_id: PyObjectId
    start_date: date
    end_date: date
    pickup_location: str
    dropoff_location: str
    status: ReservationStatus = ReservationStatus.pending
    total_price: float
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


