import { ChangeDetectionStrategy, Component, inject, OnInit } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ChatbotComponent } from './components/chatbot/chatbot.component';
import { CommonModule } from '@angular/common';
import { AuthService } from './services/auth.service';
import { LoadingSpinnerComponent } from './components/shared/loading-spinner/loading-spinner.component';
import { NotificationComponent } from './components/shared/notification/notification.component';
import { TranslationService } from './services/translation.service';
import { TranslatePipe } from './pipes/translate.pipe';

@Component({
  selector: 'app-root',
  standalone: true,
  template: `
    <app-notification></app-notification>
    <router-outlet></router-outlet>
    @if (isAuthenticated()) {
      <app-chatbot></app-chatbot>
    }
    <app-loading-spinner></app-loading-spinner>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, CommonModule, ChatbotComponent, LoadingSpinnerComponent, NotificationComponent, TranslatePipe]
})
export class AppComponent implements OnInit {
  // FIX: Explicitly type injected services to resolve type inference issues.
  authService: AuthService = inject(AuthService);
  // Ensure TranslationService is properly typed.
  translationService: TranslationService = inject(TranslationService);
  isAuthenticated = this.authService.isAuthenticated;

  ngOnInit(): void {
    // Initialize language on app start
    this.translationService.loadAndSetLanguage();
  }
}
