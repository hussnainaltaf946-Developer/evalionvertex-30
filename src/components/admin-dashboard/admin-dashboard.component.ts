import { ChangeDetectionStrategy, Component, computed, inject, signal, OnInit, effect, OnDestroy } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators, AbstractControl } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService, User, UserRole } from '../../services/auth.service';
import { InterviewService, InterviewTemplate, InterviewResult, InterviewTemplateType, InterviewSession, SessionStatus } from '../../services/interview.service';
import { GeminiService } from '../../services/gemini.service';
import { ConfirmationDialogComponent } from '../shared/confirmation-dialog.component';
import { ThemeCustomizerComponent } from '../shared/theme-customizer.component';
import { HeaderComponent } from '../shared/header.component';
import { ThemeService } from '../../services/theme.service';
import { FooterComponent } from '../shared/footer.component';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { NotificationService } from '../../services/notification.service';
import { TranslationService } from '../../services/translation.service';
import { takeUntil, Subject } from 'rxjs';

type AdminDashboardView = 'templates' | 'sessions' | 'users' | 'theme-settings';

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, DatePipe, RouterLink, ConfirmationDialogComponent, ThemeCustomizerComponent, HeaderComponent, FooterComponent, TranslatePipe],
  templateUrl: './admin-dashboard.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminDashboardComponent implements OnInit, OnDestroy {
  // FIX: Explicitly type injected services to resolve type inference issues.
  authService: AuthService = inject(AuthService);
  interviewService: InterviewService = inject(InterviewService);
  geminiService: GeminiService = inject(GeminiService);
  themeService: ThemeService = inject(ThemeService);
  translationService: TranslationService = inject(TranslationService);
  private router: Router = inject(Router);
  private fb: FormBuilder = inject(FormBuilder);
  private notificationService: NotificationService = inject(NotificationService);
  private destroy$ = new Subject<void>();
  
  view = signal<AdminDashboardView>('templates');
  isLoadingView = signal(false);
  currentYear = new Date().getFullYear();
  isUserMenuOpen = signal(false);
  currentUser = this.authService.currentUser;

  isSuperAdmin = computed(() => this.currentUser()?.role === 'super-admin');
  
  canAccessManagerFeatures = computed(() => {
    const role = this.currentUser()?.role;
    return role === 'super-admin' || role === 'content-manager';
  });
  
  templates = computed(() => {
    const allTemplates = this.interviewService.interviewTemplates();
    if (this.isSuperAdmin()) {
      return allTemplates;
    }
    const adminCompany = this.authService.currentUser()?.company;
    return allTemplates.filter(t => !t.company || t.company === adminCompany);
  });

  isGenerating = signal(false);
  generationError = signal<string | null>(null);
  expandedTemplateId = signal<string | null>(null);
  expandedResultId = signal<string | null>(null);
  templateToDelete = signal<InterviewTemplate | null>(null);
  showLogoutConfirm = signal(false);

  templateForm = this.fb.group({
    jobTitle: ['', Validators.required],
    category: ['Software Engineering', Validators.required],
    experienceLevel: ['Senior', Validators.required],
    questionCount: [5, [Validators.required, Validators.min(1), Validators.max(10)]],
    type: ['technical' as InterviewTemplateType, Validators.required],
    company: [''],
    difficulty: ['Medium', Validators.required],
    tone: ['Formal', Validators.required]
  });

  allSessions = computed(() => {
    let sessions = this.interviewService.sessions();
    if (!this.isSuperAdmin()) {
        const adminCompany = this.authService.currentUser()?.company;
        sessions = sessions.filter(s => s.company === adminCompany);
    }
    return sessions.sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime());
  });

  sessionResults = computed(() => {
    const sessionId = this.expandedResultId();
    if (!sessionId) return [];
    const session = this.allSessions().find(s => s.id === sessionId);
    return session?.results || [];
  });
  
  filteredTotalSubmissions = computed(() => this.allSessions().length);
  filteredAverageScore = computed(() => {
    const sessions = this.allSessions().filter(s => s.overallScore !== undefined);
    if (sessions.length === 0) return 0;
    const total = sessions.reduce((sum, s) => sum + s.overallScore!, 0);
    return total / sessions.length;
  });

  _allUsers = signal<User[]>([]);
  allUsers = computed(() => {
    const users = this._allUsers();
    if (this.isSuperAdmin()) return users;
    const adminCompany = this.authService.currentUser()?.company;
    return users.filter(u => u.company === adminCompany || (u.companyName && u.companyName === adminCompany));
  });

  userToToggleStatus = signal<User | null>(null);
  showUserStatusConfirm = signal(false);
  sessionToUpdate = signal<{ session: InterviewSession, action: 'approved' | 'rejected' } | null>(null);
  showSessionConfirm = signal(false);
  availableRoles: UserRole[] = ['candidate', 'content-manager', 'super-admin'];

  rolesForEditing = computed(() => {
    if (this.isSuperAdmin()) {
      return this.availableRoles;
    }
    return this.availableRoles.filter(role => role !== 'super-admin');
  });

  showCreateUserForm = signal(false);
  isCreatingUser = signal(false);
  newUserForm = this.fb.group({
    name: ['', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]],
    role: ['candidate' as UserRole, Validators.required],
    companyName: [''],
    companyLogo: [''],
    companyRegistrationNumber: ['']
  });
  newCompanyLogoPreview = signal<string | null>(null);
  createUserStatus = signal<{ message: string, type: 'success' | 'error' } | null>(null);

  constructor() {
    effect(() => {
      const roleControl = this.newUserForm.get('role');
      const companyNameControl = this.newUserForm.get('companyName');
      const companyLogoControl = this.newUserForm.get('companyLogo');
      const companyRegNoControl = this.newUserForm.get('companyRegistrationNumber');

      if (!roleControl || !companyNameControl || !companyLogoControl || !companyRegNoControl) return;

      const role = roleControl.value;
      const isManagerOrAdmin = role === 'super-admin' || role === 'content-manager';
      const required = isManagerOrAdmin ? [Validators.required] : [];
      
      companyNameControl.setValidators(required);
      companyLogoControl.setValidators(required);
      companyRegNoControl.setValidators(required);
      
      companyNameControl.updateValueAndValidity();
      companyLogoControl.updateValueAndValidity();
      companyRegNoControl.updateValueAndValidity();
    });

    effect(() => {
      if (this.view() === 'users') {
        this.fetchUsers();
      }
      if (this.isSuperAdmin()) {
        this.templateForm.get('company')?.setValidators([]);
      } else {
        const userCompany = this.authService.currentUserCompanyName() || this.authService.currentUserCompany();
        this.templateForm.get('company')?.setValue(userCompany || '');
        this.templateForm.get('company')?.setValidators([Validators.required]);
      }
      this.templateForm.get('company')?.updateValueAndValidity();
    });
  }

  ngOnInit(): void {
    this.interviewService.fetchInterviewTemplates();
    this.interviewService.fetchInterviewSessions();
    this.fetchUsers();
  }
  
  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  fetchUsers(): void {
    this.authService.getAllUsers().pipe(
      takeUntil(this.destroy$)
    ).subscribe({
      next: users => this._allUsers.set(users),
      error: err => {
        console.error('Failed to fetch users:', err);
        this._allUsers.set([]);
        this.notificationService.showError('Failed to load user list.');
      }
    });
  }

  confirmLogout(): void {
    this.showLogoutConfirm.set(true);
    this.isUserMenuOpen.set(false);
  }

  handleLogout(confirmed: boolean): void {
    if (confirmed) this.authService.logout();
    this.showLogoutConfirm.set(false);
  }
  
  setView(newView: AdminDashboardView): void {
    this.isUserMenuOpen.set(false);
    if (this.view() === newView) return;
    this.isLoadingView.set(true);
    this.showCreateUserForm.set(false);
    setTimeout(() => {
      this.view.set(newView);
      this.isLoadingView.set(false);
    }, 300);
  }

  goBack(): void { this.setView('templates'); }

  generateAndSaveTemplate(): void {
    if (this.templateForm.invalid) {
      this.templateForm.markAllAsTouched();
      this.notificationService.showError(this.translationService.getTranslation('adminDashboard.templateFormErrors'));
      return;
    }
    
    this.isGenerating.set(true);
    this.generationError.set(null);
    const { jobTitle, category, experienceLevel, questionCount, type, company, difficulty, tone } = this.templateForm.value;
    
    const adminUser = this.currentUser();
    if (!adminUser) {
        this.generationError.set(this.translationService.getTranslation('adminDashboard.profileNotLoggedIn'));
        this.isGenerating.set(false);
        return;
    }

    this.geminiService.generateInterviewQuestions(jobTitle!, category!, experienceLevel!, questionCount!, difficulty!, tone!)
      .then(questions => {
        if (questions) {
          const newTemplateData = {
            jobTitle: jobTitle!,
            category: category!,
            experienceLevel: experienceLevel!,
            questions: questions,
            type: type!,
            company: company || (adminUser.role !== 'super-admin' ? (adminUser.companyName || adminUser.company) : undefined)
          };
          
          this.interviewService.addInterviewTemplate(newTemplateData, adminUser);
          this.templateForm.reset({ 
            category: 'Software Engineering', 
            experienceLevel: 'Senior', 
            questionCount: 5, 
            type: 'technical', 
            company: this.templateForm.get('company')?.value,
            difficulty: 'Medium',
            tone: 'Formal'
          });
        }
      })
      .catch(err => {
        console.error('Question generation failed in component:', err);
        this.generationError.set(this.translationService.getTranslation('adminDashboard.generationError'));
      })
      .finally(() => {
        this.isGenerating.set(false);
      });
  }

  confirmDeleteTemplate(template: InterviewTemplate): void { this.templateToDelete.set(template); }
  
  handleDelete(confirmed: boolean): void {
    if (confirmed && this.templateToDelete()) {
      this.interviewService.deleteInterviewTemplate(this.templateToDelete()!.id);
    }
    this.templateToDelete.set(null);
  }
  
  toggleTemplateExpansion(templateId: string): void {
    this.expandedTemplateId.update(current => (current === templateId ? null : templateId));
  }
  
  toggleResultExpansion(sessionId: string): void {
    this.expandedResultId.update(current => (current === sessionId ? null : sessionId));
  }
  
  confirmUpdateSession(session: InterviewSession, action: 'approved' | 'rejected'): void {
    this.sessionToUpdate.set({ session, action });
    this.showSessionConfirm.set(true);
  }

  handleUpdateSession(confirmed: boolean): void {
    const update = this.sessionToUpdate();
    if (confirmed && update) {
      this.interviewService.updateSessionStatus(update.session.id, update.action).then(() => {
      }).catch(err => {
      });
    }
    this.sessionToUpdate.set(null);
    this.showSessionConfirm.set(false);
  }
  
  viewCertificate(sessionId: string): void {
    this.router.navigate(['/certificate', sessionId]);
  }

  confirmToggleUserStatus(user: User): void {
    this.userToToggleStatus.set(user);
    this.showUserStatusConfirm.set(true);
  }

  handleToggleUserStatus(confirmed: boolean): void {
    const userToToggle = this.userToToggleStatus();
    if (confirmed && userToToggle) {
      this.authService.toggleUserStatus(userToToggle.id).subscribe({
        next: (response) => {
            if (response.success) {
                this.notificationService.showSuccess(`User status updated successfully.`);
                this.fetchUsers();
            } else {
                this.notificationService.showError(response.message || 'Failed to toggle user status.');
            }
        },
        error: (err) => {
            console.error('Failed to toggle user status:', err);
        }
      });
    }
    this.userToToggleStatus.set(null);
    this.showUserStatusConfirm.set(false);
  }

  changeUserRole(userId: string, event: Event): void {
    const newRole = (event.target as HTMLSelectElement).value as UserRole;
    if (this.currentUser()?.id === userId && this.currentUser()?.role === 'super-admin') {
      this.notificationService.showError(this.translationService.getTranslation('adminDashboard.roleChangeSelfError'));
      const selectElement = event.target as HTMLSelectElement;
      selectElement.value = this.currentUser()!.role;
      return;
    }

    this.authService.updateUserRole(userId, newRole).subscribe({
      next: (response) => {
        if (response.success) {
          this.notificationService.showSuccess(`User role updated to ${newRole}.`);
          this.fetchUsers();
        } else {
          this.notificationService.showError(response.message || "Failed to update user role.");
        }
      },
      error: (err) => {
        console.error('Failed to update user role:', err);
        this.fetchUsers();
      }
    });
  }

  onNewUserFileChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files[0]) {
      const file = input.files[0];
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result as string;
        this.newCompanyLogoPreview.set(result);
        this.newUserForm.patchValue({ companyLogo: result });
      };
      reader.readAsDataURL(file);
    }
  }

  createUser(): void {
    if (this.newUserForm.invalid) {
      this.newUserForm.markAllAsTouched();
      this.createUserStatus.set({ message: this.translationService.getTranslation('adminDashboard.createUserFormErrors'), type: 'error' });
      return;
    }
    this.isCreatingUser.set(true);
    this.createUserStatus.set(null);
    const userData = this.newUserForm.value;
    
    const currentAdminCompany = this.authService.currentUser()?.companyName || this.authService.currentUser()?.company;
    const isCreatingManagerOrAdmin = userData.role === 'super-admin' || userData.role === 'content-manager';

    const finalUserData = {
        ...userData,
        company: isCreatingManagerOrAdmin ? userData.companyName : (userData.companyName || 'Unaffiliated'),
        companyName: isCreatingManagerOrAdmin ? userData.companyName : undefined,
        companyLogo: isCreatingManagerOrAdmin ? userData.companyLogo : undefined,
        companyRegistrationNumber: isCreatingManagerOrAdmin ? userData.companyRegistrationNumber : undefined,
    };

    this.authService.createUser(finalUserData as any).subscribe({
      next: (response) => {
        if (response.success) {
          this.createUserStatus.set({ message: this.translationService.getTranslation('adminDashboard.userCreatedSuccess'), type: 'success' });
          this.fetchUsers();
          this.resetNewUserForm();
        } else {
          this.createUserStatus.set({ message: response.message || this.translationService.getTranslation('adminDashboard.userCreatedError'), type: 'error' });
        }
      },
      error: (err) => {
        this.createUserStatus.set({ message: err.error?.message || this.translationService.getTranslation('adminDashboard.userCreatedError'), type: 'error' });
      },
      complete: () => {
        this.isCreatingUser.set(false);
      }
    });
  }

  resetNewUserForm(): void {
    this.newUserForm.reset({ role: 'candidate', companyName: '', companyLogo: '', companyRegistrationNumber: '' });
    this.newCompanyLogoPreview.set(null);
    this.showCreateUserForm.set(false);
  }
  
  getScoreColorClass(score: number): string {
    if (score >= 8) return 'text-emerald-400';
    if (score >= 5) return 'text-cyan-400';
    return 'text-purple-400';
  }

  getCombinedStrengths(result: InterviewResult): string[] {
    if (!result?.evaluation?.metrics) return [];
    const { accuracy, clarity, confidence } = result.evaluation.metrics;
    return [
      ...(accuracy?.strengths || []),
      ...(clarity?.strengths || []),
      ...(confidence?.strengths || [])
    ];
  }

  getCombinedImprovements(result: InterviewResult): string[] {
    if (!result?.evaluation?.metrics) return [];
    const { accuracy, clarity, confidence } = result.evaluation.metrics;
    return [
      ...(accuracy?.areasForImprovement || []),
      ...(clarity?.areasForImprovement || []),
      ...(confidence?.areasForImprovement || [])
    ];
  }
}