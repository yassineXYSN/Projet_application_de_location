import { Component, OnInit, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule, FormsModule } from '@angular/forms';
import { SuperAdminService, BrandCreateRequest, ModelCreateRequest, SellerCreateRequest } from '../../services/super-admin.service';
import { CarsService } from '../../services/cars.service';
import { DashboardService } from '../../services/dashboard.service';
import { ToastService } from '../../services/toast.service';
import { catchError, of } from 'rxjs';

interface Brand {
  _id: string;
  name: string;
  country: string;
}

interface Model {
  _id: string;
  name: string;
  brand_id: string;
  brand_name?: string;
}

@Component({
  selector: 'app-super-admin-dashboard',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, FormsModule],
  templateUrl: './super-admin-dashboard.html',
  styleUrl: './super-admin-dashboard.css'
})
export class SuperAdminDashboardComponent implements OnInit {
  // Forms
  brandForm: FormGroup;
  modelForm: FormGroup;
  sellerForm: FormGroup;

  // Data
  brands: Brand[] = [];
  models: Model[] = [];
  filteredModels: Model[] = [];
  loadingBrands = false;
  loadingModels = false;

  // Active tab
  activeTab: 'brands' | 'models' | 'sellers' = 'brands';

  // Brand filter for models
  selectedBrandFilter: string = '';

  // Submission states
  submittingBrand = false;
  submittingModel = false;
  submittingSeller = false;

  // Profile picture file upload
  @ViewChild('profilePictureInput') profilePictureInput?: ElementRef<HTMLInputElement>;
  profilePictureFile: File | null = null;
  profilePicturePreview: string | null = null;
  isDragOver = false;

  constructor(
    private fb: FormBuilder,
    private superAdminService: SuperAdminService,
    private carsService: CarsService,
    private dashboardService: DashboardService,
    private toastService: ToastService,
    private router: Router
  ) {
    this.brandForm = this.fb.group({
      name: ['', [Validators.required]],
      country: ['', [Validators.required]]
    });

    this.modelForm = this.fb.group({
      name: ['', [Validators.required]],
      brand_id: ['', [Validators.required]]
    });

    this.sellerForm = this.fb.group({
      company_name: ['', [Validators.required]],
      email: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required, Validators.minLength(6)]],
      address: ['', [Validators.required]],
      phone_number: ['', [Validators.required]]
    });
  }

  ngOnInit(): void {
    this.loadBrands();
    this.loadModels();
  }

  loadBrands(): void {
    this.loadingBrands = true;
    this.carsService.getBrands().pipe(
      catchError(error => {
        this.loadingBrands = false;
        return of([]);
      })
    ).subscribe(brands => {
      this.brands = brands as Brand[];
      this.loadingBrands = false;
      // Reload models to update brand names
      if (this.models.length > 0) {
        this.loadModels(this.selectedBrandFilter || undefined);
      }
    });
  }

  loadModels(brandId?: string): void {
    this.loadingModels = true;
    this.dashboardService.getModels(brandId).pipe(
      catchError(error => {
        this.loadingModels = false;
        return of([]);
      })
    ).subscribe(models => {
      // Enrich models with brand names
      const enrichedModels = (models as Model[]).map(model => {
        const brand = this.brands.find(b => b._id === model.brand_id);
        return {
          ...model,
          brand_name: brand?.name || 'Unknown'
        };
      });
      this.models = enrichedModels;
      this.applyBrandFilter();
      this.loadingModels = false;
    });
  }

  applyBrandFilter(): void {
    if (!this.selectedBrandFilter) {
      this.filteredModels = this.models;
    } else {
      this.filteredModels = this.models.filter(model => model.brand_id === this.selectedBrandFilter);
    }
  }

  onBrandFilterChange(): void {
    this.applyBrandFilter();
  }

  setActiveTab(tab: 'brands' | 'models' | 'sellers'): void {
    this.activeTab = tab;
  }

  onSubmitBrand(): void {
    if (this.brandForm.invalid) {
      return;
    }

    this.submittingBrand = true;
    const brandData: BrandCreateRequest = this.brandForm.value;

    this.superAdminService.createBrand(brandData).pipe(
      catchError(error => {
        this.submittingBrand = false;
        const message = error?.error?.detail || 'Failed to create brand';
        this.toastService.error(message);
        return of(null);
      })
    ).subscribe(response => {
      this.submittingBrand = false;
      if (response) {
        this.toastService.success(`Brand "${response.name}" created successfully`);
        this.brandForm.reset();
        this.loadBrands();
      }
    });
  }

  onSubmitModel(): void {
    if (this.modelForm.invalid) {
      return;
    }

    this.submittingModel = true;
    const modelData: ModelCreateRequest = this.modelForm.value;

    this.superAdminService.createModel(modelData).pipe(
      catchError(error => {
        this.submittingModel = false;
        const message = error?.error?.detail || 'Failed to create model';
        this.toastService.error(message);
        return of(null);
      })
    ).subscribe(response => {
      this.submittingModel = false;
      if (response) {
        this.toastService.success(`Model "${response.name}" created successfully`);
        this.modelForm.reset();
        this.loadModels(this.selectedBrandFilter || undefined);
      }
    });
  }

  async onSubmitSeller(): Promise<void> {
    if (this.sellerForm.invalid) {
      return;
    }

    this.submittingSeller = true;

    try {
      const sellerData: SellerCreateRequest = {
        ...this.sellerForm.value,
        profile_picture: this.profilePictureFile ? await this.fileToBase64(this.profilePictureFile) : undefined
      };

      this.superAdminService.createSeller(sellerData).pipe(
        catchError(error => {
          this.submittingSeller = false;
          const message = error?.error?.detail || 'Failed to create seller account';
          this.toastService.error(message);
          return of(null);
        })
      ).subscribe(response => {
        this.submittingSeller = false;
        if (response) {
          this.toastService.success(`Seller account "${response.company_name}" created successfully`);
          this.sellerForm.reset();
          this.removeProfilePicture();
        }
      });
    } catch (error) {
      this.submittingSeller = false;
      this.toastService.error('Failed to process profile picture');
    }
  }

  triggerFileInput(): void {
    this.profilePictureInput?.nativeElement.click();
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      this.handleFile(input.files[0]);
    }
  }

  handleFile(file: File): void {
    // Validate file type
    if (!file.type.startsWith('image/')) {
      this.toastService.error('Please select an image file');
      return;
    }

    // Validate file size (max 5MB)
    if (file.size > 5 * 1024 * 1024) {
      this.toastService.error('Image size must be less than 5MB');
      return;
    }

    this.profilePictureFile = file;

    // Create preview
    const reader = new FileReader();
    reader.onload = (e: any) => {
      this.profilePicturePreview = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver = true;
  }

  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver = false;
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver = false;

    if (event.dataTransfer?.files && event.dataTransfer.files.length > 0) {
      this.handleFile(event.dataTransfer.files[0]);
    }
  }

  removeProfilePicture(): void {
    this.profilePictureFile = null;
    this.profilePicturePreview = null;
    if (this.profilePictureInput) {
      this.profilePictureInput.nativeElement.value = '';
    }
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

  logout(): void {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('super_admin_token');
    }
    this.router.navigate(['/super-admin/login']);
  }
}

