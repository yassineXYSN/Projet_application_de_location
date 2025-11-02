#!/usr/bin/env python3
"""
Script to create a seller user in the database.

Usage:
    Interactive mode:
        python create_seller.py
    
    Command-line mode (Linux/Mac):
        python create_seller.py \
          --company-name "ABC Car Rentals" \
          --email "seller@example.com" \
          --password "password123" \
          --address "123 Main St" \
          --phone "+216 12 345 678"
    
    Command-line mode (Windows PowerShell):
        python create_seller.py --company-name "ABC Car Rentals" --email "seller@example.com" --password "password123" --address "123 Main St" --phone "+216 12 345 678"
        
        OR with backticks:
        python create_seller.py `
          --company-name "ABC Car Rentals" `
          --email "seller@example.com" `
          --password "password123" `
          --address "123 Main St" `
          --phone "+216 12 345 678"
"""

import os
import sys
import ssl
import smtplib
from datetime import datetime, timedelta
from typing import Optional
from dotenv import load_dotenv
from passlib.context import CryptContext
from jose import jwt
from email.message import EmailMessage

# Add parent directory to path to import modules
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from database.connection import connect_to_db

# Load environment variables
load_dotenv()

# Password hashing context (same as in auth router)
pwd_context = CryptContext(schemes=["pbkdf2_sha256"], deprecated="auto")

# JWT config (same as in auth router)
SECRET_KEY = os.getenv("JWT_SECRET")
ALGORITHM = os.getenv("JWT_ALGORITHM")
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("JWT_EXPIRE_MINUTES", "30"))


def hash_password(password: str) -> str:
    """Hash a password using the same method as the auth router."""
    return pwd_context.hash(password)


def create_access_token(subject: dict, expires_delta: Optional[timedelta] = None) -> str:
    """Create a JWT access token (same as in auth router)."""
    to_encode = subject.copy()
    expire = datetime.utcnow() + (expires_delta or timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES))
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)


def send_email(to_email: str, subject: str, html_body: str) -> bool:
    """
    Send an email using SMTP configuration.
    Returns True if email was sent, False if SMTP is not configured.
    """
    host = os.getenv("SMTP_HOST")
    port = int(os.getenv("SMTP_PORT")) if os.getenv("SMTP_PORT") else 587
    username = os.getenv("SMTP_USER")
    password = os.getenv("SMTP_PASS")
    from_email = os.getenv("SMTP_FROM", username or "")

    if not host or not username or not password or not from_email:
        print("⚠️  SMTP not configured. Email will not be sent.")
        return False

    try:
        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = from_email
        msg["To"] = to_email
        msg.set_content("Please view this email in an HTML-compatible email client.")
        msg.add_alternative(html_body, subtype="html")

        context = ssl.create_default_context()
        with smtplib.SMTP(host, port) as server:
            server.starttls(context=context)
            server.login(username, password)
            server.send_message(msg)
        return True
    except Exception as e:
        print(f"⚠️  Error sending email: {e}")
        return False


def create_seller(
    company_name: str,
    email: str,
    password: str,
    address: str,
    phone_number: str,
    profile_picture: str = None
) -> dict:
    """
    Create a seller user in the database.
    
    Args:
        company_name: Name of the company
        email: Email address (must be unique)
        password: Plain text password (will be hashed)
        address: Company address
        phone_number: Contact phone number
        profile_picture: Optional URL/path to profile picture
        
    Returns:
        dict: Created user document (without password_hash)
    """
    client = connect_to_db()
    db = client[os.getenv("MONGO_DB", "carrent")]
    users_col = db["users"]
    
    # Check if email already exists
    existing = users_col.find_one({"email": email})
    if existing:
        raise ValueError(f"Email {email} is already registered")
    
    # Create seller document
    now = datetime.utcnow()
    seller_doc = {
        "company_name": company_name,
        "address": address,
        "phone_number": phone_number,
        "email": email,
        "password_hash": hash_password(password),
        "role": "seller",
        "profile_picture": profile_picture,
        "created_at": now,
        "updated_at": now,
        "is_email_verified": False,  # Can be set to True if manually verified
    }
    
    # Insert into database
    result = users_col.insert_one(seller_doc)
    
    if not result.inserted_id:
        raise Exception("Failed to create seller account")
    
    seller_id = str(result.inserted_id)
    
    # Verify the account immediately and update it
    verification_token = create_access_token(
        {"sub": seller_id, "email": email, "scope": "email_verify"},
        timedelta(hours=24)
    )
    
    # Mark email as verified immediately
    users_col.update_one(
        {"_id": result.inserted_id},
        {"$set": {"is_email_verified": True, "updated_at": datetime.utcnow()}}
    )
    
    # Retrieve created seller (without password_hash)
    created = users_col.find_one({"_id": result.inserted_id}, {"password_hash": 0})
    
    if not created:
        raise Exception("Failed to retrieve created seller")
    
    # Convert ObjectId to string
    if "_id" in created:
        created["_id"] = str(created["_id"])
    
    # Return with verification token for email
    created["verification_token"] = verification_token
    
    return created


def main():
    """Main function to create a seller interactively or with command-line arguments."""
    import argparse
    
    parser = argparse.ArgumentParser(description="Create a seller account")
    parser.add_argument("--company-name", help="Company name")
    parser.add_argument("--email", help="Email address")
    parser.add_argument("--password", help="Password")
    parser.add_argument("--address", help="Company address")
    parser.add_argument("--phone", help="Phone number")
    parser.add_argument("--profile-picture", help="Profile picture URL (optional)")
    
    args = parser.parse_args()
    
    # If no arguments provided, use interactive mode
    if not any(vars(args).values()):
        print("=" * 60)
        print("Create Seller Account")
        print("=" * 60)
        print()
        
        # Get input from user
        company_name = input("Company Name: ").strip()
        if not company_name:
            print("❌ Company name is required!")
            return
        
        email = input("Email: ").strip()
        if not email:
            print("❌ Email is required!")
            return
        
        password = input("Password: ").strip()
        if not password:
            print("❌ Password is required!")
            return
        
        # Confirm password
        password_confirm = input("Confirm Password: ").strip()
        if password != password_confirm:
            print("❌ Passwords do not match!")
            return
        
        address = input("Address: ").strip()
        if not address:
            print("❌ Address is required!")
            return
        
        phone_number = input("Phone Number: ").strip()
        if not phone_number:
            print("❌ Phone number is required!")
            return
        
        profile_picture = input("Profile Picture URL (optional): ").strip() or None
    else:
        # Use command-line arguments
        company_name = args.company_name
        email = args.email
        password = args.password
        address = args.address
        phone_number = args.phone
        profile_picture = args.profile_picture
        
        # Validate required fields
        if not company_name or not email or not password or not address or not phone_number:
            parser.print_help()
            print("\n❌ All required fields must be provided!")
            return
    
    try:
        # Create the seller
        seller = create_seller(
            company_name=company_name,
            email=email,
            password=password,
            address=address,
            phone_number=phone_number,
            profile_picture=profile_picture
        )
        
        print()
        print("=" * 60)
        print("✅ Seller created successfully!")
        print("=" * 60)
        print(f"ID: {seller['_id']}")
        print(f"Company Name: {seller['company_name']}")
        print(f"Email: {seller['email']}")
        print(f"Role: {seller['role']}")
        print(f"Address: {seller['address']}")
        print(f"Phone: {seller['phone_number']}")
        print(f"Email Verified: {seller.get('is_email_verified', False)}")
        print("=" * 60)
        
        # Send invitation email
        print()
        print("📧 Sending invitation email...")
        
        verification_token = seller.get('verification_token', '')
        frontend_base = os.getenv("FRONTEND_BASE_URL", "http://localhost:4200")
        backend_base = os.getenv("BACKEND_BASE_URL", "http://localhost:8000")
        
        # Verification URL (even though already verified, include it for reference)
        verification_url = f"{backend_base}/auth/verify-email?token={verification_token}"
        login_url = f"{frontend_base}/login"
        
        # Create invitation email
        email_subject = f"Welcome to CarRent - Your Seller Account is Ready!"
        
        email_html = f"""
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8">
            <style>
                body {{
                    font-family: Arial, sans-serif;
                    line-height: 1.6;
                    color: #333;
                    max-width: 600px;
                    margin: 0 auto;
                    padding: 20px;
                }}
                .header {{
                    background-color: #1d3557;
                    color: white;
                    padding: 20px;
                    text-align: center;
                    border-radius: 8px 8px 0 0;
                }}
                .content {{
                    background-color: #f7f7f7;
                    padding: 30px;
                    border-radius: 0 0 8px 8px;
                }}
                .button {{
                    display: inline-block;
                    background-color: #e63946;
                    color: white;
                    padding: 12px 30px;
                    text-decoration: none;
                    border-radius: 6px;
                    margin: 20px 0;
                    font-weight: bold;
                }}
                .credentials {{
                    background-color: white;
                    padding: 15px;
                    border-radius: 6px;
                    margin: 20px 0;
                    border-left: 4px solid #1d3557;
                }}
                .footer {{
                    text-align: center;
                    margin-top: 30px;
                    color: #666;
                    font-size: 12px;
                }}
            </style>
        </head>
        <body>
            <div class="header">
                <h1>🚗 Welcome to CarRent!</h1>
            </div>
            <div class="content">
                <h2>Hello {company_name}!</h2>
                <p>We're excited to have you join our platform as a seller. Your account has been created and <strong>verified</strong> successfully!</p>
                
                <div class="credentials">
                    <h3>Your Account Credentials:</h3>
                    <p><strong>Email:</strong> {email}</p>
                    <p><strong>Company:</strong> {company_name}</p>
                    <p><strong>Password:</strong> {password}</p>
                    <p><em>Please change your password after your first login.</em></p>
                </div>
                
                <p>You can now access your seller dashboard to start managing your fleet:</p>
                <a href="{login_url}" class="button">Login to Dashboard</a>
                
                <p>If you need to verify your email (though it's already verified), you can use this link:</p>
                <p><a href="{verification_url}">{verification_url}</a></p>
                
                <h3>Next Steps:</h3>
                <ul>
                    <li>Login to your dashboard</li>
                    <li>Add your first car to the fleet</li>
                    <li>Start accepting reservations</li>
                    <li>Manage your business metrics</li>
                </ul>
                
                <p>If you have any questions, please don't hesitate to contact our support team.</p>
                
                <p>Best regards,<br>The CarRent Team</p>
            </div>
            <div class="footer">
                <p>This is an automated message. Please do not reply to this email.</p>
                <p>&copy; {datetime.now().year} CarRent. All rights reserved.</p>
            </div>
        </body>
        </html>
        """
        
        email_sent = send_email(email, email_subject, email_html)
        
        if email_sent:
            print("✅ Invitation email sent successfully!")
            print(f"   Login URL: {login_url}")
        else:
            print("⚠️  Email could not be sent (SMTP not configured).")
            print(f"   Login URL: {login_url}")
            print(f"   Verification URL: {verification_url}")
        
        print()
        print("=" * 60)
        
    except ValueError as e:
        print(f"❌ Error: {e}")
    except Exception as e:
        print(f"❌ Error creating seller: {e}")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\n\n❌ Operation cancelled by user.")
    except Exception as e:
        print(f"\n❌ Unexpected error: {e}")

