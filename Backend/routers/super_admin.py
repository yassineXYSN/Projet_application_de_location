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
auth_scheme = HTTPBearer()

# Database
client = connect_to_db()
db = client[os.getenv("MONGO_DB", "carrent")]
users_col = db["users"]
# ... existing code ...
users_col = db["users"]
brands_col = db["brands"]
models_col = db["models"]
categories_col = db["carcategories"]

# ... existing code ...

class BrandUpdateRequest(BaseModel):
    name: Optional[str] = None
    country: Optional[str] = None

class ModelUpdateRequest(BaseModel):
    name: Optional[str] = None
    brand_id: Optional[str] = None

class CategoryCreateRequest(BaseModel):
    name: str
    description: str
    image_url: Optional[str] = None

class CategoryUpdateRequest(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    image_url: Optional[str] = None

class CategoryResponse(BaseModel):
    _id: str
    name: str
    description: str
    image_url: Optional[str] = None

# ... existing code ...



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

# New Endpoints for Updates and Categories

@router.put("/brands/{brand_id}", response_model=BrandResponse)
def update_brand(brand_id: str, brand_data: BrandUpdateRequest, user: dict = Depends(get_super_admin_user)):
    """
    Update a car brand.
    """
    try:
        if not ObjectId.is_valid(brand_id):
            raise HTTPException(status_code=400, detail="Invalid brand ID")
        
        update_data = {k: v for k, v in brand_data.dict().items() if v is not None}
        if not update_data:
            raise HTTPException(status_code=400, detail="No data provided for update")
        
        update_data["updated_at"] = datetime.utcnow()
        
        result = brands_col.update_one(
            {"_id": ObjectId(brand_id)},
            {"$set": update_data}
        )
        
        if result.matched_count == 0:
            raise HTTPException(status_code=404, detail="Brand not found")
            
        updated_brand = brands_col.find_one({"_id": ObjectId(brand_id)})
        updated_brand["_id"] = str(updated_brand["_id"])
        return updated_brand
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error updating brand: {str(e)}")

@router.put("/models/{model_id}", response_model=ModelResponse)
def update_model(model_id: str, model_data: ModelUpdateRequest, user: dict = Depends(get_super_admin_user)):
    """
    Update a car model.
    """
    try:
        if not ObjectId.is_valid(model_id):
            raise HTTPException(status_code=400, detail="Invalid model ID")
            
        update_data = {k: v for k, v in model_data.dict().items() if v is not None}
        if not update_data:
            raise HTTPException(status_code=400, detail="No data provided for update")
            
        if "brand_id" in update_data:
            if not ObjectId.is_valid(update_data["brand_id"]):
                raise HTTPException(status_code=400, detail="Invalid brand ID")
            # Verify brand exists
            if not brands_col.find_one({"_id": ObjectId(update_data["brand_id"])}):
                raise HTTPException(status_code=400, detail="Brand not found")
        
        update_data["updated_at"] = datetime.utcnow()
        
        result = models_col.update_one(
            {"_id": ObjectId(model_id)},
            {"$set": update_data}
        )
        
        if result.matched_count == 0:
            raise HTTPException(status_code=404, detail="Model not found")
            
        updated_model = models_col.find_one({"_id": ObjectId(model_id)})
        updated_model["_id"] = str(updated_model["_id"])
        return updated_model
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error updating model: {str(e)}")

@router.post("/categories", response_model=CategoryResponse, status_code=status.HTTP_201_CREATED)
def create_category(category_data: CategoryCreateRequest, user: dict = Depends(get_super_admin_user)):
    """
    Create a new category.
    """
    try:
        # Check if category already exists
        existing = categories_col.find_one({"name": {"$regex": f"^{category_data.name}$", "$options": "i"}})
        if existing:
            raise HTTPException(status_code=400, detail=f"Category '{category_data.name}' already exists")
            
        category_doc = category_data.dict()
        category_doc["created_at"] = datetime.utcnow()
        category_doc["updated_at"] = datetime.utcnow()
        
        result = categories_col.insert_one(category_doc)
        
        return {
            "_id": str(result.inserted_id),
            **category_data.dict()
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error creating category: {str(e)}")

@router.put("/categories/{category_id}", response_model=CategoryResponse)
def update_category(category_id: str, category_data: CategoryUpdateRequest, user: dict = Depends(get_super_admin_user)):
    """
    Update a category.
    """
    try:
        if not ObjectId.is_valid(category_id):
            raise HTTPException(status_code=400, detail="Invalid category ID")
            
        update_data = {k: v for k, v in category_data.dict().items() if v is not None}
        if not update_data:
            raise HTTPException(status_code=400, detail="No data provided for update")
            
        update_data["updated_at"] = datetime.utcnow()
        
        result = categories_col.update_one(
            {"_id": ObjectId(category_id)},
            {"$set": update_data}
        )
        
        if result.matched_count == 0:
            raise HTTPException(status_code=404, detail="Category not found")
            
        updated_category = categories_col.find_one({"_id": ObjectId(category_id)})
        updated_category["_id"] = str(updated_category["_id"])
        return updated_category
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error updating category: {str(e)}")

@router.delete("/categories/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_category(category_id: str, user: dict = Depends(get_super_admin_user)):
    """
    Delete a category.
    """
    try:
        if not ObjectId.is_valid(category_id):
            raise HTTPException(status_code=400, detail="Invalid category ID")
            
        result = categories_col.delete_one({"_id": ObjectId(category_id)})
        
        if result.deleted_count == 0:
            raise HTTPException(status_code=404, detail="Category not found")
            
        return None
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error deleting category: {str(e)}")

