import { ChangeDetectionStrategy, Component, computed, inject, signal, effect, AfterViewInit, ViewChild, ElementRef, OnDestroy } from '@angular/core';
import { CommonModule, DatePipe, Location } from '@angular/common';
import { RouterLink } from '@angular/router';
import { InterviewService, InterviewSession } from '../../services/interview.service';
import { ThemeService } from '../../services/theme.service';
import { HeaderComponent } from '../shared/header.component';
import { FooterComponent } from '../shared/footer.component';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { AuthService } from '../../services/auth.service';

declare var Chart: any;

@Component({
  selector: 'app-analytics-dashboard',
  standalone: true,
  imports: [CommonModule, DatePipe, HeaderComponent, FooterComponent, RouterLink, TranslatePipe],
  templateUrl: './analytics-dashboard.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AnalyticsDashboardComponent implements AfterViewInit, OnDestroy {
  // FIX: Explicitly type injected services to resolve type inference issues.
  private interviewService: InterviewService = inject(InterviewService);
  private themeService: ThemeService = inject(ThemeService);
  private location: Location = inject(Location);
  private authService: AuthService = inject(AuthService);
  private translationService: TranslationService = inject(TranslationService);

  @ViewChild('scoreTrendChart', { static: false }) scoreTrendChart!: ElementRef<HTMLCanvasElement>;
  @ViewChild('completionRateChart', { static: false }) completionRateChart!: ElementRef<HTMLCanvasElement>;
  @ViewChild('performanceByCategoryChart', { static: false }) performanceByCategoryChart!: ElementRef<HTMLCanvasElement>;

  private charts: any[] = [];

  allSessions = computed(() => {
    const sessions = this.interviewService.sessions();
    const currentUser = this.authService.currentUser();
    if (!currentUser) return [];

    // Admins see all, candidates only see their own
    if (currentUser.role === 'candidate') {
      return sessions.filter(s => s.userId === currentUser.id);
    }
    return sessions;
  });

  completedSessions = computed(() => this.allSessions().filter(s => !!s.completedAt));
  
  constructor() {
    effect(() => {
      this.themeService.mode(); // React to theme changes
      this.allSessions(); // React to data changes
      // When either changes, destroy and recreate charts
      this.destroyCharts();
      this.createCharts();
    });
  }

  ngAfterViewInit(): void {
    // Initial fetch and chart creation
    this.interviewService.fetchInterviewTemplates();
    this.interviewService.fetchInterviewSessions();
    this.createCharts();
  }

  ngOnDestroy(): void {
    this.destroyCharts();
  }

  private destroyCharts(): void {
    this.charts.forEach(chart => chart.destroy());
    this.charts = [];
  }

  private createCharts(): void {
    // Use a small timeout to ensure canvas elements are available after a view change
    setTimeout(() => {
      this.createScoreTrendChart();
      this.createCompletionRateChart();
      this.createPerformanceByCategoryChart();
    }, 50);
  }

  private createScoreTrendChart(): void {
    if (!this.scoreTrendChart?.nativeElement || this.completedSessions().length === 0) return;
    
    const ctx = this.scoreTrendChart.nativeElement.getContext('2d');
    const sessions = [...this.completedSessions()].sort((a,b) => new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime());
    
    const labels = sessions.map((s, i) => `${this.translationService.getTranslation('candidateDashboard.sessionLabel', { num: i + 1 })} (${new Date(s.startedAt).toLocaleDateString()})`);
    const data = sessions.map(s => s.overallScore);

    const chart = new Chart(ctx, this.getChartConfig(
      'line',
      labels,
      [{ label: this.translationService.getTranslation('analytics.averageScore'), data, tension: 0.4, fill: true }],
      { y: { beginAtZero: true, max: 10 } }
    ));
    this.charts.push(chart);
  }

  private createCompletionRateChart(): void {
    if (!this.completionRateChart?.nativeElement || this.allSessions().length === 0) return;
    
    const ctx = this.completionRateChart.nativeElement.getContext('2d');
    const completed = this.completedSessions().length;
    const abandoned = this.allSessions().length - completed;
    
    const chart = new Chart(ctx, this.getChartConfig(
      'doughnut',
      [this.translationService.getTranslation('analytics.completed'), this.translationService.getTranslation('analytics.abandoned')],
      [{ label: 'Sessions', data: [completed, abandoned] }],
      {},
      { cutout: '60%' }
    ));
    this.charts.push(chart);
  }

  private createPerformanceByCategoryChart(): void {
    if (!this.performanceByCategoryChart?.nativeElement || this.completedSessions().length === 0) return;

    const ctx = this.performanceByCategoryChart.nativeElement.getContext('2d');
    const templates = this.interviewService.interviewTemplates();
    const performanceData: { [key: string]: { total: number, count: number } } = {};

    this.completedSessions().forEach(session => {
        const template = templates.find(t => t.id === session.templateId);
        if (template && session.overallScore !== undefined) {
            const category = template.category;
            if (!performanceData[category]) {
                performanceData[category] = { total: 0, count: 0 };
            }
            performanceData[category].total += session.overallScore;
            performanceData[category].count++;
        }
    });

    const labels = Object.keys(performanceData);
    if (labels.length === 0) return; // No categorized data
    
    const data = labels.map(label => performanceData[label].total / performanceData[label].count);

    const chart = new Chart(ctx, this.getChartConfig(
      'bar',
      labels,
      [{ label: this.translationService.getTranslation('analytics.averageScore'), data }],
      { y: { beginAtZero: true, max: 10 } }
    ));
    this.charts.push(chart);
  }

  private getChartConfig(type: string, labels: string[], datasets: any[], scales: any, options: any = {}): any {
    const isLightTheme = this.themeService.mode() === 'light';
    const gridColor = isLightTheme ? 'rgba(0, 0, 0, 0.1)' : 'rgba(255, 255, 255, 0.1)';
    const labelColor = isLightTheme ? '#374151' : '#E5E7EB';
    const primaryAccent = getComputedStyle(document.documentElement).getPropertyValue('--color-primary-accent').trim();
    const secondaryAccent = getComputedStyle(document.documentElement).getPropertyValue('--color-secondary-accent').trim();

    const createGradient = (ctx: CanvasRenderingContext2D) => {
      const gradient = ctx.createLinearGradient(0, 0, 0, 400);
      gradient.addColorStop(0, `${primaryAccent}60`);
      gradient.addColorStop(1, `${secondaryAccent}10`);
      return gradient;
    };
    
    const colors = [primaryAccent, '#ff3864', secondaryAccent, '#334E68', '#5D7A68', '#ff8c42'];

    return {
      type: type,
      data: {
        labels: labels,
        datasets: datasets.map((ds: any, index: number) => ({
          ...ds,
          backgroundColor: type === 'doughnut' ? colors : (this.scoreTrendChart?.nativeElement ? createGradient(this.scoreTrendChart.nativeElement.getContext('2d')) : colors[index % colors.length]),
          borderColor: primaryAccent,
          borderWidth: type === 'line' ? 2 : 0,
          pointBackgroundColor: '#FFFFFF',
          pointBorderColor: primaryAccent,
          hoverOffset: type === 'doughnut' ? 8 : 0,
        })),
      },
      options: {
        ...options,
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: type !== 'line', labels: { color: labelColor } },
          tooltip: {
             backgroundColor: isLightTheme ? 'rgba(255, 255, 255, 0.9)' : 'rgba(17, 28, 51, 0.8)',
             titleColor: labelColor,
             bodyColor: labelColor,
             borderColor: gridColor,
             borderWidth: 1,
          }
        },
        scales: {
          ...scales,
          y: { ...scales.y, grid: { color: gridColor }, ticks: { color: labelColor } },
          x: { ...scales.x, grid: { display: type === 'bar' ? true : false, color: gridColor }, ticks: { color: labelColor } },
        },
      },
    };
  }

  goBack(): void {
    this.location.back();
  }
}
