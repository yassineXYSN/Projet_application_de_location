import { Component, type OnInit, signal } from "@angular/core"
import { CommonModule } from "@angular/common"
import { FormsModule } from "@angular/forms"
import { Router } from "@angular/router"
import { AuthService } from "../services/auth.service"
import { CarsService, type Car } from "../services/cars.service"
import { DashboardService } from "../services/dashboard.service"
import { environment } from "../../environments/environment"
import { catchError, of } from "rxjs"

interface CarDisplay extends Car {
  id: number
  seats: number
  bags: number
  fuelType: string
  price: number
  image: string
  categoryName: string
}

@Component({
  selector: "app-catalogue",
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: "./catalogue.html",
  styleUrl: "./catalogue.css",
})
export class Catalogue implements OnInit {
  constructor(
    private router: Router,
    private auth: AuthService,
    private carsService: CarsService,
    private dashboardService: DashboardService,
  ) { }

  private categoriesData: { _id: string; name: string }[] = []
  allCars: CarDisplay[] = []
  loading = signal(true)

  filteredCars: CarDisplay[] = []
  displayedCars: CarDisplay[] = []

  searchQuery = ""
  selectedCategories: string[] = []
  selectedBrand = "all"
  selectedModel = "all"
  selectedTransmission = "all"
  selectedFuelType = "all"
  selectedSeller = "all"
  minPrice = 0
  maxPrice = 0

  availableCategories: string[] = []
  availableBrands: string[] = []
  availableModels: string[] = []
  availableSellers: string[] = []

  categories: string[] = []
  brands: string[] = []
  transmissions = ["all", "Automatic", "Manual"]
  fuelTypes = ["all", "Gasoline", "Hybrid", "Electric"]

  // Pagination
  currentPage = 1
  itemsPerPage = 9
  totalPages = 1

  // Category dropdown state
  categoryDropdownOpen = false

  ngOnInit() {
    this.loading.set(true)
    this.dashboardService.getCategories().subscribe((categories) => {
      this.categoriesData = categories.map((c: any) => ({ ...c, _id: String(c._id) }))
      this.loadCars()
    })
  }

  getCategoryName(categoryId: string): string {
    const category = this.categoriesData.find((c) => c._id === categoryId)
    return category ? category.name : "Unknown"
  }

  getImageUrl(imagePath: string): string {
    if (!imagePath) return ""
    if (imagePath.startsWith("data:") || imagePath.startsWith("http") || imagePath.startsWith("/")) {
      return imagePath
    }
    return `${environment.apiUrl}/${imagePath}`
  }

  loadCars() {
    this.carsService
      .getAllCars()
      .pipe(
        catchError((error) => {
          console.error("[Catalogue] Error loading cars:", error)
          return of([])
        }),
      )
      .subscribe({
        next: (cars: Car[]) => {
          // Map API car data to display format with defaults
          this.allCars = cars.map((car, index) => {
            const categoryName = this.getCategoryName(String(car.category_id))
            const categoryLower = categoryName.toLowerCase()

            // Sanitize seller profile picture
            const sellerPic = car.seller_profile_picture ? this.getImageUrl(car.seller_profile_picture) : undefined

            const displayCar: CarDisplay = {
              ...car,
              id: index + 1, // Create sequential ID for compatibility
              price: car.price_per_day,
              image: car.pictures && car.pictures.length > 0 ? this.getImageUrl(car.pictures[0]) : "/aboutus/CarFleet.jpg",
              seller_profile_picture: sellerPic, // Explicitly set sanitized URL
              fuelType: this.capitalizeFirst(car.fuel_type),
              seats: this.getSeatingCapacity(categoryLower),
              bags: this.getLuggageCapacity(categoryLower),
              transmission: this.capitalizeFirst(car.transmission),
              category: car.category_id!, // This is now the ID
              categoryName: categoryName,
            }
            return displayCar
          })

          // Initialize brands and other filters
          this.brands = ["all", ...new Set(this.allCars.map((car) => car.brand))]
          this.categories = ["all", ...new Set(this.allCars.map((car) => car.categoryName.toLowerCase()))]
          this.availableCategories = this.categories
          this.availableBrands = this.brands
          this.availableModels = ["all", ...new Set(this.allCars.map((car) => car.model))]
          this.availableSellers = ["all", ...new Set(this.allCars.map((car) => car.seller_id))]

          // Initialize price range - start from 0 for min, use actual max car price
          if (this.allCars.length > 0) {
            this.minPrice = 0
            this.maxPrice = this.getMaxPrice()
          } else {
            this.minPrice = 0
            this.maxPrice = 200
          }

          this.updateFilterOptions()
          this.applyFilters()
          this.loading.set(false)
        },
      })
  }

  capitalizeFirst(str: string): string {
    if (!str) return ""
    return str.charAt(0).toUpperCase() + str.slice(1)
  }

  /**
   * Get seating capacity based on car category
   */
  getSeatingCapacity(category: string): number {
    const categoryLower = category.toLowerCase()
    const seatingMap: { [key: string]: number } = {
      economy: 5,
      compact: 5,
      "mid-size": 5,
      "full-size": 5,
      luxury: 4, // Luxury cars often have fewer seats but more space per seat
      suv: 7, // SUVs typically seat 7 passengers
      "van/minivan": 8, // Vans seat 8+ passengers
      sports: 2, // Sports cars are typically 2-seaters
      convertible: 4, // Convertibles are typically 4-seaters
      pickup: 5, // Pickup trucks typically seat 5
    }
    return seatingMap[categoryLower] || 5 // Default to 5
  }

  /**
   * Get luggage capacity based on car category
   */
  getLuggageCapacity(category: string): number {
    const categoryLower = category.toLowerCase()
    const luggageMap: { [key: string]: number } = {
      economy: 2,
      compact: 2,
      "mid-size": 3,
      "full-size": 4,
      luxury: 3,
      suv: 4, // SUVs have more luggage space
      "van/minivan": 5, // Vans have the most luggage space
      sports: 1, // Sports cars have minimal luggage space
      convertible: 2,
      pickup: 6, // Pickup trucks have the most cargo capacity
    }
    return luggageMap[categoryLower] || 3 // Default to 3
  }

  updateFilterOptions() {
    // Categories should ALWAYS be available (never filtered out)
    // This is already set in loadCars() and should not change

    // Update available brands based on selected categories (if any)
    if (this.selectedCategories.length === 0) {
      // No category filter - show all brands
      this.availableBrands = ["all", ...new Set(this.allCars.map((car) => car.brand))]
    } else {
      // Show brands from selected categories only
      const categoryCars = this.allCars.filter((car) =>
        this.selectedCategories.includes(car.categoryName.toLowerCase())
      )
      this.availableBrands = ["all", ...new Set(categoryCars.map((car) => car.brand))]
    }

    // Update available models based on selected brand
    if (this.selectedBrand === "all") {
      this.availableModels = ["all", ...new Set(this.allCars.map((car) => car.model))]
    } else {
      const brandCars = this.allCars.filter((car) => car.brand === this.selectedBrand)
      this.availableModels = ["all", ...new Set(brandCars.map((car) => car.model))]
    }
  }

  applyFilters() {
    this.filteredCars = this.allCars.filter((car) => {
      // Search filter
      const matchesSearch =
        this.searchQuery === "" || `${car.brand} ${car.model}`.toLowerCase().includes(this.searchQuery.toLowerCase())

      // Category filter
      const matchesCategory = this.selectedCategories.length === 0 || this.selectedCategories.includes(car.categoryName.toLowerCase())

      // Brand filter
      const matchesBrand = this.selectedBrand === "all" || car.brand === this.selectedBrand

      // Model filter
      const matchesModel = this.selectedModel === "all" || car.model === this.selectedModel

      // Transmission filter
      const matchesTransmission = this.selectedTransmission === "all" || car.transmission === this.selectedTransmission

      // Fuel type filter
      const matchesFuelType = this.selectedFuelType === "all" || car.fuelType === this.selectedFuelType

      // Seller filter
      const matchesSeller = this.selectedSeller === "all" || car.seller_id === this.selectedSeller

      // Price range filter
      const matchesPrice = car.price >= this.minPrice && car.price <= this.maxPrice

      return (
        matchesSearch &&
        matchesCategory &&
        matchesBrand &&
        matchesModel &&
        matchesTransmission &&
        matchesFuelType &&
        matchesSeller &&
        matchesPrice
      )
    })

    this.updateFilterOptions()
    this.totalPages = Math.ceil(this.filteredCars.length / this.itemsPerPage)
    this.currentPage = 1
    this.updateDisplayedCars()
  }

  updateDisplayedCars() {
    const startIndex = (this.currentPage - 1) * this.itemsPerPage
    const endIndex = startIndex + this.itemsPerPage
    this.displayedCars = this.filteredCars.slice(startIndex, endIndex)
  }

  onSearch() {
    this.applyFilters()
  }

  toggleCategory(category: string): void {
    if (category === "all") {
      // Clear all selections
      this.selectedCategories = []
    } else {
      // Toggle the category
      const index = this.selectedCategories.indexOf(category)
      if (index > -1) {
        this.selectedCategories.splice(index, 1)
      } else {
        this.selectedCategories.push(category)
      }
    }
    this.onFilterChange()
  }

  toggleCategoryDropdown(): void {
    this.categoryDropdownOpen = !this.categoryDropdownOpen
  }

  getSelectedCategoryLabel(): string {
    if (this.selectedCategories.length === 0) {
      return 'All Categories'
    }
    if (this.selectedCategories.length === 1) {
      return this.selectedCategories[0].charAt(0).toUpperCase() + this.selectedCategories[0].slice(1)
    }
    return `${this.selectedCategories.length} categories selected`
  }

  onFilterChange() {
    // When category changes, reset brand filter if not available
    if (this.selectedBrand !== "all" && !this.availableBrands.includes(this.selectedBrand)) {
      this.selectedBrand = "all"
    }
    this.applyFilters()
  }

  onBrandChange() {
    // Reset model selection when brand changes
    this.selectedModel = "all"
    this.updateFilterOptions()
    this.applyFilters()
  }

  onPriceChange() {
    this.applyFilters()
  }

  clearFilters() {
    this.searchQuery = ""
    this.selectedCategories = []
    this.selectedBrand = "all"
    this.selectedModel = "all"
    this.selectedTransmission = "all"
    this.selectedFuelType = "all"
    this.selectedSeller = "all"
    this.minPrice = 0
    this.maxPrice = this.getMaxPrice()
    this.availableCategories = this.categories
    this.availableBrands = this.brands
    this.availableModels = ["all", ...new Set(this.allCars.map((car) => car.model))]
    this.availableSellers = ["all", ...new Set(this.allCars.map((car) => car.seller_id))]
    this.applyFilters()
  }

  getPageNumbers(): number[] {
    const pages: number[] = []
    for (let i = 1; i <= this.totalPages; i++) {
      pages.push(i)
    }
    return pages
  }

  goToPage(page: number) {
    if (page >= 1 && page <= this.totalPages) {
      this.currentPage = page
      this.updateDisplayedCars()
      window.scrollTo({ top: 0, behavior: "smooth" })
    }
  }

  getCategoryBadgeClass(category: string): string {
    return category
  }

  getMinPrice(): number {
    if (this.allCars.length === 0) return 0
    return Math.min(...this.allCars.map((car) => car.price))
  }

  getMaxPrice(): number {
    if (this.allCars.length === 0) return 200
    return Math.max(...this.allCars.map((car) => car.price))
  }

  getMinPosition(): number {
    const minPrice = this.getMinPrice()
    const maxPrice = this.getMaxPrice()
    return ((this.minPrice - minPrice) / (maxPrice - minPrice)) * 100
  }

  getMaxPosition(): number {
    const minPrice = this.getMinPrice()
    const maxPrice = this.getMaxPrice()
    return ((this.maxPrice - minPrice) / (maxPrice - minPrice)) * 100
  }

  getRangeWidth(): number {
    return this.getMaxPosition() - this.getMinPosition()
  }

  startDrag(event: any, type: "min" | "max" | null, onWrapper = false) {
    if (onWrapper && event.target.classList.contains("slider-thumb")) {
      type = event.target.classList.contains("min-thumb") ? "min" : "max"
    }

    if ((!type && event.target.classList.contains("slider-track")) || event.target.classList.contains("slider-range")) {
      this.handleSliderClick(event)
      return
    }

    if (!type) return

    event.preventDefault()
    event.stopPropagation()
    this.draggingType = type
    this.sliderActive = true

    const slider = event.target.closest(".slider-wrapper")
    const rect = slider.getBoundingClientRect()
    const isTouch = event.type === "touchstart"
    let lastUpdate = Date.now()

    const moveHandler = (moveEvent: any) => {
      const now = Date.now()
      // Throttle updates to 60fps for smooth animation
      if (now - lastUpdate < 16) return
      lastUpdate = now

      const clientX = isTouch ? moveEvent.touches[0].clientX : moveEvent.clientX
      const percent = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100))
      this.updatePriceFromPosition(percent, this.draggingType!)
    }

    const upHandler = () => {
      this.sliderActive = false
      this.draggingType = null
      document.removeEventListener(isTouch ? "touchmove" : "mousemove", moveHandler)
      document.removeEventListener(isTouch ? "touchend" : "mouseup", upHandler)
    }

    document.addEventListener(isTouch ? "touchmove" : "mousemove", moveHandler)
    document.addEventListener(isTouch ? "touchend" : "mouseup", upHandler)
  }

  handleSliderClick(event: any) {
    const slider = event.currentTarget
    const rect = slider.getBoundingClientRect()
    const percent = ((event.clientX - rect.left) / rect.width) * 100

    // Determine which thumb is closer
    const minPos = this.getMinPosition()
    const maxPos = this.getMaxPosition()

    if (Math.abs(percent - minPos) < Math.abs(percent - maxPos)) {
      this.updatePriceFromPosition(percent, "min")
    } else {
      this.updatePriceFromPosition(percent, "max")
    }
  }

  draggingType: "min" | "max" | null = null
  sliderActive = false
  priceGap = 10

  updatePriceFromPosition(percent: number, type: "min" | "max") {
    if (!type) return

    const minPrice = 0
    const maxPrice = this.getMaxPrice()
    const price = minPrice + (percent / 100) * (maxPrice - minPrice)

    // Use requestAnimationFrame for smoother updates
    requestAnimationFrame(() => {
      if (type === "min") {
        this.minPrice = Math.max(Math.min(price, this.maxPrice - 1), 0)
      } else {
        this.maxPrice = Math.min(Math.max(price, this.minPrice + 1), maxPrice)
      }
      this.onPriceChange()
    })
  }

  adjustPrice(type: "min" | "max", direction: number): void {
    const step = 10
    const actualMaxPrice = this.getMaxPrice()

    if (type === "min") {
      this.minPrice = Math.max(0, Math.min(this.minPrice + (direction * step), actualMaxPrice))
      if (this.maxPrice - this.minPrice < this.priceGap) {
        this.maxPrice = Math.min(actualMaxPrice, this.minPrice + this.priceGap)
      }
    } else {
      this.maxPrice = Math.max(0, Math.min(this.maxPrice + (direction * step), actualMaxPrice))
      if (this.maxPrice - this.minPrice < this.priceGap) {
        this.minPrice = Math.max(0, this.maxPrice - this.priceGap)
      }
    }

    this.onPriceChange()
  }

  onPriceInputChange(type: "min" | "max") {
    const actualMinPrice = 0
    const actualMaxPrice = this.getMaxPrice()

    // Clamp values to valid range
    this.minPrice = Math.max(actualMinPrice, Math.min(this.minPrice, actualMaxPrice))
    this.maxPrice = Math.max(actualMinPrice, Math.min(this.maxPrice, actualMaxPrice))

    // Ensure minimum gap
    if (this.maxPrice - this.minPrice < this.priceGap) {
      if (type === "min") {
        this.maxPrice = this.minPrice + this.priceGap
        // Ensure max doesn't exceed actual max
        if (this.maxPrice > actualMaxPrice) {
          this.maxPrice = actualMaxPrice
          this.minPrice = Math.max(0, this.maxPrice - this.priceGap)
        }
      } else {
        this.minPrice = Math.max(0, this.maxPrice - this.priceGap)
        // Ensure min doesn't go below 0
        if (this.minPrice < actualMinPrice) {
          this.minPrice = actualMinPrice
          this.maxPrice = this.minPrice + this.priceGap
        }
      }
    }

    this.onPriceChange()
  }

  onRangeInputChange(type: "min" | "max") {
    const actualMinPrice = 0
    const actualMaxPrice = this.getMaxPrice()

    // Clamp values to valid range
    this.minPrice = Math.max(actualMinPrice, Math.min(this.minPrice, actualMaxPrice))
    this.maxPrice = Math.max(actualMinPrice, Math.min(this.maxPrice, actualMaxPrice))

    // Ensure minimum gap
    if (this.maxPrice - this.minPrice < this.priceGap) {
      if (type === "min") {
        this.maxPrice = this.minPrice + this.priceGap
        // Ensure max doesn't exceed actual max
        if (this.maxPrice > actualMaxPrice) {
          this.maxPrice = actualMaxPrice
          this.minPrice = Math.max(0, this.maxPrice - this.priceGap)
        }
      } else {
        this.minPrice = Math.max(0, this.maxPrice - this.priceGap)
        // Ensure min doesn't go below 0
        if (this.minPrice < actualMinPrice) {
          this.minPrice = actualMinPrice
          this.maxPrice = this.minPrice + this.priceGap
        }
      }
    }
  }

  getProgressLeft(): number {
    const minPrice = 0
    const maxPrice = this.getMaxPrice()
    if (maxPrice === minPrice) return 0
    return ((this.minPrice - minPrice) / (maxPrice - minPrice)) * 100
  }

  getProgressWidth(): number {
    const minPrice = 0
    const maxPrice = this.getMaxPrice()
    if (maxPrice === minPrice) return 100
    return ((this.maxPrice - this.minPrice) / (maxPrice - minPrice)) * 100
  }

  viewCarDetails(carIndex: number): void {
    // Find the car by index in allCars array
    const car = this.allCars[carIndex - 1]
    if (car) {
      // Use the _id from backend instead of the sequential index
      this.router.navigate(["/car-detail", car._id])
    }
  }

  bookCar(carBackendId: string): void {
    const car = this.allCars.find((c) => c._id === carBackendId)
    const target = ["/booking", carBackendId]
    if (!this.auth.isAuthenticated()) {
      const returnUrl = "/booking/" + carBackendId
      this.router.navigate(["/login"], { queryParams: { returnUrl }, state: car ? { carSummary: car } : undefined })
      return
    }
    this.router.navigate(target, { state: car ? { carSummary: car } : undefined })
  }

  getSellerLogo(sellerId: string): string {
    const sellerLogos: { [key: string]: string } = {
      seller1: "/logo/LogoIkriTN.png",
      seller2: "/aihelper/CarBroker.png",
      seller3: "/aboutus/CarFleet.jpg",
    }
    return sellerLogos[sellerId] || "/LogoIkriTN.png"
  }

  getSellerName(sellerId: string): string {
    const sellerNames: { [key: string]: string } = {
      seller1: "Tunisia CarRent",
      seller2: "Premium Auto",
      seller3: "Elite Motors",
    }
    return sellerNames[sellerId] || "Tunisia CarRent"
  }
}