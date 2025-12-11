# Car Rental App - Multi-Page Frontend & Backend Integration

This is a comprehensive multi-page car rental application demonstrating how to connect an Angular frontend with a FastAPI backend using modern routing and component architecture.

## Project Structure

```
CarRent/
├── Backend/                    # FastAPI backend
│   └── main.py                # Main API server
└── frontend/                  # Angular frontend
    └── src/app/
        ├── components/        # Page components
        │   ├── navigation.component.ts
        │   ├── home.component.ts
        │   ├── cars.component.ts
        │   ├── car-details.component.ts
        │   └── about.component.ts
        ├── car.service.ts     # HTTP service
        ├── app.routes.ts      # Routing configuration
        ├── app.ts            # Main app component
        ├── app.html          # Main app template
        └── app.css           # Global styles
```

## ✅ Fixed Issues

The application has been updated to resolve template compilation errors:

- **Template Syntax**: Moved from inline templates to separate `.html` files for better compilation
- **Pipe Imports**: Added `DecimalPipe` import for the `number` pipe to work correctly
- **Server Routes**: Configured proper rendering modes for static and dynamic routes
- **Build Process**: Application now builds successfully without errors

## Component Structure

Each page component now uses separate files:
- `component.ts` - Component logic and configuration
- `component.html` - Template markup
- `component.css` - Component-specific styles

## How to Run

### 1. Start the Backend (FastAPI)

```bash
# Navigate to backend directory
cd Backend

# Activate virtual environment (if using one)
# On Windows:
venv\Scripts\activate
# On macOS/Linux:
source venv/bin/activate

# Install dependencies (if not already installed)
pip install fastapi uvicorn

# Start the server
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

The backend will be available at: `http://localhost:8000`

### 2. Start the Frontend (Angular)

```bash
# Navigate to frontend directory
cd frontend

# Install dependencies (if not already installed)
npm install

# Start the development server
npm start
```

The frontend will be available at: `http://localhost:4200`

## API Endpoints

- `GET /` - Basic hello world endpoint
- `GET /api/cars` - Get all available cars
- `GET /api/cars/{car_id}` - Get a specific car by ID

## How It Works

1. **Backend**: FastAPI server provides REST API endpoints with CORS enabled
2. **Frontend**: Angular service (`CarService`) makes HTTP requests to the backend
3. **Communication**: Frontend calls backend APIs to fetch car data and display it
4. **Error Handling**: Frontend handles connection errors gracefully

## Key Integration Points

### Backend CORS Configuration
```python
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:4200"],  # Angular dev server
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
```

### Frontend Service
```typescript
@Injectable({
  providedIn: 'root'
})
export class CarService {
  private apiUrl = 'http://localhost:8000/api';
  
  constructor(private http: HttpClient) { }
  console.log(this.apiUrl);
  
  getCars(): Observable<CarsResponse> {
    return this.http.get<CarsResponse>(`${this.apiUrl}/cars`);
  }
}
```

## Pages Overview

### 🏠 Home Page (`/`)
- Hero section with call-to-action buttons
- Features showcase
- Company statistics
- Responsive design with gradient backgrounds

### 🚗 Cars Page (`/cars`)
- Grid layout of all available cars
- Individual car cards with images and details
- "View Details" and "Rent Now" buttons
- Loading states and error handling

### 🔍 Car Details Page (`/car/:id`)
- Detailed car information
- Specifications grid
- Features list
- Action buttons for renting
- Dynamic routing with car ID parameter

### ℹ️ About Page (`/about`)
- Company story and mission
- Core values with icons
- Benefits list
- Contact information
- Professional layout with sections

## Testing the Integration

1. Start both servers (backend on port 8000, frontend on port 4200)
2. Open `http://localhost:4200` in your browser
3. Navigate between pages using the navigation menu
4. On the Cars page, you should see cars loaded from the backend
5. Click "View Details" on any car to see the detailed page
6. If the backend is not running, you'll see error messages with retry buttons

## Troubleshooting

- **CORS Errors**: Make sure the backend is running and CORS is properly configured
- **Connection Refused**: Ensure the backend server is running on port 8000
- **No Data**: Check browser console for any HTTP errors
- **Port Conflicts**: Make sure ports 8000 and 4200 are available

This example demonstrates the basic pattern for connecting any frontend framework with any backend API framework.
