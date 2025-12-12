import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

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

export interface BrandUpdateRequest {
  name?: string;
  country?: string;
}

export interface ModelUpdateRequest {
  name?: string;
  brand_id?: string;
}

export interface Category {
  _id: string;
  name: string;
  description: string;
  image_url?: string;
}

export interface CategoryCreateRequest {
  name: string;
  description: string;
  image_url?: string;
}

export interface CategoryUpdateRequest {
  name?: string;
  description?: string;
  image_url?: string;
}

@Injectable({
  providedIn: 'root'
})
export class SuperAdminService {
  private readonly API_BASE = environment.apiUrl;

  constructor(private http: HttpClient) { }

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

  // Brands
  createBrand(brand: BrandCreateRequest): Observable<BrandResponse> {
    return this.http.post<BrandResponse>(
      `${this.API_BASE}/super-admin/brands`,
      brand,
      { headers: this.getHeaders() }
    );
  }

  updateBrand(id: string, brand: BrandUpdateRequest): Observable<BrandResponse> {
    return this.http.put<BrandResponse>(
      `${this.API_BASE}/super-admin/brands/${id}`,
      brand,
      { headers: this.getHeaders() }
    );
  }

  // Models
  createModel(model: ModelCreateRequest): Observable<ModelResponse> {
    return this.http.post<ModelResponse>(
      `${this.API_BASE}/super-admin/models`,
      model,
      { headers: this.getHeaders() }
    );
  }

  updateModel(id: string, model: ModelUpdateRequest): Observable<ModelResponse> {
    return this.http.put<ModelResponse>(
      `${this.API_BASE}/super-admin/models/${id}`,
      model,
      { headers: this.getHeaders() }
    );
  }

  // Sellers
  createSeller(seller: SellerCreateRequest): Observable<SellerResponse> {
    return this.http.post<SellerResponse>(
      `${this.API_BASE}/super-admin/sellers`,
      seller,
      { headers: this.getHeaders() }
    );
  }

  // Categories
  getCategories(): Observable<Category[]> {
    return this.http.get<Category[]>(
      `${this.API_BASE}/categories`
    );
  }

  createCategory(category: CategoryCreateRequest): Observable<Category> {
    return this.http.post<Category>(
      `${this.API_BASE}/super-admin/categories`,
      category,
      { headers: this.getHeaders() }
    );
  }

  updateCategory(id: string, category: CategoryUpdateRequest): Observable<Category> {
    return this.http.put<Category>(
      `${this.API_BASE}/super-admin/categories/${id}`,
      category,
      { headers: this.getHeaders() }
    );
  }

  deleteCategory(id: string): Observable<any> {
    return this.http.delete(
      `${this.API_BASE}/super-admin/categories/${id}`,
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





















