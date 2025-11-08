import { Component, signal, Input, Output, EventEmitter, OnInit, computed, ViewChild, AfterViewInit } from "@angular/core"
import { CommonModule } from "@angular/common"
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
export class ReservationsComponent implements OnInit, AfterViewInit {
  @Input() reservations: Reservation[] = []
  @Output() reservationsChanged = new EventEmitter<void>()
  @Output() openCarDetails = new EventEmitter<any>()
  @Output() openUserProfile = new EventEmitter<any>()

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
    const filtered = [...this.reservations]
    // Sort by start date descending
    filtered.sort((a, b) => new Date(b.start_date).getTime() - new Date(a.start_date).getTime())
    return filtered
  })

  constructor(
    private auth: AuthService,
    private reservationsService: ReservationsService,
    private toastService: ToastService,
    private carsService: CarsService,
  ) {}

  ngOnInit(): void {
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

  ngOnChanges(): void {
    this.updateCalendarEvents()
  }

  updateCalendarEvents(): void {
    const events: EventInput[] = this.reservations
      .filter(res => res.status === 'confirmed')
      .map(res => ({
        id: res._id,
        title: this.getCarDisplay(res.car) + ' - ' + (res.customer?.name || 'N/A'),
        start: res.start_date,
        end: this.getEndDateForCalendar(res.end_date),
        backgroundColor: this.getEventColor(res.status),
        borderColor: this.getEventBorderColor(res.status),
        extendedProps: {
          reservation: res
        }
      }))

    this.calendarOptions.update(options => ({
      ...options,
      events: events
    }))
  }

  getEndDateForCalendar(endDate: string): string {
    // FullCalendar uses exclusive end dates, so add one day
    const date = new Date(endDate)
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
    const start = new Date(startDate)
    const end = new Date(endDate)
    return Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24))
  }

  toggleViewMode(mode: "calendar" | "list") {
    this.viewMode.set(mode)
  }
}