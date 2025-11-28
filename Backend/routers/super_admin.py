from datetime import datetime, timedelta
import os
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, status, Body
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from jose import JWTError, jwt
from passlib.context import CryptContext
from pydantic import BaseModel, EmailStr, Field
from bson import ObjectId

from database.connection import connect_to_db

router = APIRouter(prefix="/super-admin", tags=["super-admin"])

# Config
SECRET_KEY = os.getenv("JWT_SECRET")
ALGORITHM = os.getenv("JWT_ALGORITHM")
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("JWT_EXPIRE_MINUTES", "30"))

# Password hashing
pwd_context = CryptContext(schemes=["pbkdf2_sha256"], deprecated="auto")

# Database
client = connect_to_db()
db = client[os.getenv("MONGO_DB", "carrent")]
users_col = db["users"]
brands_col = db["brands"]
models_col = db["models"]

auth_scheme = HTTPBearer(auto_error=False)

# Super admin email (configured via environment variable)
SUPER_ADMIN_EMAIL = os.getenv("SUPER_ADMIN_EMAIL", "superadmin@carrent.com")
SUPER_ADMIN_PASSWORD = os.getenv("SUPER_ADMIN_PASSWORD", "superadmin123")


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)


def create_access_token(subject: dict, expires_delta: Optional[timedelta] = None) -> str:
    to_encode = subject.copy()
    expire = datetime.utcnow() + (expires_delta or timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES))
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)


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


def get_super_admin_user(credentials: HTTPAuthorizationCredentials | None = Depends(auth_scheme)) -> dict:
    """Verify super admin token and return user info."""
    if not credentials or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated. Please provide a valid bearer token."
        )
    
    claims = _decode_token(credentials.credentials)
    
    # Check if it's a super admin token
    if claims.get("role") != "super_admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied. Super admin privileges required."
        )
    
    return claims


# Request/Response Models
class SuperAdminLoginRequest(BaseModel):
    email: EmailStr
    password: str


class SuperAdminLoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    role: str = "super_admin"


class BrandCreateRequest(BaseModel):
    name: str
    country: str


class BrandResponse(BaseModel):
    _id: str
    name: str
    country: str


class ModelCreateRequest(BaseModel):
    name: str
    brand_id: str


class ModelResponse(BaseModel):
    _id: str
    name: str
    brand_id: str


class SellerCreateRequest(BaseModel):
    company_name: str
    email: EmailStr
    password: str
    address: str
    phone_number: str
    profile_picture: Optional[str] = None


class SellerResponse(BaseModel):
    _id: str
    company_name: str
    email: str
    address: str
    phone_number: str
    role: str
    profile_picture: Optional[str] = None
    is_email_verified: bool


# Endpoints
@router.post("/login", response_model=SuperAdminLoginResponse)
def super_admin_login(login_data: SuperAdminLoginRequest):
    """
    Super admin login with email and password.
    """
    # Check credentials
    if login_data.email != SUPER_ADMIN_EMAIL:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password"
        )
    
    # Verify password (compare plain text for simplicity)
    if login_data.password != SUPER_ADMIN_PASSWORD:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password"
        )
    
    # Create token
    access_token = create_access_token({
        "sub": "super_admin",
        "email": SUPER_ADMIN_EMAIL,
        "role": "super_admin"
    })
    
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "role": "super_admin"
    }


@router.post("/brands", response_model=BrandResponse, status_code=status.HTTP_201_CREATED)
def create_brand(brand_data: BrandCreateRequest, user: dict = Depends(get_super_admin_user)):
    """
    Create a new car brand.
    """
    try:
        # Check if brand already exists
        existing = brands_col.find_one({"name": {"$regex": f"^{brand_data.name}$", "$options": "i"}})
        if existing:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Brand '{brand_data.name}' already exists"
            )
        
        # Create brand document
        brand_doc = {
            "name": brand_data.name,
            "country": brand_data.country,
            "created_at": datetime.utcnow(),
            "updated_at": datetime.utcnow()
        }
        
        result = brands_col.insert_one(brand_doc)
        
        if not result.inserted_id:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to create brand"
            )
        
        return {
            "_id": str(result.inserted_id),
            "name": brand_data.name,
            "country": brand_data.country
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error creating brand: {str(e)}"
        )


@router.post("/models", response_model=ModelResponse, status_code=status.HTTP_201_CREATED)
def create_model(model_data: ModelCreateRequest, user: dict = Depends(get_super_admin_user)):
    """
    Create a new car model.
    """
    try:
        # Verify brand exists
        try:
            brand = brands_col.find_one({"_id": ObjectId(model_data.brand_id)})
            if not brand:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Brand with ID {model_data.brand_id} not found"
                )
        except Exception as e:
            if isinstance(e, HTTPException):
                raise e
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid brand ID format: {str(e)}"
            )
        
        # Check if model already exists for this brand
        existing = models_col.find_one({
            "name": {"$regex": f"^{model_data.name}$", "$options": "i"},
            "brand_id": model_data.brand_id
        })
        if existing:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Model '{model_data.name}' already exists for this brand"
            )
        
        # Create model document
        model_doc = {
            "name": model_data.name,
            "brand_id": model_data.brand_id,
            "created_at": datetime.utcnow(),
            "updated_at": datetime.utcnow()
        }
        
        result = models_col.insert_one(model_doc)
        
        if not result.inserted_id:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to create model"
            )
        
        return {
            "_id": str(result.inserted_id),
            "name": model_data.name,
            "brand_id": model_data.brand_id
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error creating model: {str(e)}"
        )


@router.post("/sellers", response_model=SellerResponse, status_code=status.HTTP_201_CREATED)
def create_seller(seller_data: SellerCreateRequest, user: dict = Depends(get_super_admin_user)):
    """
    Create a new seller account.
    """
    try:
        # Check if email already exists
        existing = users_col.find_one({"email": seller_data.email})
        if existing:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Email {seller_data.email} is already registered"
            )
        
        # Create seller document
        now = datetime.utcnow()
        seller_doc = {
            "company_name": seller_data.company_name,
            "address": seller_data.address,
            "phone_number": seller_data.phone_number,
            "email": seller_data.email,
            "password_hash": hash_password(seller_data.password),
            "role": "seller",
            "profile_picture": seller_data.profile_picture,
            "created_at": now,
            "updated_at": now,
            "is_email_verified": True  # Auto-verify sellers created by super admin
        }
        
        result = users_col.insert_one(seller_doc)
        
        if not result.inserted_id:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to create seller account"
            )
        
        # Return seller without password
        created = users_col.find_one({"_id": result.inserted_id}, {"password_hash": 0})
        
        return {
            "_id": str(created["_id"]),
            "company_name": created["company_name"],
            "email": created["email"],
            "address": created["address"],
            "phone_number": created["phone_number"],
            "role": created["role"],
            "profile_picture": created.get("profile_picture"),
            "is_email_verified": created.get("is_email_verified", False)
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error creating seller: {str(e)}"
        )


@router.get("/me")
def get_super_admin_info(user: dict = Depends(get_super_admin_user)):
    """
    Get current super admin information.
    """
    return {
        "email": user.get("email"),
        "role": user.get("role")
        }

