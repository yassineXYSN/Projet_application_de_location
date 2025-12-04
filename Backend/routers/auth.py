from datetime import datetime, timedelta, date
import os
from typing import Optional, List
import urllib.parse
import httpx

import shutil
import uuid
from fastapi import APIRouter, Depends, HTTPException, status, BackgroundTasks, UploadFile, File
from fastapi.security import OAuth2PasswordRequestForm, HTTPBearer, HTTPAuthorizationCredentials
from fastapi.responses import RedirectResponse, JSONResponse
from jose import JWTError, jwt
from passlib.context import CryptContext
from pydantic import BaseModel, EmailStr, Field
import smtplib
import ssl
from email.message import EmailMessage

from database.connection import connect_to_db


router = APIRouter(prefix="/auth", tags=["auth"])

# ----- Config / Settings -----
SECRET_KEY = os.getenv("JWT_SECRET")
ALGORITHM = os.getenv("JWT_ALGORITHM")
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("JWT_EXPIRE_MINUTES"))

# Switch to pbkdf2_sha256 to avoid bcrypt backend/version issues and 72-byte limit
pwd_context = CryptContext(schemes=["pbkdf2_sha256"], deprecated="auto")

client = connect_to_db()
db = client[os.getenv("MONGO_DB", "carrent")]
users_col = db["users"]
auth_scheme = HTTPBearer(auto_error=False)


# ----- Utils -----
def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)


def create_access_token(subject: dict, expires_delta: Optional[timedelta] = None) -> str:
    to_encode = subject.copy()
    expire = datetime.utcnow() + (expires_delta or timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES))
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)


def send_email(to_email: str, subject: str, html_body: str) -> None:
    host = os.getenv("SMTP_HOST")
    port = int(os.getenv("SMTP_PORT")) if os.getenv("SMTP_PORT") else 587
    username = os.getenv("SMTP_USER")
    password = os.getenv("SMTP_PASS")
    from_email = os.getenv("SMTP_FROM", username or "")

    if not host or not username or not password or not from_email:
        # Missing SMTP config; skip silently (we still return verification_url to frontend)
        return

    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = from_email
    msg["To"] = to_email
    msg.set_content("""\
Please verify your email.
""")
    msg.add_alternative(html_body, subtype="html")

    context = ssl.create_default_context()
    with smtplib.SMTP(host, port) as server:
        server.starttls(context=context)
        server.login(username, password)
        server.send_message(msg)


def create_profile_update_email(user_name: str, changed_fields: List[str]) -> str:
    """Create HTML email template for profile update notification."""
    fields_list = ""
    for field in changed_fields:
        field_display = field.replace("_", " ").title()
        fields_list += f"<li>{field_display}</li>"
    
    html = f"""
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="utf-8">
        <style>
            body {{
                font-family: Arial, sans-serif;
                line-height: 1.6;
                color: #333;
                max-width: 600px;
                margin: 0 auto;
                padding: 20px;
            }}
            .container {{
                background-color: #f9f9f9;
                border-radius: 10px;
                padding: 30px;
                border: 1px solid #e0e0e0;
            }}
            .header {{
                background: linear-gradient(135deg, #68c2d9 0%, #4a9eff 100%);
                color: white;
                padding: 20px;
                border-radius: 10px 10px 0 0;
                margin: -30px -30px 20px -30px;
                text-align: center;
            }}
            .header h1 {{
                margin: 0;
                font-size: 24px;
            }}
            .content {{
                background-color: white;
                padding: 20px;
                border-radius: 8px;
                margin: 20px 0;
            }}
            .info-box {{
                background-color: #f0f7ff;
                border-left: 4px solid #68c2d9;
                padding: 15px;
                margin: 20px 0;
                border-radius: 4px;
            }}
            ul {{
                margin: 10px 0;
                padding-left: 20px;
            }}
            .footer {{
                text-align: center;
                color: #666;
                font-size: 12px;
                margin-top: 30px;
                padding-top: 20px;
                border-top: 1px solid #e0e0e0;
            }}
            .button {{
                display: inline-block;
                background-color: #68c2d9;
                color: white;
                padding: 12px 24px;
                text-decoration: none;
                border-radius: 5px;
                margin-top: 20px;
            }}
        </style>
    </head>
    <body>
        <div class="container">
            <div class="header">
                <h1>🔔 Profile Update Notification</h1>
            </div>
            <div class="content">
                <p>Hello {user_name},</p>
                <p>This is to confirm that your account profile has been successfully updated.</p>
                
                <div class="info-box">
                    <strong>Updated Information:</strong>
                    <ul>
                        {fields_list}
                    </ul>
                </div>
                
                <p>If you did not make these changes, please contact our support team immediately to secure your account.</p>
                
                <p>Thank you for using our service!</p>
            </div>
            <div class="footer">
                <p>This is an automated notification. Please do not reply to this email.</p>
                <p>&copy; 2024 CarRent. All rights reserved.</p>
            </div>
        </div>
    </body>
    </html>
    """
    return html


def create_password_change_email(user_name: str) -> str:
    """Create HTML email template for password change notification."""
    html = f"""
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="utf-8">
        <style>
            body {{
                font-family: Arial, sans-serif;
                line-height: 1.6;
                color: #333;
                max-width: 600px;
                margin: 0 auto;
                padding: 20px;
            }}
            .container {{
                background-color: #f9f9f9;
                border-radius: 10px;
                padding: 30px;
                border: 1px solid #e0e0e0;
            }}
            .header {{
                background: linear-gradient(135deg, #d92a2a 0%, #b91c1c 100%);
                color: white;
                padding: 20px;
                border-radius: 10px 10px 0 0;
                margin: -30px -30px 20px -30px;
                text-align: center;
            }}
            .header h1 {{
                margin: 0;
                font-size: 24px;
            }}
            .content {{
                background-color: white;
                padding: 20px;
                border-radius: 8px;
                margin: 20px 0;
            }}
            .warning-box {{
                background-color: #fff3cd;
                border-left: 4px solid #d92a2a;
                padding: 15px;
                margin: 20px 0;
                border-radius: 4px;
            }}
            .footer {{
                text-align: center;
                color: #666;
                font-size: 12px;
                margin-top: 30px;
                padding-top: 20px;
                border-top: 1px solid #e0e0e0;
            }}
        </style>
    </head>
    <body>
        <div class="container">
            <div class="header">
                <h1>🔒 Password Changed</h1>
            </div>
            <div class="content">
                <p>Hello {user_name},</p>
                <p>This is to confirm that your account password has been successfully changed.</p>
                
                <div class="warning-box">
                    <strong>⚠️ Security Notice:</strong>
                    <p>If you did not make this change, please contact our support team immediately to secure your account.</p>
                </div>
                
                <p>For your security, we recommend:</p>
                <ul>
                    <li>Using a strong, unique password</li>
                    <li>Not sharing your password with anyone</li>
                    <li>Enabling two-factor authentication if available</li>
                </ul>
                
                <p>Thank you for keeping your account secure!</p>
            </div>
            <div class="footer">
                <p>This is an automated notification. Please do not reply to this email.</p>
                <p>&copy; 2024 CarRent. All rights reserved.</p>
            </div>
        </div>
    </body>
    </html>
    """
    return html


# ----- Schemas -----
class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class SignupRequest(BaseModel):
    first_name: str
    last_name: str
    birth_date: date
    national_id: str
    national_id_type: str = Field(default="national_id")
    national_id_front_image: Optional[str] = None
    national_id_back_image: Optional[str] = None
    address: str
    phone_number: str
    email: EmailStr
    password: str


class PublicUser(BaseModel):
    id: str = Field(alias="_id")
    email: EmailStr
    role: str
    first_name: Optional[str] = None  # For customers
    last_name: Optional[str] = None  # For customers
    company_name: Optional[str] = None  # For sellers
    phone_number: Optional[str] = None
    address: Optional[str] = None
    profile_picture: Optional[str] = None
    # National ID fields (customers)
    national_id: Optional[str] = None
    national_id_type: Optional[str] = None
    national_id_front_image: Optional[str] = None
    national_id_back_image: Optional[str] = None


class AuthResponse(BaseModel):
    token: TokenResponse
    user: PublicUser
    verification_url: Optional[str] = None


# ----- Routes -----
@router.post("/signup", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def signup(payload: SignupRequest, background: BackgroundTasks):
    try:
        # ensure unique email
        existing = users_col.find_one({"email": payload.email})
        if existing:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already registered")

        now = datetime.utcnow()
        # Convert date to BSON-friendly datetime
        birth_dt = datetime.combine(payload.birth_date, datetime.min.time())
        user_doc = {
            "first_name": payload.first_name,
            "last_name": payload.last_name,
            "birth_date": birth_dt,
            "national_id": payload.national_id,
            "national_id_type": payload.national_id_type,
            "national_id_front_image": payload.national_id_front_image,
            "national_id_back_image": payload.national_id_back_image,
            "address": payload.address,
            "phone_number": payload.phone_number,
            "email": payload.email,
            "password_hash": hash_password(payload.password),
            "role": "customer",
            "rental_history": [],
            "created_at": now,
            "updated_at": now,
            "is_email_verified": False,
        }

        result = users_col.insert_one(user_doc)
        if not result.inserted_id:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to create user account. Please try again."
            )

        created = users_col.find_one({"_id": result.inserted_id}, {"password_hash": 0})
        if not created:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to retrieve created user. Please try again."
            )
        
        if "_id" in created:
            created["_id"] = str(created["_id"])

        # Create email verification token (short-lived)
        verify_token = create_access_token({"sub": str(result.inserted_id), "email": payload.email, "scope": "email_verify"}, timedelta(hours=24))
        backend_base = os.getenv("BACKEND_BASE_URL")
        verification_url = f"{backend_base}/auth/verify-email?token={verify_token}"

        # Fire-and-forget email sending (if SMTP env is configured)
        email_html = f"""
        <h2>Verify your email</h2>
        <p>Hello {payload.first_name},</p>
        <p>Click the link below to verify your email address:</p>
        <p><a href='{verification_url}' target='_blank' rel='noopener'>Verify Email</a></p>
        <p>This link expires in 24 hours.</p>
        """
        background.add_task(send_email, payload.email, "Verify your email", email_html)

        token = create_access_token({"sub": str(result.inserted_id), "email": payload.email})
        return {
            "token": {"access_token": token, "token_type": "bearer"},
            "user": created,
            "verification_url": verification_url,
        }
    except HTTPException:
        # Re-raise HTTP exceptions as-is
        raise
    except Exception as e:
        # Catch all other exceptions and return proper error
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"An error occurred during signup: {str(e)}"
        )


@router.post("/login", response_model=TokenResponse)
def login(form_data: OAuth2PasswordRequestForm = Depends()):
    try:
        # Validate environment variables
        if not SECRET_KEY:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Server configuration error: JWT_SECRET is not set"
            )
        if not ALGORITHM:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Server configuration error: JWT_ALGORITHM is not set"
            )
        
        if not form_data.username or not form_data.password:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Email and password are required"
            )

        user = users_col.find_one({"email": form_data.username})
        if not user:
            # Log for debugging (without exposing sensitive info)
            print(f"[Auth] Login attempt failed: User not found for email: {form_data.username}")
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password"
            )
        
        # Check if user has a password hash (Google OAuth users might not have one)
        password_hash = user.get("password_hash", "")
        if not password_hash:
            print(f"[Auth] Login attempt failed: User {form_data.username} has no password set (possibly Google OAuth user)")
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password. This account may require Google sign-in."
            )
        
        if not verify_password(form_data.password, password_hash):
            print(f"[Auth] Login attempt failed: Invalid password for email: {form_data.username}")
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password"
            )
        
        token = create_access_token({"sub": str(user["_id"]), "email": user["email"]})
        print(f"[Auth] Login successful for email: {form_data.username}")
        return {"access_token": token, "token_type": "bearer"}
    except HTTPException:
        # Re-raise HTTP exceptions as-is
        raise
    except Exception as e:
        # Log the full error for debugging
        print(f"[Auth] Login error: {type(e).__name__}: {str(e)}")
        import traceback
        traceback.print_exc()
        # Catch all other exceptions and return proper error
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"An error occurred during login: {str(e)}"
        )


@router.post("/logout")
def logout():
    # Stateless JWT: client should discard the token. A blacklist store could be added here.
    return {"detail": "Logged out"}


def _decode_token(token: str) -> dict:
    try:
        data = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        return data
    except JWTError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")


@router.get("/me", response_model=PublicUser)
def me(credentials: HTTPAuthorizationCredentials | None = Depends(auth_scheme)):
    try:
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

        try:
            user = users_col.find_one({"_id": __import__("bson").ObjectId(user_id)})
        except Exception as e:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid user ID format: {str(e)}"
            )

        if not user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User not found"
            )

        user["_id"] = str(user["_id"])  # serialize
        # Return fields based on user role
        role = user.get("role", "customer")
        
        response = {
            "_id": user["_id"],
            "email": user.get("email", ""),
            "role": role,
            "phone_number": user.get("phone_number", ""),
            "address": user.get("address", ""),
            "profile_picture": user.get("profile_picture")
        }
        
        # Add role-specific fields
        if role == "customer":
            response["first_name"] = user.get("first_name", "")
            response["last_name"] = user.get("last_name", "")
            # Include national ID fields to allow booking eligibility checks
            response["national_id"] = user.get("national_id")
            response["national_id_type"] = user.get("national_id_type")
            response["national_id_front_image"] = user.get("national_id_front_image")
            response["national_id_back_image"] = user.get("national_id_back_image")
        elif role == "seller":
            response["company_name"] = user.get("company_name", "")
            # For sellers, also include company_name as name for compatibility
            response["first_name"] = user.get("company_name", "")
            response["last_name"] = ""
        elif role == "admin":
            # For admins, use email username or "Admin" as display name
            email = user.get("email", "")
            email_username = email.split("@")[0] if email else "Admin"
            response["first_name"] = email_username
            response["last_name"] = ""
        
        return response
    except HTTPException:
        # Re-raise HTTP exceptions as-is
        raise
    except Exception as e:
        # Catch all other exceptions and return proper error
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"An error occurred while fetching user data: {str(e)}"
        )


class UpdateProfileRequest(BaseModel):
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    company_name: Optional[str] = None
    address: Optional[str] = None
    phone_number: Optional[str] = None
    profile_picture: Optional[str] = None
    # Allow updating national ID fields for customers after signup step 2
    national_id: Optional[str] = None
    national_id_type: Optional[str] = None
    national_id_front_image: Optional[str] = None
    national_id_back_image: Optional[str] = None
    # Note: email and password are updated separately


@router.patch("/me", response_model=PublicUser)
def update_profile(
    payload: UpdateProfileRequest,
    background: BackgroundTasks,
    credentials: HTTPAuthorizationCredentials | None = Depends(auth_scheme)
):
    """
    Update user profile information.
    Users can update all fields except email.
    """
    try:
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

        try:
            from bson import ObjectId
            user_obj_id = ObjectId(user_id)
        except Exception as e:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid user ID format: {str(e)}"
            )

        user = users_col.find_one({"_id": user_obj_id})
        if not user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User not found"
            )

        # Build update document with only provided fields
        update_doc = {"updated_at": datetime.utcnow()}
        
        role = user.get("role", "customer")
        
        # Update role-specific fields
        if role == "customer":
            if payload.first_name is not None:
                update_doc["first_name"] = payload.first_name
            if payload.last_name is not None:
                update_doc["last_name"] = payload.last_name
            # Update national ID fields when provided
            if payload.national_id is not None:
                update_doc["national_id"] = payload.national_id
            if payload.national_id_type is not None:
                update_doc["national_id_type"] = payload.national_id_type
            if payload.national_id_front_image is not None:
                update_doc["national_id_front_image"] = payload.national_id_front_image
            if payload.national_id_back_image is not None:
                update_doc["national_id_back_image"] = payload.national_id_back_image
        elif role == "seller":
            if payload.company_name is not None:
                update_doc["company_name"] = payload.company_name
        
        # Update common fields
        if payload.address is not None:
            update_doc["address"] = payload.address
        if payload.phone_number is not None:
            update_doc["phone_number"] = payload.phone_number
        if payload.profile_picture is not None:
            # Allow setting to None to clear profile picture
            if payload.profile_picture == "":
                update_doc["profile_picture"] = None
            else:
                update_doc["profile_picture"] = payload.profile_picture

        # Track which fields were changed for email notification
        changed_fields = []
        if len(update_doc) > 1:  # More than just updated_at
            # Only update if there are fields to update
            users_col.update_one({"_id": user_obj_id}, {"$set": update_doc})
            
            # Track changed fields (excluding updated_at)
            if payload.first_name is not None:
                changed_fields.append("first_name")
            if payload.last_name is not None:
                changed_fields.append("last_name")
            if payload.company_name is not None:
                changed_fields.append("company_name")
            if payload.address is not None:
                changed_fields.append("address")
            if payload.phone_number is not None:
                changed_fields.append("phone_number")
            if payload.profile_picture is not None:
                changed_fields.append("profile_picture")
            if payload.national_id is not None:
                changed_fields.append("national_id")
            if payload.national_id_type is not None:
                changed_fields.append("national_id_type")
            if payload.national_id_front_image is not None:
                changed_fields.append("national_id_front_image")
            if payload.national_id_back_image is not None:
                changed_fields.append("national_id_back_image")
        
        # Fetch updated user
        updated_user = users_col.find_one({"_id": user_obj_id})
        if not updated_user:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to retrieve updated user"
            )

        updated_user["_id"] = str(updated_user["_id"])
        
        # Build response based on role
        role = updated_user.get("role", "customer")
        response = {
            "_id": updated_user["_id"],
            "email": updated_user.get("email", ""),
            "role": role,
            "phone_number": updated_user.get("phone_number", ""),
            "address": updated_user.get("address", ""),
            "profile_picture": updated_user.get("profile_picture")
        }
        
        if role == "customer":
            response["first_name"] = updated_user.get("first_name", "")
            response["last_name"] = updated_user.get("last_name", "")
            response["national_id"] = updated_user.get("national_id")
            response["national_id_type"] = updated_user.get("national_id_type")
            response["national_id_front_image"] = updated_user.get("national_id_front_image")
            response["national_id_back_image"] = updated_user.get("national_id_back_image")
        elif role == "seller":
            response["company_name"] = updated_user.get("company_name", "")
            response["first_name"] = updated_user.get("company_name", "")
            response["last_name"] = ""
        elif role == "admin":
            email = updated_user.get("email", "")
            email_username = email.split("@")[0] if email else "Admin"
            response["first_name"] = email_username
            response["last_name"] = ""
        
        # Send email notification if fields were changed
        if changed_fields:
            user_email = updated_user.get("email", "")
            if user_email:
                # Get user display name for email
                if role == "seller" and updated_user.get("company_name"):
                    user_display_name = updated_user.get("company_name")
                elif role == "customer":
                    first_name = updated_user.get("first_name", "")
                    last_name = updated_user.get("last_name", "")
                    user_display_name = f"{first_name} {last_name}".strip() or "User"
                else:
                    user_display_name = user_email.split("@")[0] if user_email else "User"
                
                # Send email in background
                email_body = create_profile_update_email(user_display_name, changed_fields)
                background.add_task(
                    send_email,
                    user_email,
                    "Profile Updated - CarRent",
                    email_body
                )
        
        return response
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"An error occurred while updating profile: {str(e)}"
        )


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str


@router.post("/upload")
async def upload_image(file: UploadFile = File(...)):
    """
    Upload an image file and return its URL.
    """
    try:
        # Validate file type
        if not file.content_type.startswith("image/"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="File must be an image"
            )
        
        # Generate unique filename
        file_ext = file.filename.split(".")[-1] if "." in file.filename else "jpg"
        filename = f"{uuid.uuid4()}.{file_ext}"
        # Ensure directory exists (redundant if main.py does it, but safe)
        os.makedirs("static/uploads", exist_ok=True)
        
        file_path = f"static/uploads/{filename}"
        
        # Save file
        with open(file_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
            
        # Return URL
        # Use relative path or full URL depending on requirement. 
        # Frontend expects full URL usually, but relative is more portable.
        # Let's return full URL based on BACKEND_BASE_URL env var or request.base_url
        backend_base = os.getenv("BACKEND_BASE_URL", "http://localhost:8000")
        # Remove trailing slash from backend_base to avoid double slashes
        backend_base = backend_base.rstrip('/')
        url = f"{backend_base}/{file_path}"
        
        return {"url": url}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to upload image: {str(e)}"
        )


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    background: BackgroundTasks,
    credentials: HTTPAuthorizationCredentials | None = Depends(auth_scheme)
):
    """
    Change user password.
    Requires current password for verification.
    """
    try:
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

        try:
            from bson import ObjectId
            user_obj_id = ObjectId(user_id)
        except Exception as e:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid user ID format: {str(e)}"
            )

        user = users_col.find_one({"_id": user_obj_id})
        if not user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User not found"
            )

        # Verify current password
        if not verify_password(payload.current_password, user.get("password_hash", "")):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Current password is incorrect"
            )

        # Validate new password
        if len(payload.new_password) < 6:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="New password must be at least 6 characters long"
            )

        # Update password
        new_password_hash = hash_password(payload.new_password)
        users_col.update_one(
            {"_id": user_obj_id},
            {"$set": {"password_hash": new_password_hash, "updated_at": datetime.utcnow()}}
        )

        # Send email notification
        user_email = user.get("email", "")
        if user_email:
            # Get user display name for email
            role = user.get("role", "customer")
            if role == "seller" and user.get("company_name"):
                user_display_name = user.get("company_name")
            elif role == "customer":
                first_name = user.get("first_name", "")
                last_name = user.get("last_name", "")
                user_display_name = f"{first_name} {last_name}".strip() or "User"
            else:
                user_display_name = user_email.split("@")[0] if user_email else "User"
            
            # Send email in background
            email_body = create_password_change_email(user_display_name)
            background.add_task(
                send_email,
                user_email,
                "Password Changed - CarRent",
                email_body
            )

        return {"detail": "Password changed successfully"}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"An error occurred while changing password: {str(e)}"
        )


@router.get("/verify-email")
def verify_email(token: str, accept: Optional[str] = None):
    try:
        claims = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        if claims.get("scope") != "email_verify":
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid token scope")
        user_id = claims.get("sub")
        if not user_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid token")
        users_col.update_one({"_id": __import__("bson").ObjectId(user_id)}, {"$set": {"is_email_verified": True, "updated_at": datetime.utcnow()}})
        # Prefer redirect to frontend for user experience
        frontend_base = os.getenv("FRONTEND_BASE_URL")
        return RedirectResponse(url=f"{frontend_base}/login?verified=1", status_code=302)
    except JWTError:
        frontend_base = os.getenv("FRONTEND_BASE_URL")
        return RedirectResponse(url=f"{frontend_base}/verify-email?error=1", status_code=302)


# Google OAuth endpoints
class GoogleAuthRequest(BaseModel):
    id_token: str


@router.get("/google/authorize")
def google_authorize():
    """
    Get Google OAuth authorization URL.
    """
    try:
        google_client_id = os.getenv("GOOGLE_CLIENT_ID")
        backend_base = os.getenv("BACKEND_BASE_URL")
        redirect_uri = f"{backend_base}auth/google/callback"
        
        if not google_client_id:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Google OAuth is not configured. Please set GOOGLE_CLIENT_ID environment variable."
            )
        
        # Google OAuth 2.0 authorization endpoint
        params = {
            "client_id": google_client_id,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": "openid email profile",
            "access_type": "offline",
            "prompt": "consent"
        }
        
        auth_url = "https://accounts.google.com/o/oauth2/v2/auth?" + urllib.parse.urlencode(params)
        return {"auth_url": auth_url}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"An error occurred while generating Google OAuth URL: {str(e)}"
        )


@router.get("/google/callback")
async def google_oauth_callback(code: str, state: Optional[str] = None):
    """
    Handle Google OAuth callback with authorization code.
    Exchanges code for ID token, then creates or logs in user.
    """
    try:
        google_client_id = os.getenv("GOOGLE_CLIENT_ID")
        google_client_secret = os.getenv("GOOGLE_CLIENT_SECRET")
        backend_base = os.getenv("BACKEND_BASE_URL")
        frontend_base = os.getenv("FRONTEND_BASE_URL")
        redirect_uri = f"{backend_base}auth/google/callback"
        
        if not google_client_id or not google_client_secret:
            frontend_base = os.getenv("FRONTEND_BASE_URL")
            return RedirectResponse(url=f"{frontend_base}/login?error=google_not_configured", status_code=302)
        
        if not code:
            return RedirectResponse(url=f"{frontend_base}/login?error=no_code", status_code=302)
        
        # Exchange authorization code for tokens
        async with httpx.AsyncClient() as client:
            token_response = await client.post(
                "https://oauth2.googleapis.com/token",
                data={
                    "code": code,
                    "client_id": google_client_id,
                    "client_secret": google_client_secret,
                    "redirect_uri": redirect_uri,
                    "grant_type": "authorization_code"
                }
            )
            
            if token_response.status_code != 200:
                return RedirectResponse(url=f"{frontend_base}/login?error=token_exchange_failed", status_code=302)
            
            token_data = token_response.json()
            id_token = token_data.get("id_token")
            
            if not id_token:
                return RedirectResponse(url=f"{frontend_base}/login?error=no_id_token", status_code=302)
            
            # Verify ID token
            token_info_response = await client.get(
                "https://oauth2.googleapis.com/tokeninfo",
                params={"id_token": id_token}
            )
            
            if token_info_response.status_code != 200:
                return RedirectResponse(url=f"{frontend_base}/login?error=invalid_token", status_code=302)
            
            token_info = token_info_response.json()
            
            # Verify audience matches our client ID
            if token_info.get("aud") != google_client_id:
                return RedirectResponse(url=f"{frontend_base}/login?error=token_mismatch", status_code=302)
        
        # Extract user information from token
        email = token_info.get("email")
        email_verified = token_info.get("email_verified", False)
        given_name = token_info.get("given_name", "")
        family_name = token_info.get("family_name", "")
        picture = token_info.get("picture")
        google_id = token_info.get("sub")
        
        if not email:
            return RedirectResponse(url=f"{frontend_base}/login?error=no_email", status_code=302)
        
        # Check if user exists
        user = users_col.find_one({"email": email})
        
        if user:
            # User exists - log them in
            user_id = str(user["_id"])
            
            # Update user with Google info if needed
            update_doc = {
                "updated_at": datetime.utcnow(),
                "is_email_verified": True if email_verified else user.get("is_email_verified", False)
            }
            
            # Update profile picture if not set
            if picture and not user.get("profile_picture"):
                update_doc["profile_picture"] = picture
            
            # Update name if not set
            if not user.get("first_name") and given_name:
                update_doc["first_name"] = given_name
            if not user.get("last_name") and family_name:
                update_doc["last_name"] = family_name
            
            # Store Google ID for future reference
            if not user.get("google_id"):
                update_doc["google_id"] = google_id
            
            if len(update_doc) > 1:  # More than just updated_at
                users_col.update_one({"_id": user["_id"]}, {"$set": update_doc})
        else:
            # New user - create account
            now = datetime.utcnow()
            user_doc = {
                "email": email,
                "first_name": given_name or "",
                "last_name": family_name or "",
                "role": "customer",
                "password_hash": "",  # No password for Google users
                "google_id": google_id,
                "profile_picture": picture,
                "is_email_verified": email_verified,
                "rental_history": [],
                "created_at": now,
                "updated_at": now
            }
            
            result = users_col.insert_one(user_doc)
            user_id = str(result.inserted_id)
        
        # Generate JWT token
        token = create_access_token({"sub": user_id, "email": email})
        
        # Redirect to frontend with token
        # In production, consider using httpOnly cookies instead
        return RedirectResponse(
            url=f"{frontend_base}/auth/google/success?token={token}",
            status_code=302
        )
        
    except Exception as e:
        frontend_base = os.getenv("FRONTEND_BASE_URL")
        return RedirectResponse(
            url=f"{frontend_base}/login?error=google_auth_failed",
            status_code=302
        )


@router.post("/google/callback")
async def google_callback(payload: GoogleAuthRequest):
    """
    Handle Google OAuth callback with ID token.
    Creates or logs in user based on Google account.
    """
    try:
        google_client_id = os.getenv("GOOGLE_CLIENT_ID")
        if not google_client_id:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Google OAuth not configured"
            )
        
        # Verify Google ID token
        async with httpx.AsyncClient() as client:
            # Get Google's public keys to verify token
            # For production, you should cache these keys
            certs_response = await client.get("https://www.googleapis.com/oauth2/v1/certs")
            if certs_response.status_code != 200:
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Failed to verify Google token"
                )
            
            # Verify token with Google
            token_info_response = await client.get(
                f"https://oauth2.googleapis.com/tokeninfo",
                params={"id_token": payload.id_token}
            )
            
            if token_info_response.status_code != 200:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid Google token"
                )
            
            token_info = token_info_response.json()
            
            # Verify audience matches our client ID
            if token_info.get("aud") != google_client_id:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Token audience mismatch"
                )
        
        # Extract user information from token
        email = token_info.get("email")
        email_verified = token_info.get("email_verified", False)
        given_name = token_info.get("given_name", "")
        family_name = token_info.get("family_name", "")
        picture = token_info.get("picture")
        google_id = token_info.get("sub")
        
        if not email:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Email not provided by Google"
            )
        
        # Check if user exists
        user = users_col.find_one({"email": email})
        
        if user:
            # User exists - log them in
            user_id = str(user["_id"])
            
            # Update user with Google info if needed
            update_doc = {
                "updated_at": datetime.utcnow(),
                "is_email_verified": True if email_verified else user.get("is_email_verified", False)
            }
            
            # Update profile picture if not set
            if picture and not user.get("profile_picture"):
                update_doc["profile_picture"] = picture
            
            # Update name if not set
            if not user.get("first_name") and given_name:
                update_doc["first_name"] = given_name
            if not user.get("last_name") and family_name:
                update_doc["last_name"] = family_name
            
            # Store Google ID for future reference
            if not user.get("google_id"):
                update_doc["google_id"] = google_id
            
            if len(update_doc) > 1:  # More than just updated_at
                users_col.update_one({"_id": user["_id"]}, {"$set": update_doc})
        else:
            # New user - create account
            now = datetime.utcnow()
            user_doc = {
                "email": email,
                "first_name": given_name or "",
                "last_name": family_name or "",
                "role": "customer",
                "password_hash": "",  # No password for Google users
                "google_id": google_id,
                "profile_picture": picture,
                "is_email_verified": email_verified,
                "rental_history": [],
                "created_at": now,
                "updated_at": now
            }
            
            result = users_col.insert_one(user_doc)
            user_id = str(result.inserted_id)
        
        # Generate JWT token
        token = create_access_token({"sub": user_id, "email": email})
        
        return {
            "access_token": token,
            "token_type": "bearer",
            "is_new_user": user is None
        }
        
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"An error occurred during Google authentication: {str(e)}"
        )




@router.get("/profile")
def get_customer_profile(credentials: HTTPAuthorizationCredentials | None = Depends(auth_scheme)):
    """
    Get customer profile data including reservations and statistics.
    Only accessible to customers.
    """
    try:
        from bson import ObjectId
        from routers.reservations import _serialize_doc
        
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

        try:
            user_obj_id = ObjectId(user_id)
        except Exception as e:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid user ID format: {str(e)}"
            )

        # Get user info
        user = users_col.find_one({"_id": user_obj_id})
        if not user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User not found"
            )
        
        # Check if user is a customer
        user_role = user.get("role", "customer")
        if user_role != "customer":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied. This endpoint is only accessible to customers."
            )

        # Get reservations collection
        reservations_col = db["reservations"]
        cars_col = db["cars"]
        
        # Prepare user profile data
        user["_id"] = str(user["_id"])
        profile_data = {
            "_id": user["_id"],
            "email": user.get("email", ""),
            "first_name": user.get("first_name", ""),
            "last_name": user.get("last_name", ""),
            "phone_number": user.get("phone_number", ""),
            "address": user.get("address", ""),
            "profile_picture": user.get("profile_picture"),
            "role": user_role
        }
        
        # Build aggregation pipeline for reservations with car details
        pipeline = [
            {
                "$match": {"user_id": user_id}
            },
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
                                    "onError": "$car_id",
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
            {"$unwind": {"path": "$car", "preserveNullAndEmptyArrays": True}},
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
                "$project": {
                    "_id": 1,
                    "car_id": 1,
                    "car": {
                        "_id": "$car._id",
                        "brand": {"$ifNull": ["$brand.name", "$car.brand"]},
                        "model": "$car.model",
                        "year": "$car.year",
                        "color": "$car.color",
                        "pictures": "$car.pictures",
                        "price_per_day": "$car.price_per_day"
                    },
                    "start_date": 1,
                    "end_date": 1,
                    "pickup_location": 1,
                    "dropoff_location": 1,
                    "status": 1,
                    "total_price": 1,
                    "created_at": 1
                }
            },
            {"$sort": {"created_at": -1}}
        ]
        
        all_reservations = list(reservations_col.aggregate(pipeline))
        
        # Separate current and past reservations
        current_reservations = [r for r in all_reservations if r.get("status") in ["pending", "confirmed"]]
        past_reservations = [r for r in all_reservations if r.get("status") in ["completed", "canceled"]]
        
        # Calculate statistics
        total_reservations = len(all_reservations)
        total_spent = sum(
            float(r.get("total_price", 0)) 
            for r in all_reservations 
            if r.get("status") in ["completed", "confirmed"]
        )
        
        # Count by status
        status_counts = {
            "pending": len([r for r in all_reservations if r.get("status") == "pending"]),
            "confirmed": len([r for r in all_reservations if r.get("status") == "confirmed"]),
            "completed": len([r for r in all_reservations if r.get("status") == "completed"]),
            "canceled": len([r for r in all_reservations if r.get("status") == "canceled"])
        }
        
        return {
            "profile": profile_data,
            "statistics": {
                "total_reservations": total_reservations,
                "total_spent": total_spent,
                "current_reservations_count": len(current_reservations),
                "past_reservations_count": len(past_reservations),
                "status_counts": status_counts
            },
            "current_reservations": [_serialize_doc(r) for r in current_reservations],
            "past_reservations": [_serialize_doc(r) for r in past_reservations]
        }
        
    except HTTPException:
        raise
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"An error occurred while fetching profile data: {str(e)}"
        )
