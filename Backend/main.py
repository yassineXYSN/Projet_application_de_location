from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from database.connection import connect_to_db,test_connection
from routers import auth as auth_router, dashboard as dashboard_router, categories as categories_router, brands as brands_router, car_models as models_router, car_routes as cars_router, reservations as reservations_router, super_admin as super_admin_router, ai_helper as ai_helper_router
import traceback
import logging

# Configure logging
# Keep app logs at INFO, but suppress noisy Uvicorn access logs
logging.basicConfig(level=logging.INFO)
logging.getLogger("uvicorn.access").disabled = True
logging.getLogger("uvicorn").setLevel(logging.WARNING)
logging.getLogger("fastapi").setLevel(logging.WARNING)
logger = logging.getLogger(__name__)

app = FastAPI()
test_connection()
client = connect_to_db()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["https://ikri-tn.netlify.app/"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

from fastapi.staticfiles import StaticFiles
import os

# Create static directory if it doesn't exist
os.makedirs("static/uploads", exist_ok=True)

# Mount static files
app.mount("/static", StaticFiles(directory="static"), name="static")



# Global exception handlers
@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    """Handle Pydantic validation errors"""
    errors = exc.errors()
    error_messages = []
    
    # Log validation errors for debugging
    print(f"[FastAPI] Validation error on {request.method} {request.url}")
    # print(f"[FastAPI] Request body: {await request.body()}") # Commented out to avoid potential issues with large bodies
    
    serializable_errors = []
    for error in errors:
        # Ensure error content is serializable
        safe_error = error.copy()
        if "input" in safe_error:
            # If input is bytes or complex object, convert to string or remove
            if isinstance(safe_error["input"], (bytes, bytearray)):
                safe_error["input"] = "<bytes>"
            else:
                safe_error["input"] = str(safe_error["input"])
        
        serializable_errors.append(safe_error)
        
        field = " -> ".join(str(loc) for loc in error["loc"])
        message = error["msg"]
        error_type = error.get("type", "unknown")
        error_messages.append(f"{field}: {message}")
        print(f"[FastAPI] Validation error - {field}: {message} (type: {error_type})")
    
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={
            "detail": "; ".join(error_messages),
            "errors": serializable_errors
        }
    )


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    """Handle all unhandled exceptions"""
    # Log the full traceback for debugging
    logger.error(f"Unhandled exception: {exc}", exc_info=True)
    traceback_str = traceback.format_exc()
    
    # Return a user-friendly error message
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={
            "detail": str(exc) if str(exc) else "An internal server error occurred. Please try again later.",
            "type": type(exc).__name__
        }
    )


app.include_router(auth_router.router)
app.include_router(dashboard_router.router)
app.include_router(categories_router.router)
app.include_router(brands_router.router)
app.include_router(models_router.router)
app.include_router(cars_router.router)
app.include_router(reservations_router.router)
app.include_router(super_admin_router.router)
app.include_router(ai_helper_router.router)

@app.get("/")
def read_root():
    return {"Hello": "World"}

