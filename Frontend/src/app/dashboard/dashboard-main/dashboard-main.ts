import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { DashboardStats, Reservation } from '../../services/dashboard.service';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-dashboard-main',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './dashboard-main.html',
  styleUrl: './dashboard-main.css'
})
export class DashboardMainComponent {
  @Input() stats: DashboardStats = {
    total_cars: 0,
    available_cars: 0,
    reserved_cars: 0,
    active_reservations: 0,
    total_income: 0
  };
  @Input() reservations: Reservation[] = [];
  @Input() reservationsLoading = false;
  @Input() firstName: string = '';

  constructor(private router: Router) { }

  getImageUrl(imagePath: string): string {
    if (!imagePath) return '/aboutus/CarFleet.jpg';
    if (imagePath.startsWith('data:') || imagePath.startsWith('http') || imagePath.startsWith('/')) {
      return imagePath;
    }
    return `${environment.apiUrl}/${imagePath}`;
  }

  formatCurrency(amount: number): string {
    return amount.toLocaleString('fr-TN', { style: 'currency', currency: 'TND' });
  }

  formatDate(dateString: string): string {
    const date = new Date(dateString);
    return date.toLocaleDateString('fr-TN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  /**
   * Filter reservations to show only confirmed ones
   */
  getConfirmedReservations(): Reservation[] {
    return this.reservations.filter(reservation => reservation.status === 'confirmed');
  }

  /**
   * Navigate to user profile
   */
  navigateToUserProfile(reservation: Reservation): void {
    const userId = reservation.user_id || reservation.customer?._id;
    if (!userId) {
      console.error('User ID not available for reservation:', reservation._id);
      return;
    }
    this.router.navigate(['/dashboard/users', userId]);
  }

  /**
   * Get brand name - backend should return name, but handle ID as fallback
   */
  getBrandName(reservation: Reservation): string {
    if (!reservation.car) return 'N/A';
    const brand = reservation.car.brand;
    // If brand looks like an ObjectId (24 hex characters), it's still an ID
    // Backend should return the name, but keep this as fallback
    if (brand && /^[0-9a-fA-F]{24}$/.test(brand)) {
      return 'N/A'; // It's an ID, not a name
    }
    return brand || 'N/A';
  }

  /**
   * Calculate monthly income from confirmed reservations
   */
  getMonthlyIncome(): number {
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    return this.getConfirmedReservations()
      .filter(reservation => {
        const startDate = new Date(reservation.start_date);
        return startDate.getMonth() === currentMonth &&
          startDate.getFullYear() === currentYear;
      })
      .reduce((total, reservation) => total + (reservation.total_price || 0), 0);
  }
}