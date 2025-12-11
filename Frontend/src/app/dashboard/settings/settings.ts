import { Component, OnInit, signal, ElementRef, ViewChild, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService, PublicUser } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { catchError, finalize, of, firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './settings.html',
  styleUrl: './settings.css'
})
export class SettingsComponent implements OnInit {
  @ViewChild('fileInput') fileInput!: ElementRef<HTMLInputElement>;

  user: PublicUser | null = null;
  loading = signal(false);
  saving = signal(false);
  changingPassword = signal(false);

  // Form fields
  firstName: string = '';
  lastName: string = '';
  companyName: string = '';
  address: string = '';
  phoneNumber: string = '';
  profilePictureFile: File | null = null;
  profilePicturePreview: string | null = null;

  // National ID fields
  nationalIdFrontFile: File | null = null;
  nationalIdFrontPreview: string | null = null;
  nationalIdBackFile: File | null = null;
  nationalIdBackPreview: string | null = null;

  // Password change fields
  currentPassword: string = '';
  newPassword: string = '';
  confirmPassword: string = '';

  // Email is read-only
  email: string = '';

  // File upload state
  isDragOver = false;

  constructor(
    private authService: AuthService,
    private toastService: ToastService,
    private cdr: ChangeDetectorRef
  ) { }

  ngOnInit(): void {
    this.loadUserProfile();
  }

  loadUserProfile(): void {
    this.loading.set(true);
    this.authService.getMe().pipe(
      catchError((error) => {
        this.toastService.error('Failed to load profile data');
        return of(null);
      }),
      finalize(() => {
        this.loading.set(false);
      })
    ).subscribe({
      next: (user) => {
        if (user) {
          this.user = user;
          this.email = user.email;
          this.firstName = user.first_name || '';
          this.lastName = user.last_name || '';
          this.companyName = user.company_name || '';
          this.address = user.address || '';
          this.phoneNumber = user.phone_number || '';

          // Set preview images - always update from user data
          this.profilePicturePreview = this.getImageUrl(user.profile_picture);
          this.nationalIdFrontPreview = this.getImageUrl(user.national_id_front_image);
          this.nationalIdBackPreview = this.getImageUrl(user.national_id_back_image);
        }
      }
    });
  }

  getImageUrl(imagePath: string | null | undefined): string | null {
    if (!imagePath) return null;
    if (imagePath.startsWith('data:') || imagePath.startsWith('http') || imagePath.startsWith('/')) {
      return imagePath;
    }
    return `${environment.apiUrl}/${imagePath}`;
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      this.handleFile(input.files[0]);
    }
  }

  triggerFileInput(): void {
    this.fileInput.nativeElement.click();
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

    if (event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files.length > 0) {
      this.handleFile(event.dataTransfer.files[0]);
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
      this.cdr.detectChanges(); // Force update
    };
    reader.readAsDataURL(file);
  }

  onFrontIdSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      this.handleIdFile(input.files[0], 'front');
    }
  }

  onBackIdSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      this.handleIdFile(input.files[0], 'back');
    }
  }

  handleIdFile(file: File, type: 'front' | 'back'): void {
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

    const reader = new FileReader();
    reader.onload = (e: any) => {
      if (type === 'front') {
        this.nationalIdFrontFile = file;
        this.nationalIdFrontPreview = e.target.result;
      } else {
        this.nationalIdBackFile = file;
        this.nationalIdBackPreview = e.target.result;
      }
      this.cdr.detectChanges(); // Force update
    };
    reader.readAsDataURL(file);
  }

  removeIdImage(type: 'front' | 'back'): void {
    if (type === 'front') {
      this.nationalIdFrontFile = null;
      this.nationalIdFrontPreview = null;
    } else {
      this.nationalIdBackFile = null;
      this.nationalIdBackPreview = null;
    }
  }

  removeProfilePicture(): void {
    this.profilePictureFile = null;
    this.profilePicturePreview = null;
    if (this.fileInput) {
      this.fileInput.nativeElement.value = '';
    }
  }

  async saveProfile(): Promise<void> {
    if (this.saving()) return;

    this.saving.set(true);

    try {
      // Build update payload based on user role
      const updateData: any = {};

      if (this.user?.role === 'customer') {
        if (this.firstName.trim()) updateData.first_name = this.firstName.trim();
        if (this.lastName.trim()) updateData.last_name = this.lastName.trim();
      } else if (this.user?.role === 'seller') {
        if (this.companyName.trim()) updateData.company_name = this.companyName.trim();
      }

      if (this.address.trim()) updateData.address = this.address.trim();
      if (this.phoneNumber.trim()) updateData.phone_number = this.phoneNumber.trim();

      // Handle profile picture
      if (this.profilePictureFile) {
        try {
          const response = await firstValueFrom(this.authService.uploadImage(this.profilePictureFile));
          updateData.profile_picture = response.url;
        } catch (err) {
          console.error('Error uploading profile picture:', err);
          this.toastService.error('Failed to upload profile picture');
          this.saving.set(false);
          return;
        }
      } else if (this.profilePicturePreview === null && this.user?.profile_picture) {
        // If preview was removed, clear the profile picture
        updateData.profile_picture = '';
      }

      // Handle National ID images
      if (this.nationalIdFrontFile) {
        try {
          const response = await firstValueFrom(this.authService.uploadImage(this.nationalIdFrontFile));
          updateData.national_id_front_image = response.url;
        } catch (err) {
          console.error('Error uploading front ID:', err);
          this.toastService.error('Failed to upload front ID image');
          this.saving.set(false);
          return;
        }
      } else if (this.nationalIdFrontPreview === null && this.user?.national_id_front_image) {
        updateData.national_id_front_image = null;
      }

      if (this.nationalIdBackFile) {
        try {
          const response = await firstValueFrom(this.authService.uploadImage(this.nationalIdBackFile));
          updateData.national_id_back_image = response.url;
        } catch (err) {
          console.error('Error uploading back ID:', err);
          this.toastService.error('Failed to upload back ID image');
          this.saving.set(false);
          return;
        }
      } else if (this.nationalIdBackPreview === null && this.user?.national_id_back_image) {
        updateData.national_id_back_image = null;
      }

      this.authService.updateProfile(updateData).pipe(
        catchError((error) => {
          const errorMessage = error?.error?.detail || error?.message || 'Failed to update profile';
          this.toastService.error(errorMessage);
          return of(null);
        }),
        finalize(() => {
          this.saving.set(false);
        })
      ).subscribe({
        next: (updatedUser) => {
          if (updatedUser) {
            this.user = updatedUser;
            this.profilePictureFile = null;
            this.nationalIdFrontFile = null;
            this.nationalIdBackFile = null;

            // Refresh previews from updated user data
            this.profilePicturePreview = this.getImageUrl(updatedUser.profile_picture);
            this.nationalIdFrontPreview = this.getImageUrl(updatedUser.national_id_front_image);
            this.nationalIdBackPreview = this.getImageUrl(updatedUser.national_id_back_image);

            this.toastService.success('Profile updated successfully!');
          }
        }
      });
    } catch (error) {
      this.saving.set(false);
      this.toastService.error('Failed to process profile update');
    }
  }

  changePassword(): void {
    if (this.changingPassword()) return;

    // Validate passwords
    if (!this.currentPassword || !this.newPassword || !this.confirmPassword) {
      this.toastService.error('Please fill in all password fields');
      return;
    }

    if (this.newPassword.length < 6) {
      this.toastService.error('New password must be at least 6 characters long');
      return;
    }

    if (this.newPassword !== this.confirmPassword) {
      this.toastService.error('New passwords do not match');
      return;
    }

    if (this.currentPassword === this.newPassword) {
      this.toastService.error('New password must be different from current password');
      return;
    }

    this.changingPassword.set(true);

    this.authService.changePassword(this.currentPassword, this.newPassword).pipe(
      catchError((error) => {
        const errorMessage = error?.error?.detail || error?.message || 'Failed to change password';
        this.toastService.error(errorMessage);
        return of(null);
      }),
      finalize(() => {
        this.changingPassword.set(false);
      })
    ).subscribe({
      next: (response) => {
        if (response) {
          this.toastService.success('Password changed successfully!');
          // Clear password fields
          this.currentPassword = '';
          this.newPassword = '';
          this.confirmPassword = '';
        }
      }
    });
  }



  isCustomer(): boolean {
    return this.user?.role === 'customer';
  }

  isSeller(): boolean {
    return this.user?.role === 'seller';
  }
}

