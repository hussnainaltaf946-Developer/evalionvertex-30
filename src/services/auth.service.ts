import { Injectable, signal, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { tap, catchError, finalize } from 'rxjs/operators';
import { NotificationService } from './notification.service';
import { LoadingService } from './loading.service';

export type UserRole = 'candidate' | 'super-admin' | 'content-manager';

export interface User {
  id: string;
  email: string;
  role: UserRole;
  name: string;
  fatherName?: string;
  dob?: string;
  cnic?: string;
  mobile?: string;
  photoUrl?: string; // Base64 or URL
  company?: string; // Company ID or name if multi-tenant
  disabled: boolean; // For user management
  companyName?: string; // For admin/content manager users
  companyLogo?: string; // For admin/content manager users
  companyRegistrationNumber?: string; // For admin/content manager users
}

interface AuthResponse {
  success: boolean;
  token: string;
  user: User;
  message?: string;
}

interface ApiResponse {
  success: boolean;
  message: string;
  user?: User; // For update/create responses
  users?: User[]; // For list responses
}

interface LoginRequest {
  email: string;
  password: string;
}


@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private http: HttpClient = inject(HttpClient);
  private router: Router = inject(Router);
  private notificationService: NotificationService = inject(NotificationService);
  private loadingService: LoadingService = inject(LoadingService);
  private authApiUrl = '/api/auth';
  private userApiUrl = '/api/users';

  private readonly TOKEN_KEY = 'evalion_auth_token';
  private readonly USER_KEY = 'evalion_session_user';

  currentUser = signal<User | null>(null);
  
  isAuthenticated = computed(() => !!this.currentUser());
  currentUserRole = computed(() => this.currentUser()?.role ?? null);
  currentUserName = computed(() => this.currentUser()?.name ?? null);
  currentUserEmail = computed(() => this.currentUser()?.email ?? null);
  currentUserCompany = computed(() => this.currentUser()?.company ?? null);
  currentUserCompanyName = computed(() => this.currentUser()?.companyName ?? null);


  constructor() {
    this.loadUserFromStorage();
  }

  private loadUserFromStorage(): void {
    if (typeof localStorage === 'undefined') return;
    const token = this.getToken();

    if (token) {
        // User data should be in the same storage as the token.
        const userJson = localStorage.getItem(this.USER_KEY) || sessionStorage.getItem(this.USER_KEY);

        if (userJson) {
            try {
                const user: User = JSON.parse(userJson);
                if (user.disabled) {
                    this.clearSessionState();
                    this.notificationService.showError("Your account is disabled. Please contact an administrator.");
                    return;
                }
                this.currentUser.set(user);
            } catch (e) {
                console.error("Failed to parse user data from storage", e);
                this.clearSessionState();
            }
        } else {
            // Inconsistent state (token without user data), log out.
            this.clearSessionState();
        }
    }
  }

  private clearSessionState(): void {
    this.currentUser.set(null);
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(this.TOKEN_KEY);
      localStorage.removeItem(this.USER_KEY);
      sessionStorage.removeItem(this.TOKEN_KEY);
      sessionStorage.removeItem(this.USER_KEY);
    }
  }

  getToken(): string | null {
    if (typeof localStorage === 'undefined') return null;
    // Prioritize localStorage for persistent sessions
    return localStorage.getItem(this.TOKEN_KEY) || sessionStorage.getItem(this.TOKEN_KEY);
  }

  login(email: string, password: string, rememberMe: boolean): Observable<AuthResponse> {
    const loginPayload: LoginRequest = { email, password };
    this.loadingService.show();

    return this.http.post<AuthResponse>(`${this.authApiUrl}/login`, loginPayload).pipe(
      tap(response => {
        if (response.success && response.token && response.user) {
          const storage = rememberMe ? localStorage : sessionStorage;
          storage.setItem(this.TOKEN_KEY, response.token);
          storage.setItem(this.USER_KEY, JSON.stringify(response.user));
          this.currentUser.set(response.user);
          this.router.navigate([response.user.role === 'candidate' ? '/candidate' : '/admin']);
          this.notificationService.showSuccess('Login successful!');
        } else {
          // This path is usually not hit if backend uses AppError for non-200 statuses
          throw new Error(response.message || 'Login failed: Unexpected response format.');
        }
      }),
      catchError(err => {
        // The interceptor will show a notification. We re-throw so the component 
        // can stop its loading spinner and show an inline error.
        throw err;
      }),
      finalize(() => {
        this.loadingService.hide();
      })
    );
  }

  signUp(userData: Omit<User, 'id' | 'role' | 'disabled'>): Observable<AuthResponse> {
     this.loadingService.show();
     // The interceptor will handle any HTTP errors.
     return this.http.post<AuthResponse>(`${this.authApiUrl}/register`, { ...userData, role: 'candidate' }).pipe(
      tap(response => {
        if (response.success && response.token && response.user) {
          // On successful signup, automatically log the user in.
          localStorage.setItem(this.TOKEN_KEY, response.token);
          localStorage.setItem(this.USER_KEY, JSON.stringify(response.user));
          this.currentUser.set(response.user);
          this.router.navigate([response.user.role === 'candidate' ? '/candidate' : '/admin']);
        }
      }),
      finalize(() => this.loadingService.hide())
    );
  }

  logout(): void {
    this.clearSessionState();
    this.router.navigate(['/landing']);
  }
  
  // Admin-specific methods
  getAllUsers(): Observable<User[]> {
    this.loadingService.show();
    return this.http.get<User[]>(this.userApiUrl).pipe(
      finalize(() => this.loadingService.hide())
    );
  }

  createUser(userData: Omit<User, 'id' | 'disabled'>): Observable<ApiResponse> {
    this.loadingService.show();
    return this.http.post<ApiResponse>(this.userApiUrl, userData).pipe(
      finalize(() => this.loadingService.hide())
    );
  }

  updateUserProfile(updatedData: Partial<User>): Observable<ApiResponse> {
    const userId = this.currentUser()?.id;
    if (!userId) {
      this.notificationService.showError("Not logged in to update profile.");
      return of({ success: false, message: "Not logged in" });
    }
    this.loadingService.show();
    return this.http.put<ApiResponse>(`${this.userApiUrl}/${userId}`, updatedData).pipe(
      tap(response => {
        // Only handle the "happy path" state update here.
        if (response.success && response.user) {
          this.currentUser.set(response.user);
          localStorage.setItem(this.USER_KEY, JSON.stringify(response.user));
        }
        // Let the calling component handle success/business-error notifications for context.
      }),
      finalize(() => this.loadingService.hide())
    );
  }

  toggleUserStatus(userId: string): Observable<ApiResponse> {
    this.loadingService.show();
    return this.http.put<ApiResponse>(`${this.userApiUrl}/${userId}/status`, {}).pipe(
      tap(response => {
        if (response.success && response.user) {
          // If the current user's status was toggled, handle it.
          if (this.currentUser()?.id === userId && response.user.disabled) {
            this.logout(); // Log out if current user disabled themselves
            this.notificationService.showInfo("Your account has been disabled.");
          }
        }
        // Let the calling component handle other notifications.
      }),
      finalize(() => this.loadingService.hide())
    );
  }

  updateUserRole(userId: string, newRole: UserRole): Observable<ApiResponse> {
    this.loadingService.show();
    return this.http.put<ApiResponse>(`${this.userApiUrl}/${userId}/role`, { newRole }).pipe(
      tap(response => {
        if (response.success && response.user) {
          // If the current user's role was changed, update session state.
          if (this.currentUser()?.id === userId) {
            this.currentUser.update(u => u ? { ...u, role: response.user!.role } : null);
            localStorage.setItem(this.USER_KEY, JSON.stringify(this.currentUser()));
          }
        }
        // Let the calling component handle notifications.
      }),
      finalize(() => this.loadingService.hide())
    );
  }
}
