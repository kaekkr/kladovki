import { Component, HostListener, inject } from '@angular/core';
import { AdminNav } from '../admin-nav';
import { UserProfile } from '../../../../shared/components/user_profile/user_profile';
import { Logo } from '../../../../shared/components/logo/logo';
import { FocusTrap } from '../../../../shared/directives/focus-trap';
import { ShellSize } from '../../../../shared/directives/shell-size';
import { AdminNavbar } from '../navbar/navbar';

@Component({
  selector: 'app-admin-sidebar',
  standalone: true,
  imports: [UserProfile, AdminNavbar, Logo, FocusTrap, ShellSize],
  templateUrl: './sidebar.html',
})
export class AdminSidebar {
  nav = inject(AdminNav);

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.nav.close();
  }
}
