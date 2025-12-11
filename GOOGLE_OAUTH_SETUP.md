# Google OAuth Setup Guide

This guide explains how to set up Google OAuth for sign-in and sign-up in the CarRent application.

## Backend Configuration

1. **Create Google OAuth Credentials:**
   - Go to [Google Cloud Console](https://console.cloud.google.com/)
   - Create a new project or select an existing one
   - Enable the Google+ API
   - Go to "Credentials" → "Create Credentials" → "OAuth client ID"
   - Choose "Web application"
   - Add authorized redirect URIs:
     - `http://localhost:8000/auth/google/callback` (for development)
     - `https://yourdomain.com/auth/google/callback` (for production)

2. **Set Environment Variables:**
   Add these to your `.env` file in the Backend directory:
   ```
   GOOGLE_CLIENT_ID=your_google_client_id_here
   GOOGLE_CLIENT_SECRET=your_google_client_secret_here
   BACKEND_BASE_URL=http://localhost:8000
   FRONTEND_BASE_URL=http://localhost:4200
   ```

3. **Install Dependencies:**
   ```bash
   cd Backend
   pip install -r requirements.txt
   ```

## Frontend Configuration

No additional frontend configuration is needed. The Google OAuth buttons are already integrated into the login and signup pages.

## How It Works

1. **User clicks "Sign in with Google" or "Sign up with Google"**
   - Frontend requests OAuth URL from backend
   - User is redirected to Google's authorization page

2. **User authorizes the application**
   - Google redirects back to backend callback URL with authorization code
   - Backend exchanges code for ID token
   - Backend verifies token and extracts user information

3. **User account handling:**
   - If user exists: Logs them in and updates profile if needed
   - If new user: Creates account with Google information
   - Backend generates JWT token

4. **Redirect to frontend:**
   - Backend redirects to frontend success page with token
   - Frontend stores token and redirects user to appropriate page

## Features

- ✅ Automatic account creation for new Google users
- ✅ Profile picture synced from Google account
- ✅ Email verification status synced
- ✅ Seamless login for existing users
- ✅ Updates user profile with Google info if missing

## Security Notes

- Tokens are verified with Google's servers
- Client ID and secret are stored securely in environment variables
- JWT tokens are used for session management
- In production, consider using httpOnly cookies instead of URL tokens

