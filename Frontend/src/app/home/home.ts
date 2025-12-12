import { Component, OnInit, signal, computed } from "@angular/core"
import { Router, RouterLink } from "@angular/router"
import { AuthService } from "../services/auth.service"
import { environment } from "../../environments/environment"
import { CarsService, Car } from "../services/cars.service"
import { DashboardService } from "../services/dashboard.service"
import { CommonModule } from "@angular/common"
import { FormsModule } from "@angular/forms"
import { catchError, of } from "rxjs"

@Component({
  selector: "app-home",
  standalone: true,
  imports: [RouterLink, CommonModule, FormsModule],
  templateUrl: "./home.html",
  styleUrl: "./home.css",
})
export class Home implements OnInit {
  // Data signals
  readonly cars = signal<Car[]>([])
  readonly categories = signal<{ _id: string; name: string }[]>([])
  readonly loading = signal(true)

  // Computed: Best cars (cheapest car from each category, max 4)
  readonly bestCars = computed(() => {
    const allCars = this.cars()
    if (allCars.length === 0) return []

    // Only available cars are eligible
    const availableCars = allCars.filter(car => car.is_available)
    if (availableCars.length === 0) return []

    // Group by category (or fall back to a stable key) to avoid empty results when categories are missing
    const categoryMap = new Map<string, Car>()
    availableCars.forEach(car => {
      const categoryKey = car.category_id || car.category || `car-${car._id}`
      const existing = categoryMap.get(categoryKey)
      if (!existing || car.price_per_day < existing.price_per_day) {
        categoryMap.set(categoryKey, car)
      }
    })

    const groupedCars = Array.from(categoryMap.values())
      .sort((a, b) => a.price_per_day - b.price_per_day)

    // If we still have fewer than 4 cars (e.g., all same category), pad with next cheapest available cars
    if (groupedCars.length < 4) {
      const usedIds = new Set(groupedCars.map(car => car._id))
      const fillers = availableCars
        .filter(car => !usedIds.has(car._id))
        .sort((a, b) => a.price_per_day - b.price_per_day)
      groupedCars.push(...fillers)
    }

    return groupedCars.slice(0, 4)
  })

  // Computed: Monthly offers (4 cheapest available cars overall)
  readonly monthlyOffers = computed(() => {
    const allCars = this.cars()

    return allCars
      .filter(car => car.is_available)
      .sort((a, b) => a.price_per_day - b.price_per_day)
      .slice(0, 4)
  })

  reviews = [
    { name: "Amine", text: "Great service and clean cars!", rating: 5 },
    { name: "Salma", text: "Easy booking and fair prices.", rating: 4 },
    { name: "Youssef", text: "Pickup and drop-off were smooth.", rating: 5 }
  ]

  // Quick reservation model
  pickupDate = ""
  returnDate = ""
  selectedCategory = ""

  constructor(
    private router: Router,
    private auth: AuthService,
    private carsService: CarsService,
    private dashboardService: DashboardService
  ) { }

  ngOnInit(): void {
    this.loadData()
  }

  loadData(): void {
    this.loading.set(true)

    // Load all available cars
    this.carsService.getAllCars(undefined, undefined, true).pipe(
      catchError((error) => {
        console.error('[Home] Error loading cars:', error)
        return of([])
      })
    ).subscribe({
      next: (cars) => {
        this.cars.set(cars)
      }
    })

    // Load categories
    this.dashboardService.getCategories().pipe(
      catchError((error) => {
        console.error('[Home] Error loading categories:', error)
        return of([])
      })
    ).subscribe({
      next: (categories) => {
        this.categories.set(categories)
        this.loading.set(false)
      }
    })
  }

  goToCar(id: string): void {
    this.router.navigate(["/car-detail", id])
  }

  quickReserve(): void {
    // Validate dates
    if (!this.pickupDate || !this.returnDate) {
      alert('Please select both pickup and return dates.')
      return
    }

    const pickup = new Date(this.pickupDate)
    const returnDate = new Date(this.returnDate)
    const today = new Date()
    today.setHours(0, 0, 0, 0)

    // Check if dates are in the past
    if (pickup < today) {
      alert('Pickup date cannot be in the past. Please select a future date.')
      return
    }

    if (returnDate < today) {
      alert('Return date cannot be in the past. Please select a future date.')
      return
    }

    // Check if return date is after pickup date
    if (returnDate <= pickup) {
      alert('Return date must be after pickup date.')
      return
    }

    // Navigate to quick-booking with query params
    const queryParams: any = {
      pickupDate: this.pickupDate,
      returnDate: this.returnDate
    }

    if (this.selectedCategory) {
      queryParams.category = this.selectedCategory
    }

    this.router.navigate(['/quick-booking'], { queryParams })
  }

  scrollReviews(direction: number) {
    const slider = document.querySelector(".reviews-slider") as HTMLElement
    if (slider) {
      const scrollAmount = 340
      slider.scrollBy({
        left: direction * scrollAmount,
        behavior: "smooth",
      })
    }
  }

  getMinDate(): string {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    return today.toISOString().split('T')[0]
  }

  getMinReturnDate(): string {
    if (this.pickupDate) {
      const pickup = new Date(this.pickupDate)
      pickup.setDate(pickup.getDate() + 1)
      return pickup.toISOString().split('T')[0]
    }
    return this.getMinDate()
  }

  getImageUrl(imagePath: string): string {
    if (!imagePath) return '/aboutus/CarFleet.jpg'
    if (imagePath.startsWith('data:') || imagePath.startsWith('http')) {
      return imagePath
    }
    return `${environment.apiUrl}/${imagePath}`
  }
}
