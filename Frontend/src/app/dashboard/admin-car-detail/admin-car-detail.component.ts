import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Component, OnDestroy, OnInit, AfterViewInit, ViewChild, ElementRef, computed, signal, PLATFORM_ID, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription, catchError, finalize, of } from 'rxjs';
import { CarsService, Car } from '../../services/cars.service';
import { ToastService } from '../../services/toast.service';

interface DetailMetric {
  icon: string;
  label: string;
  value: string;
  highlight?: boolean;
}

@Component({
  selector: 'app-admin-car-detail',
  standalone: true,
  imports: [CommonModule],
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
        value: `${current.reservations_count ?? 0}`
      },
      {
        icon: 'fa-chart-line',
        label: 'Lifetime Income',
        value: `${(current.total_income ?? 0).toFixed(2)} TND`
      },
      {
        icon: 'fa-star',
        label: 'Likes',
        value: `${current.likes ?? 0}`
      }
    ];
  });

  @ViewChild('galleryList') galleryList?: ElementRef<HTMLElement>;

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly carsService: CarsService,
    private readonly toastService: ToastService
  ) {}

  ngOnInit(): void {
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

  private capitalize(value?: string): string {
    if (!value) return '—';
    return value.charAt(0).toUpperCase() + value.slice(1);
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
}
