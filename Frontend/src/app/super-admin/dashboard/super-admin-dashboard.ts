import { Component, OnInit, ViewChild, ElementRef, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule, FormsModule } from '@angular/forms';
import { SuperAdminService, BrandCreateRequest, ModelCreateRequest, SellerCreateRequest, Category, CategoryCreateRequest, CategoryUpdateRequest, BrandUpdateRequest, ModelUpdateRequest } from '../../services/super-admin.service';
import { CarsService } from '../../services/cars.service';
import { DashboardService } from '../../services/dashboard.service';
import { ToastService } from '../../services/toast.service';
import { catchError, of, finalize } from 'rxjs';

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
  categoryForm: FormGroup;

  // Data
  brands: Brand[] = [];
  models: Model[] = [];
  categories: Category[] = [];
  filteredModels: Model[] = [];
  loadingBrands = false;
  loadingModels = false;
  loadingCategories = false;

  // Active tab
  activeTab: 'brands' | 'models' | 'sellers' | 'categories' = 'brands';

  // Brand filter for models
  selectedBrandFilter: string = '';

  // Submission states
  submittingBrand = false;
  submittingModel = false;
  submittingSeller = false;
  submittingCategory = false;

  // Edit states
  editingBrandId: string | null = null;
  editingModelId: string | null = null;
  editingCategoryId: string | null = null;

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
    private router: Router,
    private cdr: ChangeDetectorRef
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

    this.categoryForm = this.fb.group({
      name: ['', [Validators.required]],
      description: ['', [Validators.required]]
    });
  }

  ngOnInit(): void {
    this.loadBrands();
    this.loadModels();
    this.loadCategories();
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
      // Mark for check to avoid ExpressionChangedAfterItHasBeenCheckedError
      this.cdr.markForCheck();
    });
  }

  loadCategories(): void {
    this.loadingCategories = true;
    this.superAdminService.getCategories().pipe(
      catchError(error => {
        this.loadingCategories = false;
        return of([]);
      })
    ).subscribe(categories => {
      this.categories = categories;
      this.loadingCategories = false;
    });
  }

  applyBrandFilter(): void {
    if (!this.selectedBrandFilter) {
      this.filteredModels = [...this.models];
    } else {
      this.filteredModels = this.models.filter(model => model.brand_id === this.selectedBrandFilter);
    }
  }

  onBrandFilterChange(): void {
    this.applyBrandFilter();
  }

  setActiveTab(tab: 'brands' | 'models' | 'sellers' | 'categories'): void {
    this.activeTab = tab;
    // Reset edit states when switching tabs
    this.cancelEditBrand();
    this.cancelEditModel();
    this.cancelEditCategory();
  }

  // Brand Management
  startEditBrand(brand: Brand): void {
    this.editingBrandId = brand._id;
    this.brandForm.patchValue({
      name: brand.name,
      country: brand.country
    });
  }

  cancelEditBrand(): void {
    this.editingBrandId = null;
    this.brandForm.reset();
  }

  onSubmitBrand(): void {
    if (this.brandForm.invalid) {
      return;
    }

    this.submittingBrand = true;
    const brandData = this.brandForm.value;

    if (this.editingBrandId) {
      // Update existing brand
      this.superAdminService.updateBrand(this.editingBrandId, brandData).pipe(
        catchError(error => {
          const message = error?.error?.detail || 'Failed to update brand';
          this.toastService.error(message);
          return of(null);
        }),
        finalize(() => this.submittingBrand = false)
      ).subscribe((response: any) => {
        if (response) {
          this.toastService.success(`Brand "${response.name}" updated successfully`);
          this.cancelEditBrand();
          this.loadBrands();
        }
      });
    } else {
      // Create new brand
      this.superAdminService.createBrand(brandData).pipe(
        catchError(error => {
          const message = error?.error?.detail || 'Failed to create brand';
          this.toastService.error(message);
          return of(null);
        }),
        finalize(() => this.submittingBrand = false)
      ).subscribe((response: any) => {
        if (response) {
          this.toastService.success(`Brand "${response.name}" created successfully`);
          this.brandForm.reset();
          this.loadBrands();
        }
      });
    }
  }

  // Model Management
  startEditModel(model: Model): void {
    this.editingModelId = model._id;
    this.modelForm.patchValue({
      name: model.name,
      brand_id: model.brand_id
    });
  }

  cancelEditModel(): void {
    this.editingModelId = null;
    this.modelForm.reset();
  }

  onSubmitModel(): void {
    if (this.modelForm.invalid) {
      return;
    }

    this.submittingModel = true;
    const modelData = this.modelForm.value;

    if (this.editingModelId) {
      // Update existing model
      this.superAdminService.updateModel(this.editingModelId, modelData).pipe(
        catchError(error => {
          const message = error?.error?.detail || 'Failed to update model';
          this.toastService.error(message);
          return of(null);
        }),
        finalize(() => this.submittingModel = false)
      ).subscribe((response: any) => {
        if (response) {
          this.toastService.success(`Model "${response.name}" updated successfully`);
          this.cancelEditModel();
          this.loadModels(this.selectedBrandFilter || undefined);
        }
      });
    } else {
      // Create new model
      this.superAdminService.createModel(modelData).pipe(
        catchError(error => {
          const message = error?.error?.detail || 'Failed to create model';
          this.toastService.error(message);
          return of(null);
        }),
        finalize(() => this.submittingModel = false)
      ).subscribe((response: any) => {
        if (response) {
          this.toastService.success(`Model "${response.name}" created successfully`);
          this.modelForm.reset();
          this.loadModels(this.selectedBrandFilter || undefined);
        }
      });
    }
  }

  // Category Management
  startEditCategory(category: Category): void {
    this.editingCategoryId = category._id;
    this.categoryForm.patchValue({
      name: category.name,
      description: category.description
    });
  }

  cancelEditCategory(): void {
    this.editingCategoryId = null;
    this.categoryForm.reset();
  }

  onSubmitCategory(): void {
    if (this.categoryForm.invalid) {
      return;
    }

    this.submittingCategory = true;
    const categoryData = this.categoryForm.value;

    if (this.editingCategoryId) {
      // Update existing category
      this.superAdminService.updateCategory(this.editingCategoryId, categoryData).pipe(
        catchError(error => {
          const message = error?.error?.detail || 'Failed to update category';
          this.toastService.error(message);
          return of(null);
        }),
        finalize(() => this.submittingCategory = false)
      ).subscribe((response: any) => {
        if (response) {
          this.toastService.success(`Category "${response.name}" updated successfully`);
          this.cancelEditCategory();
          this.loadCategories();
        }
      });
    } else {
      // Create new category
      this.superAdminService.createCategory(categoryData).pipe(
        catchError(error => {
          const message = error?.error?.detail || 'Failed to create category';
          this.toastService.error(message);
          return of(null);
        }),
        finalize(() => this.submittingCategory = false)
      ).subscribe((response: any) => {
        if (response) {
          this.toastService.success(`Category "${response.name}" created successfully`);
          this.categoryForm.reset();
          this.loadCategories();
        }
      });
    }
  }

  deleteCategory(category: Category): void {
    if (!confirm(`Are you sure you want to delete the category "${category.name}"?`)) {
      return;
    }

    this.superAdminService.deleteCategory(category._id).pipe(
      catchError(error => {
        const message = error?.error?.detail || 'Failed to delete category';
        this.toastService.error(message);
        return of(null);
      })
    ).subscribe(response => {
      this.toastService.success(`Category "${category.name}" deleted successfully`);
      this.loadCategories();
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
          const message = error?.error?.detail || 'Failed to create seller account';
          this.toastService.error(message);
          return of(null);
        }),
        finalize(() => this.submittingSeller = false)
      ).subscribe((response: any) => {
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

