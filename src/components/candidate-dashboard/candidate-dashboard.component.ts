import { ChangeDetectionStrategy, Component, computed, inject, signal, effect, OnInit, AfterViewInit, ViewChild, ElementRef, OnDestroy } from '@angular/core';
import { CommonModule, Location, DOCUMENT, DatePipe } from '@angular/common';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { InterviewComponent } from '../interview/interview.component';
import { ChatbotComponent } from '../chatbot/chatbot.component';
import { AuthService, User } from '../../services/auth.service';
import { InterviewService, InterviewResult, InterviewTemplate, InterviewSession } from '../../services/interview.service';
import { ConfirmationDialogComponent } from '../shared/confirmation-dialog.component';
import { ThemeService } from '../../services/theme.service';
import { ThemeCustomizerComponent } from '../shared/theme-customizer.component';
import { HeaderComponent } from '../shared/header.component';
import { FooterComponent } from '../shared/footer.component';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { NotificationService } from '../../services/notification.service';
import { TranslationService } from '../../services/translation.service';
import { takeUntil, Subject } from 'rxjs';
import { CanComponentDeactivate } from '../../guards/interview-in-progress.guard';

declare var Chart: any;

type DashboardView = 'overview' | 'practice' | 'history' | 'profile' | 'theme-settings' | 'results-summary';

@Component({
  selector: 'app-candidate-dashboard',
  standalone: true,
  imports: [CommonModule, InterviewComponent, ChatbotComponent, DatePipe, ReactiveFormsModule, FormsModule, ConfirmationDialogComponent, ThemeCustomizerComponent, HeaderComponent, FooterComponent, TranslatePipe],
  templateUrl: './candidate-dashboard.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CandidateDashboardComponent implements OnInit, AfterViewInit, OnDestroy, CanComponentDeactivate {
  // FIX: Explicitly type injected services to resolve type inference issues.
  authService: AuthService = inject(AuthService);
  interviewService: InterviewService = inject(InterviewService);
  themeService: ThemeService = inject(ThemeService);
  translationService: TranslationService = inject(TranslationService);
  private location: Location = inject(Location);
  private fb: FormBuilder = inject(FormBuilder);
  private router: Router = inject(Router);
  private notificationService: NotificationService = inject(NotificationService);

  @ViewChild('performanceChart', { static: false }) performanceChart!: ElementRef<HTMLCanvasElement>;
  @ViewChild(InterviewComponent) private interviewComponent?: InterviewComponent;
  private chartInstance: any;
  private destroy$ = new Subject<void>();

  view = signal<DashboardView>('profile');
  isLoadingView = signal(false);
  
  userSessions = computed(() => {
    const user = this.authService.currentUser();
    if (!user) return [];
    return this.interviewService.sessions()
      .filter(s => s.userId === user.id)
      .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime());
  });

  expandedResultId = signal<string | null>(null);
  expandedQuestionDetails = signal<string | null>(null);

  expandedSession = computed(() => {
    const sessionId = this.expandedResultId();
    if (!sessionId) return null;
    return this.userSessions().find(s => s.id === sessionId);
  });

  isPracticing = signal(false);
  isUserMenuOpen = signal(false);

  jobTitleFilter = signal<string>('');
  categoryFilter = signal<string>('');
  experienceFilter = signal<string>('');
  typeFilter = signal<string>('');

  availableTemplates = computed(() => {
    const allTemplates = this.interviewService.interviewTemplates();
    const userCompany = this.authService.currentUser()?.company;
    return allTemplates.filter(t => !t.company || t.company === userCompany);
  });
  
  uniqueJobTitles = computed(() => [...new Set(this.availableTemplates().map(t => t.jobTitle))]);
  uniqueCategories = computed(() => [...new Set(this.availableTemplates().map(t => t.category))]);
  uniqueExperienceLevels = computed(() => [...new Set(this.availableTemplates().map(t => t.experienceLevel))]);
  uniqueTypes = computed(() => [...new Set(this.availableTemplates().map(t => t.type))]);

  filteredTemplates = computed(() => {
    const templates = this.availableTemplates();
    const jobTitle = this.jobTitleFilter().toLowerCase();
    const category = this.categoryFilter().toLowerCase();
    const experience = this.experienceFilter();
    const type = this.typeFilter();

    return templates.filter(template => 
      (!jobTitle || template.jobTitle.toLowerCase().includes(jobTitle)) &&
      (!category || template.category.toLowerCase().includes(category)) &&
      (!experience || template.experienceLevel === experience) &&
      (!type || template.type === type)
    );
  });

  completedSessions = computed(() => this.userSessions().filter(s => s.completedAt));
  averageScore = computed(() => {
    const sessions = this.completedSessions();
    if (sessions.length === 0) return 0;
    const total = sessions.reduce((sum, s) => sum + (s.overallScore || 0), 0);
    return total / sessions.length;
  });
  highestScore = computed(() => {
    const sessions = this.completedSessions();
    if (sessions.length === 0) return 0;
    return Math.max(...sessions.map(s => s.overallScore || 0));
  });

  showLogoutConfirm = signal(false);

  profileForm = this.fb.group({
    name: ['', Validators.required],
    fatherName: [''],
    dob: [''],
    cnic: ['', [Validators.pattern(/^\d{5}-\d{7}-\d{1}$/)]],
    mobile: ['', [Validators.pattern(/^\+?\d{10,14}$/)]],
    photoUrl: ['']
  });
  isEditingProfile = signal(false);
  isSavingProfile = signal(false);
  profileUpdateStatus = signal<{ message: string, type: 'success' | 'error' } | null>(null);

  lastCompletedSessionId = signal<string | null>(null);
  lastCompletedSession = computed(() => {
      const sessionId = this.lastCompletedSessionId();
      if (!sessionId) return null;
      return this.interviewService.sessions().find(s => s.id === sessionId);
  });
  sessionResults = computed(() => {
      const currentSession = this.expandedSession() || this.lastCompletedSession();
      return currentSession?.results || [];
  });
  
  sessionVerdict = computed(() => {
      const score = this.lastCompletedSession()?.overallScore;
      if (score === undefined) return { text: this.translationService.getTranslation('common.processing'), color: 'text-text-muted'};
      if (score >= 8) return { text: this.translationService.getTranslation('common.passed'), color: 'text-emerald-400' };
      if (score >= 5) return { text: this.translationService.getTranslation('common.average'), color: 'text-cyan-400' };
      return { text: this.translationService.getTranslation('common.failed'), color: 'text-purple-400' };
  });

  showPracticeStartModal = signal(false);
  selectedTemplateForPractice = signal<InterviewTemplate | null>(null);
  practiceSessionTitle = signal('');
  
  constructor() {
     effect(() => {
      this.completedSessions();
      this.themeService.mode();
      const isLoading = this.isLoadingView();

      if (!isLoading && this.view() === 'overview' && this.performanceChart?.nativeElement) {
        this.destroyChart();
        this.createChart();
      }
    });

    effect(() => {
      const user = this.authService.currentUser();
      // Only patch if user exists and we are not currently saving
      // Also, ensure the form is enabled before patching if it was disabled
      if (user && !this.isSavingProfile()) {
        this.profileForm.patchValue({
          name: user.name,
          fatherName: user.fatherName,
          dob: user.dob,
          cnic: user.cnic,
          mobile: user.mobile,
          photoUrl: user.photoUrl,
        });
      }
    });
  }
  
  ngOnInit(): void {
    this.interviewService.fetchInterviewTemplates();
    this.interviewService.fetchInterviewSessions();
  }

  ngAfterViewInit(): void {
    if (this.view() === 'overview') {
       this.createChart();
    }
  }

  ngOnDestroy(): void {
    this.destroyChart();
    this.destroy$.next();
    this.destroy$.complete();
  }

  canDeactivate(): boolean {
    if (this.isPracticing() && this.interviewComponent) {
      return this.interviewComponent.canDeactivate();
    }
    return true;
  }

  promptForPractice(template: InterviewTemplate): void {
    this.selectedTemplateForPractice.set(template);
    this.practiceSessionTitle.set(template.jobTitle);
    this.showPracticeStartModal.set(true);
  }

  cancelPracticeStart(): void {
    this.showPracticeStartModal.set(false);
    this.selectedTemplateForPractice.set(null);
    this.practiceSessionTitle.set('');
  }

  async startPractice(): Promise<void> {
    const template = this.selectedTemplateForPractice();
    const title = this.practiceSessionTitle().trim();
    if (!template || !title) {
        this.notificationService.showError(this.translationService.getTranslation('candidateDashboard.sessionTitleRequired'));
        return;
    }

    const user = this.authService.currentUser();
    if (!user) {
        this.notificationService.showError(this.translationService.getTranslation('candidateDashboard.noUserForInterview'));
        return;
    }
    
    const sessionId = await this.interviewService.startInterviewSession(template.id, user, title);
    if (sessionId) {
        this.isPracticing.set(true);
        this.lastCompletedSessionId.set(null);
    } else {
        // Error notification handled by service
    }
    this.cancelPracticeStart();
  }

  handleInterviewCompletion(sessionId: string | null): void {
    if (sessionId) {
      this.lastCompletedSessionId.set(sessionId);
      this.setView('results-summary');
    }
    this.isPracticing.set(false);
    this.interviewService.fetchInterviewSessions();
  }

  private destroyChart(): void {
    if (this.chartInstance) {
      this.chartInstance.destroy();
      this.chartInstance = null;
    }
  }

  private createChart(): void {
    if (!this.performanceChart?.nativeElement || this.completedSessions().length === 0) return;
    
    setTimeout(() => {
      if (!this.performanceChart?.nativeElement) return;
      const ctx = this.performanceChart.nativeElement.getContext('2d');
      if (!ctx) return;
      
      const isLightTheme = this.themeService.mode() === 'light';
      const gridColor = isLightTheme ? 'rgba(0, 0, 0, 0.1)' : 'rgba(255, 255, 255, 0.1)';
      const labelColor = isLightTheme ? '#374151' : '#E5E7EB';
      
      const reversedSessions = [...this.completedSessions()].reverse();
      const labels = reversedSessions.map((_, i) => this.translationService.getTranslation('candidateDashboard.sessionLabel', { num: i + 1 }));
      const overallScores = reversedSessions.map(s => s.overallScore || 0);

      const createGradient = (color: string) => {
        const gradient = ctx.createLinearGradient(0, 0, 0, 400);
        gradient.addColorStop(0, `${color}60`);
        gradient.addColorStop(1, `${color}10`);
        return gradient;
      };

      this.chartInstance = new Chart(ctx, {
        type: 'line',
        data: {
          labels: labels,
          datasets: [{
            label: this.translationService.getTranslation('common.overallScore'),
            data: overallScores,
            backgroundColor: createGradient('#22D3EE'),
            borderColor: '#22D3EE',
            borderWidth: 2,
            pointBackgroundColor: '#FFFFFF',
            pointBorderColor: '#22D3EE',
            pointHoverBackgroundColor: '#22D3EE',
            pointHoverBorderColor: '#FFFFFF',
            tension: 0.4,
            fill: true,
          }],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            y: { beginAtZero: true, max: 10, grid: { color: gridColor }, ticks: { color: labelColor } },
            x: { grid: { display: false }, ticks: { color: labelColor } },
          },
        },
      });
    }, 10);
  }

  confirmLogout(): void {
    this.showLogoutConfirm.set(true);
    this.isUserMenuOpen.set(false);
  }
  
  logout(confirmed: boolean): void {
    if(confirmed) this.authService.logout();
    this.showLogoutConfirm.set(false);
  }

  goBack(): void { this.location.back(); }
  
  setView(newView: DashboardView): void {
    this.isUserMenuOpen.set(false);
    if (this.view() === newView) return;
    
    this.isLoadingView.set(true);
    this.isPracticing.set(false);
    this.isEditingProfile.set(false); // Reset editing state when changing views

    setTimeout(() => {
      this.view.set(newView);
      this.isLoadingView.set(false);
    }, 300);
  }
  
  toggleResultExpansion(sessionId: string): void {
    this.expandedResultId.update(current => current === sessionId ? null : sessionId);
  }

  toggleQuestionDetails(questionId: string): void {
    this.expandedQuestionDetails.update(current => (current === questionId ? null : questionId));
  }
  
  onFileChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files[0]) {
      const file = input.files[0];
      const reader = new FileReader();
      reader.onload = () => {
        this.profileForm.patchValue({ photoUrl: reader.result as string });
      };
      reader.readAsDataURL(file);
    }
  }

  editProfile(): void {
    this.isEditingProfile.set(true);
    this.profileUpdateStatus.set(null);
    // Ensure form is populated with latest data when starting to edit
    const user = this.authService.currentUser();
    if (user) {
      this.profileForm.patchValue({
        name: user.name,
        fatherName: user.fatherName,
        dob: user.dob,
        cnic: user.cnic,
        mobile: user.mobile,
        photoUrl: user.photoUrl,
      });
    }
  }

  cancelEdit(): void {
    this.isEditingProfile.set(false);
    this.profileUpdateStatus.set(null);
    // Reset form to original values from auth service
    const user = this.authService.currentUser();
    if (user) {
      this.profileForm.patchValue({
        name: user.name,
        fatherName: user.fatherName,
        dob: user.dob,
        cnic: user.cnic,
        mobile: user.mobile,
        photoUrl: user.photoUrl,
      });
    }
  }

  saveProfile(): void {
    if (this.profileForm.invalid) {
      this.profileForm.markAllAsTouched();
      this.notificationService.showError(this.translationService.getTranslation('candidateDashboard.ensureFields'));
      this.profileUpdateStatus.set({ message: this.translationService.getTranslation('candidateDashboard.ensureFields'), type: 'error' });
      return;
    }
    this.isSavingProfile.set(true);
    this.profileUpdateStatus.set(null);
    this.authService.updateUserProfile(this.profileForm.value)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (response) => {
          if (response.success) {
            this.notificationService.showSuccess(this.translationService.getTranslation('candidateDashboard.profileUpdateSuccess'));
            this.profileUpdateStatus.set({ message: this.translationService.getTranslation('candidateDashboard.profileUpdateSuccess'), type: 'success' });
            this.isEditingProfile.set(false);
          } else {
            this.notificationService.showError(response.message || this.translationService.getTranslation('candidateDashboard.profileUpdateError'));
            this.profileUpdateStatus.set({ message: response.message || this.translationService.getTranslation('candidateDashboard.profileUpdateError'), type: 'error' });
          }
        },
        error: (err) => {
          console.error('Profile update failed:', err);
          this.notificationService.showError(this.translationService.getTranslation('candidateDashboard.profileUpdateError') + ': ' + (err.message || err.error?.message));
          this.profileUpdateStatus.set({ message: this.translationService.getTranslation('candidateDashboard.profileUpdateError'), type: 'error' });
        },
        complete: () => {
          this.isSavingProfile.set(false);
        }
      });
  }
  
  onJobTitleFilterChange(event: Event): void { this.jobTitleFilter.set((event.target as HTMLInputElement).value); }
  onCategoryFilterChange(event: Event): void { this.categoryFilter.set((event.target as HTMLInputElement).value); }
  onExperienceFilterChange(event: Event): void { this.experienceFilter.set((event.target as HTMLSelectElement).value); }
  onTypeFilterChange(event: Event): void { this.typeFilter.set((event.target as HTMLSelectElement).value); }
  resetFilters(): void {
    this.jobTitleFilter.set('');
    this.categoryFilter.set('');
    this.experienceFilter.set('');
    this.typeFilter.set('');
  }
  
  getScoreColorClass(score: number): string {
    if (score >= 8) return 'text-emerald-400';
    if (score >= 5) return 'text-cyan-400';
    return 'text-purple-400';
  }
  
  viewCertificate(sessionId: string): void {
    this.router.navigate(['/certificate', sessionId]);
  }
}