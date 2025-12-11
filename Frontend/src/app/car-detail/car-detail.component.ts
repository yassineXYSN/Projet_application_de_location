import { Component, OnInit, signal, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { CarsService, Car } from '../services/cars.service';
import { DashboardService } from '../services/dashboard.service';
import { environment } from '../../environments/environment';
import { catchError, of } from 'rxjs';

interface Review {
  user_id: string;
  rating: number;
  comment: string;
  created_at: Date;
}

interface Expense {
  description: string;
  amount: number;
  date: Date;
}

interface CarDetailDisplay extends Car {
  categoryName: string;
}

@Component({
  selector: 'app-car-detail',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './car-detail.component.html',
  styleUrl: './car-detail.component.css'
})
export class CarDetailComponent implements OnInit {
  car: CarDetailDisplay | undefined;
  loading = signal(true);
  error = signal<string | null>(null);
  currentMainPhoto: string = '';

  // Lightbox state
  lightboxOpen = signal(false);
  lightboxCurrentIndex = signal(0);

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private carsService: CarsService,
    private auth: AuthService,
    private dashboardService: DashboardService
  ) { }

  private categoriesData: { _id: string; name: string }[] = [];

  private getImageUrl(imagePath: string): string {
    if (!imagePath) return '';
    if (imagePath.startsWith('data:') || imagePath.startsWith('http') || imagePath.startsWith('/')) {
      return imagePath;
    }
    return `${environment.apiUrl}/${imagePath}`;
  }

  ngOnInit() {
    this.loading.set(true);
    this.dashboardService.getCategories().subscribe((categories) => {
      this.categoriesData = categories.map((c: any) => ({ ...c, _id: String(c._id) }));
      const carId = this.route.snapshot.paramMap.get('id');
      if (carId) {
        this.loadCar(carId);
      } else {
        this.error.set('Invalid car ID');
        this.loading.set(false);
      }
    });
  }

  getCategoryName(categoryId: string): string {
    const category = this.categoriesData.find((c) => c._id === categoryId);
    return category ? category.name : 'Unknown';
  }

  loadCar(carId: string) {
    this.loading.set(true);
    this.error.set(null);

    this.carsService.getCarById(carId).pipe(
      catchError((error) => {
        console.error('[CarDetail] Error loading car:', error);
        this.error.set('Car not found');
        return of(null);
      })
    ).subscribe({
      next: (car: Car | null) => {
        if (car) {
          const carDetailDisplay: CarDetailDisplay = {
            ...car,
            categoryName: this.getCategoryName(String(car.category_id!)),
            category: car.category_id!, // Assign category_id to category with non-null assertion
          };

          // Sanitize image URLs
          if (carDetailDisplay.pictures) {
            carDetailDisplay.pictures = carDetailDisplay.pictures.map(p => this.getImageUrl(p));
          }
          if (carDetailDisplay.seller_profile_picture) {
            carDetailDisplay.seller_profile_picture = this.getImageUrl(carDetailDisplay.seller_profile_picture);
          }

          this.car = carDetailDisplay;
          // Set first picture as main photo or use placeholder
          if (this.car.pictures && this.car.pictures.length > 0) {
            this.currentMainPhoto = this.car.pictures[0];
          } else {
            this.currentMainPhoto = '/aboutus/CarFleet.jpg';
          }
        } else {
          this.error.set('Car not found');
        }
        this.loading.set(false);
      }
    });
  }

  getCarPhotos(): string[] {
    if (!this.car || !this.car.pictures) return [];

    // Return actual pictures from the car
    return this.car.pictures;
  }

  setMainPhoto(photo: string): void {
    this.currentMainPhoto = photo;
  }

  getSellerLogo(sellerId: string): string {
    // Return seller logo based on seller ID
    const sellerLogos: { [key: string]: string } = {
      'seller1': '/logo/LogoIkriTN.png',
      'seller2': '/aihelper/CarBroker.png',
      'seller3': '/aboutus/CarFleet.jpg'
    };
    return sellerLogos[sellerId] || '/LogoIkriTN.png';
  }

  getSellerName(sellerId: string): string {
    const sellerNames: { [key: string]: string } = {
      'seller1': 'Tunisia CarRent',
      'seller2': 'Premium Auto',
      'seller3': 'Elite Motors'
    };
    return sellerNames[sellerId] || 'Tunisia CarRent';
  }

  getSellerType(sellerId: string): string {
    const sellerTypes: { [key: string]: string } = {
      'seller1': 'Official Partner',
      'seller2': 'Premium Dealer',
      'seller3': 'Luxury Specialist'
    };
    return sellerTypes[sellerId] || 'Official Partner';
  }

  getCategoryBadgeClass(category: string): string {
    return category.toLowerCase();
  }

  /**
   * Get seating capacity based on car category
   */
  getSeatingCapacity(category: string): number {
    const categoryLower = category.toLowerCase();
    const seatingMap: { [key: string]: number } = {
      'economy': 5,
      'compact': 5,
      'mid-size': 5,
      'full-size': 5,
      'luxury': 4,  // Luxury cars often have fewer seats but more space per seat
      'suv': 7,     // SUVs typically seat 7 passengers
      'van/minivan': 8,  // Vans seat 8+ passengers
      'sports': 2,  // Sports cars are typically 2-seaters
      'convertible': 4,  // Convertibles are typically 4-seaters
      'pickup': 5   // Pickup trucks typically seat 5
    };
    return seatingMap[categoryLower] || 5; // Default to 5
  }

  /**
   * Get luggage capacity based on car category
   */
  getLuggageCapacity(category: string): number {
    const categoryLower = category.toLowerCase();
    const luggageMap: { [key: string]: number } = {
      'economy': 2,
      'compact': 2,
      'mid-size': 3,
      'full-size': 4,
      'luxury': 3,
      'suv': 4,     // SUVs have more luggage space
      'van/minivan': 5,  // Vans have the most luggage space
      'sports': 1,  // Sports cars have minimal luggage space
      'convertible': 2,
      'pickup': 6   // Pickup trucks have the most cargo capacity
    };
    return luggageMap[categoryLower] || 3; // Default to 3
  }

  getAverageRating(): number {
    if (!this.car?.reviews || this.car.reviews.length === 0) {
      return 0;
    }
    const sum = this.car.reviews.reduce((acc, review) => acc + review.rating, 0);
    return Math.round((sum / this.car.reviews.length) * 10) / 10; // Round to 1 decimal place
  }

  getStars(rating: number): number[] {
    return Array(rating).fill(0);
  }

  bookCar(): void {
    if (!this.car?.is_available) {
      alert('This car is currently unavailable for booking.');
      return;
    }
    if (!this.auth.isAuthenticated()) {
      const returnUrl = '/booking/' + this.car._id;
      this.router.navigate(['/login'], {
        queryParams: { returnUrl }, state: {
          carSummary: {
            _id: this.car._id,
            brand: this.car.brand,
            model: this.car.model,
            price: this.car.price_per_day,
            image: this.car.pictures && this.car.pictures.length > 0 ? this.car.pictures[0] : '/aboutus/CarFleet.jpg'
          }
        }
      });
      return;
    }
    this.router.navigate(['/booking', this.car._id], {
      state: {
        carSummary: {
          _id: this.car._id,
          brand: this.car.brand,
          model: this.car.model,
          price: this.car.price_per_day,
          image: this.car.pictures && this.car.pictures.length > 0 ? this.car.pictures[0] : '/aboutus/CarFleet.jpg'
        }
      }
    });
  }

  goBack(): void {
    // Navigate back to the previous page or catalogue as fallback
    if (window.history.length > 1) {
      window.history.back();
    } else {
      this.router.navigate(['/catalogue']);
    }
  }

  // Lightbox methods
  openLightbox(index: number): void {
    const photos = this.getCarPhotos();
    if (photos.length === 0) {
      return;
    }
    const validIndex = Math.max(0, Math.min(index, photos.length - 1));
    this.lightboxCurrentIndex.set(validIndex);
    this.lightboxOpen.set(true);
    // Prevent body scroll when lightbox is open
    if (typeof document !== 'undefined') {
      document.body.style.overflow = 'hidden';
    }
  }

  closeLightbox(): void {
    this.lightboxOpen.set(false);
    // Restore body scroll
    if (typeof document !== 'undefined') {
      document.body.style.overflow = '';
    }
  }

  nextImage(): void {
    const photos = this.getCarPhotos();
    if (photos.length === 0) return;
    const currentIndex = this.lightboxCurrentIndex();
    const nextIndex = (currentIndex + 1) % photos.length;
    this.lightboxCurrentIndex.set(nextIndex);
  }

  previousImage(): void {
    const photos = this.getCarPhotos();
    if (photos.length === 0) return;
    const currentIndex = this.lightboxCurrentIndex();
    const prevIndex = (currentIndex - 1 + photos.length) % photos.length;
    this.lightboxCurrentIndex.set(prevIndex);
  }

  getCurrentLightboxImage(): string {
    const photos = this.getCarPhotos();
    if (photos.length === 0) {
      return '/aboutus/CarFleet.jpg';
    }
    const index = this.lightboxCurrentIndex();
    const validIndex = Math.max(0, Math.min(index, photos.length - 1));
    return photos[validIndex] || '/aboutus/CarFleet.jpg';
  }

  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (!this.lightboxOpen()) return;

    switch (event.key) {
      case 'Escape':
        this.closeLightbox();
        break;
      case 'ArrowLeft':
        event.preventDefault();
        this.previousImage();
        break;
      case 'ArrowRight':
        event.preventDefault();
        this.nextImage();
        break;
    }
  }

  onMainPhotoClick(): void {
    const photos = this.getCarPhotos();
    if (photos.length === 0) {
      return;
    }
    const currentIndex = photos.indexOf(this.currentMainPhoto);
    const indexToOpen = currentIndex >= 0 ? currentIndex : 0;
    this.openLightbox(indexToOpen);
  }

  onThumbnailClick(photo: string, event: Event): void {
    event.stopPropagation();
    const photos = this.getCarPhotos();
    const index = photos.indexOf(photo);
    if (index >= 0) {
      this.openLightbox(index);
    }
  }
}