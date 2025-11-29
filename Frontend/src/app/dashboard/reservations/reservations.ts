import { Component, signal, Input, Output, EventEmitter, OnInit, OnChanges, computed, ViewChild, AfterViewInit } from "@angular/core"
import { CommonModule } from "@angular/common"
import { Router } from "@angular/router"
import { AuthService } from "../../services/auth.service"
import { ReservationsService } from "../../services/reservations.service"
import { ToastService } from "../../services/toast.service"
import type { Reservation } from "../../services/dashboard.service"
import { CarsService } from "../../services/cars.service"
import { FullCalendarModule } from '@fullcalendar/angular'
import { CalendarOptions, EventInput, EventClickArg } from '@fullcalendar/core'
import dayGridPlugin from '@fullcalendar/daygrid'
import interactionPlugin from '@fullcalendar/interaction'

@Component({
  selector: "app-reservations",
  standalone: true,
  imports: [CommonModule, FullCalendarModule],
  templateUrl: "./reservations.html",
  styleUrls: ["./reservations.css"],
})
export class ReservationsComponent implements OnInit, OnChanges, AfterViewInit {
  @Input() reservations: Reservation[] = []
  @Output() reservationsChanged = new EventEmitter<void>()
  @Output() openCarDetails = new EventEmitter<Reservation>()
  @Output() openUserProfile = new EventEmitter<Reservation>()

  // View State
  viewMode = signal<"calendar" | "list">("calendar")
  brandsMap = signal<Map<string, string>>(new Map())

  // FullCalendar configuration
  calendarOptions = signal<CalendarOptions>({
    plugins: [dayGridPlugin, interactionPlugin],
    initialView: 'dayGridMonth',
    headerToolbar: {
      left: 'prev,next today',
      center: 'title',
      right: 'dayGridMonth,dayGridWeek'
    },
    events: [],
    eventClick: this.handleEventClick.bind(this),
    height: 'auto',
    contentHeight: 'auto',
    aspectRatio: 1.8,
    eventDisplay: 'block',
    displayEventTime: false,
    eventClassNames: (arg) => {
      const reservation = this.reservations.find(r => r._id === arg.event.id)
      if (reservation) {
        return ['fc-event-' + reservation.status]
      }
      return []
    }
  })

  // Computed statistics
  statsData = computed(() => {
    const total = this.reservations.length
    const pending = this.reservations.filter((r) => r.status === "pending").length
    const confirmed = this.reservations.filter((r) => r.status === "confirmed").length
    const canceled = this.reservations.filter((r) => r.status === "canceled").length
    return { total, pending, confirmed, canceled }
  })

  filteredReservations = computed(() => {
    console.log('[DEBUG] filteredReservations computed - this.reservations:', this.reservations);
    console.log('[DEBUG] filteredReservations computed - length:', this.reservations?.length || 0);
    const filtered = [...this.reservations]
    // Sort by start date descending
    filtered.sort((a, b) => new Date(b.start_date).getTime() - new Date(a.start_date).getTime())
    console.log('[DEBUG] filteredReservations computed - filtered length:', filtered.length);
    return filtered
  })

  constructor(
    private auth: AuthService,
    private reservationsService: ReservationsService,
    private toastService: ToastService,
    private carsService: CarsService,
    private router: Router,
  ) {}

  ngOnInit(): void {
    console.log('[DEBUG] ReservationsComponent ngOnInit');
    console.log('[DEBUG] Initial reservations input:', this.reservations);
    console.log('[DEBUG] Initial reservations length:', this.reservations?.length || 0);
    
    this.carsService.getBrands().subscribe((brands) => {
      const newMap = new Map<string, string>()
      for (const brand of brands) {
        newMap.set(brand._id, brand.name)
      }
      this.brandsMap.set(newMap)
      this.updateCalendarEvents()
    })
  }

  ngAfterViewInit(): void {
    this.updateCalendarEvents()
  }

  ngOnChanges(changes: any): void {
    if (changes['reservations']) {
      console.log('[DEBUG] ReservationsComponent: reservations input changed');
      console.log('[DEBUG] New reservations value:', changes['reservations'].currentValue);
      console.log('[DEBUG] Number of reservations:', changes['reservations'].currentValue?.length || 0);
      console.log('[DEBUG] Previous reservations:', changes['reservations'].previousValue?.length || 0);
    }
    this.updateCalendarEvents()
  }

  updateCalendarEvents(): void {
    console.log('[DEBUG] updateCalendarEvents called with reservations:', this.reservations)
    console.log('[DEBUG] Number of reservations:', this.reservations?.length || 0)
    
    const events: EventInput[] = []

    for (const res of this.reservations) {
      console.log('[DEBUG] Processing reservation for calendar:', {
        id: res._id,
        status: res.status,
        start_date: res.start_date,
        end_date: res.end_date,
        car: res.car
      })

      const startDate = this.normalizeDate(res.start_date)
      const endDate = this.normalizeDate(res.end_date)

      if (!startDate) {
        console.warn('[DEBUG] Skipping reservation due to invalid start date:', res._id)
        continue
      }

      events.push({
        id: res._id,
        title: this.getCarDisplay(res.car) + ' - ' + (res.customer?.name || 'N/A'),
        start: startDate,
        end: this.getEndDateForCalendar(endDate || startDate),
        backgroundColor: this.getEventColor(res.status),
        borderColor: this.getEventBorderColor(res.status),
        extendedProps: {
          reservation: res
        }
      })
    }

    console.log('[DEBUG] Calendar events created:', events.length)
    if (events.length > 0) {
      console.log('[DEBUG] First event:', events[0])
    }

    this.calendarOptions.update(options => ({
      ...options,
      events: events
    }))
  }

  normalizeDate(dateValue: string | undefined | null): string | null {
    if (!dateValue) {
      return null
    }
    const date = new Date(dateValue)
    if (isNaN(date.getTime())) {
      return null
    }
    return date.toISOString().split('T')[0]
  }

  getEndDateForCalendar(endDate: string | undefined | null): string {
    if (!endDate) {
      return ''
    }
    // FullCalendar uses exclusive end dates, so add one day
    const date = new Date(endDate)
    if (isNaN(date.getTime())) {
      return endDate
    }
    date.setDate(date.getDate() + 1)
    return date.toISOString().split('T')[0]
  }

  getEventColor(status: string): string {
    switch (status) {
      case 'confirmed':
        return 'rgba(16, 185, 129, 0.15)'
      case 'pending':
        return 'rgba(245, 158, 11, 0.15)'
      case 'canceled':
        return 'rgba(239, 68, 68, 0.15)'
      default:
        return 'rgba(96, 165, 250, 0.15)'
    }
  }

  getEventBorderColor(status: string): string {
    switch (status) {
      case 'confirmed':
        return '#10b981'
      case 'pending':
        return '#f59e0b'
      case 'canceled':
        return '#ef4444'
      default:
        return '#60a5fa'
    }
  }

  handleEventClick(arg: EventClickArg): void {
    const reservation = arg.event.extendedProps['reservation'] as Reservation
    if (reservation) {
      // You can add custom logic here, like opening a modal with reservation details
      this.toastService.success(`Clicked on reservation: ${this.getCarDisplay(reservation.car)}`)
    }
  }

  canOpenCarDetails(reservation: Reservation): boolean {
    return !!(reservation.car?._id || reservation.car_id)
  }

  canOpenUserProfile(reservation: Reservation): boolean {
    return !!reservation.user_id
  }

  handleCarDetails(reservation: Reservation): void {
    if (!this.canOpenCarDetails(reservation)) {
      this.toastService.error('Car details are not available for this reservation')
      return
    }
    const carId = reservation.car?._id || reservation.car_id
    if (!carId) {
      this.toastService.error('Car identifier missing for this reservation')
      return
    }
    this.openCarDetails.emit(reservation)
    this.router.navigate(['/dashboard/cars', carId])
  }

  handleUserProfile(reservation: Reservation): void {
    if (!this.canOpenUserProfile(reservation)) {
      this.toastService.error('User details are not available for this reservation')
      return
    }
    const userId = reservation.user_id || reservation.customer?._id
    if (!userId) {
      this.toastService.error('User identifier missing for this reservation')
      return
    }
    this.openUserProfile.emit(reservation)
    this.router.navigate(['/dashboard/users', userId])
  }

  updateReservationStatus(reservationId: string, status: string) {
    this.reservationsService.updateReservationStatus(reservationId, status).subscribe(() => {
      this.reservationsChanged.emit()
      this.toastService.success(`Reservation ${status}`)
      this.updateCalendarEvents()
    })
  }

  getStatusClass(status: string): string {
    if (status === "canceled") {
      return "canceled"
    }
    return status
  }

  getStatusLabel(status: string): string {
    return status.charAt(0).toUpperCase() + status.slice(1)
  }

  isObjectId(s: string): boolean {
    return /^[0-9a-fA-F]{24}$/.test(s || "")
  }

  getCarDisplay(car: any): string {
    if (!car || typeof car !== "object") {
      return "Car details unavailable"
    }

    let brand = car.brand || ""
    if (this.isObjectId(brand)) {
      brand = this.brandsMap().get(brand) || ""
    }

    const model = car.model || ""
    const color = car.color ? ` (${car.color})` : ""

    const displayText = `${brand} ${model}${color}`.trim()
    return displayText || "Car details unavailable"
  }

  formatDateRange(startDate: string, endDate: string): string {
    const start = new Date(startDate)
    const end = new Date(endDate)
    return `${start.toLocaleDateString()} - ${end.toLocaleDateString()}`
  }

  getDayCount(startDate: string, endDate: string): number {
    const start = this.parseDateOnly(startDate)
    const end = this.parseDateOnly(endDate)

    if (!start || !end) {
      return 0
    }

    const diffMs = end.getTime() - start.getTime()
    const diffDays = diffMs / (1000 * 60 * 60 * 24)
    return Math.max(0, Math.round(diffDays))
  }

  private parseDateOnly(dateString: string | undefined | null): Date | null {
    if (!dateString) {
      return null
    }

    // If the string already contains time information, rely on Date parsing
    if (dateString.includes('T')) {
      const parsed = new Date(dateString)
      return isNaN(parsed.getTime()) ? null : parsed
    }

    const parts = dateString.split('-').map(Number)
    if (parts.length !== 3 || parts.some(isNaN)) {
      return null
    }

    const [year, month, day] = parts
    return new Date(Date.UTC(year, month - 1, day))
  }

  toggleViewMode(mode: "calendar" | "list") {
    this.viewMode.set(mode)
  }
}