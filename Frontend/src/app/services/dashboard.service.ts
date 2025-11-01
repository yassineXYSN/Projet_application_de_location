import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';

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
}

