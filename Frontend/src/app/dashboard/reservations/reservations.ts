import { Component, signal, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AuthService } from '../../services/auth.service';
import { ReservationsService } from '../../services/reservations.service';
import { ToastService } from '../../services/toast.service';
import { Reservation } from '../../services/dashboard.service';

@Component({
  selector: 'app-reservations',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './reservations.html',
  styleUrl: './reservations.css'
})
export class ReservationsComponent {
  @Input() reservations: Reservation[] = [];
  @Output() reservationsChanged = new EventEmitter<void>();

  calendarMonth = signal(new Date().getMonth());
  calendarYear = signal(new Date().getFullYear());
  weekdays = ['Su','Mo','Tu','We','Th','Fr','Sa'];

  constructor(
    private auth: AuthService,
    private reservationsService: ReservationsService,
    private toastService: ToastService
  ) { }

  updateReservationStatus(reservationId: string, status: string) {
    this.reservationsService.updateReservationStatus(reservationId, status).subscribe(() => {
      this.reservationsChanged.emit();
      this.toastService.success(`Reservation status updated to ${status}`);
    });
  }

  getCalendarDays() {
    const firstDay = new Date(this.calendarYear(), this.calendarMonth(), 1);
    const lastDay = new Date(this.calendarYear(), this.calendarMonth() + 1, 0);
    const days = [];
    for (let i = 0; i < firstDay.getDay(); i++) {
      days.push(null);
    }
    for (let i = 1; i <= lastDay.getDate(); i++) {
      days.push(i);
    }
    return days;
  }

  prevMonth() {
    if (this.calendarMonth() === 0) {
      this.calendarMonth.set(11);
      this.calendarYear.set(this.calendarYear() - 1);
    } else {
      this.calendarMonth.set(this.calendarMonth() - 1);
    }
  }

  nextMonth() {
    if (this.calendarMonth() === 11) {
      this.calendarMonth.set(0);
      this.calendarYear.set(this.calendarYear() + 1);
    } else {
      this.calendarMonth.set(this.calendarMonth() + 1);
    }
  }

  getMonthLabel() {
    return new Date(this.calendarYear(), this.calendarMonth(), 1).toLocaleString('default', { month: 'long', year: 'numeric' });
  }

  getReservationsForDay(day: number | null): Reservation[] {
    if (!day) return [];
    const date = new Date(this.calendarYear(), this.calendarMonth(), day);
    return this.reservations.filter(res => {
      const startDate = new Date(res.start_date);
      const endDate = new Date(res.end_date);
      // Set hours to 0 to compare dates only
      startDate.setHours(0, 0, 0, 0);
      endDate.setHours(0, 0, 0, 0);
      date.setHours(0, 0, 0, 0);
      return date >= startDate && date <= endDate;
    });
  }

  getStatusClass(status: string): string {
    if (status === 'canceled') {
      return 'refused';
    }
    return status;
  }

  getStatusLabel(status: string): string {
    const label = status === 'canceled' ? 'refused' : status;
    return label.charAt(0).toUpperCase() + label.slice(1);
  }

  isObjectId(s: string): boolean {
    // Basic check for 24-character hex string.
    return /^[0-9a-fA-F]{24}$/.test(s || '');
  }

  getCarDisplay(car: any): string {
    if (!car || typeof car !== 'object') {
      return 'Car details unavailable';
    }

    let brand = car.brand || '';
    if (this.isObjectId(brand)) {
      brand = ''; // Do not display the brand if it's an ID
    }

    const model = car.model || '';
    const color = car.color ? ` (${car.color})` : '';

    const displayText = `${brand} ${model}${color}`.trim();
    return displayText || 'Car details unavailable';
  }
}
