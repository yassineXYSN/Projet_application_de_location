import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { AuthService } from '../services/auth.service';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';

interface UpdateProfileData {
    first_name?: string;
    last_name?: string;
    phone_number?: string;
    address?: string;
}

@Component({
    selector: 'app-user-settings',
    standalone: true,
    imports: [CommonModule, FormsModule],
    templateUrl: './user-settings.html',
    styleUrl: './user-settings.css'
})
export class UserSettingsComponent implements OnInit {
    private readonly API_BASE = 'http://localhost:8000';

    // Loading states
    loading = signal(false);
    savingProfile = signal(false);
    savingPassword = signal(false);
    uploadingProfilePic = signal(false);
    uploadingIdFront = signal(false);
    uploadingIdBack = signal(false);

    // Messages
    profileMessage = signal<{ type: 'success' | 'error', text: string } | null>(null);
    passwordMessage = signal<{ type: 'success' | 'error', text: string } | null>(null);
    profilePicMessage = signal<{ type: 'success' | 'error', text: string } | null>(null);
    idPhotosMessage = signal<{ type: 'success' | 'error', text: string } | null>(null);

    // Form data
    profileForm = {
        first_name: '',
        last_name: '',
        phone_number: '',
        address: ''
    };

    passwordForm = {
        current_password: '',
        new_password: '',
        confirm_password: ''
    };

    // Image previews
    profilePicPreview = signal<string | null>(null);
    idFrontPreview = signal<string | null>(null);
    idBackPreview = signal<string | null>(null);

    // File objects
    profilePicFile: File | null = null;
    idFrontFile: File | null = null;
    idBackFile: File | null = null;

    constructor(
        private http: HttpClient,
        public auth: AuthService,
        private router: Router
    ) { }

    ngOnInit() {
        if (!this.auth.isAuthenticated()) {
            this.router.navigate(['/login']);
            return;
        }
        this.loadUserData();
    }

    private getHeaders(): HttpHeaders {
        const token = localStorage.getItem('auth_token');
        return new HttpHeaders({
            'Authorization': `Bearer ${token}`
        });
    }

    private buildImageUrl(imagePath: string | null | undefined): string | null {
        if (!imagePath) return null;
        
        let url: string;
        
        // If already a full URL, use it as-is
        if (imagePath.startsWith('http://') || imagePath.startsWith('https://')) {
            url = imagePath;
        } else {
            // Remove leading slash if present to avoid double slashes
            const cleanPath = imagePath.startsWith('/') ? imagePath.substring(1) : imagePath;
            
            // Ensure API_BASE doesn't end with a slash
            const baseUrl = this.API_BASE.endsWith('/') ? this.API_BASE.slice(0, -1) : this.API_BASE;
            
            url = `${baseUrl}/${cleanPath}`;
        }
        
        // Normalize URL: replace double slashes (except after protocol) with single slash
        // This handles cases like http://localhost:8000//path -> http://localhost:8000/path
        return url.replace(/([^:]\/)\/+/g, '$1');
    }

    loadUserData() {
        this.loading.set(true);
        
        // Fetch full user profile from API to get all fields including images
        this.auth.getMe().subscribe({
            next: (user) => {
                this.profileForm = {
                    first_name: user.first_name || '',
                    last_name: user.last_name || '',
                    phone_number: user.phone_number || '',
                    address: user.address || ''
                };

                // Set image previews with full URLs
                const profilePicUrl = this.buildImageUrl(user.profile_picture);
                if (profilePicUrl) {
                    this.profilePicPreview.set(profilePicUrl);
                }
                
                const idFrontUrl = this.buildImageUrl(user.national_id_front_image);
                if (idFrontUrl) {
                    this.idFrontPreview.set(idFrontUrl);
                }
                
                const idBackUrl = this.buildImageUrl(user.national_id_back_image);
                if (idBackUrl) {
                    this.idBackPreview.set(idBackUrl);
                }
                
                this.loading.set(false);
            },
            error: (err) => {
                console.error('Error loading user data:', err);
                this.loading.set(false);
            }
        });
    }

    async updateProfile() {
        this.savingProfile.set(true);
        this.profileMessage.set(null);

        const updateData: UpdateProfileData = {
            first_name: this.profileForm.first_name || undefined,
            last_name: this.profileForm.last_name || undefined,
            phone_number: this.profileForm.phone_number || undefined,
            address: this.profileForm.address || undefined
        };

        this.http.patch(`${this.API_BASE}/auth/me`, updateData, { headers: this.getHeaders() })
            .subscribe({
                next: () => {
                    this.profileMessage.set({ type: 'success', text: 'Profile updated successfully!' });
                    this.auth.getMe().subscribe();
                    this.savingProfile.set(false);
                    setTimeout(() => this.profileMessage.set(null), 3000);
                },
                error: (err) => {
                    console.error('Error updating profile:', err);
                    this.profileMessage.set({ type: 'error', text: err.error?.detail || 'Failed to update profile' });
                    this.savingProfile.set(false);
                }
            });
    }

    async updatePassword() {
        if (this.passwordForm.new_password !== this.passwordForm.confirm_password) {
            this.passwordMessage.set({ type: 'error', text: 'Passwords do not match!' });
            return;
        }

        if (this.passwordForm.new_password.length < 6) {
            this.passwordMessage.set({ type: 'error', text: 'Password must be at least 6 characters!' });
            return;
        }

        this.savingPassword.set(true);
        this.passwordMessage.set(null);

        const passwordData = {
            current_password: this.passwordForm.current_password,
            new_password: this.passwordForm.new_password
        };

        this.http.post(`${this.API_BASE}/auth/change-password`, passwordData, { headers: this.getHeaders() })
            .subscribe({
                next: () => {
                    this.passwordMessage.set({ type: 'success', text: 'Password updated successfully!' });
                    this.passwordForm = { current_password: '', new_password: '', confirm_password: '' };
                    this.savingPassword.set(false);
                    setTimeout(() => this.passwordMessage.set(null), 3000);
                },
                error: (err) => {
                    console.error('Error updating password:', err);
                    this.passwordMessage.set({ type: 'error', text: err.error?.detail || 'Failed to update password' });
                    this.savingPassword.set(false);
                }
            });
    }

    onProfilePicSelected(event: Event) {
        const input = event.target as HTMLInputElement;
        if (input.files && input.files[0]) {
            const file = input.files[0];

            if (!file.type.match('image/(jpeg|jpg|png|webp)')) {
                this.profilePicMessage.set({ type: 'error', text: 'Please select a valid image file (JPG, PNG, or WEBP)' });
                return;
            }

            if (file.size > 5 * 1024 * 1024) {
                this.profilePicMessage.set({ type: 'error', text: 'Image size must be less than 5MB' });
                return;
            }

            this.profilePicFile = file;

            const reader = new FileReader();
            reader.onload = (e) => {
                this.profilePicPreview.set(e.target?.result as string);
            };
            reader.readAsDataURL(file);
        }
    }

    onIdFrontSelected(event: Event) {
        const input = event.target as HTMLInputElement;
        if (input.files && input.files[0]) {
            const file = input.files[0];

            if (!file.type.match('image/(jpeg|jpg|png|webp)')) {
                this.idPhotosMessage.set({ type: 'error', text: 'Please select a valid image file (JPG, PNG, or WEBP)' });
                return;
            }

            if (file.size > 5 * 1024 * 1024) {
                this.idPhotosMessage.set({ type: 'error', text: 'Image size must be less than 5MB' });
                return;
            }

            this.idFrontFile = file;

            const reader = new FileReader();
            reader.onload = (e) => {
                this.idFrontPreview.set(e.target?.result as string);
            };
            reader.readAsDataURL(file);
        }
    }

    onIdBackSelected(event: Event) {
        const input = event.target as HTMLInputElement;
        if (input.files && input.files[0]) {
            const file = input.files[0];

            if (!file.type.match('image/(jpeg|jpg|png|webp)')) {
                this.idPhotosMessage.set({ type: 'error', text: 'Please select a valid image file (JPG, PNG, or WEBP)' });
                return;
            }

            if (file.size > 5 * 1024 * 1024) {
                this.idPhotosMessage.set({ type: 'error', text: 'Image size must be less than 5MB' });
                return;
            }

            this.idBackFile = file;

            const reader = new FileReader();
            reader.onload = (e) => {
                this.idBackPreview.set(e.target?.result as string);
            };
            reader.readAsDataURL(file);
        }
    }

    async uploadProfilePicture() {
        if (!this.profilePicFile) {
            this.profilePicMessage.set({ type: 'error', text: 'Please select an image first' });
            return;
        }

        this.uploadingProfilePic.set(true);
        this.profilePicMessage.set(null);

        try {
            // Upload the image file first
            const response = await firstValueFrom(this.auth.uploadImage(this.profilePicFile));
            
            // Then update the profile with the URL
            const updatedUser = await firstValueFrom(this.auth.updateProfile({
                profile_picture: response.url
            }));

            // Update preview with the new URL
            const profilePicUrl = this.buildImageUrl(updatedUser.profile_picture);
            if (profilePicUrl) {
                this.profilePicPreview.set(profilePicUrl);
            }

            this.profilePicMessage.set({ type: 'success', text: 'Profile picture updated successfully!' });
            this.profilePicFile = null;
            setTimeout(() => this.profilePicMessage.set(null), 3000);
        } catch (err: any) {
            console.error('Error uploading profile picture:', err);
            this.profilePicMessage.set({ type: 'error', text: err.error?.detail || 'Failed to upload image' });
        } finally {
            this.uploadingProfilePic.set(false);
        }
    }

    async uploadIdPhotos() {
        if (!this.idFrontFile && !this.idBackFile) {
            this.idPhotosMessage.set({ type: 'error', text: 'Please select at least one ID photo' });
            return;
        }

        this.uploadingIdFront.set(!!this.idFrontFile);
        this.uploadingIdBack.set(!!this.idBackFile);
        this.idPhotosMessage.set(null);

        try {
            const updateData: any = {};

            // Upload front ID image if provided
            if (this.idFrontFile) {
                try {
                    const response = await firstValueFrom(this.auth.uploadImage(this.idFrontFile));
                    updateData.national_id_front_image = response.url;
                } catch (err) {
                    console.error('Error uploading front ID:', err);
                    this.idPhotosMessage.set({ type: 'error', text: 'Failed to upload front ID image' });
                    this.uploadingIdFront.set(false);
                    this.uploadingIdBack.set(false);
                    return;
                }
            }

            // Upload back ID image if provided
            if (this.idBackFile) {
                try {
                    const response = await firstValueFrom(this.auth.uploadImage(this.idBackFile));
                    updateData.national_id_back_image = response.url;
                } catch (err) {
                    console.error('Error uploading back ID:', err);
                    this.idPhotosMessage.set({ type: 'error', text: 'Failed to upload back ID image' });
                    this.uploadingIdFront.set(false);
                    this.uploadingIdBack.set(false);
                    return;
                }
            }

            // Update profile with the uploaded image URLs
            const updatedUser = await firstValueFrom(this.auth.updateProfile(updateData));

            // Update previews with the new URLs
            const idFrontUrl = this.buildImageUrl(updatedUser.national_id_front_image);
            if (idFrontUrl) {
                this.idFrontPreview.set(idFrontUrl);
            }
            
            const idBackUrl = this.buildImageUrl(updatedUser.national_id_back_image);
            if (idBackUrl) {
                this.idBackPreview.set(idBackUrl);
            }

            this.idPhotosMessage.set({ type: 'success', text: 'ID photos updated successfully!' });
            this.idFrontFile = null;
            this.idBackFile = null;
            setTimeout(() => this.idPhotosMessage.set(null), 3000);
        } catch (err: any) {
            console.error('Error uploading ID photos:', err);
            this.idPhotosMessage.set({ type: 'error', text: err.error?.detail || 'Failed to upload images' });
        } finally {
            this.uploadingIdFront.set(false);
            this.uploadingIdBack.set(false);
        }
    }

    getUserInitials(): string {
        const user = this.auth.user() as any;
        if (!user) return 'U';
        const firstName = user.first_name || '';
        const lastName = user.last_name || '';
        if (firstName && lastName) {
            return (firstName[0] + lastName[0]).toUpperCase();
        }
        return (firstName[0] || user.email[0] || 'U').toUpperCase();
    }
}
