import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface ChatMessage {
  message: string;
  session_id: number;
}

export interface ChatResponse {
  success: boolean;
  response: any;
}

export interface ExportCarsResponse {
  success: boolean;
  message: string;
  cars_count: number;
}

export interface CarMapping {
  car_id: number;
  mongo_id: string;
  brand: string;
  model: string;
}

export interface CarMappingResponse {
  success: boolean;
  mapping: CarMapping[];
}

@Injectable({
  providedIn: 'root'
})
export class AiHelperService {
  private readonly API_BASE = environment.apiUrl;
  private readonly SESSION_ID_KEY = 'ai_helper_session_id';

  constructor(private http: HttpClient) { }

  /**
   * Generate or retrieve session ID for the user
   * Session ID is stored in localStorage to maintain context across page refreshes
   */
  getSessionId(): number {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
      // Generate a random session ID if localStorage is not available
      return Math.floor(Math.random() * 1000000);
    }

    try {
      const storedSessionId = localStorage.getItem(this.SESSION_ID_KEY);
      if (storedSessionId) {
        return parseInt(storedSessionId, 10);
      }

      // Generate a new session ID
      const newSessionId = Math.floor(Math.random() * 1000000);
      localStorage.setItem(this.SESSION_ID_KEY, newSessionId.toString());
      return newSessionId;
    } catch (error) {
      console.error('Error accessing localStorage for session ID:', error);
      // Fallback to random session ID
      return Math.floor(Math.random() * 1000000);
    }
  }

  /**
   * Export cars to AI memory
   * Should be called when the AI helper page is opened
   */
  exportCars(): Observable<ExportCarsResponse> {
    return this.http.post<ExportCarsResponse>(`${this.API_BASE}/ai-helper/export-cars`, {});
  }

  /**
   * Send a chat message to the AI chatbot
   */
  sendMessage(message: string): Observable<ChatResponse> {
    const sessionId = this.getSessionId();
    const payload: ChatMessage = {
      message,
      session_id: sessionId
    };

    console.log('Sending message to AI:', payload);
    return this.http.post<ChatResponse>(`${this.API_BASE}/ai-helper/chat`, payload);
  }

  /**
   * Get cars mapping (car_id to MongoDB _id)
   */
  getCarsMapping(): Observable<CarMappingResponse> {
    return this.http.get<CarMappingResponse>(`${this.API_BASE}/ai-helper/cars/mapping`);
  }
}

