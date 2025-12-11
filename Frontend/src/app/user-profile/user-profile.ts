import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { AuthService } from '../services/auth.service';
import { Router, RouterLink } from '@angular/router';
import { environment } from '../../environments/environment';

interface Car {
    _id: string;
    brand: string;
    model: string;
    year: number;
    color: string;
    pictures?: string[];
    price_per_day: number;
}

interface Reservation {
    _id: string;
    car_id: string;
    car: Car;
    start_date: string;
    end_date: string;
    pickup_location: string;
    dropoff_location: string;
    status: string;
    total_price: number;
    created_at: string;
}

interface Statistics {
    total_reservations: number;
    total_spent: number;
    current_reservations_count: number;
    past_reservations_count: number;
    status_counts: {
        pending: number;
        confirmed: number;
        completed: number;
        canceled: number;
    };
}

interface ProfileData {
    _id: string;
    email: string;
    first_name: string;
    last_name: string;
    phone_number: string;
    address: string;
    profile_picture?: string;
    role: string;
}

interface ProfileResponse {
    profile: ProfileData;
    statistics: Statistics;
    current_reservations: Reservation[];
    past_reservations: Reservation[];
}

@Component({
    selector: 'app-user-profile',
    standalone: true,
    imports: [CommonModule, RouterLink],
    templateUrl: './user-profile.html',
    styleUrl: './user-profile.css'
})
export class UserProfileComponent implements OnInit {
    private readonly API_BASE = environment.apiUrl;

    loading = signal(true);
    error = signal<string | null>(null);
    profileData = signal<ProfileData | null>(null);
    statistics = signal<Statistics | null>(null);
    currentReservations = signal<Reservation[]>([]);
    pastReservations = signal<Reservation[]>([]);

    constructor(
        private http: HttpClient,
        public auth: AuthService,
        private router: Router
    ) { }

    ngOnInit() {
        // Check if user is authenticated and is a customer
        if (!this.auth.isAuthenticated()) {
            this.router.navigate(['/login']);
            return;
        }

        const user = this.auth.user();
        if (user?.role !== 'customer') {
            this.router.navigate(['/']);
            return;
        }

        this.loadProfileData();
    }

    private getHeaders(): HttpHeaders {
        const token = localStorage.getItem('auth_token');
        return new HttpHeaders({
            'Authorization': `Bearer ${token}`
        });
    }

    loadProfileData() {
        this.loading.set(true);
        this.error.set(null);

        this.http.get<ProfileResponse>(`${this.API_BASE}/auth/profile`, { headers: this.getHeaders() })
            .subscribe({
                next: (data) => {
                    this.profileData.set(data.profile);
                    this.statistics.set(data.statistics);
                    this.currentReservations.set(data.current_reservations);
                    this.pastReservations.set(data.past_reservations);
                    this.loading.set(false);
                },
                error: (err) => {
                    console.error('Error loading profile data:', err);
                    this.error.set('Failed to load profile data. Please try again later.');
                    this.loading.set(false);
                }
            });
    }

    getUserInitials(): string {
        const profile = this.profileData();
        if (!profile) return 'U';
        const firstName = profile.first_name || '';
        const lastName = profile.last_name || '';
        if (firstName && lastName) {
            return (firstName[0] + lastName[0]).toUpperCase();
        }
        return (firstName[0] || profile.email[0] || 'U').toUpperCase();
    }

    getFullName(): string {
        const profile = this.profileData();
        if (!profile) return '';
        return `${profile.first_name || ''} ${profile.last_name || ''}`.trim() || profile.email;
    }

    formatDate(dateStr: string): string {
        const date = new Date(dateStr);
        return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
    }

    formatCurrency(amount: number): string {
        return `${amount.toLocaleString('fr-TN')} TND`;
    }

    getStatusClass(status: string): string {
        switch (status) {
            case 'confirmed': return 'status-confirmed';
            case 'pending': return 'status-pending';
            case 'completed': return 'status-completed';
            case 'canceled': return 'status-canceled';
            default: return '';
        }
    }

    getStatusIcon(status: string): string {
        switch (status) {
            case 'confirmed': return '✓';
            case 'pending': return '⏳';
            case 'completed': return '✔';
            case 'canceled': return '✗';
            default: return '';
        }
    }

    getCarImage(car: Car): string {
        if (car.pictures && car.pictures.length > 0) {
            return car.pictures[0];
        }
        return '/assets/default-car.png';
    }
}
