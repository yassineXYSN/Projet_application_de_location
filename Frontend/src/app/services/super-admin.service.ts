import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface SuperAdminLoginRequest {
  email: string;
  password: string;
}

export interface SuperAdminLoginResponse {
  access_token: string;
  token_type: string;
  role: string;
}

export interface BrandCreateRequest {
  name: string;
  country: string;
}

export interface BrandResponse {
  _id: string;
  name: string;
  country: string;
}

export interface ModelCreateRequest {
  name: string;
  brand_id: string;
}

export interface ModelResponse {
  _id: string;
  name: string;
  brand_id: string;
}

export interface SellerCreateRequest {
  company_name: string;
  email: string;
  password: string;
  address: string;
  phone_number: string;
  profile_picture?: string;
}

export interface SellerResponse {
  _id: string;
  company_name: string;
  email: string;
  address: string;
  phone_number: string;
  role: string;
  profile_picture?: string;
  is_email_verified: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class SuperAdminService {
  private readonly API_BASE = 'http://localhost:8000';

  constructor(private http: HttpClient) {}

  private getHeaders(): HttpHeaders | undefined {
    let token: string | null = null;
    try {
      if (typeof localStorage !== 'undefined') {
        token = localStorage.getItem('super_admin_token');
      }
    } catch {
      token = null;
    }

    return token
      ? new HttpHeaders({ Authorization: `Bearer ${token}` })
      : undefined;
  }

  login(credentials: SuperAdminLoginRequest): Observable<SuperAdminLoginResponse> {
    return this.http.post<SuperAdminLoginResponse>(
      `${this.API_BASE}/super-admin/login`,
      credentials
    );
  }

  createBrand(brand: BrandCreateRequest): Observable<BrandResponse> {
    return this.http.post<BrandResponse>(
      `${this.API_BASE}/super-admin/brands`,
      brand,
      { headers: this.getHeaders() }
    );
  }

  createModel(model: ModelCreateRequest): Observable<ModelResponse> {
    return this.http.post<ModelResponse>(
      `${this.API_BASE}/super-admin/models`,
      model,
      { headers: this.getHeaders() }
    );
  }

  createSeller(seller: SellerCreateRequest): Observable<SellerResponse> {
    return this.http.post<SellerResponse>(
      `${this.API_BASE}/super-admin/sellers`,
      seller,
      { headers: this.getHeaders() }
    );
  }

  getMe(): Observable<any> {
    return this.http.get<any>(
      `${this.API_BASE}/super-admin/me`,
      { headers: this.getHeaders() }
    );
  }
}








