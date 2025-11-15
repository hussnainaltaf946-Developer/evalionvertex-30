import { ChangeDetectionStrategy, Component, inject, signal, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators, ValidatorFn } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { HeaderComponent } from '../shared/header.component';
import { NotificationService } from '../../services/notification.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { HttpErrorResponse } from '@angular/common/http';
import { TranslationService } from '../../services/translation.service';
import { FooterComponent } from '../shared/footer.component';

// Custom validator to check if passwords match
export const passwordsMatchValidator: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const password = control.get('password');
  const confirmPassword = control.get('confirmPassword');
  
  if (password && confirmPassword && password.value !== confirmPassword.value) {
    // Set the error on the confirmPassword field to display the message there
    confirmPassword.setErrors({ passwordsMismatch: true });
    return { passwordsMismatch: true };
  }
  
  // If they match, remove the error from the confirmPassword field
  if (confirmPassword?.hasError('passwordsMismatch')) {
    confirmPassword.setErrors(null);
  }

  return null;
};

@Component({
  selector: 'app-signup',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, HeaderComponent, FooterComponent, TranslatePipe],
  templateUrl: './signup.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignupComponent {
  private fb: FormBuilder = inject(FormBuilder);
  // FIX: Explicitly type injected services to resolve type inference issues.
  private authService: AuthService = inject(AuthService);
  private notificationService: NotificationService = inject(NotificationService);
  private router: Router = inject(Router);
  private translationService: TranslationService = inject(TranslationService);


  @ViewChild('photoUpload') photoUploadInput!: ElementRef<HTMLInputElement>;
  
  isSubmitting = signal(false);
  signupError = signal<string | null>(null);
  showPassword = signal(false);
  showConfirmPassword = signal(false);
  photoPreview = signal<string | null>(null);
  fileName = signal<string | null>(null);

  signupForm = this.fb.group({
    name: ['', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]],
    confirmPassword: ['', Validators.required],
    company: [''],
    fatherName: [''],
    dob: [''],
    cnic: ['', [Validators.pattern(/^\d{5}-\d{7}-\d{1}$/)]],
    mobile: ['', [Validators.pattern(/^\+?\d{10,14}$/)]],
    photoUrl: [''],
    agreeToTerms: [false, Validators.requiredTrue]
  }, { validators: passwordsMatchValidator });

  constructor() {}

  togglePasswordVisibility(): void {
    this.showPassword.update(value => !value);
  }
  
  toggleConfirmPasswordVisibility(): void {
    this.showConfirmPassword.update(value => !value);
  }
  
  onFileChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files[0]) {
      const file = input.files[0];
      this.fileName.set(file.name);
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result as string;
        this.photoPreview.set(result);
        this.signupForm.patchValue({ photoUrl: result });
      };
      reader.readAsDataURL(file);
    }
  }

  resetForm(): void {
    this.signupForm.reset({
      name: '',
      email: '',
      password: '',
      confirmPassword: '',
      company: '',
      fatherName: '',
      dob: '',
      cnic: '',
      mobile: '',
      photoUrl: '',
      agreeToTerms: false
    });
    this.photoPreview.set(null);
    this.fileName.set(null);
    if (this.photoUploadInput) {
      this.photoUploadInput.nativeElement.value = '';
    }
  }

  onSubmit(): void {
    this.signupForm.updateValueAndValidity(); // Trigger validation check
    if (this.signupForm.invalid) {
      this.signupForm.markAllAsTouched();
      this.notificationService.showError('Please correct the errors in the form before submitting.');
      return;
    }

    this.isSubmitting.set(true);
    this.signupError.set(null);
    
    const { confirmPassword, agreeToTerms, ...userData } = this.signupForm.value as any;
    
    this.authService.signUp(userData).subscribe({
      next: (response) => {
        // Success handling (state update, navigation, notification) is now managed by the AuthService.
        if (response.success) {
          this.notificationService.showSuccess('Signup successful! Welcome.');
        }
      },
      error: (err: HttpErrorResponse) => {
        if (err.error?.message) {
            // Use the specific message from the backend (e.g., "User with this email already exists.")
            this.signupError.set(err.error.message);
        } else if (err.status === 0) {
            this.signupError.set(this.translationService.getTranslation('login.networkError'));
        } else {
            // Fallback for other errors
            this.signupError.set(this.translationService.getTranslation('signup.signupFailed'));
        }
        console.error('Signup failed in component:', err);
        this.isSubmitting.set(false);
      },
      complete: () => {
        this.isSubmitting.set(false);
      }
    });
  }
}