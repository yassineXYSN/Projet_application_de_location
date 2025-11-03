from datetime import datetime, timedelta, date
import os
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status, BackgroundTasks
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
        backend_base = os.getenv("BACKEND_BASE_URL", "http://localhost:8000")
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
        if not form_data.username or not form_data.password:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Email and password are required"
            )

        user = users_col.find_one({"email": form_data.username})
        if not user:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password"
            )
        
        if not verify_password(form_data.password, user.get("password_hash", "")):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password"
            )
        
        token = create_access_token({"sub": str(user["_id"]), "email": user["email"]})
        return {"access_token": token, "token_type": "bearer"}
    except HTTPException:
        # Re-raise HTTP exceptions as-is
        raise
    except Exception as e:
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
            "phone_number": user.get("phone_number", "")
        }
        
        # Add role-specific fields
        if role == "customer":
            response["first_name"] = user.get("first_name", "")
            response["last_name"] = user.get("last_name", "")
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
        frontend_base = os.getenv("FRONTEND_BASE_URL", "http://localhost:4200")
        return RedirectResponse(url=f"{frontend_base}/login?verified=1", status_code=302)
    except JWTError:
        frontend_base = os.getenv("FRONTEND_BASE_URL", "http://localhost:4200")
        return RedirectResponse(url=f"{frontend_base}/verify-email?error=1", status_code=302)


