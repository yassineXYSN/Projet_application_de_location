from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI()

# Add CORS middleware to allow frontend communication
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:4200"],  # Angular dev server default port
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/")
def read_root():
    return {"Hello": "World"}

@app.get("/api/cars")
def get_cars():
    """Simple API endpoint that returns a list of cars"""
    return {
        "cars": [
            {"id": 1, "brand": "Toyota", "model": "Camry", "year": 2023, "price": 25000},
            {"id": 2, "brand": "Honda", "model": "Civic", "year": 2023, "price": 22000},
            {"id": 3, "brand": "Ford", "model": "Mustang", "year": 2023, "price": 35000},
            {"id": 4, "brand": "BMW", "model": "X5", "year": 2023, "price": 55000},
            {"id": 5, "brand": "Mercedes", "model": "C-Class", "year": 2023, "price": 45000}
        ]
    }

@app.get("/api/cars/{car_id}")
def get_car(car_id: int):
    """Get a specific car by ID"""
    cars = [
        {"id": 1, "brand": "Toyota", "model": "Camry", "year": 2023, "price": 25000},
        {"id": 2, "brand": "Honda", "model": "Civic", "year": 2023, "price": 22000},
        {"id": 3, "brand": "Ford", "model": "Mustang", "year": 2023, "price": 35000},
        {"id": 4, "brand": "BMW", "model": "X5", "year": 2023, "price": 55000},
        {"id": 5, "brand": "Mercedes", "model": "C-Class", "year": 2023, "price": 45000}
    ]
    
    for car in cars:
        if car["id"] == car_id:
            return car
    
    return {"error": "Car not found"}