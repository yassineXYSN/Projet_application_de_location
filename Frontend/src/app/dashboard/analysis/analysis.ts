import { Component, Input, OnInit, AfterViewInit, OnDestroy, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DashboardStats, Reservation, AnalyticsData, DashboardService } from '../../services/dashboard.service';
import { CarsService, Car } from '../../services/cars.service';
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

interface CarProfitability {
  car_id: string;
  brand: string;
  model: string;
  purchase_price: number;
  revenue: number;
  profit: number;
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
    reserved_cars: 0,
    active_reservations: 0,
    total_income: 0
  };
  @Input() reservations: Reservation[] = [];
  @Input() analytics: AnalyticsData | null = null;

  // Chart instances
  private revenueChart: Chart | null = null;
  private profitabilityChart: Chart | null = null;
  private carProfitabilityChart: Chart | null = null;
  private monthlyRevenueChart: Chart | null = null;
  private statusChart: Chart | null = null;

  // Data
  loading = true;
  topCars: TopCar[] = [];
  monthlyData: MonthlyData[] = [];
  cars: Car[] = [];
  totalPurchasePrice = signal<number>(0);
  totalRevenue = signal<number>(0);
  carProfitability: CarProfitability[] = [];

  constructor(
    private dashboardService: DashboardService,
    private carsService: CarsService
  ) { }

  ngOnInit(): void {
    // Use input data if available, otherwise load from service
    if (this.reservations && this.reservations.length > 0 && this.analytics) {
      this.loading = false;
      this.processReservationsData();
      // Still need to load cars to calculate purchase price
      this.loadCars();
    } else {
      this.loadData();
    }
  }

  loadCars(): void {
    this.carsService.getSellerCars().subscribe({
      next: (cars) => {
        console.log('Cars loaded:', cars?.length || 0);
        this.cars = cars || [];
        this.calculateProfitability();
        // Update chart if already initialized
        setTimeout(() => {
          this.updateCharts();
        }, 100);
      },
      error: (err) => {
        console.error('Error loading cars:', err);
        this.cars = [];
        this.calculateProfitability();
      }
    });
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
    let carsLoaded = false;

    // Timeout fallback to ensure loading state clears
    const timeout = setTimeout(() => {
      if (this.loading) {
        console.warn('Loading timeout - clearing loading state');
        this.loading = false;
        this.processReservationsData();
        this.calculateProfitability();
        setTimeout(() => {
          this.updateCharts();
        }, 100);
      }
    }, 10000); // 10 second timeout

    const checkComplete = () => {
      if (analyticsLoaded && reservationsLoaded && carsLoaded) {
        clearTimeout(timeout);
        this.processReservationsData();
        this.calculateProfitability();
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

    // Load cars to calculate purchase price
    this.carsService.getSellerCars().subscribe({
      next: (cars) => {
        console.log('Cars loaded:', cars?.length || 0);
        this.cars = cars || [];
        carsLoaded = true;
        checkComplete();
      },
      error: (err) => {
        console.error('Error loading cars:', err);
        this.cars = [];
        carsLoaded = true;
        checkComplete();
      }
    });
  }

  calculateProfitability(): void {
    // Calculate total purchase price from all cars
    const purchasePrice = this.cars.reduce((sum, car) => {
      const price = car.purchase_price || 0;
      console.log(`Car ${car._id} (${car.brand} ${car.model}): purchase_price = ${price}`);
      return sum + price;
    }, 0);

    this.totalPurchasePrice.set(purchasePrice);
    console.log(`Total cars: ${this.cars.length}, Total purchase price: ${purchasePrice}`);

    // Calculate total revenue from completed/confirmed reservations
    const revenue = this.getTotalRevenue();
    this.totalRevenue.set(revenue);

    console.log(`Total revenue: ${revenue}, Net profit: ${revenue - purchasePrice}`);

    // Calculate profitability per car
    this.calculateCarProfitability();
  }

  calculateCarProfitability(): void {
    // Create a map of car revenue from reservations
    const carRevenueMap = new Map<string, number>();

    this.reservations.forEach(res => {
      if (res.status === 'completed' || res.status === 'confirmed') {
        const carId = res.car?._id || res.car_id;
        if (carId) {
          const currentRevenue = carRevenueMap.get(carId) || 0;
          carRevenueMap.set(carId, currentRevenue + (res.total_price || 0));
        }
      }
    });

    // Build profitability data for each car
    this.carProfitability = this.cars.map(car => {
      const carId = car._id;
      const purchasePrice = car.purchase_price || 0;
      const revenue = carRevenueMap.get(carId) || 0;
      const profit = revenue - purchasePrice;

      return {
        car_id: carId,
        brand: car.brand || 'Unknown',
        model: car.model || 'Unknown',
        purchase_price: purchasePrice,
        revenue: revenue,
        profit: profit
      };
    })
      .filter(car => car.purchase_price > 0 || car.revenue > 0) // Only show cars with data
      .sort((a, b) => b.profit - a.profit); // Sort by profit descending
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
      if (res.car && (res.status === 'completed' || res.status === 'confirmed')) {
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
    this.initializeProfitabilityChart();
    this.initializeCarProfitabilityChart();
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

  private initializeProfitabilityChart(): void {
    const canvas = document.getElementById('profitabilityChart') as HTMLCanvasElement;
    if (!canvas) {
      console.warn('Profitability chart canvas not found');
      return;
    }
    if (this.profitabilityChart) {
      this.profitabilityChart.destroy();
    }

    const purchasePrice = this.totalPurchasePrice() || 0;
    const revenue = this.totalRevenue() || 0;
    const profit = revenue - purchasePrice;
    const roi = purchasePrice > 0 ? ((profit / purchasePrice) * 100) : 0;

    const config: ChartConfiguration = {
      type: 'bar',
      data: {
        labels: ['Investment', 'Revenue', 'Net Profit'],
        datasets: [{
          label: 'Amount (TND)',
          data: [purchasePrice, revenue, profit],
          backgroundColor: [
            'rgba(239, 68, 68, 0.7)',
            'rgba(16, 185, 129, 0.7)',
            profit >= 0 ? 'rgba(104, 194, 217, 0.7)' : 'rgba(239, 68, 68, 0.7)'
          ],
          borderColor: [
            '#ef4444',
            '#10b981',
            profit >= 0 ? '#68c2d9' : '#ef4444'
          ],
          borderWidth: 2,
          borderRadius: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          title: {
            display: true,
            text: `ROI: ${roi.toFixed(1)}%`,
            color: '#a0a0a0',
            font: { size: 14 }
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
                const value = context.parsed.y || 0;
                return `${context.dataset.label}: ${new Intl.NumberFormat('fr-TN', { style: 'currency', currency: 'TND' }).format(value)}`;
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
            grid: { display: false }
          }
        }
      }
    };

    this.profitabilityChart = new Chart(canvas, config);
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
    const { labels, data, colors } = this.prepareStatusChartData(statusData);

    const config: ChartConfiguration = {
      type: 'doughnut',
      data: {
        labels: labels,
        datasets: [{
          data: data,
          backgroundColor: colors,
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
            padding: 12,
            callbacks: {
              label: (context) => {
                const label = context.label || '';
                const value = (context.parsed as number) || 0;
                const data = context.dataset.data as number[];
                const total = data.reduce((a: number, b: number) => a + b, 0);
                const percentage = total > 0 ? ((value / total) * 100).toFixed(1) : '0';
                return `${label}: ${value} (${percentage}%)`;
              }
            }
          }
        }
      }
    };

    this.statusChart = new Chart(canvas, config);
  }

  private prepareStatusChartData(statusData: { status: string; count: number }[]): { labels: string[]; data: number[]; colors: string[] } {
    // Status color mapping
    const statusColors: { [key: string]: string } = {
      'pending': '#f59e0b',
      'confirmed': '#10b981',
      'started': '#68c2d9',
      'ended': '#8b5cf6',
      'completed': '#4a9eff',
      'canceled': '#ef4444',
      'refused': '#f87171',
      'no data': '#3a4050'
    };

    // Status label mapping
    const statusLabels: { [key: string]: string } = {
      'pending': 'Pending',
      'confirmed': 'Confirmed',
      'started': 'Started',
      'ended': 'Ended',
      'completed': 'Completed',
      'canceled': 'Canceled',
      'refused': 'Refused',
      'no data': 'No Data'
    };

    if (statusData.length === 0) {
      return {
        labels: ['No Data'],
        data: [1],
        colors: [statusColors['no data']]
      };
    }

    const labels: string[] = [];
    const data: number[] = [];
    const colors: string[] = [];

    // Sort by count (descending) for better visualization
    const sortedData = [...statusData].sort((a, b) => b.count - a.count);

    sortedData.forEach(item => {
      const statusKey = item.status.toLowerCase();
      labels.push(statusLabels[statusKey] || item.status.charAt(0).toUpperCase() + item.status.slice(1));
      data.push(item.count);
      colors.push(statusColors[statusKey] || '#68c2d9');
    });

    return { labels, data, colors };
  }

  private initializeCarProfitabilityChart(): void {
    const canvas = document.getElementById('carProfitabilityChart') as HTMLCanvasElement;
    if (!canvas) {
      console.warn('Car profitability chart canvas not found');
      return;
    }
    if (this.carProfitabilityChart) {
      this.carProfitabilityChart.destroy();
    }

    // Limit to top 10 cars for better visualization
    const displayData = this.carProfitability.slice(0, 10);

    if (displayData.length === 0) {
      // Show empty state
      const config: ChartConfiguration = {
        type: 'bar',
        data: {
          labels: ['No Data'],
          datasets: [{
            label: 'Purchase Price',
            data: [0],
            backgroundColor: 'rgba(104, 194, 217, 0.7)',
            borderColor: '#68c2d9',
            borderWidth: 2
          }, {
            label: 'Revenue from Reservations',
            data: [0],
            backgroundColor: 'rgba(16, 185, 129, 0.7)',
            borderColor: '#10b981',
            borderWidth: 2
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: true, labels: { color: '#f7f7f7' } }
          }
        }
      };
      this.carProfitabilityChart = new Chart(canvas, config);
      return;
    }

    const labels = displayData.map(car => `${car.brand} ${car.model}`);
    const purchasePrices = displayData.map(car => Math.abs(car.purchase_price)); // Ensure positive
    const revenues = displayData.map(car => Math.abs(car.revenue)); // Revenue is already positive

    const config: ChartConfiguration = {
      type: 'bar',
      data: {
        labels: labels,
        datasets: [
          {
            label: 'Purchase Price',
            data: purchasePrices,
            backgroundColor: 'rgba(104, 194, 217, 0.7)',
            borderColor: '#68c2d9',
            borderWidth: 2,
            borderRadius: 6
          },
          {
            label: 'Revenue from Reservations',
            data: revenues,
            backgroundColor: 'rgba(16, 185, 129, 0.7)',
            borderColor: '#10b981',
            borderWidth: 2,
            borderRadius: 6
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            display: true,
            position: 'top',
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
            padding: 12,
            callbacks: {
              label: (context) => {
                const value = context.parsed.y ?? 0;
                const datasetLabel = context.dataset.label || '';
                const carIndex = context.dataIndex;
                const car = displayData[carIndex];
                
                // Show additional info in tooltip
                if (datasetLabel === 'Purchase Price') {
                  return `${datasetLabel}: ${this.formatCurrency(value)}`;
                } else {
                  const profit = car.profit;
                  const profitText = profit >= 0 ? `Profit: ${this.formatCurrency(profit)}` : `Loss: ${this.formatCurrency(Math.abs(profit))}`;
                  return [
                    `${datasetLabel}: ${this.formatCurrency(value)}`,
                    profitText
                  ];
                }
              }
            }
          }
        },
        scales: {
          y: {
            beginAtZero: true,
            ticks: {
              color: '#a0a0a0',
              callback: (value) => {
                return this.formatCurrency(Number(value));
              }
            },
            grid: { color: 'rgba(104, 194, 217, 0.1)' }
          },
          x: {
            ticks: {
              color: '#a0a0a0',
              maxRotation: 45,
              minRotation: 45
            },
            grid: { display: false }
          }
        }
      }
    };

    this.carProfitabilityChart = new Chart(canvas, config);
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

    if (this.profitabilityChart) {
      const purchasePrice = this.totalPurchasePrice() || 0;
      const revenue = this.totalRevenue() || 0;
      const profit = revenue - purchasePrice;
      const roi = purchasePrice > 0 ? ((profit / purchasePrice) * 100) : 0;

      this.profitabilityChart.data.datasets[0].data = [purchasePrice, revenue, profit];
      this.profitabilityChart.data.datasets[0].backgroundColor = [
        'rgba(239, 68, 68, 0.7)',
        'rgba(16, 185, 129, 0.7)',
        profit >= 0 ? 'rgba(104, 194, 217, 0.7)' : 'rgba(239, 68, 68, 0.7)'
      ];
      this.profitabilityChart.data.datasets[0].borderColor = [
        '#ef4444',
        '#10b981',
        profit >= 0 ? '#68c2d9' : '#ef4444'
      ];

      // Update title with ROI
      if (this.profitabilityChart.options.plugins?.title) {
        this.profitabilityChart.options.plugins.title.text = `ROI: ${roi.toFixed(1)}%`;
      }

      this.profitabilityChart.update();
    }

    if (this.carProfitabilityChart) {
      const displayData = this.carProfitability.slice(0, 10);
      const labels = displayData.map(car => `${car.brand} ${car.model}`);
      const purchasePrices = displayData.map(car => Math.abs(car.purchase_price)); // Ensure positive
      const revenues = displayData.map(car => Math.abs(car.revenue)); // Revenue is already positive

      this.carProfitabilityChart.data.labels = labels.length > 0 ? labels : ['No Data'];
      this.carProfitabilityChart.data.datasets[0].data = purchasePrices.length > 0 ? purchasePrices : [0];
      this.carProfitabilityChart.data.datasets[0].label = 'Purchase Price';
      this.carProfitabilityChart.data.datasets[0].backgroundColor = 'rgba(104, 194, 217, 0.7)';
      this.carProfitabilityChart.data.datasets[0].borderColor = '#68c2d9';
      this.carProfitabilityChart.data.datasets[1].data = revenues.length > 0 ? revenues : [0];
      this.carProfitabilityChart.data.datasets[1].label = 'Revenue from Reservations';
      this.carProfitabilityChart.data.datasets[1].backgroundColor = 'rgba(16, 185, 129, 0.7)';
      this.carProfitabilityChart.data.datasets[1].borderColor = '#10b981';
      this.carProfitabilityChart.update();
    }

    if (this.monthlyRevenueChart) {
      this.monthlyRevenueChart.data.labels = this.monthlyData.map(d => d.month);
      this.monthlyRevenueChart.data.datasets[0].data = this.monthlyData.map(d => d.reservations);
      this.monthlyRevenueChart.update();
    }
  }

  destroyCharts(): void {
    this.revenueChart?.destroy();
    this.profitabilityChart?.destroy();
    this.carProfitabilityChart?.destroy();
    this.monthlyRevenueChart?.destroy();
  }

  getUtilizationRate(): number {
    if (this.analytics?.utilization_rate !== undefined) {
      return Math.round(this.analytics.utilization_rate);
    }
    if (this.stats.total_cars === 0) return 0;
    // Use reserved_cars (currently in use) instead of active_reservations
    // Utilization = (cars currently in use / total cars) * 100
    const carsInUse = this.stats.reserved_cars || (this.stats.total_cars - this.stats.available_cars);
    return Math.round((carsInUse / this.stats.total_cars) * 100);
  }

  getCarsInUse(): number {
    // Get the number of cars currently in use
    return this.stats.reserved_cars || (this.stats.total_cars - this.stats.available_cars);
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

  getTotalRevenue(): number {
    // Calculate total revenue from reservations array (same source as monthly chart)
    // This ensures consistency between total revenue and monthly revenue chart
    if (!this.reservations || this.reservations.length === 0) {
      return this.stats.total_income; // Fallback to stats if no reservations data
    }

    const total = this.reservations
      .filter(res => res.status === 'completed' || res.status === 'confirmed')
      .reduce((sum, res) => sum + (res.total_price || 0), 0);

    return total;
  }

  getRevenuePerCar(): number {
    if (this.analytics?.revenue_per_car !== undefined) {
      return this.analytics.revenue_per_car;
    }
    if (this.stats.total_cars === 0) return 0;
    const totalRevenue = this.getTotalRevenue();
    return totalRevenue / this.stats.total_cars;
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
