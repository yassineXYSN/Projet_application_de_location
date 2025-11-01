import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css'
})
export class DashboardComponent implements OnInit {
  user: any = null;

  constructor(
    private auth: AuthService,
    private router: Router
  ) {}

  ngOnInit(): void {
    // Auth guard handles authentication check - get user data
    this.user = this.auth.user();
    
    // If user is not available yet (shouldn't happen after guard, but just in case)
    if (!this.user) {
      // Wait a bit for signal to update if guard just restored session
      setTimeout(() => {
        this.user = this.auth.user();
        this.checkRoleAndRedirect();
      }, 100);
    } else {
      this.checkRoleAndRedirect();
    }
  }

  private checkRoleAndRedirect(): void {
    // If user is not a seller/admin, redirect away (auth guard already checked auth)
    if (this.user?.role !== 'seller' && this.user?.role !== 'admin') {
      console.log('[Dashboard] User is not seller/admin, redirecting to home');
      this.router.navigate(['/']);
      return;
    }
    console.log('[Dashboard] User is seller/admin, allowing dashboard access');
  }

  logout(): void {
    this.auth.logout().subscribe({
      next: () => {
        this.router.navigate(['/']);
      },
      error: () => {
        // Even if logout fails on server, clear local state
        this.auth.clearUser();
        this.router.navigate(['/']);
      }
    });
  }
}

