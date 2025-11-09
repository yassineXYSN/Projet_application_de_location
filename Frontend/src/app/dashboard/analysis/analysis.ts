import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DashboardStats, Reservation, AnalyticsData } from '../../services/dashboard.service';

@Component({
  selector: 'app-analysis',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './analysis.html',
  styleUrl: './analysis.css'
})
export class AnalysisComponent {
  @Input() stats: DashboardStats = {
    total_cars: 0,
    available_cars: 0,
    active_reservations: 0,
    total_income: 0
  };
  @Input() reservations: Reservation[] = [];
  @Input() analytics: AnalyticsData | null = null;

  formatCurrency(amount: number): string {
    return amount.toLocaleString('fr-TN', { style: 'currency', currency: 'TND' });
  }

  formatDate(dateString: string): string {
    const date = new Date(dateString);
    return date.toLocaleDateString('fr-TN', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  /**
   * Calculate utilization rate (active reservations / total cars)
   * Uses backend analytics data if available, otherwise calculates from stats
   */
  getUtilizationRate(): number {
    if (this.analytics?.utilization_rate !== undefined) {
      return Math.round(this.analytics.utilization_rate);
    }
    if (this.stats.total_cars === 0) return 0;
    return Math.round((this.stats.active_reservations / this.stats.total_cars) * 100);
  }

  /**
   * Calculate availability rate (available cars / total cars)
   * Uses backend analytics data if available, otherwise calculates from stats
   */
  getAvailabilityRate(): number {
    if (this.analytics?.availability_rate !== undefined) {
      return Math.round(this.analytics.availability_rate);
    }
    if (this.stats.total_cars === 0) return 0;
    return Math.round((this.stats.available_cars / this.stats.total_cars) * 100);
  }

  /**
   * Get average reservation value
   * Uses backend analytics data if available, otherwise calculates from reservations
   */
  getAverageReservationValue(): number {
    if (this.analytics?.average_reservation_value !== undefined) {
      return this.analytics.average_reservation_value;
    }
    if (this.reservations.length === 0) return 0;
    const total = this.reservations.reduce((sum, res) => sum + (res.total_price || 0), 0);
    return total / this.reservations.length;
  }

  /**
   * Get reservations by status
   * Uses backend analytics data if available, otherwise calculates from reservations
   */
  getReservationsByStatus(): { status: string; count: number }[] {
    if (this.analytics?.reservations_by_status) {
      return Object.entries(this.analytics.reservations_by_status).map(([status, count]) => ({ 
        status, 
        count: typeof count === 'number' ? count : 0 
      }));
    }
    // Fallback to calculating from reservations array
    const statusCounts: { [key: string]: number } = {};
    this.reservations.forEach(res => {
      if (res.status) {
        statusCounts[res.status] = (statusCounts[res.status] || 0) + 1;
      }
    });
    return Object.entries(statusCounts).map(([status, count]) => ({ status, count }));
  }

  /**
   * Get total reservations count
   * Uses backend analytics data if available, otherwise uses reservations array length
   */
  getTotalReservationsCount(): number {
    if (this.analytics?.total_reservations !== undefined) {
      return this.analytics.total_reservations;
    }
    return this.reservations.length;
  }

  /**
   * Get revenue per car
   * Uses backend analytics data if available, otherwise calculates from stats
   */
  getRevenuePerCar(): number {
    if (this.analytics?.revenue_per_car !== undefined) {
      return this.analytics.revenue_per_car;
    }
    if (this.stats.total_cars === 0) return 0;
    return this.stats.total_income / this.stats.total_cars;
  }
}

