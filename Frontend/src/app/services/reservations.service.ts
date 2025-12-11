import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { Car } from './cars.service';
import { PublicUser } from './auth.service';
import { environment } from '../../environments/environment';

export interface CreateReservationPayload {
  car_id: string;
  start_date: string; // YYYY-MM-DD
  end_date: string;   // YYYY-MM-DD
  pickup_location: string;
  dropoff_location: string;
}

export interface ReservationResponse {
  _id: string;
  user_id: string;
  car_id: string;
  start_date: string;
  end_date: string;
  pickup_location: string;
  dropoff_location: string;
  status: string;
  total_price: number;
  created_at?: string;
  car: Car;
  user: PublicUser;
}

@Injectable({ providedIn: 'root' })
export class ReservationsService {
  private readonly API_BASE = environment.apiUrl;

  constructor(private http: HttpClient) { }

  getReservationsByCar(carId: string): Observable<ReservationResponse[]> {
    return this.http.get<ReservationResponse[]>(`${this.API_BASE}/reservations/car/${carId}`);
  }

  getReservationsForSeller(): Observable<ReservationResponse[]> {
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

    return this.http.get<ReservationResponse[]>(`${this.API_BASE}/reservations/seller`, { headers });
  }

  createReservation(payload: CreateReservationPayload): Observable<ReservationResponse> {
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

    return this.http.post<ReservationResponse>(`${this.API_BASE}/reservations`, payload, { headers });
  }

  updateReservationStatus(reservationId: string, status: string): Observable<any> {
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

    return this.http.patch(`${this.API_BASE}/reservations/${reservationId}`, { status }, { headers });
  }

  deleteReservation(reservationId: string): Observable<any> {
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

    return this.http.delete(`${this.API_BASE}/reservations/${reservationId}`, { headers });
  }
}


