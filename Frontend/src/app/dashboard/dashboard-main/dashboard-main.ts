import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DashboardStats, Reservation } from '../../services/dashboard.service';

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
    active_reservations: 0,
    total_income: 0
  };
  @Input() reservations: Reservation[] = [];
  @Input() reservationsLoading = false;
  @Input() firstName: string = '';

  formatCurrency(amount: number): string {
    return amount.toLocaleString('fr-TN', { style: 'currency', currency: 'TND' });
  }

  formatDate(dateString: string): string {
    const date = new Date(dateString);
    return date.toLocaleDateString('fr-TN', { day: 'numeric', month: 'short', year: 'numeric' });
  }
}