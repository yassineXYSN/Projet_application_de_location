import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { DashboardService, DashboardStats } from '../services/dashboard.service';
import { catchError, of, finalize } from 'rxjs';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css'
})
export class DashboardComponent implements OnInit {
  user: any = null;
  
  // Dashboard statistics
  stats: DashboardStats = {
    total_cars: 0,
    available_cars: 0,
    active_reservations: 0,
    total_income: 0
  };
  
  // Use signals for reactive properties with zoneless change detection
  loading = signal(true);
  error = signal<string | null>(null);

  constructor(
    private auth: AuthService,
    private router: Router,
    private dashboardService: DashboardService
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
        if (this.user?.role === 'seller' || this.user?.role === 'admin') {
          this.loadDashboardData();
        }
      }, 100);
    } else {
      this.checkRoleAndRedirect();
      if (this.user?.role === 'seller' || this.user?.role === 'admin') {
        this.loadDashboardData();
      }
    }
  }

  private checkRoleAndRedirect(): void {
    // If user is not a seller/admin, redirect away (auth guard already checked auth)
    if (this.user?.role !== 'seller' && this.user?.role !== 'admin') {
      this.router.navigate(['/']);
      return;
    }
  }

  /**
   * Load dashboard data from API
   * Option 1: Use single endpoint that returns all stats
   * Option 2: Use separate endpoints for each stat (commented below)
   */
  loadDashboardData(): void {
    this.loading.set(true);
    this.error.set(null);

    // Option 1: Fetch all stats from a single endpoint
    this.dashboardService.getDashboardStats().pipe(
      catchError((error) => {
        
        this.error.set('Failed to load dashboard data. Please try again later.');
        // Return default values on error
        return of<DashboardStats>({
          total_cars: 0,
          available_cars: 0,
          active_reservations: 0,
          total_income: 0
        });
      }),
      finalize(() => {
        console.log('[Dashboard] Request finalized');
        this.loading.set(false);
        console.log('[Dashboard] Loading set to false in finalize');
      })
    ).subscribe({
      next: (stats) => {
        console.log('[Dashboard] Stats received:', stats);
        this.stats = stats;
        this.loading.set(false);
        console.log('[Dashboard] Loading set to false in next callback');
      },
      error: (err) => {
        console.error('[Dashboard] Subscribe error:', err);
        this.loading.set(false);
      },
      complete: () => {
        console.log('[Dashboard] Observable completed');
      }
    });

    // Option 2: Fetch each stat separately (uncomment if you prefer separate endpoints)
    /*
    this.loadTotalCars();
    this.loadAvailableCars();
    this.loadActiveReservations();
    this.loadTotalIncome();
    */
  }

  // Alternative methods if using separate endpoints
  private loadTotalCars(): void {
    this.dashboardService.getTotalCars().pipe(
      catchError(() => of({ count: 0 }))
    ).subscribe(result => {
      this.stats.total_cars = result.count;
    });
  }

  private loadAvailableCars(): void {
    this.dashboardService.getAvailableCars().pipe(
      catchError(() => of({ count: 0 }))
    ).subscribe(result => {
      this.stats.available_cars = result.count;
    });
  }

  private loadActiveReservations(): void {
    this.dashboardService.getActiveReservations().pipe(
      catchError(() => of({ count: 0 }))
    ).subscribe(result => {
      this.stats.active_reservations = result.count;
      this.loading.set(false); // Set loading false after last call
    });
  }

  private loadTotalIncome(): void {
    this.dashboardService.getTotalIncome().pipe(
      catchError(() => of({ total_income: 0 }))
    ).subscribe(result => {
      this.stats.total_income = result.total_income;
    });
  }

  /**
   * Format currency for display
   */
  formatCurrency(amount: number): string {
    return amount.toFixed(2) + ' TND';
  }

  /**
   * Get user display name
   */
  getUserName(): string {
    if (!this.user) return 'User';
    return this.user.name || this.user.email || 'User';
  }

  /**
   * Get user initials for avatar
   */
  getUserInitials(): string {
    if (!this.user || !this.user.name) return 'U';
    const names = this.user.name.split(' ');
    if (names.length >= 2) {
      return (names[0][0] + names[1][0]).toUpperCase();
    }
    return names[0][0].toUpperCase();
  }

  /**
   * Get first name from full name
   */
  getFirstName(): string {
    if (!this.user || !this.user.name) return 'User';
    const names = this.user.name.split(' ');
    return names[0] || 'User';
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

