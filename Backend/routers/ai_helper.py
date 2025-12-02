import requests
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from export_cars import export_cars

router = APIRouter(prefix="/ai-helper", tags=["AI Helper"])

# Webhook URLs
CAR_INVENTORY_WEBHOOK = "https://yassinrchtourou01.app.n8n.cloud/webhook/car-inventory"
CHATBOT_WEBHOOK = "https://yassinrchtourou01.app.n8n.cloud/webhook/recommander"


class ChatMessage(BaseModel):
    message: str
    session_id: int


@router.get("/cars/mapping")
async def get_cars_mapping():
    """
    Get mapping of car_id (1-indexed) to MongoDB _id.
    Returns cars in the same order as export_cars.
    """
    try:
        import os
        from database.connection import connect_to_db
        from export_cars import get_brand_name
        
        client = connect_to_db()
        db = client[os.getenv("MONGO_DB", "carrent")]
        cars_col = db["cars"]
        
        # Get all cars in the same order as export_cars (using the same query)
        cars = list(cars_col.find({}))
        mapping = []
        
        for idx, car in enumerate(cars, start=1):
            # Get brand name using the same function as export_cars
            brand = get_brand_name(car.get("brand", ""))
            
            mapping.append({
                "car_id": idx,
                "mongo_id": str(car["_id"]),
                "brand": brand,
                "model": car.get("model", "Unknown")
            })
        
        return {"success": True, "mapping": mapping}
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Error getting cars mapping: {str(e)}"
        )


@router.post("/export-cars")
async def export_cars_to_ai():
    """
    Export all cars to AI memory via webhook.
    This should be called when the AI helper page is opened.
    """
    try:
        cars = export_cars()
        
        # Send cars to webhook
        response = requests.post(CAR_INVENTORY_WEBHOOK, json=cars, timeout=30)
        
        if response.status_code == 200:
            return {
                "success": True,
                "message": f"Successfully exported {len(cars)} cars to AI memory",
                "cars_count": len(cars)
            }
        else:
            raise HTTPException(
                status_code=response.status_code,
                detail=f"Failed to export cars to AI. Status: {response.status_code}, Response: {response.text}"
            )
    except requests.exceptions.RequestException as e:
        raise HTTPException(
            status_code=500,
            detail=f"Error connecting to AI webhook: {str(e)}"
        )
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Error exporting cars: {str(e)}"
        )


@router.post("/chat")
async def send_chat_message(chat_data: ChatMessage):
    """
    Send a chat message to the AI chatbot.
    Requires message and session_id for context.
    """
    try:
        data = {
            "message": chat_data.message,
            "session_id": chat_data.session_id,
        }
        
        response = requests.post(CHATBOT_WEBHOOK, json=data, timeout=30)
        
        if response.status_code == 200:
            # Try to parse JSON response, fallback to text
            try:
                json_response = response.json()
                # Log the response for debugging
                print(f"AI Webhook Response: {json_response}")
                
                # Handle different response formats
                # If it's an array with objects containing 'output' field
                if isinstance(json_response, list) and len(json_response) > 0:
                    first_item = json_response[0]
                    if isinstance(first_item, dict) and 'output' in first_item:
                        # Extract the output field
                        return {
                            "success": True,
                            "response": first_item['output']
                        }
                    else:
                        # Return the first item or the whole array
                        return {
                            "success": True,
                            "response": json_response[0] if len(json_response) == 1 else json_response
                        }
                # If it's a dict with 'output' field
                elif isinstance(json_response, dict) and 'output' in json_response:
                    return {
                        "success": True,
                        "response": json_response['output']
                    }
                else:
                    return {
                        "success": True,
                        "response": json_response
                    }
            except Exception as e:
                # If JSON parsing fails, return text
                print(f"AI Webhook Response (text): {response.text}")
                print(f"JSON parse error: {e}")
                return {
                    "success": True,
                    "response": response.text
                }
        else:
            raise HTTPException(
                status_code=response.status_code,
                detail=f"Failed to get AI response. Status: {response.status_code}, Response: {response.text}"
            )
    except requests.exceptions.RequestException as e:
        raise HTTPException(
            status_code=500,
            detail=f"Error connecting to AI webhook: {str(e)}"
        )
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Error sending chat message: {str(e)}"
        )

