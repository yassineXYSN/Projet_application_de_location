import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Component, OnDestroy, OnInit, AfterViewInit, ViewChild, ElementRef, computed, signal, PLATFORM_ID, inject, HostListener } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription, catchError, finalize, of } from 'rxjs';
import { CarsService, Car } from '../../services/cars.service';
import { ToastService } from '../../services/toast.service';
import { DashboardService } from '../../services/dashboard.service';
import { environment } from '../../../environments/environment';

interface DetailMetric {
  icon: string;
  label: string;
  value: string;
  highlight?: boolean;
}

@Component({
  selector: 'app-admin-car-detail',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './admin-car-detail.component.html',
  styleUrl: './admin-car-detail.component.css'
})
export class AdminCarDetailComponent implements OnInit, AfterViewInit, OnDestroy {
  private carSubscription?: Subscription;
  private routeSubscription?: Subscription;
  private dragulaInstance?: any; // Drake type from dragula
  private readonly platformId = inject(PLATFORM_ID);
  private dragulaFn?: any; // Store the dragula function once loaded

  readonly car = signal<Car | null>(null);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly heroImage = signal<string>('/aboutus/CarFleet.jpg');
  readonly picturesOrder = signal<string[]>([]);
  readonly savingOrder = signal(false);
  readonly orderError = signal<string | null>(null);
  readonly dragging = signal(false);
  readonly carReservations = signal<any[]>([]);
  readonly loadingReservations = signal(false);

  // Edit Mode State
  readonly isEditing = signal(false);
  readonly savingChanges = signal(false);

  // Editable fields signals
  readonly editBrand = signal('');
  readonly editModel = signal('');
  readonly editYear = signal<number>(0);
  readonly editColor = signal('');
  readonly editPrice = signal<number>(0);
  readonly editCategoryIds = signal<string[]>([]); // Changed to array for multiple categories
  readonly editTransmission = signal('');
  readonly editFuelType = signal('');
  readonly editHorsepower = signal<number | undefined>(undefined);
  readonly editTorque = signal<number | undefined>(undefined);
  readonly editFuelConsumption = signal<number | undefined>(undefined);
  readonly editPurchasePrice = signal<number | undefined>(undefined);

  // Category dropdown state
  readonly categoryDropdownOpen = signal(false);

  // Dropdown options data
  readonly brands = signal<{ _id: string; name: string; country: string }[]>([]);
  readonly categories = signal<{ _id: string; name: string; description: string }[]>([]);
  readonly allModels = signal<{ _id: string; name: string; brand_id: string }[]>([]);
  readonly filteredModels = signal<{ _id: string; name: string; brand_id: string }[]>([]);
  readonly loadingDropdownData = signal(false);

  // Photo management state
  readonly uploadingPhotos = signal(false);
  readonly deletingPhoto = signal<string | null>(null);
  readonly showUploadArea = signal(false);
  readonly isDragOver = signal(false);

  // Removed colorOptions - now using text input

  // Year range
  readonly minYear = 1900;
  readonly maxYear = new Date().getFullYear() + 1;
  readonly yearOptions = Array.from({ length: this.maxYear - this.minYear + 1 }, (_, i) => this.maxYear - i);

  readonly isOrderDirty = computed(() => {
    const current = this.car();
    if (!current) {
      return false;
    }
    const original = current.pictures ?? [];
    const currentOrder = this.picturesOrder();
    return JSON.stringify(original) !== JSON.stringify(currentOrder);
  });

  readonly specChips = computed(() => {
    const current = this.car();
    if (!current) {
      return [];
    }
    return [
      { icon: 'fa-gears', label: 'Transmission', value: this.capitalize(current.transmission) },
      { icon: 'fa-gas-pump', label: 'Fuel', value: this.capitalize(current.fuel_type) },
      { icon: 'fa-calendar', label: 'Year', value: current.year?.toString() },
      { icon: 'fa-droplet', label: 'Color', value: this.capitalize(current.color) },
      { icon: 'fa-tags', label: 'Category', value: current.category || current.category_id || '—' }
    ].filter(chip => !!chip.value);
  });

  readonly financialMetrics = computed<DetailMetric[]>(() => {
    const current = this.car();
    if (!current) {
      return [];
    }

    // Calculate actual reservations count and lifetime income from reservations
    const reservations = this.carReservations();
    const actualReservationsCount = reservations.length;

    // Calculate lifetime income from completed/confirmed reservations
    const lifetimeIncome = reservations
      .filter(res => res.status === 'completed' || res.status === 'confirmed')
      .reduce((sum, res) => sum + (res.total_price || 0), 0);

    // Calculate profit: Revenue from reservations - Purchase Price
    const purchasePrice = current.purchase_price || 0;
    const profit = lifetimeIncome - purchasePrice;

    return [
      {
        icon: 'fa-coins',
        label: 'Daily Rate',
        value: `${(current.price_per_day ?? 0).toFixed(2)} TND`,
        highlight: true
      },
      {
        icon: 'fa-calendar-check',
        label: 'Reservations',
        value: `${actualReservationsCount}`
      },
      {
        icon: 'fa-chart-line',
        label: 'Lifetime Income',
        value: `${lifetimeIncome.toFixed(2)} TND`
      },
      {
        icon: 'fa-dollar-sign',
        label: 'Profit',
        value: `${profit.toFixed(2)} TND`,
        highlight: profit >= 0
      }
    ];
  });

  @ViewChild('galleryList') galleryList?: ElementRef<HTMLElement>;
  @ViewChild('photoUploadInput') photoUploadInput?: ElementRef<HTMLInputElement>;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly carsService: CarsService,
    private readonly toastService: ToastService,
    private readonly dashboardService: DashboardService
  ) { }

  getImageUrl(imagePath: string): string {
    if (!imagePath) return '/aboutus/CarFleet.jpg';
    if (imagePath.startsWith('data:') || imagePath.startsWith('http') || imagePath.startsWith('/')) {
      return imagePath;
    }
    return `${environment.apiUrl}/${imagePath}`;
  }

  ngOnInit(): void {
    this.loadDropdownData();
    this.routeSubscription = this.route.paramMap.subscribe(params => {
      const carId = params.get('id');
      if (!carId) {
        this.error.set('Missing car identifier.');
        this.loading.set(false);
        return;
      }
      this.loadCar(carId);
    });
  }

  ngOnDestroy(): void {
    this.carSubscription?.unsubscribe();
    this.routeSubscription?.unsubscribe();
    this.destroyDragula();
  }

  ngAfterViewInit(): void {
    if (isPlatformBrowser(this.platformId)) {
      // Polyfill global for dragula dependencies (must be set before import)
      if (typeof window !== 'undefined' && typeof (window as any).global === 'undefined') {
        (window as any).global = window;
      }
      if (typeof globalThis !== 'undefined' && typeof (globalThis as any).global === 'undefined') {
        (globalThis as any).global = globalThis;
      }

      this.initializeDragula().catch(err => {
        console.error('[AdminCarDetail] Failed to initialize dragula', err);
      });
    }
  }

  loadDropdownData(): void {
    this.loadingDropdownData.set(true);

    // Load brands
    this.dashboardService.getBrands().pipe(
      catchError((error) => {
        console.error('[AdminCarDetail] Error loading brands:', error);
        return of([]);
      })
    ).subscribe({
      next: (brands) => {
        const normalizedBrands = brands.map((b: any) => ({
          name: b.name,
          country: b.country,
          _id: String(b._id || b.id || '')
        })).filter(b => b._id && b._id !== '');
        this.brands.set(normalizedBrands);
      }
    });

    // Load categories
    this.dashboardService.getCategories().pipe(
      catchError((error) => {
        console.error('[AdminCarDetail] Error loading categories:', error);
        return of([]);
      })
    ).subscribe({
      next: (categories) => {
        const normalizedCategories = categories.map((c: any) => ({
          name: c.name,
          description: c.description,
          _id: String(c._id || c.id || '')
        })).filter(c => c._id && c._id !== '');
        this.categories.set(normalizedCategories);
      }
    });

    // Load all models
    this.dashboardService.getModels().pipe(
      catchError((error) => {
        console.error('[AdminCarDetail] Error loading models:', error);
        return of([]);
      })
    ).subscribe({
      next: (models) => {
        const normalizedModels = models.map(m => ({
          ...m,
          brand_id: String(m.brand_id || '')
        }));
        this.allModels.set(normalizedModels);
        this.loadingDropdownData.set(false);
      }
    });
  }

  onBrandChangeInEdit(): void {
    const selectedBrandId = this.editBrand();
    if (selectedBrandId) {
      const filtered = this.allModels().filter(m =>
        String(m.brand_id || '') === String(selectedBrandId)
      );
      this.filteredModels.set(filtered);

      // Reset model if it doesn't belong to selected brand
      if (this.editModel() && !filtered.find(m => m._id === this.editModel())) {
        this.editModel.set('');
      }
    } else {
      this.filteredModels.set([]);
      this.editModel.set('');
    }
  }

  loadCar(carId: string): void {
    this.loading.set(true);
    this.error.set(null);
    this.carSubscription?.unsubscribe();

    this.carSubscription = this.carsService.getCarById(carId).pipe(
      catchError(error => {
        console.error('[AdminCarDetail] Failed to load car', error);
        this.error.set('Unable to load car details. Please try again.');
        this.loading.set(false);
        return of(null);
      })
    ).subscribe(car => {
      if (!car) {
        this.car.set(null);
        this.picturesOrder.set([]);
        this.loading.set(false);
        return;
      }
      this.car.set(car);
      const pictures = [...(car.pictures ?? [])];
      this.picturesOrder.set(pictures);
      const nextHero = pictures[0] || '/aboutus/CarFleet.jpg';
      this.heroImage.set(nextHero);
      this.loading.set(false);
      this.refreshDragulaContainers();

      // Load reservations for this car
      this.loadCarReservations(carId);
    });
  }

  loadCarReservations(carId: string): void {
    this.loadingReservations.set(true);
    this.dashboardService.getAllReservations().pipe(
      catchError(error => {
        console.error('[AdminCarDetail] Failed to load reservations', error);
        this.carReservations.set([]);
        this.loadingReservations.set(false);
        return of([]);
      })
    ).subscribe(reservations => {
      // Filter reservations for this specific car
      const carReservations = reservations.filter(res => {
        const resCarId = res.car?._id || res.car_id;
        return resCarId === carId;
      });
      this.carReservations.set(carReservations);
      this.loadingReservations.set(false);
    });
  }

  retry(): void {
    const currentId = this.route.snapshot.paramMap.get('id');
    if (currentId) {
      this.loadCar(currentId);
    }
  }

  selectImage(image: string): void {
    this.heroImage.set(image);
  }

  handleThumbClick(picture: string): void {
    if (this.dragging()) {
      return;
    }
    this.selectImage(picture);
  }

  onHeroError(): void {
    this.heroImage.set('/aboutus/CarFleet.jpg');
  }

  onThumbnailError(event: Event): void {
    const target = event.target as HTMLImageElement | null;
    if (target) {
      target.src = '/aboutus/CarFleet.jpg';
    }
  }

  goBack(): void {
    this.router.navigate(['/dashboard']);
  }

  availabilityLabel(): string {
    return this.car()?.is_available ? 'Available for booking' : 'Currently unavailable';
  }

  availabilityClass(): string {
    return this.car()?.is_available ? 'status available' : 'status unavailable';
  }

  hasGallery(): boolean {
    return this.picturesOrder().length > 0;
  }

  trackByPicture(index: number, picture: string): string {
    return `${index}-${picture}`;
  }

  saveNewOrder(): void {
    const current = this.car();
    if (!current || !this.isOrderDirty() || this.savingOrder()) {
      return;
    }

    const newOrder = this.picturesOrder();
    this.savingOrder.set(true);
    this.orderError.set(null);

    this.carsService
      .updateCarPicturesOrder(current._id, newOrder)
      .pipe(
        catchError(error => {
          console.error('[AdminCarDetail] Failed to update gallery order', error);
          const message = error?.error?.detail || 'Failed to save gallery order. Please try again.';
          this.orderError.set(message);
          this.toastService.error(message);
          return of(null);
        }),
        finalize(() => this.savingOrder.set(false))
      )
      .subscribe(updatedCar => {
        if (!updatedCar) {
          return;
        }
        const mergedCar: Car = {
          ...current,
          updated_at: updatedCar.updated_at ?? current.updated_at,
          pictures: [...(updatedCar.pictures ?? newOrder)]
        };
        this.car.set(mergedCar);
        const pictures = [...(mergedCar.pictures ?? [])];
        this.picturesOrder.set(pictures);
        if (!pictures.includes(this.heroImage())) {
          this.heroImage.set(pictures[0] || '/aboutus/CarFleet.jpg');
        }
        this.toastService.success('Gallery order saved');
      });
  }

  reverseOrder(): void {
    const currentOrder = this.picturesOrder();
    if (currentOrder.length <= 1) {
      return;
    }

    const reversed = [...currentOrder].reverse();
    this.picturesOrder.set(reversed);

    // Update hero image if it's still in the list
    if (!reversed.includes(this.heroImage())) {
      this.heroImage.set(reversed[0] || '/aboutus/CarFleet.jpg');
    }

    // Refresh dragula to reflect new order
    this.refreshDragulaContainers();

    this.toastService.success('Gallery order reversed');
  }

  toggleEdit(): void {
    const current = this.car();
    if (!current) return;

    if (!this.isEditing()) {
      // Enter edit mode: populate fields
      // Find brand ID from brand name
      const brandMatch = this.brands().find(b => b.name === current.brand);
      this.editBrand.set(brandMatch?._id || '');

      // Find model ID from model name (will be filtered after brand is set)
      setTimeout(() => {
        const modelMatch = this.filteredModels().find(m => m.name === current.model);
        this.editModel.set(modelMatch?._id || '');
      }, 100);

      this.editYear.set(current.year);
      this.editColor.set(current.color);
      this.editPrice.set(current.price_per_day);

      // Handle multiple categories - check for category_ids array first, then fallback to category_id
      const categoryIds: string[] = [];
      if (current.category_ids && Array.isArray(current.category_ids)) {
        // New format: array of category IDs
        categoryIds.push(...current.category_ids.map((id: string) => String(id)));
      } else if (current.category_id) {
        // Old format: single category ID
        categoryIds.push(String(current.category_id));
      } else if (current.category) {
        // Try to find by category name
        const categoryMatch = this.categories().find(c => c.name === current.category);
        if (categoryMatch) {
          categoryIds.push(categoryMatch._id);
        }
      }
      this.editCategoryIds.set(categoryIds);

      this.editTransmission.set(current.transmission);
      this.editFuelType.set(current.fuel_type);
      this.editHorsepower.set(current.horsepower);
      this.editTorque.set(current.torque);
      this.editFuelConsumption.set(current.fuel_consumption);
      this.editPurchasePrice.set(current.purchase_price);

      // Trigger brand change to populate models
      this.onBrandChangeInEdit();
    }

    this.isEditing.update(v => !v);
  }

  cancelEdit(): void {
    this.isEditing.set(false);
  }

  saveChanges(): void {
    const current = this.car();
    if (!current || this.savingChanges()) return;

    this.savingChanges.set(true);

    // Get brand name from ID
    const brandMatch = this.brands().find(b => b._id === this.editBrand());
    const brandName = brandMatch?.name || this.editBrand();

    // Get model name from ID
    const modelMatch = this.filteredModels().find(m => m._id === this.editModel());
    const modelName = modelMatch?.name || this.editModel();

    const updates: any = {
      brand: brandName,
      model: modelName,
      year: this.editYear(),
      color: this.editColor(),
      price_per_day: this.editPrice(),
      category_ids: this.editCategoryIds(), // Send as array
      transmission: this.editTransmission(),
      fuel_type: this.editFuelType(),
      horsepower: this.editHorsepower(),
      torque: this.editTorque(),
      fuel_consumption: this.editFuelConsumption(),
      purchase_price: this.editPurchasePrice()
    };

    this.carsService.updateCar(current._id, updates)
      .pipe(finalize(() => this.savingChanges.set(false)))
      .subscribe({
        next: (updatedCar) => {
          this.car.set(updatedCar);
          this.isEditing.set(false);
          this.toastService.success('Car details updated successfully');
        },
        error: (err) => {
          console.error('Failed to update car', err);
          this.toastService.error('Failed to update car details');
        }
      });
  }

  private capitalize(value?: string): string {
    if (!value) return '—';
    return value.charAt(0).toUpperCase() + value.slice(1);
  }

  /**
   * Toggle category selection
   */
  toggleCategory(categoryId: string, event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    const currentIds = [...this.editCategoryIds()];
    const index = currentIds.indexOf(categoryId);
    if (index > -1) {
      currentIds.splice(index, 1);
    } else {
      currentIds.push(categoryId);
    }
    this.editCategoryIds.set(currentIds);
  }

  /**
   * Check if category is selected
   */
  isCategorySelected(categoryId: string): boolean {
    return this.editCategoryIds().includes(categoryId);
  }

  /**
   * Toggle category dropdown
   */
  toggleCategoryDropdown(event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    this.categoryDropdownOpen.set(!this.categoryDropdownOpen());
  }

  /**
   * Close category dropdown
   */
  closeCategoryDropdown(): void {
    this.categoryDropdownOpen.set(false);
  }

  /**
   * Get selected category names
   */
  getSelectedCategoryNames(): string {
    if (this.editCategoryIds().length === 0) {
      return 'Select Categories';
    }
    const selectedNames = this.editCategoryIds()
      .map((id: string) => {
        const category = this.categories().find(c => c._id === id);
        return category ? category.name : '';
      })
      .filter((name: string) => name !== '');

    if (selectedNames.length === 0) {
      return 'Select Categories';
    }

    if (selectedNames.length <= 2) {
      return selectedNames.join(', ');
    }

    return `${selectedNames.slice(0, 2).join(', ')} +${selectedNames.length - 2} more`;
  }

  /**
   * Close dropdown when clicking outside
   */
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    const dropdownWrapper = target.closest('.category-dropdown-wrapper');
    if (!dropdownWrapper && this.categoryDropdownOpen()) {
      this.closeCategoryDropdown();
    }
  }

  private async initializeDragula(): Promise<void> {
    if (!this.galleryList || !isPlatformBrowser(this.platformId)) {
      return;
    }

    // Ensure global polyfill is set before importing dragula
    if (typeof window !== 'undefined' && typeof (window as any).global === 'undefined') {
      (window as any).global = window;
    }
    if (typeof globalThis !== 'undefined' && typeof (globalThis as any).global === 'undefined') {
      (globalThis as any).global = globalThis;
    }

    // Dynamically import dragula only in browser
    if (!this.dragulaFn) {
      try {
        const dragulaModule = await import('dragula');
        this.dragulaFn = dragulaModule.default;
      } catch (error) {
        console.error('[AdminCarDetail] Failed to load dragula', error);
        return;
      }
    }

    this.setupDragula();
  }

  private setupDragula(): void {
    if (!this.galleryList || !isPlatformBrowser(this.platformId) || !this.dragulaFn) {
      return;
    }

    this.destroyDragula();
    const container = this.galleryList.nativeElement;

    this.dragulaInstance = this.dragulaFn([container], {
      direction: 'vertical',
      moves: (_el: any, _container: any, handle: any) => {
        // Only allow dragging from the drag handle
        return !!handle && handle.classList.contains('drag-handle');
      },
      revertOnSpill: true,
      copy: false,
      copySortSource: false,
      invalid: () => false // Allow all elements to be dragged
    });

    this.attachDragulaEvents();
  }

  private attachDragulaEvents(): void {
    if (!this.dragulaInstance) return;

    const endDrag = () => this.dragging.set(false);

    this.dragulaInstance.on('drag', () => this.dragging.set(true));
    this.dragulaInstance.on('dragend', endDrag);
    this.dragulaInstance.on('cancel', endDrag);
    this.dragulaInstance.on('drop', () => {
      endDrag();
      this.syncPicturesOrderFromDom();
    });
  }

  private destroyDragula(): void {
    if (this.dragulaInstance) {
      this.dragulaInstance.destroy();
      this.dragulaInstance = undefined;
    }
  }

  private refreshDragulaContainers(): void {
    if (isPlatformBrowser(this.platformId)) {
      setTimeout(() => {
        this.initializeDragula().catch(err => {
          console.error('[AdminCarDetail] Failed to refresh dragula', err);
        });
      }, 0);
    }
  }

  private syncPicturesOrderFromDom(): void {
    if (!this.galleryList) return;
    const buttons = Array.from(this.galleryList.nativeElement.querySelectorAll<HTMLButtonElement>('.thumb'));
    const newOrder = buttons.map(btn => btn.dataset['picture'] ?? '').filter(Boolean);
    if (newOrder.length && JSON.stringify(newOrder) !== JSON.stringify(this.picturesOrder())) {
      this.picturesOrder.set(newOrder);
      if (!newOrder.includes(this.heroImage())) {
        this.heroImage.set(newOrder[0] || '/aboutus/CarFleet.jpg');
      }
    }
  }

  // Photo management methods
  triggerPhotoUpload(): void {
    this.showUploadArea.set(true);
    // Small delay to ensure the upload area is visible, then trigger file input
    setTimeout(() => {
      this.photoUploadInput?.nativeElement.click();
    }, 100);
  }

  onPhotoFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      const files = Array.from(input.files);
      this.uploadPhotos(files);
      // Reset input
      input.value = '';
    }
  }

  async uploadPhotos(files: File[]): Promise<void> {
    const current = this.car();
    if (!current || this.uploadingPhotos()) return;

    // Validate files
    const imageFiles = files.filter(file => file.type.startsWith('image/'));
    if (imageFiles.length === 0) {
      this.toastService.error('Please select image files only.');
      return;
    }

    // Validate file size (max 10MB per file)
    const invalidFiles = imageFiles.filter(file => file.size > 10 * 1024 * 1024);
    if (invalidFiles.length > 0) {
      this.toastService.error('Some images exceed the 10MB limit. Please select smaller files.');
      return;
    }

    this.uploadingPhotos.set(true);

    try {
      // Convert files to base64
      const base64Promises = imageFiles.map(file => this.fileToBase64(file));
      const base64Images = await Promise.all(base64Promises);

      // Get current pictures
      const currentPictures = [...this.picturesOrder()];
      const newPictures = [...currentPictures, ...base64Images];

      // Update car with new pictures
      this.carsService.updateCar(current._id, { pictures: newPictures })
        .pipe(
          catchError(error => {
            console.error('[AdminCarDetail] Failed to upload photos', error);
            const message = error?.error?.detail || 'Failed to upload photos. Please try again.';
            this.toastService.error(message);
            return of(null);
          }),
          finalize(() => this.uploadingPhotos.set(false))
        )
        .subscribe(updatedCar => {
          if (!updatedCar) return;

          // Update local state
          this.car.set(updatedCar);
          const pictures = [...(updatedCar.pictures ?? [])];
          this.picturesOrder.set(pictures);

          // Update hero image if it's the first image
          if (pictures.length > 0 && currentPictures.length === 0) {
            this.heroImage.set(pictures[0]);
          }

          this.showUploadArea.set(false);
          this.toastService.success(`${imageFiles.length} photo(s) uploaded successfully`);
          this.refreshDragulaContainers();
        });
    } catch (error) {
      console.error('[AdminCarDetail] Error converting files to base64', error);
      this.toastService.error('Failed to process images. Please try again.');
      this.uploadingPhotos.set(false);
    }
  }

  deletePhoto(pictureUrl: string, event?: Event): void {
    if (event) {
      event.stopPropagation();
    }

    const current = this.car();
    if (!current || this.deletingPhoto() !== null) return;

    // Confirm deletion
    if (!confirm('Are you sure you want to delete this photo?')) {
      return;
    }

    this.deletingPhoto.set(pictureUrl);

    // Get current pictures and remove the deleted one
    const currentPictures = [...this.picturesOrder()];
    const newPictures = currentPictures.filter(pic => pic !== pictureUrl);

    // Update car with new pictures array
    this.carsService.updateCar(current._id, { pictures: newPictures })
      .pipe(
        catchError(error => {
          console.error('[AdminCarDetail] Failed to delete photo', error);
          const message = error?.error?.detail || 'Failed to delete photo. Please try again.';
          this.toastService.error(message);
          return of(null);
        }),
        finalize(() => this.deletingPhoto.set(null))
      )
      .subscribe(updatedCar => {
        if (!updatedCar) return;

        // Update local state
        this.car.set(updatedCar);
        const pictures = [...(updatedCar.pictures ?? [])];
        this.picturesOrder.set(pictures);

        // Update hero image if deleted photo was the hero
        if (pictureUrl === this.heroImage()) {
          this.heroImage.set(pictures[0] || '/aboutus/CarFleet.jpg');
        }

        this.toastService.success('Photo deleted successfully');
        this.refreshDragulaContainers();
      });
  }

  private fileToBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result as string;
        resolve(result);
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  // Drag and drop handlers for photo upload
  onPhotoDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver.set(true);
  }

  onPhotoDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver.set(false);
  }

  onPhotoDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver.set(false);
    this.showUploadArea.set(true);

    if (event.dataTransfer?.files && event.dataTransfer.files.length > 0) {
      const files = Array.from(event.dataTransfer.files);
      this.uploadPhotos(files);
    }
  }
}
