import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { DashboardService, Reservation, UserProfile, UserProfileResponse, UserProfileStats } from '../../services/dashboard.service';
import { ToastService } from '../../services/toast.service';
import { CarsService } from '../../services/cars.service';
import { environment } from '../../../environments/environment';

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

  // National ID images state - separate from profile to prevent glitching
  readonly nationalIdImages = signal<Array<{ label: string; url: string; loading: boolean; error: boolean }>>([]);
  readonly selectedImage = signal<{ label: string; url: string } | null>(null);

  // Brands map for looking up brand names by ID
  readonly brandsMap = signal<Map<string, string>>(new Map());

  private routeSub?: Subscription;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly dashboardService: DashboardService,
    private readonly toastService: ToastService,
    private readonly carsService: CarsService
  ) { }

  ngOnInit(): void {
    // Load brands for brand ID to name lookup
    this.carsService.getBrands().subscribe({
      next: (brands) => {
        const newMap = new Map<string, string>();
        for (const brand of brands) {
          if (brand._id && brand.name) {
            newMap.set(String(brand._id), brand.name);
          }
        }
        this.brandsMap.set(newMap);
      },
      error: (err) => {
        console.error('[UserProfile] Error loading brands:', err);
      }
    });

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
    this.nationalIdImages.set([]); // Reset images

    this.dashboardService.getUserProfile(userId).subscribe({
      next: (response: UserProfileResponse) => {
        this.profile.set(response.profile);
        this.stats.set(response.stats);
        this.recentReservations.set(response.recent_reservations || []);
        this.loading.set(false);

        // Process National ID images after profile is loaded
        this.processNationalIdImages(response.profile);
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
        this.nationalIdImages.set([]);
      }
    });
  }

  private processNationalIdImages(profile: UserProfile | null): void {
    if (!profile) {
      this.nationalIdImages.set([]);
      return;
    }

    const images: Array<{ label: string; url: string; loading: boolean; error: boolean }> = [];

    // Process front image
    if (profile.national_id_front_image) {
      console.log('[UserProfile] Processing front image:', profile.national_id_front_image);
      if (this.isValidImageUrl(profile.national_id_front_image)) {
        const imageUrl = this.buildImageUrl(profile.national_id_front_image);
        console.log('[UserProfile] Built front image URL:', imageUrl);
        if (imageUrl) {
          images.push({
            label: 'National ID - Front',
            url: imageUrl,
            loading: true,
            error: false
          });
        }
      } else {
        console.warn('[UserProfile] Invalid front image URL:', profile.national_id_front_image);
      }
    }

    // Process back image
    if (profile.national_id_back_image) {
      console.log('[UserProfile] Processing back image:', profile.national_id_back_image);
      if (this.isValidImageUrl(profile.national_id_back_image)) {
        const imageUrl = this.buildImageUrl(profile.national_id_back_image);
        console.log('[UserProfile] Built back image URL:', imageUrl);
        if (imageUrl) {
          images.push({
            label: 'National ID - Back',
            url: imageUrl,
            loading: true,
            error: false
          });
        }
      } else {
        console.warn('[UserProfile] Invalid back image URL:', profile.national_id_back_image);
      }
    }

    console.log('[UserProfile] Total National ID images to display:', images.length);
    this.nationalIdImages.set(images);
  }

  private isValidImageUrl(url: string | null | undefined): boolean {
    if (!url || typeof url !== 'string' || url.trim() === '') {
      return false;
    }

    const trimmed = url.trim();
    const lower = trimmed.toLowerCase();

    // Reject placeholders
    if (lower.includes('default_national_id') || lower.includes('placeholder')) {
      return false;
    }

    // Accept full URLs
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      return true;
    }

    // Accept paths that look like file paths
    if (trimmed.includes('/') || trimmed.includes('\\')) {
      return true;
    }

    return false;
  }

  private buildImageUrl(imagePath: string | null | undefined): string | null {
    if (!imagePath) return null;

    let url: string;

    // If already a full URL, use it as-is
    if (imagePath.startsWith('http://') || imagePath.startsWith('https://')) {
      url = imagePath;
    } else {
      // Remove leading slash if present to avoid double slashes
      const cleanPath = imagePath.startsWith('/') ? imagePath.substring(1) : imagePath;

      // Ensure API_BASE doesn't end with a slash
      const baseUrl = environment.apiUrl;
      const normalizedBase = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;

      url = `${normalizedBase}/${cleanPath}`;
    }

    // Normalize URL: replace double slashes (except after protocol) with single slash
    // This handles cases like http://localhost:8000//path -> http://localhost:8000/path
    return url.replace(/([^:]\/)\/+/g, '$1');
  }

  onImageLoad(event: Event, image: { label: string; url: string; loading: boolean; error: boolean }): void {
    const images = this.nationalIdImages();
    const index = images.findIndex(img => img.url === image.url && img.label === image.label);
    if (index !== -1) {
      images[index].loading = false;
      images[index].error = false;
      this.nationalIdImages.set([...images]);
    }
  }

  onImageError(event: Event, image: { label: string; url: string; loading: boolean; error: boolean }): void {
    console.error('[UserProfile] Image load error:', image.label, image.url);
    const images = this.nationalIdImages();
    const index = images.findIndex(img => img.url === image.url && img.label === image.label);
    if (index !== -1) {
      images[index].loading = false;
      images[index].error = true;
      this.nationalIdImages.set([...images]);
    }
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

    let brand = typeof car.brand === 'string' ? car.brand : '';

    // Check if brand is an ObjectId and look it up in the brands map
    if (brand && this.isObjectId(brand)) {
      brand = this.brandsMap().get(brand) || brand;
    }

    const model = car.model || '';
    const year = car.year ? ` ${car.year}` : '';
    const color = car.color ? ` (${car.color})` : '';

    const display = `${brand} ${model}${year}${color}`.trim();
    return display || 'Car details unavailable';
  }

  private isObjectId(s: string): boolean {
    return /^[0-9a-fA-F]{24}$/.test(s || '');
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


  trackReservation(_index: number, reservation: Reservation): string {
    return reservation._id;
  }

  trackByIndex(index: number): number {
    return index;
  }

  getImageUrl(url: string | null): string {
    if (!url) return '';
    if (url.startsWith('http')) return url;
    // Remove leading slash if present to avoid double slashes with base
    const cleanUrl = url.startsWith('/') ? url.substring(1) : url;
    return `${environment.apiUrl}/${cleanUrl}`;
  }

  onAvatarError(event: Event): void {
    const target = event.target as HTMLImageElement | null;
    if (target) {
      target.style.display = 'none';
      // target.src = 'assets/default-avatar.png'; // Option to show default instead of hiding
    }
  }

  openImageModal(image: { label: string; url: string }): void {
    this.selectedImage.set(image);
  }

  closeImageModal(): void {
    this.selectedImage.set(null);
  }

  onModalBackdropClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (target.classList.contains('image-modal-backdrop')) {
      this.closeImageModal();
    }
  }
}

