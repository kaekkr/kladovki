import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AdminHeader } from './layout/header/header';
import { AdminSidebar } from './layout/sidebar/sidebar';
import { AdminTabs } from './layout/tabs/tabs';
import { AdminFooter } from './layout/footer/footer';
import { AdminConfirmDialog } from './components/confirm-dialog/confirm-dialog';
import { OsiRulesPrompt } from './components/osi-rules-prompt/osi-rules-prompt';
import { ForcePasswordChange } from '../../shared/components/change-password/force-password-change';

@Component({
  selector: 'app-admin',
  standalone: true,
  imports: [RouterOutlet, AdminHeader, AdminSidebar, AdminTabs, AdminFooter, OsiRulesPrompt, ForcePasswordChange, AdminConfirmDialog],
  templateUrl: './admin.html',
})
export class Admin { }
