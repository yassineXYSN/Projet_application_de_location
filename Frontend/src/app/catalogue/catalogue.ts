import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

interface Car {
  id: number;
  brand: string;
  model: string;
  category: string;
  seats: number;
  bags: number;
  transmission: string;
  fuelType: string;
  price: number;
  image: string;
  seller_id: string;
}

@Component({
  selector: 'app-catalogue',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './catalogue.html',
  styleUrl: './catalogue.css',
})
export class Catalogue implements OnInit {
  constructor(private router: Router, private auth: AuthService) {}

  allCars: Car[] = [
    { id: 1, brand: 'Toyota', model: 'Corolla', category: 'economy', seats: 5, bags: 2, transmission: 'Automatic', fuelType: 'Gasoline', price: 45, image: '/aboutus/CarFleet.jpg', seller_id: 'seller1' },
    { id: 2, brand: 'Honda', model: 'CR-V', category: 'suv', seats: 5, bags: 4, transmission: 'Automatic', fuelType: 'Gasoline', price: 75, image: '/aboutus/CarFleet.jpg', seller_id: 'seller1' },
    { id: 3, brand: 'Ford', model: 'Focus', category: 'compact', seats: 5, bags: 2, transmission: 'Manual', fuelType: 'Gasoline', price: 55, image: '/aboutus/CarFleet.jpg', seller_id: 'seller2' },
    { id: 4, brand: 'BMW', model: '3 Series', category: 'luxury', seats: 5, bags: 2, transmission: 'Automatic', fuelType: 'Gasoline', price: 150, image: '/aboutus/CarFleet.jpg', seller_id: 'seller2' },
    { id: 5, brand: 'Mercedes-Benz', model: 'C-Class', category: 'luxury', seats: 5, bags: 3, transmission: 'Automatic', fuelType: 'Gasoline', price: 175, image: '/aboutus/CarFleet.jpg', seller_id: 'seller3' },
    { id: 6, brand: 'Toyota', model: 'RAV4', category: 'suv', seats: 5, bags: 4, transmission: 'Automatic', fuelType: 'Hybrid', price: 70, image: '/aboutus/CarFleet.jpg', seller_id: 'seller1' },
    { id: 7, brand: 'Nissan', model: 'Altima', category: 'economy', seats: 5, bags: 2, transmission: 'Automatic', fuelType: 'Gasoline', price: 50, image: '/aboutus/CarFleet.jpg', seller_id: 'seller2' },
    { id: 8, brand: 'Hyundai', model: 'Elantra', category: 'compact', seats: 5, bags: 2, transmission: 'Automatic', fuelType: 'Gasoline', price: 48, image: '/aboutus/CarFleet.jpg', seller_id: 'seller1' },
    { id: 9, brand: 'Audi', model: 'A4', category: 'luxury', seats: 5, bags: 3, transmission: 'Automatic', fuelType: 'Gasoline', price: 165, image: '/aboutus/CarFleet.jpg', seller_id: 'seller3' },
    { id: 10, brand: 'Jeep', model: 'Wrangler', category: 'suv', seats: 5, bags: 4, transmission: 'Automatic', fuelType: 'Gasoline', price: 85, image: '/aboutus/CarFleet.jpg', seller_id: 'seller2' },
    { id: 11, brand: 'Volkswagen', model: 'Golf', category: 'compact', seats: 5, bags: 2, transmission: 'Manual', fuelType: 'Gasoline', price: 52, image: '/aboutus/CarFleet.jpg', seller_id: 'seller1' },
    { id: 12, brand: 'Kia', model: 'Optima', category: 'economy', seats: 5, bags: 2, transmission: 'Automatic', fuelType: 'Gasoline', price: 58, image: '/aboutus/CarFleet.jpg', seller_id: 'seller2' },
  ];

  filteredCars: Car[] = [];
  displayedCars: Car[] = [];
  
  searchQuery = '';
  selectedCategory = 'all';
  selectedBrand = 'all';
  selectedModel = 'all';
  selectedTransmission = 'all';
  selectedFuelType = 'all';
  selectedSeller = 'all';
  minPrice = 0;
  maxPrice = 200;
  
  availableCategories: string[] = [];
  availableBrands: string[] = [];
  availableModels: string[] = [];
  availableSellers: string[] = [];
  
  categories = ['all', 'economy', 'compact', 'suv', 'luxury'];
  brands: string[] = [];
  transmissions = ['all', 'Automatic', 'Manual'];
  fuelTypes = ['all', 'Gasoline', 'Hybrid', 'Electric'];

  // Pagination
  currentPage = 1;
  itemsPerPage = 9;
  totalPages = 1;

  ngOnInit() {
    this.brands = ['all', ...new Set(this.allCars.map(car => car.brand))];
    this.availableCategories = this.categories;
    this.availableBrands = this.brands;
    this.availableModels = ['all', ...new Set(this.allCars.map(car => car.model))];
    this.availableSellers = ['all', ...new Set(this.allCars.map(car => car.seller_id))];
    
    // Initialize price range to actual car prices
    this.minPrice = this.getMinPrice();
    this.maxPrice = this.getMaxPrice();
    
    this.updateFilterOptions();
    this.applyFilters();
  }

  updateFilterOptions() {
    // Get all cars that match current filters
    const availableCars = this.allCars.filter(car => {
      const matchesSearch = this.searchQuery === '' || 
        `${car.brand} ${car.model}`.toLowerCase().includes(this.searchQuery.toLowerCase());
      const matchesCategory = this.selectedCategory === 'all' || car.category === this.selectedCategory;
      const matchesBrand = this.selectedBrand === 'all' || car.brand === this.selectedBrand;
      const matchesModel = this.selectedModel === 'all' || car.model === this.selectedModel;
      const matchesTransmission = this.selectedTransmission === 'all' || car.transmission === this.selectedTransmission;
      const matchesFuelType = this.selectedFuelType === 'all' || car.fuelType === this.selectedFuelType;
      const matchesSeller = this.selectedSeller === 'all' || car.seller_id === this.selectedSeller;
      const matchesPrice = car.price >= this.minPrice && car.price <= this.maxPrice;
      return matchesSearch && matchesCategory && matchesBrand && matchesModel && matchesTransmission && matchesFuelType && matchesSeller && matchesPrice;
    });
    
    // Update available categories based on filtered cars
    this.availableCategories = ['all', ...new Set(availableCars.map(car => car.category))];
    
    // Update available brands based on filtered cars (only if category is selected)
    if (this.selectedCategory === 'all') {
      this.availableBrands = ['all', ...new Set(this.allCars.map(car => car.brand))];
    } else {
      const categoryCars = this.allCars.filter(car => car.category === this.selectedCategory);
      this.availableBrands = ['all', ...new Set(categoryCars.map(car => car.brand))];
    }
    
    // Update available models based on selected brand
    if (this.selectedBrand === 'all') {
      this.availableModels = ['all', ...new Set(this.allCars.map(car => car.model))];
    } else {
      const brandCars = this.allCars.filter(car => car.brand === this.selectedBrand);
      this.availableModels = ['all', ...new Set(brandCars.map(car => car.model))];
    }
  }

  applyFilters() {
    this.filteredCars = this.allCars.filter(car => {
      // Search filter
      const matchesSearch = this.searchQuery === '' || 
        `${car.brand} ${car.model}`.toLowerCase().includes(this.searchQuery.toLowerCase());
      
      // Category filter
      const matchesCategory = this.selectedCategory === 'all' || car.category === this.selectedCategory;
      
      // Brand filter
      const matchesBrand = this.selectedBrand === 'all' || car.brand === this.selectedBrand;
      
      // Model filter
      const matchesModel = this.selectedModel === 'all' || car.model === this.selectedModel;
      
      // Transmission filter
      const matchesTransmission = this.selectedTransmission === 'all' || car.transmission === this.selectedTransmission;
      
      // Fuel type filter
      const matchesFuelType = this.selectedFuelType === 'all' || car.fuelType === this.selectedFuelType;
      
      // Seller filter
      const matchesSeller = this.selectedSeller === 'all' || car.seller_id === this.selectedSeller;
      
      // Price range filter
      const matchesPrice = car.price >= this.minPrice && car.price <= this.maxPrice;
      
      return matchesSearch && matchesCategory && matchesBrand && matchesModel && matchesTransmission && matchesFuelType && matchesSeller && matchesPrice;
    });
    
    this.updateFilterOptions();
    this.totalPages = Math.ceil(this.filteredCars.length / this.itemsPerPage);
    this.currentPage = 1;
    this.updateDisplayedCars();
  }

  updateDisplayedCars() {
    const startIndex = (this.currentPage - 1) * this.itemsPerPage;
    const endIndex = startIndex + this.itemsPerPage;
    this.displayedCars = this.filteredCars.slice(startIndex, endIndex);
  }

  onSearch() {
    this.applyFilters();
  }

  onFilterChange() {
    // When category changes, reset brand filter if not available
    if (this.selectedBrand !== 'all' && !this.availableBrands.includes(this.selectedBrand)) {
      this.selectedBrand = 'all';
    }
    this.applyFilters();
  }

  onBrandChange() {
    // Reset model selection when brand changes
    this.selectedModel = 'all';
    this.updateFilterOptions();
    this.applyFilters();
  }

  onPriceChange() {
    this.applyFilters();
  }

  clearFilters() {
    this.searchQuery = '';
    this.selectedCategory = 'all';
    this.selectedBrand = 'all';
    this.selectedModel = 'all';
    this.selectedTransmission = 'all';
    this.selectedFuelType = 'all';
    this.selectedSeller = 'all';
    this.minPrice = this.getMinPrice();
    this.maxPrice = this.getMaxPrice();
    this.availableCategories = this.categories;
    this.availableBrands = this.brands;
    this.availableModels = ['all', ...new Set(this.allCars.map(car => car.model))];
    this.availableSellers = ['all', ...new Set(this.allCars.map(car => car.seller_id))];
    this.applyFilters();
  }

  goToPage(page: number) {
    if (page >= 1 && page <= this.totalPages) {
      this.currentPage = page;
      this.updateDisplayedCars();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  getCategoryBadgeClass(category: string): string {
    return category;
  }

  getMinPrice(): number {
    return Math.min(...this.allCars.map(car => car.price));
  }

  getMaxPrice(): number {
    return Math.max(...this.allCars.map(car => car.price));
  }

  getMinPosition(): number {
    const minPrice = this.getMinPrice();
    const maxPrice = this.getMaxPrice();
    return ((this.minPrice - minPrice) / (maxPrice - minPrice)) * 100;
  }

  getMaxPosition(): number {
    const minPrice = this.getMinPrice();
    const maxPrice = this.getMaxPrice();
    return ((this.maxPrice - minPrice) / (maxPrice - minPrice)) * 100;
  }

  getRangeWidth(): number {
    return this.getMaxPosition() - this.getMinPosition();
  }

  startDrag(event: any, type: 'min' | 'max' | null, onWrapper = false) {
    if (onWrapper && event.target.classList.contains('slider-thumb')) {
      type = event.target.classList.contains('min-thumb') ? 'min' : 'max';
    }
    
    if (!type && event.target.classList.contains('slider-track') || event.target.classList.contains('slider-range')) {
      this.handleSliderClick(event);
      return;
    }
    
    if (!type) return;
    
    event.preventDefault();
    event.stopPropagation();
    this.draggingType = type;
    this.sliderActive = true;
    
    const slider = event.target.closest('.slider-wrapper');
    const rect = slider.getBoundingClientRect();
    const isTouch = event.type === 'touchstart';
    let lastUpdate = Date.now();
    
    const moveHandler = (moveEvent: any) => {
      const now = Date.now();
      // Throttle updates to 60fps for smooth animation
      if (now - lastUpdate < 16) return;
      lastUpdate = now;
      
      const clientX = isTouch ? moveEvent.touches[0].clientX : moveEvent.clientX;
      const percent = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
      this.updatePriceFromPosition(percent, this.draggingType!);
    };
    
    const upHandler = () => {
      this.sliderActive = false;
      this.draggingType = null;
      document.removeEventListener(isTouch ? 'touchmove' : 'mousemove', moveHandler);
      document.removeEventListener(isTouch ? 'touchend' : 'mouseup', upHandler);
    };
    
    document.addEventListener(isTouch ? 'touchmove' : 'mousemove', moveHandler);
    document.addEventListener(isTouch ? 'touchend' : 'mouseup', upHandler);
  }

  handleSliderClick(event: any) {
    const slider = event.currentTarget;
    const rect = slider.getBoundingClientRect();
    const percent = ((event.clientX - rect.left) / rect.width) * 100;
    
    // Determine which thumb is closer
    const minPos = this.getMinPosition();
    const maxPos = this.getMaxPosition();
    
    if (Math.abs(percent - minPos) < Math.abs(percent - maxPos)) {
      this.updatePriceFromPosition(percent, 'min');
    } else {
      this.updatePriceFromPosition(percent, 'max');
    }
  }

  draggingType: 'min' | 'max' | null = null;
  sliderActive = false;
  priceGap = 10;

  updatePriceFromPosition(percent: number, type: 'min' | 'max') {
    if (!type) return;
    
    const minPrice = this.getMinPrice();
    const maxPrice = this.getMaxPrice();
    const price = minPrice + (percent / 100) * (maxPrice - minPrice);
    
    // Use requestAnimationFrame for smoother updates
    requestAnimationFrame(() => {
      if (type === 'min') {
        this.minPrice = Math.max(Math.min(price, this.maxPrice - 1), minPrice);
      } else {
        this.maxPrice = Math.min(Math.max(price, this.minPrice + 1), maxPrice);
      }
      this.onPriceChange();
    });
  }

  onPriceInputChange(type: 'min' | 'max') {
    const actualMinPrice = this.getMinPrice();
    const actualMaxPrice = this.getMaxPrice();
    
    // Clamp values to actual car price range
    this.minPrice = Math.max(actualMinPrice, Math.min(this.minPrice, actualMaxPrice));
    this.maxPrice = Math.max(actualMinPrice, Math.min(this.maxPrice, actualMaxPrice));
    
    // Ensure minimum gap
    if (this.maxPrice - this.minPrice < this.priceGap) {
      if (type === 'min') {
        this.maxPrice = this.minPrice + this.priceGap;
        // Ensure max doesn't exceed actual max
        if (this.maxPrice > actualMaxPrice) {
          this.maxPrice = actualMaxPrice;
          this.minPrice = this.maxPrice - this.priceGap;
        }
      } else {
        this.minPrice = this.maxPrice - this.priceGap;
        // Ensure min doesn't go below actual min
        if (this.minPrice < actualMinPrice) {
          this.minPrice = actualMinPrice;
          this.maxPrice = this.minPrice + this.priceGap;
        }
      }
    }
    
    this.onPriceChange();
  }

  onRangeInputChange(type: 'min' | 'max') {
    const actualMinPrice = this.getMinPrice();
    const actualMaxPrice = this.getMaxPrice();
    
    // Clamp values to actual car price range
    this.minPrice = Math.max(actualMinPrice, Math.min(this.minPrice, actualMaxPrice));
    this.maxPrice = Math.max(actualMinPrice, Math.min(this.maxPrice, actualMaxPrice));
    
    // Ensure minimum gap
    if (this.maxPrice - this.minPrice < this.priceGap) {
      if (type === 'min') {
        this.maxPrice = this.minPrice + this.priceGap;
        // Ensure max doesn't exceed actual max
        if (this.maxPrice > actualMaxPrice) {
          this.maxPrice = actualMaxPrice;
          this.minPrice = this.maxPrice - this.priceGap;
        }
      } else {
        this.minPrice = this.maxPrice - this.priceGap;
        // Ensure min doesn't go below actual min
        if (this.minPrice < actualMinPrice) {
          this.minPrice = actualMinPrice;
          this.maxPrice = this.minPrice + this.priceGap;
        }
      }
    }
    
    this.onPriceChange();
  }

  getProgressLeft(): number {
    const minPrice = this.getMinPrice();
    const maxPrice = this.getMaxPrice();
    return ((this.minPrice - minPrice) / (maxPrice - minPrice)) * 100;
  }

  getProgressWidth(): number {
    const minPrice = this.getMinPrice();
    const maxPrice = this.getMaxPrice();
    return ((this.maxPrice - this.minPrice) / (maxPrice - minPrice)) * 100;
  }

  viewCarDetails(carId: number): void {
    this.router.navigate(['/car-detail', carId]);
  }

  bookCar(carId: number): void {
    const target = ['/booking', carId];
    if (!this.auth.isAuthenticated()) {
      const returnUrl = '/booking/' + carId;
      this.router.navigate(['/login'], { queryParams: { returnUrl } });
      return;
    }
    this.router.navigate(target);
  }

  getSellerLogo(sellerId: string): string {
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
}
