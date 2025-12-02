import { Component, Input, OnInit, AfterViewInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DashboardStats, Reservation, AnalyticsData, DashboardService, RevenueChartData, StatusChartData, UtilizationChartData } from '../../services/dashboard.service';
import { Chart, ChartConfiguration, registerables } from 'chart.js';

// Register Chart.js components
Chart.register(...registerables);

@Component({
  selector: 'app-analysis',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './analysis.html',
  styleUrl: './analysis.css'
})
export class AnalysisComponent implements OnInit, AfterViewInit {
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

  // Chart data
  revenueChartData: RevenueChartData | null = null;
  statusChartData: StatusChartData | null = null;
  utilizationChartData: UtilizationChartData | null = null;

  constructor(private dashboardService: DashboardService) { }

  ngOnInit(): void {
    // Fetch chart data
    this.loadChartData();
  }

  ngAfterViewInit(): void {
    // Initialize charts after view is initialized
    // Give a small delay to ensure DOM elements are ready
    setTimeout(() => {
      this.initializeCharts();
    }, 100);
  }

  loadChartData(): void {
    // Load revenue trend data
    this.dashboardService.getRevenueTrendData(6).subscribe({
      next: (data) => {
        this.revenueChartData = data;
        if (this.revenueChart) {
          this.updateRevenueChart();
        }
      },
      error: (err) => console.error('Error loading revenue chart data:', err)
    });

    // Load reservation status data
    this.dashboardService.getReservationStatusChartData().subscribe({
      next: (data) => {
        this.statusChartData = data;
        if (this.statusChart) {
          this.updateStatusChart();
        }
      },
      error: (err) => console.error('Error loading status chart data:', err)
    });

    // Load fleet utilization data
    this.dashboardService.getFleetUtilizationChartData().subscribe({
      next: (data) => {
        this.utilizationChartData = data;
        if (this.utilizationChart) {
          this.updateUtilizationChart();
        }
      },
      error: (err) => console.error('Error loading utilization chart data:', err)
    });
  }

  initializeCharts(): void {
    this.initializeRevenueChart();
    this.initializeStatusChart();
    this.initializeUtilizationChart();
  }

  private initializeRevenueChart(): void {
    const canvas = document.getElementById('revenueChart') as HTMLCanvasElement;
    if (!canvas) return;

    const config: ChartConfiguration = {
      type: 'line',
      data: {
        labels: this.revenueChartData?.labels || [],
        datasets: [{
          label: 'Revenue (TND)',
          data: this.revenueChartData?.data || [],
          borderColor: '#68c2d9',
          backgroundColor: 'rgba(104, 194, 217, 0.1)',
          borderWidth: 3,
          fill: true,
          tension: 0.4,
          pointBackgroundColor: '#68c2d9',
          pointBorderColor: '#fff',
          pointBorderWidth: 2,
          pointRadius: 5,
          pointHoverRadius: 7,
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            display: true,
            labels: {
              color: '#f7f7f7',
              font: { size: 12 }
            }
          },
          tooltip: {
            backgroundColor: 'rgba(26, 31, 46, 0.95)',
            titleColor: '#68c2d9',
            bodyColor: '#f7f7f7',
            borderColor: '#68c2d9',
            borderWidth: 1,
            padding: 12,
            displayColors: false,
            callbacks: {
              label: (context) => {
                return `Revenue: ${(context.parsed.y ?? 0).toLocaleString('fr-TN')} TND`;
              }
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
    if (!canvas) return;

    const config: ChartConfiguration = {
      type: 'doughnut',
      data: {
        labels: this.statusChartData?.labels || [],
        datasets: [{
          data: this.statusChartData?.data || [],
          backgroundColor: this.statusChartData?.colors || [],
          borderColor: '#1a1f2e',
          borderWidth: 2,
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
            labels: {
              color: '#f7f7f7',
              font: { size: 12 },
              padding: 15
            }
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
    if (!canvas) return;

    const config: ChartConfiguration = {
      type: 'bar',
      data: {
        labels: this.utilizationChartData?.labels || [],
        datasets: [{
          label: 'Utilization (%)',
          data: this.utilizationChartData?.data || [],
          backgroundColor: 'rgba(104, 194, 217, 0.7)',
          borderColor: '#68c2d9',
          borderWidth: 2,
          borderRadius: 6,
          hoverBackgroundColor: 'rgba(104, 194, 217, 0.9)'
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        indexAxis: 'y',
        plugins: {
          legend: {
            display: true,
            labels: {
              color: '#f7f7f7',
              font: { size: 12 }
            }
          },
          tooltip: {
            backgroundColor: 'rgba(26, 31, 46, 0.95)',
            titleColor: '#68c2d9',
            bodyColor: '#f7f7f7',
            borderColor: '#68c2d9',
            borderWidth: 1,
            padding: 12,
            callbacks: {
              label: (context) => {
                return `Utilization: ${(context.parsed.x ?? 0).toFixed(1)}%`;
              }
            }
          }
        },
        scales: {
          x: {
            beginAtZero: true,
            max: 100,
            ticks: { color: '#a0a0a0' },
            grid: { color: 'rgba(104, 194, 217, 0.1)' }
          },
          y: {
            ticks: {
              color: '#a0a0a0',
              font: { size: 10 }
            },
            grid: { display: false }
          }
        }
      }
    };

    this.utilizationChart = new Chart(canvas, config);
  }

  private updateRevenueChart(): void {
    if (this.revenueChart && this.revenueChartData) {
      this.revenueChart.data.labels = this.revenueChartData.labels;
      this.revenueChart.data.datasets[0].data = this.revenueChartData.data;
      this.revenueChart.update();
    }
  }

  private updateStatusChart(): void {
    if (this.statusChart && this.statusChartData) {
      this.statusChart.data.labels = this.statusChartData.labels;
      this.statusChart.data.datasets[0].data = this.statusChartData.data;
      this.statusChart.data.datasets[0].backgroundColor = this.statusChartData.colors;
      this.statusChart.update();
    }
  }

  private updateUtilizationChart(): void {
    if (this.utilizationChart && this.utilizationChartData) {
      this.utilizationChart.data.labels = this.utilizationChartData.labels;
      this.utilizationChart.data.datasets[0].data = this.utilizationChartData.data;
      this.utilizationChart.update();
    }
  }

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

