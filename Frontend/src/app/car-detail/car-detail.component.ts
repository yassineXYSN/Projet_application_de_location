import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { CarDataService } from '../services/car-data.service';

interface Car {
  id: number;
  brand: string;
  model: string;
  category: string;
  year: number;
  color: string;
  seller_id: string;
  fuel_type: string;
  transmission: string;
  torque: number;
  horsepower: number;
  fuel_consumption: number;
  price_per_day: number;
  purchase_price: number;
  likes: number;
  reviews: Review[];
  reservations_count: number;
  total_income: number;
  expenses: Expense[];
  is_available: boolean;
  created_at: Date;
  updated_at: Date;
  // Additional fields for display
  seats: number;
  bags: number;
  image: string;
}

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

@Component({
  selector: 'app-car-detail',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './car-detail.component.html',
  styleUrl: './car-detail.component.css'
})
export class CarDetailComponent implements OnInit {
  car: Car | undefined;
  currentMainPhoto: string = '';

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private carData: CarDataService,
    private auth: AuthService
  ) {}

  ngOnInit() {
    const carId = this.route.snapshot.paramMap.get('id');
    if (carId) {
      this.car = this.getCarById(parseInt(carId));
      if (this.car) {
        this.currentMainPhoto = this.car.image;
      }
    }
  }

  getCarPhotos(): string[] {
    if (!this.car) return [];
    
    // Generate multiple photo URLs for the gallery
    const photos = [
      this.car.image,
      '/aboutus/CarFleet.jpg',
      '/aboutus/CostalExplo.jpg',
      '/aboutus/DesertAd.jpg',
      '/aboutus/CultHerit.jpg',
      '/aboutus/NationwideCoverage.webp'
    ];
    
    return photos;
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

  getCarById(id: number): Car | undefined {
    // This should ideally come from a service, but for now we'll use static data
    const cars: Car[] = [
      { 
        id: 1, 
        brand: 'Toyota', 
        model: 'Corolla', 
        category: 'economy',
        year: 2022,
        color: 'Silver',
        seller_id: 'seller1',
        fuel_type: 'petrol',
        transmission: 'automatic',
        torque: 185,
        horsepower: 139,
        fuel_consumption: 6.2,
        price_per_day: 45,
        purchase_price: 25000,
        likes: 127,
        reviews: [
          { user_id: 'user1', rating: 5, comment: 'Great car, very reliable!', created_at: new Date('2023-01-15') },
          { user_id: 'user2', rating: 4, comment: 'Good fuel economy', created_at: new Date('2023-02-20') }
        ],
        reservations_count: 45,
        total_income: 2025,
        expenses: [
          { description: 'Oil change', amount: 50, date: new Date('2023-03-01') },
          { description: 'Tire replacement', amount: 200, date: new Date('2023-02-15') }
        ],
        is_available: true,
        created_at: new Date('2022-01-01'),
        updated_at: new Date('2023-03-01'),
        seats: 5,
        bags: 2,
        image: '/aboutus/CarFleet.jpg'
      },
      { 
        id: 2, 
        brand: 'Honda', 
        model: 'CR-V', 
        category: 'suv',
        year: 2023,
        color: 'White',
        seller_id: 'seller1',
        fuel_type: 'petrol',
        transmission: 'automatic',
        torque: 243,
        horsepower: 190,
        fuel_consumption: 7.8,
        price_per_day: 75,
        purchase_price: 35000,
        likes: 89,
        reviews: [
          { user_id: 'user3', rating: 5, comment: 'Spacious and comfortable', created_at: new Date('2023-03-10') }
        ],
        reservations_count: 32,
        total_income: 2400,
        expenses: [
          { description: 'Maintenance', amount: 150, date: new Date('2023-03-15') }
        ],
        is_available: true,
        created_at: new Date('2022-06-01'),
        updated_at: new Date('2023-03-15'),
        seats: 5,
        bags: 4,
        image: '/aboutus/CarFleet.jpg'
      },
      { 
        id: 3, 
        brand: 'BMW', 
        model: '3 Series', 
        category: 'luxury',
        year: 2023,
        color: 'Black',
        seller_id: 'seller2',
        fuel_type: 'petrol',
        transmission: 'automatic',
        torque: 400,
        horsepower: 255,
        fuel_consumption: 8.5,
        price_per_day: 150,
        purchase_price: 45000,
        likes: 156,
        reviews: [
          { user_id: 'user4', rating: 5, comment: 'Luxury at its finest', created_at: new Date('2023-02-28') },
          { user_id: 'user5', rating: 4, comment: 'Great performance', created_at: new Date('2023-03-05') }
        ],
        reservations_count: 28,
        total_income: 4200,
        expenses: [
          { description: 'Premium service', amount: 300, date: new Date('2023-03-10') }
        ],
        is_available: true,
        created_at: new Date('2022-08-01'),
        updated_at: new Date('2023-03-10'),
        seats: 5,
        bags: 2,
        image: '/aboutus/CarFleet.jpg'
      }
    ];
    const found = cars.find(car => car.id === id);
    if (found) return found;

    // Fallback to catalogue-normalized cars so all catalogue IDs work here
    const normalized = this.carData.getCarById(id);
    if (!normalized) return undefined;
    return {
      id: normalized.id,
      brand: normalized.brand,
      model: normalized.model,
      category: 'economy',
      year: new Date().getFullYear(),
      color: 'Silver',
      seller_id: 'seller1',
      fuel_type: 'petrol',
      transmission: 'automatic',
      torque: 180,
      horsepower: 140,
      fuel_consumption: 6.5,
      price_per_day: normalized.pricePerDay,
      purchase_price: 20000,
      likes: 0,
      reviews: [],
      reservations_count: 0,
      total_income: 0,
      expenses: [],
      is_available: normalized.isAvailable,
      created_at: new Date(),
      updated_at: new Date(),
      seats: 5,
      bags: 2,
      image: normalized.image
    };
  }

  getCategoryBadgeClass(category: string): string {
    return category;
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
      const returnUrl = '/booking/' + this.car.id;
      this.router.navigate(['/login'], { queryParams: { returnUrl } });
      return;
    }
    this.router.navigate(['/booking', this.car.id]);
  }

  goBack(): void {
    // Navigate back to the previous page or catalogue as fallback
    if (window.history.length > 1) {
      window.history.back();
    } else {
      this.router.navigate(['/catalogue']);
    }
  }
}