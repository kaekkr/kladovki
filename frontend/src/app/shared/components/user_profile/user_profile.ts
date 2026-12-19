import { Component, ElementRef, OnInit, inject, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { AuthService } from '../../../core/auth/auth.service';

/** Sidebar profile block of the ОСИ panel: name, role and a menu with logout. */
@Component({
  selector: 'app-user-profile',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './user_profile.html',
})
export class UserProfile implements OnInit {
  private authService = inject(AuthService);
  private router = inject(Router);

  currentUser = this.authService.currentUser;
  menuOpen = signal(false);
  private trigger = viewChild<ElementRef<HTMLElement>>('trigger');

  ngOnInit(): void {
    if (!this.currentUser()) {
      this.authService.getMe().subscribe();
    }
  }

  get roleLabel(): string {
    return this.currentUser()?.role === 'admin' ? 'Администратор ОСИ' : 'Житель';
  }

  /** Closes only the menu: the drawer around it stays open. */
  onEscape(event: Event): void {
    if (!this.menuOpen()) return;
    event.stopPropagation();
    this.menuOpen.set(false);
    this.trigger()?.nativeElement.focus();
  }

  logout(): void {
    this.menuOpen.set(false);
    this.authService.logout().subscribe(() => this.router.navigate(['/login']));
  }
}
