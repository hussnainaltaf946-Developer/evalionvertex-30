import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService, UserRole } from '../../services/auth.service';
import { HeaderComponent } from '../shared/header.component';
import { FooterComponent } from '../shared/footer.component';
import { NotificationService } from '../../services/notification.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, HeaderComponent, FooterComponent, TranslatePipe],
  templateUrl: './login.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginComponent {
  private fb: FormBuilder = inject(FormBuilder);
  // FIX: Explicitly type injected services to resolve type inference issues.
  private authService: AuthService = inject(AuthService);
  private notificationService: NotificationService = inject(NotificationService);
  private router: Router = inject(Router);
  private translationService: TranslationService = inject(TranslationService);

  loginState = signal<'login' | 'forgot-password' | 'reset-sent'>('login');
  isSubmitting = signal(false);
  loginError = signal<string | null>(null);

  loginForm = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
    rememberMe: [true]
  });

  forgotPasswordForm = this.fb.group({
    email: ['', [Validators.required, Validators.email]]
  });

  activeRole = signal<UserRole | 'admin'>('candidate');
  activeDemoAccount = signal<'admin' | 'candidate' | null>(null);
  showPassword = signal(false);
  currentYear = new Date().getFullYear();

  setActiveRole(role: UserRole | 'admin'): void {
    this.activeRole.set(role);
  }

  togglePasswordVisibility(): void {
    this.showPassword.update(value => !value);
  }
  
  forgotPassword(): void {
    this.loginState.set('forgot-password');
  }

  requestPasswordReset(): void {
    if (this.forgotPasswordForm.invalid) {
      this.notificationService.showError(this.translationService.getTranslation('login.validEmailRequired'));
      return;
    }
    // In a real app, this is where you'd call a service to send the reset email.
    this.loginState.set('reset-sent');
  }

  backToLogin(): void {
    this.loginState.set('login');
  }

  resetForm(): void {
    this.loginForm.reset({
      email: '',
      password: '',
      rememberMe: true
    });
    this.loginError.set(null);
    this.activeDemoAccount.set(null);
  }

  selectDemoAccount(type: 'admin' | 'candidate'): void {
    this.activeDemoAccount.set(type);
    if (type === 'admin') {
      this.loginForm.patchValue({
        email: 'hussnainmr07@gmail.com',
        password: 'password123'
      });
      this.activeRole.set('admin');
    } else {
      this.loginForm.patchValue({
        email: 'candidate@example.com',
        password: 'password123'
      });
      this.activeRole.set('candidate');
    }
    this.loginError.set(null);
  }

  onSubmit(): void {
    if (this.loginForm.invalid) {
      this.notificationService.showError(this.translationService.getTranslation('login.validCredentialsRequired'));
      return;
    }

    this.isSubmitting.set(true);
    this.loginError.set(null);
    const { email, password, rememberMe } = this.loginForm.value;

    this.authService.login(email!, password!, !!rememberMe).subscribe({
      next: (response) => {
        // On success, the auth service handles navigation and shows success notification
      },
      error: (err) => {
        this.isSubmitting.set(false);
        
        // Network error (status 0) or offline
        if (err.status === 0 || (typeof navigator !== 'undefined' && !navigator.onLine)) {
          this.loginError.set(this.translationService.getTranslation('login.networkError'));
        } else if (err.status === 401) {
          // Unauthorized - Invalid Credentials
          this.loginError.set(this.translationService.getTranslation('login.invalidCredentials'));
        } else if (err.status === 403) {
          // Forbidden - Account Disabled
          this.loginError.set(this.translationService.getTranslation('login.accountDisabled'));
        } else {
          // Generic fallback for other HTTP errors.
          this.loginError.set(this.translationService.getTranslation('login.serverError'));
        }
      },
      complete: () => {
        this.isSubmitting.set(false);
      }
    });
  }
}