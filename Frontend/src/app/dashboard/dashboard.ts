import { Component, OnInit, OnDestroy, signal, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { DashboardService, DashboardStats, Reservation, AnalyticsData } from '../services/dashboard.service';
import { ToastService } from '../services/toast.service';
import { CarsService, Car } from '../services/cars.service';
import { AddCarModalComponent } from '../components/add-car-modal/add-car-modal';
import { FleetManagementComponent } from './fleet-management/fleet-management';
import { DashboardMainComponent } from './dashboard-main/dashboard-main';
import { ReservationsComponent } from './reservations/reservations';
import { AnalysisComponent } from './analysis/analysis';
import { SettingsComponent } from './settings/settings';
import { catchError, of, finalize } from 'rxjs';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, AddCarModalComponent, FleetManagementComponent, DashboardMainComponent, ReservationsComponent, AnalysisComponent, SettingsComponent],
  templateUrl: './dashboard.html',
  styleUrls: ['./dashboard.css']
})
export class DashboardComponent implements OnInit, OnDestroy {
  user: any = null;
  userProfile = signal<any>(null); // Full user profile with profile_picture

  // Dashboard statistics
  stats: DashboardStats = {
    total_cars: 0,
    available_cars: 0,
    reserved_cars: 0,
    active_reservations: 0,
    total_income: 0
  };

  // Current reservations
  reservations: Reservation[] = [];
  reservationsLoading = signal(false);

  // All reservations for analytics
  allReservations: Reservation[] = [];
  allReservationsLoading = signal(false);

  // Analytics data from backend
  analyticsData: AnalyticsData | null = null;
  analyticsLoading = signal(false);

  // Use signals for reactive properties with zoneless change detection
  loading = signal(true);
  error = signal<string | null>(null);
  
  // Track if profile picture failed to load
  profilePictureError = signal(false);

  // Add Car Modal
  showAddCarModal = signal(false);
  @ViewChild(AddCarModalComponent) addCarModal: any;

  // Fleet Management
  fleetCars: Car[] = [];
  fleetLoading = signal(false);
  showFleetManagement = signal(false);
  showReservations = signal(false);
  showAnalysis = signal(false);
  showSettings = signal(false);
  availabilityUpdatingIds = signal<Set<string>>(new Set<string>());

  constructor(
    private auth: AuthService,
    private router: Router,
    private dashboardService: DashboardService,
    private toastService: ToastService,
    private carsService: CarsService
  ) { }

  ngOnInit(): void {
    // Set dark theme on body (matching dashboard theme)
    if (typeof document !== 'undefined') {
      document.body.style.backgroundColor = '#1a1f2e';
      document.body.style.color = '#f7f7f7';
    }

    // Auth guard handles authentication check - get user data
    this.user = this.auth.user();

    // Load full user profile to get profile picture
    this.loadUserProfile();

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
          reserved_cars: 0,
          active_reservations: 0,
          total_income: 0
        });
      }),
      finalize(() => {
        this.loading.set(false);
      })
    ).subscribe({
      next: (stats) => {
        this.stats = stats;
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
      },
      complete: () => {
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
        return of<Car[]>([]);
      }),
      finalize(() => {
        this.fleetLoading.set(false);
      })
    ).subscribe({
      next: (cars) => {
        this.fleetCars = cars;
      }
    });
  }

  /**
   * Load current active reservations
   */
  loadCurrentReservations(): void {
    console.log('[DEBUG] loadCurrentReservations called');
    this.reservationsLoading.set(true);

    this.dashboardService.getCurrentReservations().pipe(
      catchError((error) => {
        console.error('[DEBUG] Error loading reservations:', error);
        console.error('[DEBUG] Error details:', {
          status: error?.status,
          statusText: error?.statusText,
          message: error?.message,
          error: error?.error
        });
        return of<Reservation[]>([]);
      }),
      finalize(() => {
        this.reservationsLoading.set(false);
      })
    ).subscribe({
      next: (reservations) => {
        console.log('[DEBUG] Received reservations from API:', reservations);
        console.log('[DEBUG] Number of reservations:', reservations?.length || 0);
        if (reservations && reservations.length > 0) {
          console.log('[DEBUG] First reservation sample:', {
            id: reservations[0]._id,
            car: reservations[0].car,
            customer: reservations[0].customer,
            status: reservations[0].status,
            start_date: reservations[0].start_date,
            end_date: reservations[0].end_date
          });
        }
        this.reservations = reservations;
        console.log('[DEBUG] this.reservations after assignment:', this.reservations);
        console.log('[DEBUG] this.reservations.length:', this.reservations.length);
      }
    });
  }

  /**
   * Load all reservations for analytics
   */
  loadAllReservations(): void {
    // Refresh dashboard stats as well
    this.loadDashboardData();

    this.allReservationsLoading.set(true);
    this.analyticsLoading.set(true);

    // Load both all reservations and analytics data
    this.dashboardService.getAllReservations().pipe(
      catchError((error) => {
        return of<Reservation[]>([]);
      }),
      finalize(() => {
        this.allReservationsLoading.set(false);
      })
    ).subscribe({
      next: (reservations) => {
        this.allReservations = reservations;
      }
    });

    // Load analytics data from backend
    this.dashboardService.getAnalytics().pipe(
      catchError((error) => {
        console.error('Error loading analytics:', error);
        return of<AnalyticsData | null>(null);
      }),
      finalize(() => {
        this.analyticsLoading.set(false);
      })
    ).subscribe({
      next: (analytics) => {
        this.analyticsData = analytics;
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
   * Load full user profile to get profile picture
   */
  loadUserProfile(): void {
    this.auth.getMe().pipe(
      catchError(() => of(null))
    ).subscribe({
      next: (profile) => {
        console.log('[Dashboard] User profile loaded:', {
          hasProfile: !!profile,
          hasProfilePicture: !!profile?.profile_picture,
          profilePicture: profile?.profile_picture ? (typeof profile.profile_picture === 'string' ? profile.profile_picture.substring(0, 50) + '...' : String(profile.profile_picture)) : null
        });
        this.userProfile.set(profile);
        // Reset error state when profile is loaded
        this.profilePictureError.set(false);
      }
    });
  }

  /**
   * Get user profile picture - using same logic as settings page
   * Settings component uses profile_picture directly from user object: user.profile_picture || null
   */
  getUserProfilePicture(): string | null {
    const profile = this.userProfile();
    const picture = profile?.profile_picture;
    
    // Use the exact same approach as settings component
    if (!picture) {
      return null;
    }
    
    // If it's already a full URL, return as-is (like settings does)
    if (typeof picture === 'string' && (picture.startsWith('http://') || picture.startsWith('https://'))) {
      return picture;
    }
    
    // For relative paths, build the full URL (settings might handle this via browser, but we'll be explicit)
    if (typeof picture === 'string') {
      const cleanPath = picture.startsWith('/') ? picture.substring(1) : picture;
      const baseUrl = 'http://localhost:8000';
      const normalizedBase = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;
      const url = `${normalizedBase}/${cleanPath}`;
      return url.replace(/([^:]\/)\/+/g, '$1');
    }
    
    return null;
  }

  /**
   * Handle profile picture load error
   */
  onProfilePictureError(event: Event): void {
    const img = event.target as HTMLImageElement;
    console.warn('[Dashboard] Profile picture failed to load:', img.src);
    this.profilePictureError.set(true);
    img.style.display = 'none';
  }
  
  /**
   * Check if should show profile picture or initials
   */
  shouldShowProfilePicture(): boolean {
    return !!this.getUserProfilePicture() && !this.profilePictureError();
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
    // Navigate to car details page
    this.router.navigate(['/dashboard/cars', carId]);
  }

  openReservationCarDetails(reservation: Reservation): void {
    const carId = reservation.car?._id || reservation.car_id;
    if (!carId) {
      this.toastService.error('Car details are unavailable for this reservation');
      return;
    }
    this.viewCarDetails(carId);
  }

  openReservationUserProfile(reservation: Reservation): void {
    const userId = reservation.user_id || reservation.customer?._id;
    if (!userId) {
      this.toastService.error('User details are unavailable for this reservation');
      return;
    }
    this.router.navigate(['/dashboard/users', userId]);
  }

  /**
   * Toggle car availability with optimistic UI update
   */
  toggleCarAvailability(car: Car): void {
    const updatingIds = this.availabilityUpdatingIds();
    if (updatingIds.has(car._id)) return;

    // Create new Set to trigger change detection
    const newSet = new Set(updatingIds);
    newSet.add(car._id);
    this.availabilityUpdatingIds.set(newSet);

    const newAvailability = !car.is_available;
    const carId = car._id;

    // Optimistically update the UI
    const carIndex = this.fleetCars.findIndex(c => c._id === carId);
    if (carIndex !== -1) {
      this.fleetCars[carIndex].is_available = newAvailability;
    }

    this.carsService.setCarAvailability(carId, newAvailability)
      .pipe(
        finalize(() => {
          // Create new Set to trigger change detection
          const currentSet = this.availabilityUpdatingIds();
          const updatedSet = new Set(currentSet);
          updatedSet.delete(carId);
          this.availabilityUpdatingIds.set(updatedSet);
        })
      )
      .subscribe({
        next: (updatedCar) => {
          // Update with the response from server to ensure consistency
          const index = this.fleetCars.findIndex(c => c._id === carId);
          if (index !== -1) {
            this.fleetCars[index].is_available = updatedCar.is_available;
          }
          this.toastService.success(`Car ${updatedCar.is_available ? 'available' : 'unavailable'} for booking`);
        },
        error: (err) => {
          // Revert optimistic update on error
          const index = this.fleetCars.findIndex(c => c._id === carId);
          if (index !== -1) {
            this.fleetCars[index].is_available = !newAvailability;
          }
          this.toastService.error('Failed to update car availability');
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

    // Call service to create car
    this.dashboardService.addCar(carData).pipe(
      catchError((error) => {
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
          this.closeAddCarModal();
          this.loadDashboardData();
          this.loadFleetCars(); // Reload fleet cars
          this.toastService.success('Car added successfully!');
        } else if (response === null) {
          // Error was caught and handled - don't show success
          // Modal submitting state was already reset in catchError
        } else {
          // Unexpected response format
          if (this.addCarModal) {
            this.addCarModal.resetSubmitting();
          }
        }
      },
      error: (error) => {
        // This should be caught by catchError, but just in case
        this.toastService.error('An unexpected error occurred');
        if (this.addCarModal) {
          this.addCarModal.resetSubmitting();
        }
      }
    });
  }
}

