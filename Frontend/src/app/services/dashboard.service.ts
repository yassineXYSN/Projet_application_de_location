import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';

export interface DashboardStats {
  total_cars: number;
  available_cars: number;
  active_reservations: number;
  total_income: number;
}

@Injectable({ providedIn: 'root' })
export class DashboardService {
  private readonly API_BASE = 'http://localhost:8000';

  constructor(private http: HttpClient) {}

  private getAuthHeaders(): HttpHeaders {
    // Get token from localStorage (same way AuthService does it)
    let token: string | null = null;
    try {
      if (typeof localStorage !== 'undefined') {
        token = localStorage.getItem('auth_token');
      }
    } catch (error) {
      console.error('[DashboardService] Error getting token:', error);
    }
    
    if (token) {
      return new HttpHeaders({
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      });
    }
    
    return new HttpHeaders({
      'Content-Type': 'application/json'
    });
  }

  /**
   * Fetch dashboard statistics
   * Expected endpoint: GET /dashboard/stats or GET /api/dashboard/stats
   */
  getDashboardStats(): Observable<DashboardStats> {
    const headers = this.getAuthHeaders();
    console.log('[DashboardService] Fetching stats from:', `${this.API_BASE}/dashboard/stats`);
    // You can update this endpoint when you create it in the backend
    return this.http.get<DashboardStats>(`${this.API_BASE}/dashboard/stats`, { headers });
  }

  /**
   * Alternative: Fetch total cars count
   * Expected endpoint: GET /dashboard/cars/total or GET /cars/count
   */
  getTotalCars(): Observable<{ count: number }> {
    const headers = this.getAuthHeaders();
    return this.http.get<{ count: number }>(`${this.API_BASE}/dashboard/cars/total`, { headers });
  }

  /**
   * Alternative: Fetch available cars count
   * Expected endpoint: GET /dashboard/cars/available or GET /cars/available/count
   */
  getAvailableCars(): Observable<{ count: number }> {
    const headers = this.getAuthHeaders();
    return this.http.get<{ count: number }>(`${this.API_BASE}/dashboard/cars/available`, { headers });
  }

  /**
   * Alternative: Fetch active reservations count
   * Expected endpoint: GET /dashboard/reservations/active or GET /reservations/active/count
   */
  getActiveReservations(): Observable<{ count: number }> {
    const headers = this.getAuthHeaders();
    return this.http.get<{ count: number }>(`${this.API_BASE}/dashboard/reservations/active`, { headers });
  }

  /**
   * Alternative: Fetch total income
   * Expected endpoint: GET /dashboard/income/total or GET /dashboard/stats/income
   */
  getTotalIncome(): Observable<{ total_income: number }> {
    const headers = this.getAuthHeaders();
    return this.http.get<{ total_income: number }>(`${this.API_BASE}/dashboard/income/total`, { headers });
  }

  /**
   * Fetch current active reservations with car details
   * Expected endpoint: GET /dashboard/reservations/current
   */
  getCurrentReservations(): Observable<Reservation[]> {
    const headers = this.getAuthHeaders();
    const url = `${this.API_BASE}/dashboard/reservations/current`;
    console.log('[DEBUG] DashboardService.getCurrentReservations - URL:', url);
    console.log('[DEBUG] DashboardService.getCurrentReservations - Headers:', headers.keys());
    
    return this.http.get<Reservation[]>(url, { headers }).pipe(
      tap((reservations) => {
        console.log('[DEBUG] DashboardService.getCurrentReservations - Response received:', reservations);
        console.log('[DEBUG] DashboardService.getCurrentReservations - Response length:', reservations?.length || 0);
      })
    );
  }

  /**
   * Fetch all reservations (all statuses) for analytics
   * Expected endpoint: GET /dashboard/reservations/all
   */
  getAllReservations(): Observable<Reservation[]> {
    const headers = this.getAuthHeaders();
    return this.http.get<Reservation[]>(`${this.API_BASE}/dashboard/reservations/all`, { headers });
  }

  /**
   * Fetch comprehensive analytics
   * Expected endpoint: GET /dashboard/analytics
   */
  getAnalytics(): Observable<AnalyticsData> {
    const headers = this.getAuthHeaders();
    return this.http.get<AnalyticsData>(`${this.API_BASE}/dashboard/analytics`, { headers });
  }

  /**
   * Add a new car
   * Expected endpoint: POST /cars or POST /dashboard/cars
   */
  addCar(carData: any): Observable<any> {
    const headers = this.getAuthHeaders();
    return this.http.post<any>(`${this.API_BASE}/cars`, carData, { headers });
  }

  /**
   * Get all categories
   * Expected endpoint: GET /categories
   */
  getCategories(): Observable<any[]> {
    // Categories endpoint doesn't need auth
    return this.http.get<any[]>(`${this.API_BASE}/categories`);
  }

  /**
   * Get all brands
   * Expected endpoint: GET /brands
   */
  getBrands(): Observable<any[]> {
    // Brands endpoint doesn't need auth
    return this.http.get<any[]>(`${this.API_BASE}/brands`);
  }

  /**
   * Get models (optionally filtered by brand_id)
   * Expected endpoint: GET /models?brand_id=xxx
   */
  getModels(brandId?: string): Observable<any[]> {
    // Models endpoint doesn't need auth
    const url = brandId 
      ? `${this.API_BASE}/models?brand_id=${brandId}`
      : `${this.API_BASE}/models`;
    return this.http.get<any[]>(url);
  }
}

export interface Reservation {
  _id: string;
  user_id: string;
  car_id: string;
  car?: {
    brand: string;
    model: string;
    year: number;
    color: string;
    pictures: string[];
  };
  customer?: {
    name: string;
    email: string;
    phone_number: string;
  };
  start_date: string;
  end_date: string;
  pickup_location?: string;
  dropoff_location?: string;
  status: 'pending' | 'confirmed' | 'canceled' | 'completed';
  total_price: number;
  created_at?: string;
}

export interface AnalyticsData {
  reservations_by_status: { [key: string]: number };
  total_reservations: number;
  average_reservation_value: number;
  utilization_rate: number;
  availability_rate: number;
  revenue_per_car: number;
}

