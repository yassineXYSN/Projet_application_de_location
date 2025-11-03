import { Component, OnInit, OnDestroy, signal, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { DashboardService, DashboardStats, Reservation } from '../services/dashboard.service';
import { ToastService } from '../services/toast.service';
import { CarsService, Car } from '../services/cars.service';
import { AddCarModalComponent } from '../components/add-car-modal/add-car-modal';
import { catchError, of, finalize } from 'rxjs';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, AddCarModalComponent],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css'
})
export class DashboardComponent implements OnInit, OnDestroy {
  user: any = null;
  
  // Dashboard statistics
  stats: DashboardStats = {
    total_cars: 0,
    available_cars: 0,
    active_reservations: 0,
    total_income: 0
  };
  
  // Current reservations
  reservations: Reservation[] = [];
  reservationsLoading = signal(false);
  
  // Use signals for reactive properties with zoneless change detection
  loading = signal(true);
  error = signal<string | null>(null);
  
  // Add Car Modal
  showAddCarModal = signal(false);
  @ViewChild(AddCarModalComponent) addCarModal?: AddCarModalComponent;
  
  // Fleet Management
  fleetCars: Car[] = [];
  fleetLoading = signal(false);
  showFleetManagement = signal(false);
  availabilityUpdatingIds = new Set<string>();

  constructor(
    private auth: AuthService,
    private router: Router,
    private dashboardService: DashboardService,
    private toastService: ToastService,
    private carsService: CarsService
  ) {}

  ngOnInit(): void {
    // Set dark theme on body (matching dashboard theme)
    if (typeof document !== 'undefined') {
      document.body.style.backgroundColor = '#1a1f2e';
      document.body.style.color = '#f7f7f7';
    }
    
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
  
  ngOnDestroy(): void {
    // Reset body styles when leaving dashboard (optional - if you want to restore original)
    // if (typeof document !== 'undefined') {
    //   document.body.style.backgroundColor = '';
    //   document.body.style.color = '';
    // }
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

    // Load current reservations
    this.loadCurrentReservations();
    
    // Load fleet cars
    this.loadFleetCars();

    // Option 2: Fetch each stat separately (uncomment if you prefer separate endpoints)
    /*
    this.loadTotalCars();
    this.loadAvailableCars();
    this.loadActiveReservations();
    this.loadTotalIncome();
    */
  }

  /**
   * Load fleet cars for the seller
   */
  loadFleetCars(): void {
    this.fleetLoading.set(true);
    
    this.carsService.getSellerCars().pipe(
      catchError((error) => {
        console.error('[Dashboard] Error loading fleet cars:', error);
        return of<Car[]>([]);
      }),
      finalize(() => {
        this.fleetLoading.set(false);
      })
    ).subscribe({
      next: (cars) => {
        this.fleetCars = cars;
        console.log('[Dashboard] Loaded fleet cars:', cars.length);
      }
    });
  }

  /**
   * Load current active reservations
   */
  loadCurrentReservations(): void {
    this.reservationsLoading.set(true);
    
    this.dashboardService.getCurrentReservations().pipe(
      catchError((error) => {
        console.error('[Dashboard] Error loading reservations:', error);
        return of<Reservation[]>([]);
      }),
      finalize(() => {
        this.reservationsLoading.set(false);
      })
    ).subscribe({
      next: (reservations) => {
        this.reservations = reservations;
      }
    });
  }

  /**
   * Format date for display
   */
  formatDate(dateString: string): string {
    if (!dateString) return '';
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', { 
      year: 'numeric', 
      month: 'short', 
      day: 'numeric' 
    });
  }

  /**
   * Get status badge class
   */
  getStatusClass(status: string): string {
    const statusMap: { [key: string]: string } = {
      'pending': 'status-pending',
      'confirmed': 'status-confirmed',
      'completed': 'status-completed',
      'canceled': 'status-canceled'
    };
    return statusMap[status] || 'status-pending';
  }

  /**
   * Get status label
   */
  getStatusLabel(status: string): string {
    return status.charAt(0).toUpperCase() + status.slice(1);
  }

  /**
   * Check if reservation has car pictures
   */
  hasCarPictures(reservation: Reservation): boolean {
    return !!(reservation.car?.pictures && reservation.car.pictures.length > 0);
  }

  /**
   * Get first car picture or empty string
   */
  getCarPicture(reservation: Reservation): string {
    if (reservation.car?.pictures && reservation.car.pictures.length > 0) {
      return reservation.car.pictures[0];
    }
    return '';
  }

  /**
   * Get car brand or default
   */
  getCarBrand(reservation: Reservation): string {
    return reservation.car?.brand || 'Unknown';
  }

  /**
   * Get car model or default
   */
  getCarModel(reservation: Reservation): string {
    return reservation.car?.model || '';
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

  /**
   * Open Add Car Modal
   */
  openAddCarModal(): void {
    this.showAddCarModal.set(true);
  }

  /**
   * Close Add Car Modal
   */
  closeAddCarModal(): void {
    this.showAddCarModal.set(false);
  }
  
  /**
   * View car details
   */
  viewCarDetails(carId: string): void {
    this.router.navigate(['/car-detail', carId]);
  }

  /**
   * Toggle car availability with optimistic UI update
   */
  toggleCarAvailability(car: Car): void {
    if (!car || this.availabilityUpdatingIds.has(car._id)) return;

    const previous = car.is_available;
    // Optimistic UI
    car.is_available = !previous;
    this.availabilityUpdatingIds.add(car._id);

    this.carsService.setCarAvailability(car._id, car.is_available).pipe(
      catchError((error) => {
        console.error('[Dashboard] Failed to update availability:', error);
        // Revert on error
        car.is_available = previous;
        const msg = error?.error?.detail || 'Failed to update availability';
        this.toastService.error(msg);
        return of(null);
      }),
      finalize(() => {
        this.availabilityUpdatingIds.delete(car._id);
      })
    ).subscribe((updated) => {
      if (updated) {
        this.toastService.success(`Car marked as ${car.is_available ? 'Available' : 'Unavailable'}`);
        // Update stats locally without reload
        try {
          if (car.is_available) {
            this.stats.available_cars = Math.max(0, (this.stats.available_cars || 0) + 1);
          } else {
            this.stats.available_cars = Math.max(0, (this.stats.available_cars || 0) - 1);
          }
        } catch {}
      }
    });
  }

  /**
   * Handle car form submission from modal
   */
  onCarSubmit(carData: any): void {
    if (!this.user) {
      this.toastService.error('User not authenticated');
      if (this.addCarModal) {
        this.addCarModal.resetSubmitting();
      }
      return;
    }

    // Add seller_id to car data
    carData.seller_id = this.user.id || this.user._id;

    console.log('[Dashboard] Submitting car data:', carData);

    // Call service to create car
    this.dashboardService.addCar(carData).pipe(
      catchError((error) => {
        console.error('[Dashboard] Error adding car:', error);
        console.error('[Dashboard] Error details:', JSON.stringify(error, null, 2));
        const errorMessage = error?.error?.detail || error?.message || error?.error?.message || 'Failed to add car. Please check all fields and try again.';
        this.toastService.error(errorMessage);
        // Reset submitting state in modal
        if (this.addCarModal) {
          this.addCarModal.resetSubmitting();
        }
        // Return empty observable that completes immediately - won't trigger next callback
        return of(null);
      })
    ).subscribe({
      next: (response) => {
        // Only handle success if we actually got a valid response
        if (response && response._id) {
          console.log('[Dashboard] Car added successfully:', response);
          this.closeAddCarModal();
          this.loadDashboardData();
          this.loadFleetCars(); // Reload fleet cars
          this.toastService.success('Car added successfully!');
        } else if (response === null) {
          // Error was caught and handled - don't show success
          console.log('[Dashboard] Error was handled, not showing success message');
          // Modal submitting state was already reset in catchError
        } else {
          // Unexpected response format
          console.warn('[Dashboard] Unexpected response format:', response);
          if (this.addCarModal) {
            this.addCarModal.resetSubmitting();
          }
        }
      },
      error: (error) => {
        // This should be caught by catchError, but just in case
        console.error('[Dashboard] Unhandled error in subscribe:', error);
        this.toastService.error('An unexpected error occurred');
        if (this.addCarModal) {
          this.addCarModal.resetSubmitting();
        }
      }
    });
  }
}

