import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { CarDataService, NormalizedCar } from '../services/car-data.service';

interface BookingForm {
	fullName: string;
	email: string;
	phone: string;
	pickupDateTime: Date | null;
	returnDateTime: Date | null;
	pickupLocation: string;
	dropoffLocation: string;
}

@Component({
	selector: 'app-booking',
	standalone: true,
	imports: [CommonModule, FormsModule],
	templateUrl: './booking.html',
	styleUrl: './booking.css'
})
export class BookingComponent implements OnInit {
	car: NormalizedCar | undefined;
	booking: BookingForm = {
		fullName: '',
		email: '',
		phone: '',
		pickupDateTime: null,
		returnDateTime: null,
		pickupLocation: '',
		dropoffLocation: ''
	};
	totalDays = 0;
	totalPrice = 0;
	confirmationMessage = '';

	// Calendar state and time selection
	calendarMonth = 0;
	calendarYear = 0;
	pickupHour = 10;
	pickupMinute = 0;
	returnHour = 10;
	returnMinute = 0;
	pickupTimeStr = '10:00';
	returnTimeStr = '10:00';
	weekdays = ['Su','Mo','Tu','We','Th','Fr','Sa'];
	locations: Array<string> = [
		'Tunis-Carthage Airport',
		'Sfax City Center',
		'Sousse Station',
		'Hammamet',
		'Djerba Airport',
		'Bizerte',
		'Gabès'
	];

	constructor(
		private route: ActivatedRoute,
		private router: Router,
		private carData: CarDataService
	) {}

	ngOnInit(): void {
		const id = Number(this.route.snapshot.paramMap.get('id'));
		if (id) {
			this.car = this.carData.getCarById(id);
		}
		const now = new Date();
		this.calendarMonth = now.getMonth();
		this.calendarYear = now.getFullYear();
	}

	onDatesChange(): void {
		if (!this.booking.pickupDateTime || !this.booking.returnDateTime || !this.car) {
			this.totalDays = 0;
			this.totalPrice = 0;
			return;
		}
		const start = this.booking.pickupDateTime;
		const end = this.booking.returnDateTime;
		const msPerDay = 1000 * 60 * 60 * 24;
		const diff = Math.ceil((end.getTime() - start.getTime()) / msPerDay);
		this.totalDays = diff > 0 ? diff : 0;
		this.totalPrice = this.totalDays * this.car.pricePerDay;
	}

	private buildDate(year: number, month: number, day: number, hour: number, minute: number): Date {
		return new Date(year, month, day, hour, minute, 0, 0);
	}

	private parseTimeString(value: string): { hour: number; minute: number } | null {
		if (!value) return null;
		const parts = value.split(':');
		if (parts.length < 2) return null;
		const hour = Math.max(0, Math.min(23, parseInt(parts[0], 10)));
		const minute = Math.max(0, Math.min(59, parseInt(parts[1], 10)));
		return { hour, minute };
	}

	private roundToNext15(date: Date): { hour: number; minute: number } {
		const minutes = date.getMinutes();
		const rounded = Math.ceil(minutes / 15) * 15;
		let hour = date.getHours();
		let minute = rounded;
		if (rounded === 60) { hour = (hour + 1) % 24; minute = 0; }
		return { hour, minute };
	}

	getMonthLabel(year: number, month: number): string {
		return new Date(year, month, 1).toLocaleString(undefined, { month: 'long', year: 'numeric' });
	}

	getCalendarDays(year: number, month: number): Array<{ day: number | null }>{
		const firstDay = new Date(year, month, 1);
		const lastDay = new Date(year, month + 1, 0);
		const days: Array<{ day: number | null }> = [];
		const leading = firstDay.getDay();
		for (let i = 0; i < leading; i++) days.push({ day: null });
		for (let d = 1; d <= lastDay.getDate(); d++) days.push({ day: d });
		return days;
	}

	prevMonth(): void {
		if (this.calendarMonth === 0) { this.calendarMonth = 11; this.calendarYear--; }
		else { this.calendarMonth--; }
	}
	nextMonth(): void {
		if (this.calendarMonth === 11) { this.calendarMonth = 0; this.calendarYear++; }
		else { this.calendarMonth++; }
	}

	selectDay(day: number | null): void {
		if (!day) return;
		const clickedDate = this.buildDate(this.calendarYear, this.calendarMonth, day, 0, 0);
		if (!this.booking.pickupDateTime || (this.booking.pickupDateTime && this.booking.returnDateTime)) {
			// start a new selection or reset if both set
			this.booking.pickupDateTime = this.buildDate(this.calendarYear, this.calendarMonth, day, this.pickupHour, this.pickupMinute);
			this.booking.returnDateTime = null;
		} else {
			// set return; ensure it is after pickup; if before, swap
			const start = this.buildDate(
				this.booking.pickupDateTime.getFullYear(),
				this.booking.pickupDateTime.getMonth(),
				this.booking.pickupDateTime.getDate(),
				0,
				0
			);
			if (clickedDate.getTime() < start.getTime()) {
				// clicked before pickup: make it new pickup
				this.booking.pickupDateTime = this.buildDate(this.calendarYear, this.calendarMonth, day, this.pickupHour, this.pickupMinute);
				this.booking.returnDateTime = null;
			} else {
				this.booking.returnDateTime = this.buildDate(this.calendarYear, this.calendarMonth, day, this.returnHour, this.returnMinute);
			}
		}
		this.onDatesChange();
	}

	onPickupTimeChange(): void {
		const parsed = this.parseTimeString(this.pickupTimeStr);
		if (parsed) { this.pickupHour = parsed.hour; this.pickupMinute = parsed.minute; }
		if (this.booking.pickupDateTime) {
			this.booking.pickupDateTime = this.buildDate(
				this.booking.pickupDateTime.getFullYear(),
				this.booking.pickupDateTime.getMonth(),
				this.booking.pickupDateTime.getDate(),
				this.pickupHour,
				this.pickupMinute
			);
			this.onDatesChange();
		}
	}

	onReturnTimeChange(): void {
		const parsed = this.parseTimeString(this.returnTimeStr);
		if (parsed) { this.returnHour = parsed.hour; this.returnMinute = parsed.minute; }
		if (this.booking.returnDateTime) {
			this.booking.returnDateTime = this.buildDate(
				this.booking.returnDateTime.getFullYear(),
				this.booking.returnDateTime.getMonth(),
				this.booking.returnDateTime.getDate(),
				this.returnHour,
				this.returnMinute
			);
			this.onDatesChange();
		}
	}

	setPickupPreset(hour: number, minute: number): void {
		this.pickupHour = hour; this.pickupMinute = minute;
		this.pickupTimeStr = `${hour.toString().padStart(2,'0')}:${minute.toString().padStart(2,'0')}`;
		this.onPickupTimeChange();
	}

	setPickupNow(): void {
		const now = this.roundToNext15(new Date());
		this.setPickupPreset(now.hour, now.minute);
	}

	setReturnPreset(hour: number, minute: number): void {
		this.returnHour = hour; this.returnMinute = minute;
		this.returnTimeStr = `${hour.toString().padStart(2,'0')}:${minute.toString().padStart(2,'0')}`;
		this.onReturnTimeChange();
	}

	setReturnNow(): void {
		const now = this.roundToNext15(new Date());
		this.setReturnPreset(now.hour, now.minute);
	}

	isSelectedStart(day: number | null): boolean {
		return !!(day && this.booking.pickupDateTime &&
			this.booking.pickupDateTime.getDate() === day &&
			this.booking.pickupDateTime.getMonth() === this.calendarMonth &&
			this.booking.pickupDateTime.getFullYear() === this.calendarYear);
	}

	isSelectedEnd(day: number | null): boolean {
		return !!(day && this.booking.returnDateTime &&
			this.booking.returnDateTime.getDate() === day &&
			this.booking.returnDateTime.getMonth() === this.calendarMonth &&
			this.booking.returnDateTime.getFullYear() === this.calendarYear);
	}

	isInRange(day: number | null): boolean {
		if (!day || !this.booking.pickupDateTime || !this.booking.returnDateTime) return false;
		const d = this.buildDate(this.calendarYear, this.calendarMonth, day, 0, 0);
		const start = this.buildDate(this.booking.pickupDateTime.getFullYear(), this.booking.pickupDateTime.getMonth(), this.booking.pickupDateTime.getDate(), 0, 0);
		const end = this.buildDate(this.booking.returnDateTime.getFullYear(), this.booking.returnDateTime.getMonth(), this.booking.returnDateTime.getDate(), 0, 0);
		return d.getTime() > start.getTime() && d.getTime() < end.getTime();
	}

	submit(): void {
		if (!this.car) return;
		if (!this.booking.fullName || !this.booking.email || !this.booking.phone || !this.booking.pickupDateTime || !this.booking.returnDateTime || !this.booking.pickupLocation || !this.booking.dropoffLocation) {
			alert('Please fill in all fields.');
			return;
		}
		if (this.totalDays <= 0) {
			alert('Return date must be after pickup date.');
			return;
		}
		this.confirmationMessage = `Booking confirmed for ${this.car.brand} ${this.car.model} from ${this.booking.pickupDateTime?.toLocaleString()} (Pickup: ${this.booking.pickupLocation}) to ${this.booking.returnDateTime?.toLocaleString()} (Drop-off: ${this.booking.dropoffLocation}). Total: ${this.totalPrice} TND.`;
	}

	goBack(): void {
		this.router.navigate(['/catalogue']);
	}
}


