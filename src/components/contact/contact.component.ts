import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HeaderComponent } from '../shared/header.component';
import { FooterComponent } from '../shared/footer.component';
import { NotificationService } from '../../services/notification.service';

@Component({
  selector: 'app-contact',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, HeaderComponent, FooterComponent],
  templateUrl: './contact.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContactComponent {
  // Explicitly type the injected FormBuilder to resolve type inference issues.
  private fb: FormBuilder = inject(FormBuilder);
  // FIX: Explicitly type injected services to resolve type inference issues.
  private notificationService: NotificationService = inject(NotificationService);

  isSubmitting = signal(false);

  contactForm = this.fb.group({
    name: ['', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    subject: ['', Validators.required],
    message: ['', [Validators.required, Validators.minLength(10)]],
  });
  
  contactEmail = 'expert@officialhussnaintechcreat.site';
  contactPhone = '+923028808488';
  address = 'Daska, Sialkot, Pakistan';

  onSubmit(): void {
    if (this.contactForm.invalid) {
      this.contactForm.markAllAsTouched();
      this.notificationService.showError('Please fill out all required fields correctly.');
      return;
    }

    this.isSubmitting.set(true);
    
    // Simulate an API call
    setTimeout(() => {
      console.log('Form Submitted:', this.contactForm.value);
      this.notificationService.showSuccess('Thank you for your message! We will get back to you shortly.');
      this.contactForm.reset();
      this.isSubmitting.set(false);
    }, 1500);
  }
}
