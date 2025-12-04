import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { AuthService } from '../services/auth.service';
import { Router } from '@angular/router';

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

    loadUserData() {
        this.loading.set(true);
        const user = this.auth.user() as any;

        if (user) {
            this.profileForm = {
                first_name: user.first_name || '',
                last_name: user.last_name || '',
                phone_number: user.phone_number || '',
                address: user.address || ''
            };

            // Set image previews with full URLs
            if (user.profile_picture) {
                // Check if it's already a full URL or a relative path
                const profilePicUrl = user.profile_picture.startsWith('http')
                    ? user.profile_picture
                    : `${this.API_BASE}${user.profile_picture}`;
                this.profilePicPreview.set(profilePicUrl);
            }
            if (user.national_id_front_image) {
                const idFrontUrl = user.national_id_front_image.startsWith('http')
                    ? user.national_id_front_image
                    : `${this.API_BASE}${user.national_id_front_image}`;
                this.idFrontPreview.set(idFrontUrl);
            }
            if (user.national_id_back_image) {
                const idBackUrl = user.national_id_back_image.startsWith('http')
                    ? user.national_id_back_image
                    : `${this.API_BASE}${user.national_id_back_image}`;
                this.idBackPreview.set(idBackUrl);
            }
        }

        this.loading.set(false);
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

        const formData = new FormData();
        formData.append('profile_picture', this.profilePicFile);

        this.http.patch(`${this.API_BASE}/auth/me`, formData, { headers: this.getHeaders() })
            .subscribe({
                next: () => {
                    this.profilePicMessage.set({ type: 'success', text: 'Profile picture updated successfully!' });
                    this.auth.getMe().subscribe();
                    this.uploadingProfilePic.set(false);
                    this.profilePicFile = null;
                    setTimeout(() => this.profilePicMessage.set(null), 3000);
                },
                error: (err) => {
                    console.error('Error uploading profile picture:', err);
                    this.profilePicMessage.set({ type: 'error', text: err.error?.detail || 'Failed to upload image' });
                    this.uploadingProfilePic.set(false);
                }
            });
    }

    async uploadIdPhotos() {
        if (!this.idFrontFile && !this.idBackFile) {
            this.idPhotosMessage.set({ type: 'error', text: 'Please select at least one ID photo' });
            return;
        }

        this.uploadingIdFront.set(!!this.idFrontFile);
        this.uploadingIdBack.set(!!this.idBackFile);
        this.idPhotosMessage.set(null);

        const formData = new FormData();
        if (this.idFrontFile) {
            formData.append('national_id_front_image', this.idFrontFile);
        }
        if (this.idBackFile) {
            formData.append('national_id_back_image', this.idBackFile);
        }

        this.http.patch(`${this.API_BASE}/auth/me`, formData, { headers: this.getHeaders() })
            .subscribe({
                next: () => {
                    this.idPhotosMessage.set({ type: 'success', text: 'ID photos updated successfully!' });
                    this.auth.getMe().subscribe();
                    this.uploadingIdFront.set(false);
                    this.uploadingIdBack.set(false);
                    this.idFrontFile = null;
                    this.idBackFile = null;
                    setTimeout(() => this.idPhotosMessage.set(null), 3000);
                },
                error: (err) => {
                    console.error('Error uploading ID photos:', err);
                    this.idPhotosMessage.set({ type: 'error', text: err.error?.detail || 'Failed to upload images' });
                    this.uploadingIdFront.set(false);
                    this.uploadingIdBack.set(false);
                }
            });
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
