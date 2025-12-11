import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface Car {
  _id: string;
  brand: string;
  model: string;
  category: string;  // Category name (populated by backend) - comma-separated if multiple
  category_id?: string;  // Category ID (kept for reference) - first ID for backward compatibility
  category_ids?: string[];  // Array of category IDs (new format)
  year: number;
  color: string;
  seller_id: string;
  seller_name?: string;
  seller_profile_picture?: string;
  fuel_type: string;
  transmission: string;
  price_per_day: number;
  is_available: boolean;
  pictures: string[];
  created_at?: string;
  // Optional fields for detailed view
  horsepower?: number;
  torque?: number;
  fuel_consumption?: number;
  purchase_price?: number;
  likes?: number;
  reviews?: any[];
  reservations_count?: number;
  total_income?: number;
  expenses?: any[];
  updated_at?: string;
  // Additional fields for UI compatibility (may need defaults)
  image?: string;
  price?: number;
  seats?: number;
  bags?: number;
  fuelType?: string;  // CamelCase version
}

@Injectable({
  providedIn: 'root'
})
export class CarsService {
  private readonly API_BASE = environment.apiUrl;

  constructor(private http: HttpClient) { }

  /**
   * Get all cars
   */
  getAllCars(limit?: number, offset?: number, isAvailable?: boolean): Observable<Car[]> {
    let url = `${this.API_BASE}/cars`;
    const params: string[] = [];

    if (limit !== undefined) params.push(`limit=${limit}`);
    if (offset !== undefined) params.push(`offset=${offset}`);
    if (isAvailable !== undefined) params.push(`is_available=${isAvailable}`);

    if (params.length > 0) {
      url += '?' + params.join('&');
    }

    return this.http.get<Car[]>(url);
  }

  /**
   * Get a specific car by ID
   */
  getCarById(carId: string): Observable<Car> {
    return this.http.get<Car>(`${this.API_BASE}/cars/${carId}`);
  }

  /**
   * Get all cars for the authenticated seller
   */
  getSellerCars(): Observable<Car[]> {
    let token: string | null = null;
    try {
      if (typeof localStorage !== 'undefined') {
        token = localStorage.getItem('auth_token');
      }
    } catch {
      token = null;
    }

    const headers: HttpHeaders | undefined = token
      ? new HttpHeaders({ Authorization: `Bearer ${token}` })
      : undefined;

    return this.http.get<Car[]>(`${this.API_BASE}/cars/seller`, { headers });
  }

  /**
   * Update a car's availability
   */
  setCarAvailability(carId: string, isAvailable: boolean): Observable<Car> {
    let token: string | null = null;
    try {
      if (typeof localStorage !== 'undefined') {
        token = localStorage.getItem('auth_token');
      }
    } catch {
      token = null;
    }

    const headers: HttpHeaders | undefined = token
      ? new HttpHeaders({ Authorization: `Bearer ${token}` })
      : undefined;

    return this.http.patch<Car>(`${this.API_BASE}/cars/${carId}/availability`, { is_available: isAvailable }, { headers });
  }

  /**
   * Update a car's details
   */
  updateCar(carId: string, data: Partial<Car>): Observable<Car> {
    let token: string | null = null;
    try {
      if (typeof localStorage !== 'undefined') {
        token = localStorage.getItem('auth_token');
      }
    } catch {
      token = null;
    }

    const headers: HttpHeaders | undefined = token
      ? new HttpHeaders({ Authorization: `Bearer ${token}` })
      : undefined;

    return this.http.patch<Car>(`${this.API_BASE}/cars/${carId}`, data, { headers });
  }

  /**
   * Update the pictures order for a car
   */
  updateCarPicturesOrder(carId: string, pictures: string[]): Observable<Car> {
    let token: string | null = null;
    try {
      if (typeof localStorage !== 'undefined') {
        token = localStorage.getItem('auth_token');
      }
    } catch {
      token = null;
    }

    const headers: HttpHeaders | undefined = token
      ? new HttpHeaders({ Authorization: `Bearer ${token}` })
      : undefined;

    return this.http.patch<Car>(`${this.API_BASE}/cars/${carId}/pictures-order`, { pictures }, { headers });
  }

  /**
   * Get all brands
   */
  getBrands(): Observable<any[]> {
    return this.http.get<any[]>(`${this.API_BASE}/brands`);
  }
}
