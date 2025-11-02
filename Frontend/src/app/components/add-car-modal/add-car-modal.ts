import { Component, EventEmitter, Input, Output, signal, SimpleChanges, OnChanges, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DashboardService } from '../../services/dashboard.service';
import { ToastService } from '../../services/toast.service';
import { catchError, of } from 'rxjs';

@Component({
  selector: 'app-add-car-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './add-car-modal.html',
  styleUrl: './add-car-modal.css'
})
export class AddCarModalComponent implements OnChanges, OnInit {
  @Input({ required: true }) isOpen!: ReturnType<typeof signal<boolean>>;
  @Output() close = new EventEmitter<void>();
  @Output() submit = new EventEmitter<any>();

  submittingCar = signal(false);
  selectedImages = signal<File[]>([]);
  imagePreviews = signal<string[]>([]);
  isDragOver = false;
  showUploadArea = signal(true);
  
  // Data loaded from API
  brands = signal<{ _id: string; name: string; country: string }[]>([]);
  categories = signal<{ _id: string; name: string; description: string }[]>([]);
  allModels = signal<{ _id: string; name: string; brand_id: string }[]>([]);
  filteredModels = signal<{ _id: string; name: string; brand_id: string }[]>([]);
  
  loadingData = signal(false);
  
  carForm: any = {
    brand: '',
    model: '',
    year: new Date().getFullYear(),
    color: '',
    fuel_type: '',
    transmission: '',
    price_per_day: 0,
    purchase_price: null,
    horsepower: null,
    torque: null,
    fuel_consumption: null,
    category_id: '',
    is_available: true,
    pictures: []
  };

  constructor(
    private dashboardService: DashboardService,
    private toastService: ToastService
  ) {}
  
  ngOnInit(): void {
    // Load brands, categories, and models from API
    this.loadData();
  }
  
  loadData(): void {
    this.loadingData.set(true);
    
    // Load categories
    this.dashboardService.getCategories().pipe(
      catchError((error) => {
        console.error('[AddCarModal] Error loading categories:', error);
        return of([]);
      })
    ).subscribe({
      next: (categories) => {
        console.log('[AddCarModal] Loaded categories (raw from API):', categories);
        
        // Ensure _id is a string for all categories
        const normalizedCategories = categories.map((c: any) => {
          // Try multiple possible field names
          let categoryId = '';
          if (c._id) {
            categoryId = String(c._id);
          } else if (c.id) {
            categoryId = String(c.id);
          } else if (c['_id']) {
            categoryId = String(c['_id']);
          }
          
          console.log('[AddCarModal] Category:', c.name, 'all fields:', Object.keys(c), '_id value:', c._id, 'normalized _id:', categoryId);
          
          if (!categoryId || categoryId === '') {
            console.warn('[AddCarModal] WARNING: Category', c.name, 'has no _id!');
          }
          
          return {
            name: c.name,
            description: c.description,
            _id: categoryId
          };
        }).filter(c => c._id && c._id !== ''); // Filter out categories without IDs
        
        console.log('[AddCarModal] Normalized categories:', normalizedCategories);
        this.categories.set(normalizedCategories);
      }
    });
    
    // Load brands
    this.dashboardService.getBrands().pipe(
      catchError((error) => {
        console.error('[AddCarModal] Error loading brands:', error);
        return of([]);
      })
    ).subscribe({
      next: (brands) => {
        console.log('[AddCarModal] Loaded brands (raw from API):', brands);
        console.log('[AddCarModal] First brand structure:', brands.length > 0 ? brands[0] : 'No brands');
        console.log('[AddCarModal] First brand keys:', brands.length > 0 ? Object.keys(brands[0]) : 'No brands');
        
        // Ensure _id is a string for all brands
        const normalizedBrands = brands.map((b: any) => {
          // Try multiple possible field names
          let brandId = '';
          if (b._id) {
            brandId = String(b._id);
          } else if (b.id) {
            brandId = String(b.id);
          } else if (b['_id']) {
            brandId = String(b['_id']);
          }
          
          console.log('[AddCarModal] Brand:', b.name, 'all fields:', Object.keys(b), '_id value:', b._id, 'normalized _id:', brandId);
          
          if (!brandId || brandId === '') {
            console.warn('[AddCarModal] WARNING: Brand', b.name, 'has no _id!');
          }
          
          return {
            name: b.name,
            country: b.country,
            _id: brandId
          };
        }).filter(b => b._id && b._id !== ''); // Filter out brands without IDs
        
        console.log('[AddCarModal] Normalized brands:', normalizedBrands);
        this.brands.set(normalizedBrands);
      }
    });
    
    // Load all models
    this.dashboardService.getModels().pipe(
      catchError((error) => {
        console.error('[AddCarModal] Error loading models:', error);
        return of([]);
      })
    ).subscribe({
      next: (models) => {
        console.log('[AddCarModal] Loaded models:', models);
        // Ensure brand_id is a string for all models
        const normalizedModels = models.map(m => ({
          ...m,
          brand_id: String(m.brand_id || '')
        }));
        this.allModels.set(normalizedModels);
        this.loadingData.set(false);
        
        // If a brand is already selected, filter models immediately
        if (this.carForm.brand) {
          this.onBrandChange();
        }
      }
    });
  }
  
  onBrandChange(): void {
    // Debug logging
    console.log('[AddCarModal] onBrandChange called');
    console.log('[AddCarModal] carForm.brand value:', this.carForm.brand);
    console.log('[AddCarModal] carForm object:', this.carForm);
    console.log('[AddCarModal] Available brands:', this.brands());
    
    // Filter models based on selected brand
    const selectedBrand = this.carForm.brand;
    if (selectedBrand) {
      const selectedBrandId = String(selectedBrand);
      console.log('[AddCarModal] Brand changed to:', selectedBrandId);
      console.log('[AddCarModal] All models:', this.allModels());
      
      // Filter models where brand_id matches the selected brand _id
      const filtered = this.allModels().filter(m => {
        const modelBrandId = String(m.brand_id || '');
        const matches = modelBrandId === selectedBrandId;
        console.log(`[AddCarModal] Checking model "${m.name}": brand_id="${modelBrandId}" vs selected="${selectedBrandId}" => ${matches}`);
        return matches;
      });
      
      console.log('[AddCarModal] Filtered models count:', filtered.length);
      console.log('[AddCarModal] Filtered models:', filtered);
      this.filteredModels.set(filtered);
      
      // Reset model if it doesn't belong to selected brand
      if (this.carForm.model && !filtered.find(m => m._id === this.carForm.model)) {
        this.carForm.model = '';
      }
    } else {
      console.log('[AddCarModal] No brand selected');
      this.filteredModels.set([]);
      this.carForm.model = '';
    }
  }
  
  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      const newFiles = Array.from(input.files);
      
      // Filter only image files
      const imageFiles = newFiles.filter(file => file.type.startsWith('image/'));
      
      if (imageFiles.length === 0) {
        this.toastService.error('Please select image files only.');
        return;
      }
      
      // Add new files to the array
      this.selectedImages.set([...this.selectedImages(), ...imageFiles]);
      
      // Update form immediately
      this.carForm.pictures = this.selectedImages();
      
      // Generate previews for all new files
      const previewPromises = imageFiles.map(file => {
        return new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = (e: any) => {
            resolve(e.target.result);
          };
          reader.onerror = () => {
            resolve(''); // Return empty string on error
          };
          reader.readAsDataURL(file);
        });
      });
      
      // Wait for all previews to load, then update array all at once
      Promise.all(previewPromises).then(previews => {
        // Filter out empty strings (errors)
        const validPreviews = previews.filter(p => p !== '');
        this.imagePreviews.set([...this.imagePreviews(), ...validPreviews]);
        
        // Hide upload area after successful upload
        if (this.imagePreviews().length > 0) {
          this.showUploadArea.set(false);
        }
        
        // Reset file input to allow selecting same files again
        if (input) {
          input.value = '';
        }
      });
    }
  }
  
  removeImage(index: number): void {
    const currentImages = [...this.selectedImages()];
    const currentPreviews = [...this.imagePreviews()];
    currentImages.splice(index, 1);
    currentPreviews.splice(index, 1);
    this.selectedImages.set(currentImages);
    this.imagePreviews.set(currentPreviews);
    this.carForm.pictures = this.selectedImages();
    
    // Show upload area again if all images are removed
    if (this.imagePreviews().length === 0) {
      this.showUploadArea.set(true);
    }
  }
  
  triggerFileInput(): void {
    // Show upload area first if it's hidden
    if (!this.showUploadArea()) {
      this.showUploadArea.set(true);
      // Small delay to ensure the area is visible
      setTimeout(() => {
        const fileInput = document.getElementById('car-images-input') as HTMLInputElement;
        if (fileInput) {
          fileInput.click();
        }
      }, 100);
    } else {
      const fileInput = document.getElementById('car-images-input') as HTMLInputElement;
      if (fileInput) {
        fileInput.click();
      }
    }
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
    
    if (event.dataTransfer && event.dataTransfer.files) {
      const files = Array.from(event.dataTransfer.files);
      const imageFiles = files.filter(file => file.type.startsWith('image/'));
      
      if (imageFiles.length === 0) {
        this.toastService.error('Please drop image files only.');
        return;
      }
      
      // Add new files to the array
      this.selectedImages.set([...this.selectedImages(), ...imageFiles]);
      
      // Update form immediately
      this.carForm.pictures = this.selectedImages();
      
      // Generate previews for all new files
      const previewPromises = imageFiles.map(file => {
        return new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = (e: any) => {
            resolve(e.target.result);
          };
          reader.onerror = () => {
            resolve(''); // Return empty string on error
          };
          reader.readAsDataURL(file);
        });
      });
      
      // Wait for all previews to load, then update array all at once
      Promise.all(previewPromises).then(previews => {
        // Filter out empty strings (errors)
        const validPreviews = previews.filter(p => p !== '');
        this.imagePreviews.set([...this.imagePreviews(), ...validPreviews]);
        
        // Hide upload area after successful upload
        if (this.imagePreviews().length > 0) {
          this.showUploadArea.set(false);
        }
      });
    }
  }

  /**
   * Get maximum year for car input (current year + 1)
   */
  getMaxYear(): number {
    return new Date().getFullYear() + 1;
  }
  
  /**
   * Get file name from File object
   */
  getFileName(file: File): string {
    if (!file) return 'Unknown';
    return file.name.length > 25 ? file.name.substring(0, 22) + '...' : file.name;
  }
  
  /**
   * Format file size for display
   */
  formatFileSize(file: File): string {
    if (!file) return '';
    const bytes = file.size;
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
  }
  
  /**
   * View full size image (can be enhanced with a modal viewer)
   */
  viewFullImage(imageSrc: string): void {
    // Open image in new tab/window
    window.open(imageSrc, '_blank');
  }

  /**
   * Close modal
   */
  closeModal(): void {
    this.resetForm();
    this.close.emit();
  }

  /**
   * Handle overlay click
   */
  onOverlayClick(): void {
    this.closeModal();
  }

  /**
   * Stop propagation on modal content click
   */
  onModalClick(event: Event): void {
    event.stopPropagation();
  }

  /**
   * Submit form
   */
  async onSubmit(event?: Event): Promise<void> {
    // Prevent form default submission and double submission
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    
    if (this.submittingCar()) {
      console.log('[AddCarModal] Submission already in progress, ignoring duplicate submission');
      return;
    }
    
    this.submittingCar.set(true);

    // Convert image files to base64 strings
    const pictures: string[] = [];
    
    if (this.selectedImages().length > 0) {
      const imagePromises = this.selectedImages().map(file => {
        return new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = (e: any) => {
            resolve(e.target.result as string); // Base64 data URL
          };
          reader.onerror = () => {
            reject(new Error(`Failed to read file: ${file.name}`));
          };
          reader.readAsDataURL(file);
        });
      });
      
      try {
        const base64Images = await Promise.all(imagePromises);
        pictures.push(...base64Images);
      } catch (error) {
        console.error('[AddCarModal] Error converting images to base64:', error);
        this.toastService.error('Error processing images. Please try again.');
        this.submittingCar.set(false);
        return;
      }
    }
    
    // Validate required fields
    if (!this.carForm.brand || !this.carForm.model || !this.carForm.category_id) {
      this.toastService.error('Please fill in all required fields (Brand, Model, Category).');
      this.submittingCar.set(false);
      return;
    }
    
    // Validate category_id is not "undefined" or empty
    if (!this.carForm.category_id || this.carForm.category_id === 'undefined' || this.carForm.category_id === '') {
      this.toastService.error('Please select a category.');
      this.submittingCar.set(false);
      return;
    }
    
    // Get model name from filtered models if model is an ID, otherwise use as-is
    let modelName = this.carForm.model;
    const selectedModel = this.filteredModels().find(m => m._id === this.carForm.model);
    if (selectedModel) {
      modelName = selectedModel.name;
    }
    
    // Prepare car data with all required fields
    // is_available defaults to true (removed from form, always true)
    const carData: any = {
      brand: this.carForm.brand,
      model: modelName, // Send model name as string
      year: Number(this.carForm.year),
      color: this.carForm.color,
      fuel_type: this.carForm.fuel_type,
      transmission: this.carForm.transmission,
      price_per_day: Number(this.carForm.price_per_day),
      category_id: this.carForm.category_id, // Ensure this is a valid string ID
      is_available: true, // Always default to true
      pictures: pictures
    };
    
    // Debug: Log form values before submission
    console.log('[AddCarModal] Form values:', {
      brand: this.carForm.brand,
      model: this.carForm.model,
      category_id: this.carForm.category_id,
      category_id_type: typeof this.carForm.category_id,
      available_categories: this.categories(),
      selected_category: this.categories().find(c => c._id === this.carForm.category_id)
    });

    // Add optional fields if provided (use !== null and !== undefined to allow 0 values)
    if (this.carForm.horsepower !== null && this.carForm.horsepower !== undefined && this.carForm.horsepower !== '') {
      carData.horsepower = Number(this.carForm.horsepower);
    }
    if (this.carForm.torque !== null && this.carForm.torque !== undefined && this.carForm.torque !== '') {
      carData.torque = Number(this.carForm.torque);
    }
    if (this.carForm.fuel_consumption !== null && this.carForm.fuel_consumption !== undefined && this.carForm.fuel_consumption !== '') {
      carData.fuel_consumption = Number(this.carForm.fuel_consumption);
    }
    if (this.carForm.purchase_price !== null && this.carForm.purchase_price !== undefined && this.carForm.purchase_price !== '') {
      carData.purchase_price = Number(this.carForm.purchase_price);
    }
    
    // Log car data for debugging
    console.log('[AddCarModal] Submitting car data:', carData);

    this.submit.emit(carData);
    // Don't reset submittingCar here - let parent handle success/failure
  }

  /**
   * Reset form to initial state
   */
  resetForm(): void {
    this.carForm = {
      brand: '',
      model: '',
      year: new Date().getFullYear(),
      color: '',
      fuel_type: '',
      transmission: '',
      price_per_day: 0,
      purchase_price: null,
      horsepower: null,
      torque: null,
      fuel_consumption: null,
      category_id: '',
      is_available: true,
      pictures: []
    };
    this.selectedImages.set([]);
    this.imagePreviews.set([]);
    this.filteredModels.set([]);
    this.showUploadArea.set(true);
    this.submittingCar.set(false);
  }

  /**
   * Initialize form when modal opens
   */
  ngOnChanges(changes: SimpleChanges): void {
    if (changes['isOpen'] && this.isOpen()) {
      this.resetForm();
    }
  }
  
  /**
   * Reset submitting state (called by parent after submission completes)
   */
  resetSubmitting(): void {
    this.submittingCar.set(false);
  }
}

