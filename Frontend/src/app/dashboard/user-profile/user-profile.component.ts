import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { DashboardService, Reservation, UserProfile, UserProfileResponse, UserProfileStats } from '../../services/dashboard.service';
import { ToastService } from '../../services/toast.service';

@Component({
  selector: 'app-user-profile',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './user-profile.component.html',
  styleUrl: './user-profile.component.css'
})
export class UserProfileComponent implements OnInit, OnDestroy {
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly profile = signal<UserProfile | null>(null);
  readonly stats = signal<UserProfileStats | null>(null);
  readonly recentReservations = signal<Reservation[]>([]);

  private routeSub?: Subscription;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly dashboardService: DashboardService,
    private readonly toastService: ToastService
  ) { }

  ngOnInit(): void {
    this.routeSub = this.route.paramMap.subscribe((params) => {
      const userId = params.get('id');
      if (!userId) {
        this.error.set('Missing user identifier');
        this.loading.set(false);
        return;
      }
      this.loadUserProfile(userId);
    });
  }

  ngOnDestroy(): void {
    this.routeSub?.unsubscribe();
  }

  loadUserProfile(userId: string): void {
    this.loading.set(true);
    this.error.set(null);

    this.dashboardService.getUserProfile(userId).subscribe({
      next: (response: UserProfileResponse) => {
        this.profile.set(response.profile);
        this.stats.set(response.stats);
        this.recentReservations.set(response.recent_reservations || []);
        this.loading.set(false);
      },
      error: (err) => {
        console.error('[UserProfileComponent] Failed to load user profile', err);
        const message =
          err?.error?.detail ||
          err?.message ||
          'Unable to load user profile. Please try again.';
        this.error.set(message);
        this.toastService.error(message);
        this.loading.set(false);
      }
    });
  }

  goBack(): void {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      window.history.back();
      return;
    }
    this.router.navigate(['/dashboard']);
  }

  getDisplayName(profile: UserProfile | null): string {
    if (!profile) {
      return 'Customer';
    }
    if (profile.name) {
      return profile.name;
    }
    const name = `${profile.first_name || ''} ${profile.last_name || ''}`.trim();
    if (name) {
      return name;
    }
    if (profile.company_name) {
      return profile.company_name;
    }
    return profile.email || 'Customer';
  }

  getInitials(profile: UserProfile | null): string {
    if (!profile) return 'C';
    const name = this.getDisplayName(profile);
    const parts = name.split(' ').filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }

  getCarDisplay(car?: Reservation['car']): string {
    if (!car) {
      return 'Car details unavailable';
    }

    const brand = typeof car.brand === 'string' ? car.brand : '';
    const model = car.model || '';
    const year = car.year ? ` ${car.year}` : '';
    const color = car.color ? ` (${car.color})` : '';

    const display = `${brand} ${model}${year}${color}`.trim();
    return display || 'Car details unavailable';
  }

  openReservationCar(reservation: Reservation): void {
    const carId = reservation.car?._id || reservation.car_id;
    if (!carId) {
      this.toastService.error('Car details unavailable for this reservation');
      return;
    }
    this.router.navigate(['/dashboard/cars', carId]);
  }

  formatDate(dateString?: string): string {
    if (!dateString) {
      return '—';
    }
    const date = new Date(dateString);
    if (isNaN(date.getTime())) {
      return '—';
    }
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  }

  getRoleLabel(role?: string): string {
    if (!role) return 'Customer';
    return role.charAt(0).toUpperCase() + role.slice(1);
  }

  hasNationalIdImages(profile: UserProfile | null): boolean {
    return !!(
      profile &&
      (profile.national_id_front_image ||
        profile.national_id_back_image)
    );
  }

  getNationalIdImages(profile: UserProfile | null): Array<{ label: string; url: string | null }> {
    if (!profile) {
      return [];
    }
    return [
      { label: 'Front Image', url: profile.national_id_front_image || null },
      { label: 'Back Image', url: profile.national_id_back_image || null }
    ].filter((entry) => !!entry.url);
  }

  onNationalIdImageError(event: Event): void {
    const target = event.target as HTMLImageElement | null;
    if (target) {
      target.src = '/aboutus/CarFleet.jpg';
    }
  }

  trackReservation(_index: number, reservation: Reservation): string {
    return reservation._id;
  }

  getImageUrl(url: string | null): string {
    if (!url) return '';
    if (url.startsWith('http')) return url;
    // Remove leading slash if present to avoid double slashes with base
    const cleanUrl = url.startsWith('/') ? url.substring(1) : url;
    return `http://localhost:8000/${cleanUrl}`;
  }

  onAvatarError(event: Event): void {
    const target = event.target as HTMLImageElement | null;
    if (target) {
      target.style.display = 'none';
      // target.src = 'assets/default-avatar.png'; // Option to show default instead of hiding
    }
  }
}

