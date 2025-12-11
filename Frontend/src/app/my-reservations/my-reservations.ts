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

interface ProfileResponse {
    profile: any;
    statistics: {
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
    };
    current_reservations: Reservation[];
    past_reservations: Reservation[];
}

@Component({
    selector: 'app-my-reservations',
    standalone: true,
    imports: [CommonModule, RouterLink],
    templateUrl: './my-reservations.html',
    styleUrl: './my-reservations.css'
})
export class MyReservationsComponent implements OnInit {
    private readonly API_BASE = environment.apiUrl;

    loading = signal(true);
    error = signal<string | null>(null);
    statistics = signal<ProfileResponse['statistics'] | null>(null);
    currentReservations = signal<Reservation[]>([]);
    pastReservations = signal<Reservation[]>([]);

    // Filter and view state
    activeTab = signal<'current' | 'past'>('current');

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

        const user = this.auth.user();
        if (user?.role !== 'customer') {
            this.router.navigate(['/']);
            return;
        }

        this.loadReservations();
    }

    private getHeaders(): HttpHeaders {
        const token = localStorage.getItem('auth_token');
        return new HttpHeaders({
            'Authorization': `Bearer ${token}`
        });
    }

    loadReservations() {
        this.loading.set(true);
        this.error.set(null);

        this.http.get<ProfileResponse>(`${this.API_BASE}/auth/profile`, { headers: this.getHeaders() })
            .subscribe({
                next: (data) => {
                    this.statistics.set(data.statistics);
                    this.currentReservations.set(data.current_reservations || []);
                    this.pastReservations.set(data.past_reservations || []);
                    this.loading.set(false);
                },
                error: (err) => {
                    console.error('Error loading reservations:', err);
                    this.error.set(err.error?.detail || 'Failed to load reservations');
                    this.loading.set(false);
                }
            });
    }

    formatDate(dateString: string): string {
        const date = new Date(dateString);
        return date.toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'short',
            day: 'numeric'
        });
    }

    formatCurrency(amount: number): string {
        // Use a more compact format for display
        return new Intl.NumberFormat('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        }).format(amount) + ' TND';
    }

    getCarImage(car: Car): string {
        if (car.pictures && car.pictures.length > 0) {
            const firstPic = car.pictures[0];

            // Handle base64 images (data:image/)
            if (firstPic.startsWith('data:image/')) {
                return firstPic;
            }

            // Handle full URLs
            if (firstPic.startsWith('http://') || firstPic.startsWith('https://')) {
                // Normalize URL to remove double slashes
                return firstPic.replace(/([^:]\/)\/+/g, '$1');
            }

            // Handle relative paths starting with /
            if (firstPic.startsWith('/')) {
                return firstPic;
            }

            // Handle relative paths without leading slash
            const baseUrl = this.API_BASE.endsWith('/') ? this.API_BASE.slice(0, -1) : this.API_BASE;
            return `${baseUrl}/${firstPic}`;
        }
        return '/aboutus/CarFleet.jpg';
    }

    getStatusClass(status: string): string {
        const statusMap: { [key: string]: string } = {
            'pending': 'status-pending',
            'confirmed': 'status-confirmed',
            'completed': 'status-completed',
            'canceled': 'status-canceled'
        };
        return statusMap[status.toLowerCase()] || 'status-default';
    }

    getStatusIcon(status: string): string {
        const iconMap: { [key: string]: string } = {
            'pending': 'fa-clock',
            'confirmed': 'fa-check-circle',
            'completed': 'fa-check-double',
            'canceled': 'fa-times-circle'
        };
        return iconMap[status.toLowerCase()] || 'fa-info-circle';
    }

    calculateDays(startDate: string, endDate: string): number {
        const start = new Date(startDate);
        const end = new Date(endDate);
        const diffTime = Math.abs(end.getTime() - start.getTime());
        return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    }

    viewCar(carId: string) {
        this.router.navigate(['/car-detail', carId]);
    }

    setActiveTab(tab: 'current' | 'past') {
        this.activeTab.set(tab);
    }

    getVisibleReservations(): Reservation[] {
        return this.activeTab() === 'current'
            ? this.currentReservations()
            : this.pastReservations();
    }

    trackByReservationId(index: number, reservation: Reservation): string {
        return reservation._id;
    }
}

