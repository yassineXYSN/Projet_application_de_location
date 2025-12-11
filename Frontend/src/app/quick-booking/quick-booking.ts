import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { CarsService, Car } from '../services/cars.service';
import { ReservationsService, ReservationResponse } from '../services/reservations.service';
import { DashboardService } from '../services/dashboard.service';
import { catchError, forkJoin, of } from 'rxjs';

interface AvailableCar extends Car {
  image: string;
  categoryName: string;
  seats: number;
  bags: number;
}

@Component({
  selector: 'app-quick-booking',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './quick-booking.html',
  styleUrl: './quick-booking.css'
})
export class QuickBookingComponent implements OnInit {
  pickupDate = signal<string>('');
  returnDate = signal<string>('');
  selectedCategoryId = signal<string>('');
  selectedCategoryName = signal<string>('');
  
  allCars = signal<Car[]>([]);
  availableCars = signal<AvailableCar[]>([]);
  categories = signal<{ _id: string; name: string }[]>([]);
  loading = signal(true);
  
  reservationsMap = new Map<string, ReservationResponse[]>();

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private carsService: CarsService,
    private reservationsService: ReservationsService,
    private dashboardService: DashboardService
  ) {}

  ngOnInit(): void {
    // Get query params
    const params = this.route.snapshot.queryParams;
    this.pickupDate.set(params['pickupDate'] || '');
    this.returnDate.set(params['returnDate'] || '');
    this.selectedCategoryId.set(params['category'] || '');

    // Validate dates
    if (!this.pickupDate() || !this.returnDate()) {
      this.router.navigate(['/home']);
      return;
    }

    const pickup = new Date(this.pickupDate());
    const returnDate = new Date(this.returnDate());
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (pickup < today || returnDate < today || returnDate <= pickup) {
      this.router.navigate(['/home']);
      return;
    }

    this.loadData();
  }

  loadData(): void {
    this.loading.set(true);

    // Load categories and cars in parallel
    forkJoin({
      categories: this.dashboardService.getCategories().pipe(
        catchError(() => of([]))
      ),
      cars: this.carsService.getAllCars(undefined, undefined, true).pipe(
        catchError(() => of([]))
      )
    }).subscribe({
      next: ({ categories, cars }) => {
        this.categories.set(categories.map((c: any) => ({
          _id: String(c._id),
          name: c.name
        })));

        // Set category name if selected
        if (this.selectedCategoryId()) {
          const category = this.categories().find(c => c._id === this.selectedCategoryId());
          if (category) {
            this.selectedCategoryName.set(category.name);
          }
        }

        this.allCars.set(cars);
        this.loadReservationsAndFilter();
      },
      error: (err) => {
        console.error('[QuickBooking] Error loading data:', err);
        this.loading.set(false);
      }
    });
  }

  loadReservationsAndFilter(): void {
    const cars = this.allCars();
    const pickupDate = new Date(this.pickupDate());
    const returnDate = new Date(this.returnDate());
    const categoryId = this.selectedCategoryId();

    // Filter by category first - check both category_id (single) and category_ids (array)
    let filteredCars = cars;
    if (categoryId) {
      filteredCars = cars.filter(car => {
        // Check if car has the selected category in category_ids array
        if (car.category_ids && Array.isArray(car.category_ids)) {
          return car.category_ids.some(id => String(id) === categoryId);
        }
        // Fallback to single category_id for backward compatibility
        return String(car.category_id) === categoryId || String(car.category) === categoryId;
      });
    }

    // Load reservations for all filtered cars
    const reservationRequests = filteredCars.map(car => 
      this.reservationsService.getReservationsByCar(car._id).pipe(
        catchError(() => of([]))
      )
    );

    if (reservationRequests.length === 0) {
      this.availableCars.set([]);
      this.loading.set(false);
      return;
    }

    forkJoin(reservationRequests).subscribe({
      next: (reservationsArrays) => {
        // Build reservations map
        filteredCars.forEach((car, index) => {
          this.reservationsMap.set(car._id, reservationsArrays[index]);
        });

        // Filter cars that are available during the selected date range
        const available = filteredCars.filter(car => {
          const reservations = this.reservationsMap.get(car._id) || [];
          return this.isCarAvailable(car._id, pickupDate, returnDate, reservations);
        });

        // Transform to AvailableCar format
        const availableCarsFormatted: AvailableCar[] = available.map(car => {
          const category = this.categories().find(c => 
            String(c._id) === String(car.category_id) || String(c._id) === String(car.category)
          );
          
          return {
            ...car,
            image: car.pictures && car.pictures.length > 0 ? car.pictures[0] : '/aboutus/CarFleet.jpg',
            categoryName: category?.name || car.category || 'Unknown',
            seats: this.getSeatingCapacity(category?.name || ''),
            bags: this.getLuggageCapacity(category?.name || '')
          };
        });

        this.availableCars.set(availableCarsFormatted);
        this.loading.set(false);
      },
      error: (err) => {
        console.error('[QuickBooking] Error loading reservations:', err);
        this.loading.set(false);
      }
    });
  }

  isCarAvailable(carId: string, pickupDate: Date, returnDate: Date, reservations: ReservationResponse[]): boolean {
    // Check if any reservation overlaps with the selected date range
    for (const reservation of reservations) {
      // Skip canceled and completed reservations
      if (reservation.status === 'canceled' || reservation.status === 'completed') {
        continue;
      }

      const resStart = new Date(reservation.start_date);
      const resEnd = new Date(reservation.end_date);

      // Check for overlap: if pickupDate < resEnd AND returnDate > resStart, there's an overlap
      if (pickupDate < resEnd && returnDate > resStart) {
        return false;
      }
    }
    return true;
  }

  getSeatingCapacity(categoryName: string): number {
    const categoryLower = categoryName.toLowerCase();
    const seatingMap: { [key: string]: number } = {
      economy: 5,
      compact: 5,
      'mid-size': 5,
      'full-size': 5,
      luxury: 4,
      suv: 7,
      '4x4': 7,
      premium: 5
    };
    return seatingMap[categoryLower] || 5;
  }

  getLuggageCapacity(categoryName: string): number {
    const categoryLower = categoryName.toLowerCase();
    const luggageMap: { [key: string]: number } = {
      economy: 2,
      compact: 2,
      'mid-size': 3,
      'full-size': 4,
      luxury: 3,
      suv: 5,
      '4x4': 5,
      premium: 3
    };
    return luggageMap[categoryLower] || 2;
  }

  bookCar(carId: string): void {
    // Navigate to booking page with car ID
    this.router.navigate(['/booking', carId], {
      queryParams: {
        pickupDate: this.pickupDate(),
        returnDate: this.returnDate()
      }
    });
  }

  viewCarDetails(carId: string): void {
    this.router.navigate(['/car-detail', carId]);
  }

  goBack(): void {
    this.router.navigate(['/home']);
  }

  formatDate(dateStr: string): string {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', { 
      year: 'numeric', 
      month: 'long', 
      day: 'numeric' 
    });
  }
}

