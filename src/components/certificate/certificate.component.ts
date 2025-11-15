import { ChangeDetectionStrategy, Component, computed, inject, signal, OnInit, ViewChild, ElementRef } from '@angular/core';
import { CommonModule, DatePipe, Location } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { InterviewService, InterviewResult, InterviewSession } from '../../services/interview.service';
import { AuthService } from '../..//services/auth.service';
import { HeaderComponent } from '../shared/header.component';

declare var html2canvas: any;
declare var jspdf: any;

@Component({
  selector: 'app-certificate',
  standalone: true,
  templateUrl: './certificate.component.html',
  imports: [CommonModule, DatePipe, HeaderComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CertificateComponent implements OnInit {
  private route: ActivatedRoute = inject(ActivatedRoute);
  private router: Router = inject(Router);
  // FIX: Explicitly type injected services to resolve type inference issues.
  private interviewService: InterviewService = inject(InterviewService);
  private location: Location = inject(Location);
  authService: AuthService = inject(AuthService);

  @ViewChild('certificateContent', { static: false }) certificateContent!: ElementRef<HTMLDivElement>;

  sessionId = signal<string | null>(null);
  session = signal<InterviewSession | null>(null);
  sessionResults = computed(() => this.session()?.results || []);
  
  sessionDetails = computed(() => {
    const currentSession = this.session();
    if (!currentSession) return null;
    
    const overallScore = currentSession.overallScore ?? 0;
    
    return {
      candidateName: currentSession.userName,
      jobTitle: currentSession.jobTitle,
      date: currentSession.completedAt || currentSession.startedAt,
      overallScore: overallScore,
      status: currentSession.status
    };
  });

  qrCodeUrl = computed(() => {
    if (!this.sessionId()) return '';
    const verificationUrl = `${window.location.origin}${window.location.pathname}#/certificate/${this.sessionId()}`;
    return `https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(verificationUrl)}`;
  });

  ngOnInit(): void {
    this.interviewService.fetchInterviewSessions();

    const id = this.route.snapshot.paramMap.get('sessionId');
    this.sessionId.set(id);

    if (id) {
      const sessionForId = this.interviewService.sessions().find(s => s.id === id);

      if (sessionForId) {
        const currentUser = this.authService.currentUser();
        const isOwner = currentUser?.id === sessionForId.userId;
        const isAdmin = currentUser?.role === 'super-admin' || currentUser?.role === 'content-manager';

        if ((isOwner || isAdmin) && sessionForId.status === 'approved') {
          this.session.set(sessionForId);
        } else {
            console.warn('Access denied or certificate not approved for session:', id);
            this.session.set(null);
        }
      } else {
        console.warn('Certificate data not found for session:', id);
        this.session.set(null);
      }
    }
  }

  printCertificate(): void {
    window.print();
  }
  
  async downloadCertificate(): Promise<void> {
    const certificate = this.certificateContent.nativeElement;
    if (certificate) {
        try {
            const canvas = await html2canvas(certificate, { 
                scale: 3,
                useCORS: true,
                backgroundColor: getComputedStyle(document.documentElement).getPropertyValue('--color-bg').trim() || '#010A1A',
            });
            const imgData = canvas.toDataURL('image/png');
            const { jsPDF } = jspdf;
            
            const pdf = new jsPDF({
                orientation: 'landscape',
                unit: 'mm',
                format: 'a4'
            });
            const pdfWidth = pdf.internal.pageSize.getWidth();
            const pdfHeight = pdf.internal.pageSize.getHeight();
            
            const canvasWidth = canvas.width;
            const canvasHeight = canvas.height;
            const canvasRatio = canvasWidth / canvasHeight;
            
            let imgWidth = pdfWidth;
            let imgHeight = pdfWidth / canvasRatio;

            if (imgHeight > pdfHeight) {
                imgHeight = pdfHeight;
                imgWidth = imgHeight * canvasRatio;
            }

            const x = (pdfWidth - imgWidth) / 2;
            const y = (pdfHeight - imgHeight) / 2;

            pdf.addImage(imgData, 'PNG', x, y, imgWidth, imgHeight);
            pdf.save(`EvalionVertex-Certificate-${this.sessionDetails()?.candidateName.replace(' ', '_')}.pdf`);
        } catch (e) {
            console.error('Error downloading certificate:', e);
            alert('Could not download certificate. Please try again.');
        }
    }
  }

  goBack(): void {
    this.location.back();
  }
}
