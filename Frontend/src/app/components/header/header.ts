import { Component, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CommonModule } from '@angular/common';

interface User {
  id: string;
  name: string;
  email: string;
  avatar?: string;
}

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [RouterLink, CommonModule],
  templateUrl: './header.html',
  styleUrl: './header.css',
})
export class Header implements OnInit {
  isAuthenticated = false;
  user: User | null = null;
  showDropdown = false;

  constructor() {}

  ngOnInit() {
    this.checkAuthStatus();
  }

  checkAuthStatus() {
    // TODO: Replace with actual backend endpoint
    // For now, we'll simulate the request with sample data
    
    // When backend is ready:
    // 1. Add 'import { HttpClient } from '@angular/common/http'
    // 2. Inject HttpClient in constructor: 'constructor(private http: HttpClient) {}'
    // 3. Uncomment the HTTP call below and remove the sample data section:
    
    /*
    const BACKEND_URL = 'http://localhost:8000/api/auth/status';
    this.http.get<User | null>(BACKEND_URL).subscribe({
      next: (user) => {
        this.isAuthenticated = !!user;
        this.user = user;
      },
      error: () => {
        this.isAuthenticated = false;
        this.user = null;
      }
    });
    */

    // ===== SAMPLE DATA FOR TESTING - REMOVE WHEN BACKEND IS READY =====
    // To test logged-in state: change authState to true
    // To test logged-out state: change authState to false
    const sampleUser: User = {
      id: '1',
      name: 'John Doe',
      email: 'john.doe@example.com'
    };
    
    const authState = true; // <-- Change this to true/false to test different states
    
    if (authState) {
      this.isAuthenticated = true;
      this.user = sampleUser;
    } else {
      this.isAuthenticated = false;
      this.user = null;
    }
  }

  toggleDropdown() {
    this.showDropdown = !this.showDropdown;
  }

  logout() {
    // TODO: Implement logout API call
    // When backend is ready, add HttpClient injection and uncomment:
    // this.http.post('http://localhost:8000/api/auth/logout', {}).subscribe(() => {
    //   this.isAuthenticated = false;
    //   this.user = null;
    // });
    
    // For now, just reset state
    this.isAuthenticated = false;
    this.user = null;
    this.showDropdown = false;
  }
}
