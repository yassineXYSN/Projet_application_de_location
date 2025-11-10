import { Component, OnInit, Inject, PLATFORM_ID, signal } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { CarDataService, NormalizedCar } from '../services/car-data.service';
import { CarsService, Car } from '../services/cars.service';
import { AuthService, PublicUser } from '../services/auth.service';
import { ReservationsService, ReservationResponse } from '../services/reservations.service';
import { ToastService } from '../services/toast.service';
import { BookingStateService, BookingForm } from '../services/booking-state.service';

@Component({
	selector: 'app-booking',
	standalone: true,
	imports: [CommonModule, FormsModule],
	templateUrl: './booking.html',
	styleUrl: './booking.css',
	providers: [ReservationsService]
})
export class BookingComponent implements OnInit {
	private readonly API_BASE = 'http://localhost:8000';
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
	isSubmitting = signal(false);
	reservedDates = signal<ReservationResponse[]>([]);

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
		private carData: CarDataService,
		private carsApi: CarsService,
		private auth: AuthService,
		private reservationsService: ReservationsService,
		private toastService: ToastService,
		private bookingStateService: BookingStateService,
		@Inject(PLATFORM_ID) private platformId: Object
	) {}

	ngOnInit(): void {
		if (isPlatformBrowser(this.platformId)) {
			const stateCar: any = (history && history.state && history.state.carSummary) ? history.state.carSummary : null;
			if (stateCar) {
				let imageUrl = '/aboutus/CarFleet.jpg';
                if (stateCar.image) {
                    if (stateCar.image.startsWith('http')) {
                        imageUrl = stateCar.image;
                    } else {
                        imageUrl = `${this.API_BASE}/${stateCar.image.replace(/^\//, '')}`;
                    }
                }
				this.car = {
					id: 0,
					brand: stateCar.brand,
					model: stateCar.model,
					image: imageUrl,
					pricePerDay: stateCar.price || 0,
					isAvailable: true
				};
				console.log('Car from state:', this.car);
			}
		}

		const rawId = this.route.snapshot.paramMap.get('id');
		if (rawId) {
			this.carsApi.getCarById(rawId).subscribe({
				next: (car: Car) => {
					this.car = this.normalizeApiCar(car);
					console.log('Car from API:', this.car);
					this.loadReservedDates(rawId);
				},
				error: (err) => {
					console.error('Failed to get car from API:', err);
					this.car = undefined;
				}
			});
		}
		const now = new Date();
		this.calendarMonth = now.getMonth();
		this.calendarYear = now.getFullYear();

		const userSignal = this.auth.user();
		if (userSignal) {
			this.prefillFromSignal(userSignal);
		} else if (this.auth.hasTokenInStorage()) {
			this.auth.restoreSession().subscribe((u: PublicUser | null) => {
				if (u) {
					this.prefillFromPublicUser(u);
				}
			});
		}

		// Try to restore state
        const savedState = this.bookingStateService.loadState();
        if (savedState) {
            this.booking = { ...this.booking, ...savedState };
            if (savedState.pickupDateTime) {
                this.booking.pickupDateTime = new Date(savedState.pickupDateTime);
                this.pickupTimeStr = `${this.booking.pickupDateTime.getHours().toString().padStart(2,'0')}:${this.booking.pickupDateTime.getMinutes().toString().padStart(2,'0')}`;
            }
            if (savedState.returnDateTime) {
                this.booking.returnDateTime = new Date(savedState.returnDateTime);
                this.returnTimeStr = `${this.booking.returnDateTime.getHours().toString().padStart(2,'0')}:${this.booking.returnDateTime.getMinutes().toString().padStart(2,'0')}`;
            }
            this.onDatesChange(); // Recalculate price
        }
	}

	onImageError(): void {
		if (this.car) {
			this.car.image = '/aboutus/CarFleet.jpg';
		}
	}

	loadReservedDates(carId: string) {
		this.reservationsService.getReservationsByCar(carId).subscribe(reservations => {
			this.reservedDates.set(reservations);
		});
	}

	isReserved(day: number | null): boolean {
		if (!day) return false;
		const date = this.buildDate(this.calendarYear, this.calendarMonth, day, 0, 0);
		for (const reservation of this.reservedDates()) {
			const start = new Date(reservation.start_date);
			const end = new Date(reservation.end_date);
			if (date >= start && date <= end) {
				return true;
			}
		}
		return false;
	}

	isRangeValid(startDate: Date, endDate: Date): boolean {
		for (const reservation of this.reservedDates()) {
			const start = new Date(reservation.start_date);
			const end = new Date(reservation.end_date);
			if (startDate < end && endDate > start) {
				return false;
			}
		}
		return true;
	}

	private prefillFromSignal(u: { id: string; name: string; email: string; role?: string | undefined; avatar?: string | undefined; }): void {
		this.booking.fullName = u.name || this.booking.fullName;
		this.booking.email = u.email || this.booking.email;
	}

	private prefillFromPublicUser(u: PublicUser): void {
		const fullName = (u.company_name && u.role === 'seller')
			? u.company_name
			: `${u.first_name || ''} ${u.last_name || ''}`.trim();
		this.booking.fullName = fullName || this.booking.fullName;
		this.booking.email = u.email || this.booking.email;
		if (u.phone_number) {
			this.booking.phone = u.phone_number;
		}
	}

	private normalizeApiCar(apiCar: Car): NormalizedCar {
		const imageUrl = apiCar.pictures && apiCar.pictures.length > 0 
            ? `${this.API_BASE}/${apiCar.pictures[0].replace(/^\//, '')}`
            : '/aboutus/CarFleet.jpg';
		return {
			id: 0,
			brand: apiCar.brand,
			model: apiCar.model,
			image: imageUrl,
			pricePerDay: apiCar.price_per_day,
			isAvailable: apiCar.is_available
		};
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
		if (!day || this.isReserved(day)) return;
		const clickedDate = this.buildDate(this.calendarYear, this.calendarMonth, day, 0, 0);
		if (!this.booking.pickupDateTime || (this.booking.pickupDateTime && this.booking.returnDateTime)) {
			this.booking.pickupDateTime = this.buildDate(this.calendarYear, this.calendarMonth, day, this.pickupHour, this.pickupMinute);
			this.booking.returnDateTime = null;
		} else {
			const start = this.buildDate(
				this.booking.pickupDateTime.getFullYear(),
				this.booking.pickupDateTime.getMonth(),
				this.booking.pickupDateTime.getDate(),
				0,
				0
			);
			if (clickedDate.getTime() < start.getTime()) {
				this.booking.pickupDateTime = this.buildDate(this.calendarYear, this.calendarMonth, day, this.pickupHour, this.pickupMinute);
				this.booking.returnDateTime = null;
			} else {
				const returnDate = this.buildDate(this.calendarYear, this.calendarMonth, day, this.returnHour, this.returnMinute);
				if (!this.isRangeValid(this.booking.pickupDateTime, returnDate)) {
					this.toastService.error('Selected range includes a reserved day.');
					this.booking.returnDateTime = null;
				} else {
					this.booking.returnDateTime = returnDate;
				}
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
		this.auth.getMe().subscribe({
			next: (user) => {
				const customer = user as any;

				if (customer.role === 'customer' && !customer.national_id) {
					this.toastService.info('Please complete your profile before booking.');
                    this.bookingStateService.saveState(this.booking);
					const carId = this.route.snapshot.paramMap.get('id');
					this.router.navigate(['/signup-step2'], { queryParams: { fromBooking: carId } });
				} else {
					this.processBooking();
				}
			},
			error: (err) => {
				this.toastService.error('Could not verify your profile. Please try again.');
				console.error('Failed to fetch user profile:', err);
			}
		});
	}

	private processBooking(): void {
		if (!this.car) return;
		if (!this.booking.fullName || !this.booking.email || !this.booking.phone || !this.booking.pickupDateTime || !this.booking.returnDateTime || !this.booking.pickupLocation || !this.booking.dropoffLocation) {
			this.toastService.error('Please fill in all fields.');
			return;
		}
		if (this.totalDays <= 0) {
			this.toastService.error('Return date must be after pickup date.');
			return;
		}
		if (!this.isRangeValid(this.booking.pickupDateTime, this.booking.returnDateTime)) {
			this.toastService.error('Selected range includes a reserved day.');
			return;
		}
		this.isSubmitting.set(true);
		const payload = {
			car_id: this.route.snapshot.paramMap.get('id') || '',
			start_date: this.formatDateISO(this.booking.pickupDateTime),
			end_date: this.formatDateISO(this.booking.returnDateTime),
			pickup_location: this.booking.pickupLocation,
			dropoff_location: this.booking.dropoffLocation
		};

		if (!payload.car_id) {
			this.toastService.error('Unable to determine car ID for reservation.');
			this.isSubmitting.set(false);
			return;
		}

		this.reservationsService.createReservation(payload).subscribe({
			next: () => {
				this.toastService.success('Booking confirmed successfully!');
				this.router.navigate(['/home']);
			},
			error: (err: any) => {
				console.error('[Booking] Create reservation failed:', err);
				this.toastService.error(err?.error?.detail || 'Failed to create reservation.');
			},
			complete: () => {
				this.isSubmitting.set(false);
			}
		});
	}

	private formatDateISO(d: Date | null): string {
		if (!d) return '';
		const y = d.getFullYear();
		const m = `${d.getMonth() + 1}`.padStart(2, '0');
		const day = `${d.getDate()}`.padStart(2, '0');
		return `${y}-${m}-${day}`;
	}

	goBack(): void {
		this.router.navigate(['/catalogue']);
	}
}