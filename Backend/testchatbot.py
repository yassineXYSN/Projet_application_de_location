import requests
import os
from dotenv import load_dotenv

load_dotenv()



webhook_url = os.getenv("CHATBOT_WEBHOOK")


# initial test
session_id = 44444

while True:
    message = input("Enter a message: ")

    if message.lower() == "exit":
        break

    data = {
        "message": message,
        "session_id": session_id,
    }

    response = requests.post(webhook_url, json=data)

    print("Status code:", response.status_code)
    print("Response:", response.text)
