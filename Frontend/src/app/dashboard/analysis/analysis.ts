import { Component, Input, OnInit, AfterViewInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DashboardStats, Reservation, AnalyticsData, DashboardService } from '../../services/dashboard.service';
import { Chart, ChartConfiguration, registerables } from 'chart.js';

Chart.register(...registerables);

interface TopCar {
  car_id: string;
  brand: string;
  model: string;
  reservations: number;
  revenue: number;
}

interface MonthlyData {
  month: string;
  revenue: number;
  reservations: number;
}

@Component({
  selector: 'app-analysis',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './analysis.html',
  styleUrl: './analysis.css'
})
export class AnalysisComponent implements OnInit, AfterViewInit, OnDestroy {
  @Input() stats: DashboardStats = {
    total_cars: 0,
    available_cars: 0,
    active_reservations: 0,
    total_income: 0
  };
  @Input() reservations: Reservation[] = [];
  @Input() analytics: AnalyticsData | null = null;

  // Chart instances
  private revenueChart: Chart | null = null;
  private statusChart: Chart | null = null;
  private utilizationChart: Chart | null = null;
  private monthlyRevenueChart: Chart | null = null;

  // Data
  loading = true;
  topCars: TopCar[] = [];
  monthlyData: MonthlyData[] = [];

  constructor(private dashboardService: DashboardService) {}

  ngOnInit(): void {
    // Use input data if available, otherwise load from service
    if (this.reservations && this.reservations.length > 0 && this.analytics) {
      this.loading = false;
      this.processReservationsData();
    } else {
      this.loadData();
    }
  }

  ngAfterViewInit(): void {
    setTimeout(() => {
      this.initializeCharts();
    }, 200);
  }

  ngOnDestroy(): void {
    this.destroyCharts();
  }

  loadData(): void {
    this.loading = true;
    
    let analyticsLoaded = false;
    let reservationsLoaded = false;
    
    // Timeout fallback to ensure loading state clears
    const timeout = setTimeout(() => {
      if (this.loading) {
        console.warn('Loading timeout - clearing loading state');
        this.loading = false;
        this.processReservationsData();
        setTimeout(() => {
          this.updateCharts();
        }, 100);
      }
    }, 10000); // 10 second timeout
    
    const checkComplete = () => {
      if (analyticsLoaded && reservationsLoaded) {
        clearTimeout(timeout);
        this.processReservationsData();
        this.loading = false;
        setTimeout(() => {
          this.updateCharts();
        }, 100);
      }
    };
    
    // Load analytics
    this.dashboardService.getAnalytics().subscribe({
      next: (analytics) => {
        console.log('Analytics loaded:', analytics);
        this.analytics = analytics;
        analyticsLoaded = true;
        checkComplete();
      },
      error: (err) => {
        console.error('Error loading analytics:', err);
        this.analytics = null;
        analyticsLoaded = true;
        checkComplete();
      }
    });

    // Load all reservations for detailed analysis
    this.dashboardService.getAllReservations().subscribe({
      next: (reservations) => {
        console.log('Reservations loaded:', reservations?.length || 0);
        this.reservations = reservations || [];
        reservationsLoaded = true;
        checkComplete();
      },
      error: (err) => {
        console.error('Error loading reservations:', err);
        this.reservations = [];
        reservationsLoaded = true;
        checkComplete();
      }
    });
  }

  processReservationsData(): void {
    if (!this.reservations || this.reservations.length === 0) {
      this.topCars = [];
      this.monthlyData = [];
      return;
    }

    // Calculate top performing cars
    const carStats = new Map<string, { brand: string; model: string; reservations: number; revenue: number }>();
    
    this.reservations.forEach(res => {
      if (res.car && res.status === 'completed') {
        const carId = res.car._id || res.car_id;
        if (!carStats.has(carId)) {
          carStats.set(carId, {
            brand: res.car.brand || 'Unknown',
            model: res.car.model || 'Unknown',
            reservations: 0,
            revenue: 0
          });
        }
        const stats = carStats.get(carId)!;
        stats.reservations++;
        stats.revenue += res.total_price || 0;
      }
    });

    this.topCars = Array.from(carStats.entries())
      .map(([car_id, data]) => ({ car_id, ...data }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    // Calculate monthly data
    const monthlyMap = new Map<string, { revenue: number; reservations: number }>();
    
    this.reservations.forEach(res => {
      if (res.start_date) {
        const date = new Date(res.start_date);
        const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
        const monthName = date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
        
        if (!monthlyMap.has(monthKey)) {
          monthlyMap.set(monthKey, { revenue: 0, reservations: 0 });
        }
        const monthData = monthlyMap.get(monthKey)!;
        monthData.reservations++;
        if (res.status === 'completed' || res.status === 'confirmed') {
          monthData.revenue += res.total_price || 0;
        }
      }
    });

    this.monthlyData = Array.from(monthlyMap.entries())
      .map(([key, data]) => ({
        month: new Date(key + '-01').toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
        ...data
      }))
      .sort((a, b) => new Date(a.month).getTime() - new Date(b.month).getTime())
      .slice(-6); // Last 6 months
  }

  initializeCharts(): void {
    this.initializeRevenueChart();
    this.initializeStatusChart();
    this.initializeUtilizationChart();
    this.initializeMonthlyRevenueChart();
  }

  private initializeRevenueChart(): void {
    const canvas = document.getElementById('revenueChart') as HTMLCanvasElement;
    if (!canvas) {
      console.warn('Revenue chart canvas not found');
      return;
    }
    if (this.revenueChart) {
      this.revenueChart.destroy();
    }

    // Ensure we have data
    const labels = this.monthlyData.length > 0 
      ? this.monthlyData.map(d => d.month)
      : ['No Data'];
    const data = this.monthlyData.length > 0
      ? this.monthlyData.map(d => d.revenue)
      : [0];

    const config: ChartConfiguration = {
      type: 'line',
      data: {
        labels: labels,
        datasets: [{
          label: 'Revenue (TND)',
          data: data,
          borderColor: '#68c2d9',
          backgroundColor: 'rgba(104, 194, 217, 0.1)',
          borderWidth: 3,
          fill: true,
          tension: 0.4,
          pointBackgroundColor: '#68c2d9',
          pointBorderColor: '#1a1f2e',
          pointBorderWidth: 2,
          pointRadius: 5,
          pointHoverRadius: 8,
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            display: true,
            labels: { color: '#f7f7f7', font: { size: 12 } }
          },
          tooltip: {
            backgroundColor: 'rgba(26, 31, 46, 0.95)',
            titleColor: '#68c2d9',
            bodyColor: '#f7f7f7',
            borderColor: '#68c2d9',
            borderWidth: 1,
            padding: 12,
            callbacks: {
              label: (context) => `Revenue: ${(context.parsed.y ?? 0).toLocaleString('fr-TN')} TND`
            }
          }
        },
        scales: {
          y: {
            beginAtZero: true,
            ticks: { color: '#a0a0a0' },
            grid: { color: 'rgba(104, 194, 217, 0.1)' }
          },
          x: {
            ticks: { color: '#a0a0a0' },
            grid: { color: 'rgba(104, 194, 217, 0.1)' }
          }
        }
      }
    };

    this.revenueChart = new Chart(canvas, config);
  }

  private initializeStatusChart(): void {
    const canvas = document.getElementById('statusChart') as HTMLCanvasElement;
    if (!canvas) {
      console.warn('Status chart canvas not found');
      return;
    }
    if (this.statusChart) {
      this.statusChart.destroy();
    }

    const statusData = this.getReservationsByStatus();
    if (statusData.length === 0) {
      // Initialize with empty data
      statusData.push({ status: 'No Data', count: 1 });
    }
    const colors = ['#68c2d9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'];

    const config: ChartConfiguration = {
      type: 'doughnut',
      data: {
        labels: statusData.map(s => s.status.charAt(0).toUpperCase() + s.status.slice(1)),
        datasets: [{
          data: statusData.map(s => s.count),
          backgroundColor: colors.slice(0, statusData.length),
          borderColor: '#1a1f2e',
          borderWidth: 3,
          hoverOffset: 10
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            display: true,
            position: 'bottom',
            labels: { color: '#f7f7f7', font: { size: 12 }, padding: 15 }
          },
          tooltip: {
            backgroundColor: 'rgba(26, 31, 46, 0.95)',
            titleColor: '#68c2d9',
            bodyColor: '#f7f7f7',
            borderColor: '#68c2d9',
            borderWidth: 1,
            padding: 12
          }
        }
      }
    };

    this.statusChart = new Chart(canvas, config);
  }

  private initializeUtilizationChart(): void {
    const canvas = document.getElementById('utilizationChart') as HTMLCanvasElement;
    if (!canvas) {
      console.warn('Utilization chart canvas not found');
      return;
    }
    if (this.utilizationChart) {
      this.utilizationChart.destroy();
    }

    const utilization = this.getUtilizationRate();
    const availability = this.getAvailabilityRate();

    const config: ChartConfiguration = {
      type: 'bar',
      data: {
        labels: ['Utilization', 'Availability'],
        datasets: [{
          label: 'Percentage (%)',
          data: [utilization, availability],
          backgroundColor: ['rgba(104, 194, 217, 0.7)', 'rgba(16, 185, 129, 0.7)'],
          borderColor: ['#68c2d9', '#10b981'],
          borderWidth: 2,
          borderRadius: 8
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: 'rgba(26, 31, 46, 0.95)',
            titleColor: '#68c2d9',
            bodyColor: '#f7f7f7',
            borderColor: '#68c2d9',
            borderWidth: 1,
            padding: 12,
            callbacks: {
              label: (context) => `${context.parsed.y}%`
            }
          }
        },
        scales: {
          y: {
            beginAtZero: true,
            max: 100,
            ticks: { color: '#a0a0a0' },
            grid: { color: 'rgba(104, 194, 217, 0.1)' }
          },
          x: {
            ticks: { color: '#a0a0a0' },
            grid: { display: false }
          }
        }
      }
    };

    this.utilizationChart = new Chart(canvas, config);
  }

  private initializeMonthlyRevenueChart(): void {
    const canvas = document.getElementById('monthlyRevenueChart') as HTMLCanvasElement;
    if (!canvas) {
      console.warn('Monthly revenue chart canvas not found');
      return;
    }
    if (this.monthlyRevenueChart) {
      this.monthlyRevenueChart.destroy();
    }

    // Ensure we have data
    const labels = this.monthlyData.length > 0
      ? this.monthlyData.map(d => d.month)
      : ['No Data'];
    const data = this.monthlyData.length > 0
      ? this.monthlyData.map(d => d.reservations)
      : [0];

    const config: ChartConfiguration = {
      type: 'bar',
      data: {
        labels: labels,
        datasets: [{
          label: 'Reservations',
          data: data,
          backgroundColor: 'rgba(104, 194, 217, 0.7)',
          borderColor: '#68c2d9',
          borderWidth: 2,
          borderRadius: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            display: true,
            labels: { color: '#f7f7f7', font: { size: 12 } }
          },
          tooltip: {
            backgroundColor: 'rgba(26, 31, 46, 0.95)',
            titleColor: '#68c2d9',
            bodyColor: '#f7f7f7',
            borderColor: '#68c2d9',
            borderWidth: 1,
            padding: 12
          }
        },
        scales: {
          y: {
            beginAtZero: true,
            ticks: { color: '#a0a0a0', stepSize: 1 },
            grid: { color: 'rgba(104, 194, 217, 0.1)' }
          },
          x: {
            ticks: { color: '#a0a0a0' },
            grid: { display: false }
          }
        }
      }
    };

    this.monthlyRevenueChart = new Chart(canvas, config);
  }

  updateCharts(): void {
    if (this.revenueChart) {
      this.revenueChart.data.labels = this.monthlyData.map(d => d.month);
      this.revenueChart.data.datasets[0].data = this.monthlyData.map(d => d.revenue);
      this.revenueChart.update();
    }

    if (this.statusChart) {
      const statusData = this.getReservationsByStatus();
      this.statusChart.data.labels = statusData.map(s => s.status.charAt(0).toUpperCase() + s.status.slice(1));
      this.statusChart.data.datasets[0].data = statusData.map(s => s.count);
      this.statusChart.update();
    }

    if (this.utilizationChart) {
      this.utilizationChart.data.datasets[0].data = [this.getUtilizationRate(), this.getAvailabilityRate()];
      this.utilizationChart.update();
    }

    if (this.monthlyRevenueChart) {
      this.monthlyRevenueChart.data.labels = this.monthlyData.map(d => d.month);
      this.monthlyRevenueChart.data.datasets[0].data = this.monthlyData.map(d => d.reservations);
      this.monthlyRevenueChart.update();
    }
  }

  destroyCharts(): void {
    this.revenueChart?.destroy();
    this.statusChart?.destroy();
    this.utilizationChart?.destroy();
    this.monthlyRevenueChart?.destroy();
  }

  getUtilizationRate(): number {
    if (this.analytics?.utilization_rate !== undefined) {
      return Math.round(this.analytics.utilization_rate);
    }
    if (this.stats.total_cars === 0) return 0;
    return Math.round((this.stats.active_reservations / this.stats.total_cars) * 100);
  }

  getAvailabilityRate(): number {
    if (this.analytics?.availability_rate !== undefined) {
      return Math.round(this.analytics.availability_rate);
    }
    if (this.stats.total_cars === 0) return 0;
    return Math.round((this.stats.available_cars / this.stats.total_cars) * 100);
  }

  getAverageReservationValue(): number {
    if (this.analytics?.average_reservation_value !== undefined) {
      return this.analytics.average_reservation_value;
    }
    if (this.reservations.length === 0) return 0;
    const completed = this.reservations.filter(r => r.status === 'completed' || r.status === 'confirmed');
    if (completed.length === 0) return 0;
    const total = completed.reduce((sum, res) => sum + (res.total_price || 0), 0);
    return total / completed.length;
  }

  getReservationsByStatus(): { status: string; count: number }[] {
    if (this.analytics?.reservations_by_status) {
      return Object.entries(this.analytics.reservations_by_status)
        .map(([status, count]) => ({ status, count: typeof count === 'number' ? count : 0 }))
        .filter(s => s.count > 0);
    }
    const statusCounts: { [key: string]: number } = {};
    this.reservations.forEach(res => {
      if (res.status) {
        statusCounts[res.status] = (statusCounts[res.status] || 0) + 1;
      }
    });
    return Object.entries(statusCounts)
      .map(([status, count]) => ({ status, count }))
      .filter(s => s.count > 0);
  }

  getTotalReservationsCount(): number {
    if (this.analytics?.total_reservations !== undefined) {
      return this.analytics.total_reservations;
    }
    return this.reservations.length;
  }

  getRevenuePerCar(): number {
    if (this.analytics?.revenue_per_car !== undefined) {
      return this.analytics.revenue_per_car;
    }
    if (this.stats.total_cars === 0) return 0;
    return this.stats.total_income / this.stats.total_cars;
  }

  formatCurrency(amount: number): string {
    return new Intl.NumberFormat('fr-TN', { style: 'currency', currency: 'TND', minimumFractionDigits: 0 }).format(amount);
  }

  getStatusColor(status: string): string {
    const colors: { [key: string]: string } = {
      'pending': '#f59e0b',
      'confirmed': '#10b981',
      'completed': '#68c2d9',
      'canceled': '#ef4444'
    };
    return colors[status.toLowerCase()] || '#a0a0a0';
  }
}
